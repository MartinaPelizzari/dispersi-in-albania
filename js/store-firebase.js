// Backend Firestore + Auth anonima (+ App Check opzionale). Modello dati e regole: vedi firestore.rules e README.
import { CONFIG } from './config.js';
import { drawAssignments, genCode, pinHash, fail, SEATS, shiftDay } from './logic.js';
import { getFirebaseApp } from './firebase-app.js';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  getFirestore, doc, collection, getDoc, getDocs, setDoc, updateDoc, writeBatch, runTransaction,
  onSnapshot, serverTimestamp, Timestamp,
} from 'firebase/firestore';

const app = await getFirebaseApp();
const auth = getAuth(app);
const db = getFirestore(app);

let uidPromise;
function uid() {
  uidPromise ||= (async () => {
    await auth.authStateReady();
    if (!auth.currentUser) await signInAnonymously(auth);
    return auth.currentUser.uid;
  })();
  return uidPromise;
}

const tripRef = (c) => doc(db, 'trips', c);
const sub = (c, ...p) => doc(db, 'trips', c, ...p);
const denied = (e) => e?.code === 'permission-denied';
const iso = (v) => (v?.toDate ? v.toDate().toISOString() : v);
const seatNum = (s) => Number(s.slice(1));

function normTrip(d) {
  const shifts = {};
  for (const [k, v] of Object.entries(d.shifts || {})) shifts[k] = { start: iso(v.start), end: iso(v.end) };
  return { names: d.names, shifts, votes: d.votes || {}, createdAt: iso(d.createdAt) };
}
const clean = (x) => JSON.parse(JSON.stringify(x)); // Firestore rifiuta i valori undefined

export default {
  async createTrip(names) {
    await uid();
    const shifts = {};
    for (const [k, v] of Object.entries(CONFIG.shifts)) {
      shifts[k] = { start: Timestamp.fromDate(new Date(v.start)), end: Timestamp.fromDate(new Date(v.end)) };
    }
    for (let i = 0; i < 4; i++) {
      const code = genCode();
      if ((await getDoc(tripRef(code))).exists()) continue;
      await setDoc(tripRef(code), { names, shifts, votes: {}, createdAt: serverTimestamp() });
      return code;
    }
    throw fail('code', 'Non riesco a generare un codice libero, riprova.');
  },

  async peekTrip(code) {
    await uid();
    const t = await getDoc(tripRef(code));
    if (!t.exists()) return null;
    const seats = {};
    (await getDocs(collection(db, 'trips', code, 'seats'))).forEach((d) => { seats[d.id] = d.data(); });
    return { names: t.data().names, seats };
  },

  async join(code, seat, pin) {
    const me = await uid();
    const t = await getDoc(tripRef(code));
    if (!t.exists()) throw fail('no-trip', 'Viaggio non trovato.');
    const hash = await pinHash(code, seat, pin);
    const memberRef = sub(code, 'members', me);
    const seatRef = sub(code, 'seats', seat);
    const [m, s] = await Promise.all([getDoc(memberRef), getDoc(seatRef)]);
    try {
      if (m.exists()) {
        if (m.data().seat !== seat) throw fail('other-seat', 'Questo dispositivo ha già scelto un altro posto in questo viaggio.');
        if (s.exists() && s.data().uid === me) return { resumed: true };
        const b = writeBatch(db); // il posto è passato a un altro dispositivo: lo si riprende col PIN
        b.update(seatRef, { uid: me });
        await b.commit();
        return { resumed: true };
      }
      const b = writeBatch(db);
      b.set(memberRef, { seat, pinHash: hash });
      if (s.exists()) {
        b.update(seatRef, { uid: me }); // nuovo dispositivo: le regole confrontano l'hash
      } else {
        b.set(sub(code, 'secrets', seat), { pinHash: hash });
        b.set(seatRef, { uid: me, name: t.data().names[seatNum(seat) - 1] });
      }
      await b.commit();
      return { resumed: s.exists() };
    } catch (e) {
      if (denied(e)) throw fail('bad-pin', s.exists() ? 'PIN sbagliato.' : 'Non riesco a occupare il posto: riprova.');
      throw e;
    }
  },

  // "Non sono io": libera il posto prima dell'estrazione (members, seats e secrets, solo dal titolare: vedi le regole)
  async release(code, seat) {
    const me = await uid();
    const b = writeBatch(db);
    b.delete(sub(code, 'members', me));
    b.delete(sub(code, 'seats', seat));
    b.delete(sub(code, 'secrets', seat));
    try { await b.commit(); } catch (e) {
      if (denied(e)) throw fail('drawn', 'Non si può più cambiare posto: l\'estrazione è già avvenuta o il posto non è tuo.');
      throw e;
    }
  },

  // Stato per il client: trip, seats, drawn (il marcatore dell'estrazione c'è), mine (SOLO la mia assegnazione), handoffs (solo se ho il turno B).
  watchTrip(code, seat, cb) {
    const st = { trip: null, seats: {}, drawn: false, mine: null, handoffs: {} };
    // Lo stato parte solo quando trip, seats e (se c'è un posto) marcatore e mia assegnazione sono stati letti almeno una volta:
    // così una ricarica non passa dalla sala d'attesa e l'hash resta quello dell'utente.
    const need = new Set(seat ? ['trip', 'seats', 'marker', 'mine'] : ['trip', 'seats']);
    const emit = () => {
      if (need.size || (st.drawn && !st.mine)) return; // estrazione appena scritta: aspetta anche la mia carta
      cb({ ...st, handoffs: { ...st.handoffs } });
    };
    const got = (k) => { need.delete(k); emit(); };
    const err = (error) => cb({ error });
    const off = [
      onSnapshot(tripRef(code), (s) => { st.trip = s.exists() ? normTrip(s.data()) : null; got('trip'); }, err),
      onSnapshot(collection(db, 'trips', code, 'seats'), (qs) => {
        st.seats = {};
        qs.forEach((d) => { st.seats[d.id] = d.data(); });
        got('seats');
      }, err),
    ];
    if (seat) {
      let offHandoff = null;
      let handoffDay = null;
      off.push(onSnapshot(sub(code, 'draw', 'result'), (s) => { st.drawn = s.exists(); got('marker'); }, err));
      off.push(onSnapshot(sub(code, 'assign', seat), (s) => {
        st.mine = s.exists() ? s.data() : null;
        // il passaggio di consegne si legge (per regola) solo con il turno B: ci si iscrive dopo aver saputo il proprio turno
        const day = st.mine?.shift.endsWith('B') ? shiftDay(st.mine.shift) : null;
        if (day !== handoffDay) {
          offHandoff?.(); offHandoff = null; handoffDay = day; st.handoffs = {};
          if (day) {
            need.add('hoff');
            offHandoff = onSnapshot(sub(code, 'handoffs', day), (h) => { st.handoffs[day] = h.exists() ? h.data() : null; got('hoff'); }, () => got('hoff'));
          }
        }
        got('mine');
      }, err));
      off.push(() => offHandoff?.());
    }
    return () => off.forEach((f) => f());
  },

  // Estrazione: marcatore e 4 assegnazioni nella stessa transazione. Se il marcatore esiste già non fa nulla.
  // Limite noto: chi esegue l'estrazione ha in memoria tutte le assegnazioni (le regole non possono impedirlo).
  async runDraw(code) {
    await uid();
    const marker = sub(code, 'draw', 'result');
    await runTransaction(db, async (tx) => {
      if ((await tx.get(marker)).exists()) return;
      const a = drawAssignments();
      tx.set(marker, { at: serverTimestamp(), done: true });
      for (const s of SEATS) tx.set(sub(code, 'assign', s), a[s]);
    });
  },

  // Fetta e turno di un posto: solo il titolare, o un membro quando sono rivelati
  async getAssign(code, owner) {
    await uid();
    try {
      const s = await getDoc(sub(code, 'assign', owner));
      return s.exists() ? { assign: s.data() } : { secret: true };
    } catch (e) {
      if (denied(e)) return { secret: true };
      throw e;
    }
  },

  async getPlan(code, owner) {
    await uid();
    try {
      const s = await getDoc(sub(code, 'plans', owner));
      return { plan: s.exists() ? s.data() : null };
    } catch (e) {
      if (denied(e)) return { secret: true }; // "segreto"
      throw e;
    }
  },

  async savePlan(code, seat, shiftKey, stops) {
    await uid();
    try {
      await setDoc(sub(code, 'plans', seat), { shift: shiftKey, stops: clean(stops), updatedAt: serverTimestamp() });
    } catch (e) {
      if (denied(e)) throw fail('closed', 'Il turno è finito o il posto non è tuo: il piano non si può salvare.');
      throw e;
    }
  },

  async saveHandoff(code, day, h) {
    await uid();
    await setDoc(sub(code, 'handoffs', day), { ...h, at: serverTimestamp() });
  },

  async vote(code, seat) {
    await uid();
    await updateDoc(tripRef(code), { [`votes.${seat}`]: true });
  },

  async bumpUsage(code, seat, limit) {
    await uid();
    const ref = sub(code, 'usage', seat);
    return runTransaction(db, async (tx) => {
      const s = await tx.get(ref);
      const n = (s.exists() ? s.data().n : 0) + 1;
      if (n > limit) { const e = fail('limit', 'Messaggi finiti.'); e.limit = true; throw e; }
      if (s.exists()) tx.update(ref, { n }); else tx.set(ref, { n });
      return n;
    });
  },

  async getUsage(code, seat) {
    await uid();
    try { const s = await getDoc(sub(code, 'usage', seat)); return s.exists() ? s.data().n : 0; } catch { return 0; }
  },
};
