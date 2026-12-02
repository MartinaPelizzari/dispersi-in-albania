// Backend Firestore + Auth anonima (+ App Check opzionale). Modello dati e regole: vedi firestore.rules e README.
import { CONFIG } from './config.js';
import { drawAssignments, pinHash, fail, SEATS, shiftDay, scheduleShifts, sameBasis } from './logic.js';
import { getFirebaseApp } from './firebase-app.js';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  getFirestore, doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction,
  onSnapshot, serverTimestamp, Timestamp, arrayUnion, arrayRemove, deleteField,
} from 'firebase/firestore';

const app = await getFirebaseApp();
const auth = getAuth(app);
const db = getFirestore(app);

let uidPromise;
function uid() {
  uidPromise ||= (async () => {
    await auth.authStateReady();
    if (!auth.currentUser) await signInAnonymously(auth);
    await auth.currentUser.getIdToken(); // il "lasciapassare" deve essere pronto prima della prima lettura
    return auth.currentUser.uid;
  })().catch((e) => { uidPromise = null; throw e; }); // se l'accesso fallisce (rete), "Riprova" lo ritenta davvero
  return uidPromise;
}

// Subito dopo l'accesso anonimo, su telefoni e reti lente Firestore può partire senza il lasciapassare
// e ricevere permission-denied: aspetta, rinnova il lasciapassare e riprova (al massimo 3 tentativi in tutto).
async function authed(fn) {
  for (let i = 0; ; i++) {
    await uid();
    try { return await fn(); } catch (e) {
      if (!denied(e) || i >= 2) throw e;
      try { await auth.currentUser?.getIdToken(true); } catch { uidPromise = null; }
      await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
  }
}

const tripRef = (c) => doc(db, 'trips', c);
const sub = (c, ...p) => doc(db, 'trips', c, ...p);
const denied = (e) => e?.code === 'permission-denied';
const iso = (v) => (v?.toDate ? v.toDate().toISOString() : v);
const seatNum = (s) => Number(s.slice(1));

function normTrip(d) {
  const shifts = {};
  for (const [k, v] of Object.entries(d.shifts || {})) shifts[k] = { start: iso(v.start), end: iso(v.end) };
  // unlock è facoltativo: i documenti vecchi non lo hanno e valgono come vuoti
  return { names: d.names, shifts, votes: d.votes || {}, unlock: d.unlock || {}, createdAt: iso(d.createdAt) };
}
const clean = (x) => JSON.parse(JSON.stringify(x)); // Firestore rifiuta i valori undefined

export default {
  // Il viaggio è uno solo: lo crea il primo che entra (le regole accettano solo nomi e orari fissi)
  async ensureTrip(code) {
    if ((await authed(() => getDoc(tripRef(code)))).exists()) return;
    const shifts = {};
    for (const [k, v] of Object.entries(CONFIG.shifts)) {
      shifts[k] = { start: Timestamp.fromDate(new Date(v.start)), end: Timestamp.fromDate(new Date(v.end)) };
    }
    try { await setDoc(tripRef(code), { names: CONFIG.people, shifts, votes: {}, createdAt: serverTimestamp() }); } catch (e) {
      if (!(await getDoc(tripRef(code))).exists()) throw e; // se nel frattempo l'ha creato un altro va bene
    }
  },

  async peekTrip(code) {
    await this.ensureTrip(code);
    const seats = {};
    (await authed(() => getDocs(collection(db, 'trips', code, 'seats')))).forEach((d) => { seats[d.id] = d.data(); });
    return { names: CONFIG.people, seats };
  },

  async join(code, seat, pin) {
    const me = await uid();
    await this.ensureTrip(code);
    const t = await getDoc(tripRef(code));
    const hash = await pinHash(code, seat, pin);
    const memberRef = sub(code, 'members', me);
    const seatRef = sub(code, 'seats', seat);
    const [m, s] = await authed(() => Promise.all([getDoc(memberRef), getDoc(seatRef)]));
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

  // Stato per il client: trip, seats, drawn (fette estratte), mine (SOLO la mia fetta), summaries (riassunti dei piani: aree
  // approssimate, leggibili dai membri), scheduled (turni assegnati), slot (SOLO il mio turno), handoffs (solo se ho il turno B).
  watchTrip(code, seat, cb) {
    const st = { trip: null, seats: {}, drawn: false, mine: null, summaries: {}, scheduled: false, basis: null, proposal: null, slot: null, handoffs: {}, home: null };
    // Lo stato parte solo quando tutto è stato letto almeno una volta: così una ricarica non passa dalla sala d'attesa.
    const need = new Set(seat ? ['trip', 'seats', 'marker', 'mine', 'summ', 'sched', 'resched', 'slot'] : ['trip', 'seats']);
    const emit = () => {
      if (need.size || (st.drawn && !st.mine) || (st.scheduled && !st.slot)) return; // scritture appena fatte: aspetta la mia carta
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
      // casa precisa (private/home, scritta dall'amministratore, leggibile solo dai membri): se manca o la lettura è negata resta CONFIG.home
      off.push(onSnapshot(sub(code, 'private', 'home'), (s) => { st.home = s.exists() ? s.data() : null; emit(); }, () => { st.home = null; }));
      off.push(onSnapshot(sub(code, 'draw', 'result'), (s) => { st.drawn = s.exists(); got('marker'); }, err));
      off.push(onSnapshot(sub(code, 'assign', seat), (s) => { st.mine = s.exists() ? s.data() : null; got('mine'); }, err));
      off.push(onSnapshot(collection(db, 'trips', code, 'summary'), (qs) => {
        st.summaries = {};
        qs.forEach((d) => { st.summaries[d.id] = d.data(); });
        got('summ');
      }, err));
      off.push(onSnapshot(sub(code, 'schedule', 'result'), (s) => { st.scheduled = s.exists(); st.basis = (s.exists() && s.data().basis) || null; got('sched'); }, err));
      // proposta di scambio dei turni: se le regole non sono ancora aggiornate la lettura è negata e si va avanti senza proposta
      off.push(onSnapshot(sub(code, 'reschedule', 'proposal'), (s) => { st.proposal = s.exists() ? { ...s.data(), at: iso(s.data().at) } : null; got('resched'); }, () => { st.proposal = null; got('resched'); }));
      off.push(onSnapshot(sub(code, 'slot', seat), (s) => {
        st.slot = s.exists() ? s.data() : null;
        // il passaggio di consegne si legge (per regola) solo con il turno B: ci si iscrive dopo aver saputo il proprio turno
        const day = st.slot?.shift.endsWith('B') ? shiftDay(st.slot.shift) : null;
        if (day !== handoffDay) {
          offHandoff?.(); offHandoff = null; handoffDay = day; st.handoffs = {};
          if (day) {
            need.add('hoff');
            offHandoff = onSnapshot(sub(code, 'handoffs', day), (h) => { st.handoffs[day] = h.exists() ? h.data() : null; got('hoff'); }, () => got('hoff'));
          }
        }
        got('slot');
      }, err));
      off.push(() => offHandoff?.());
    }
    return () => off.forEach((f) => f());
  },

  // Estrazione delle sole fette: marcatore e 4 assegnazioni nella stessa transazione. Se il marcatore esiste già non fa nulla.
  // Limite noto: chi esegue l'estrazione ha in memoria tutte le fette (le regole non possono impedirlo).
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

  // Assegnazione dei turni (calcolata da schedule.js): marcatore, 4 slot e i 2 passaggi di consegne in una transazione.
  async writeSchedule(code, { slots, handoffs, basis }) {
    await uid();
    const marker = sub(code, 'schedule', 'result');
    await runTransaction(db, async (tx) => {
      if ((await tx.get(marker)).exists()) return;
      tx.set(marker, { at: serverTimestamp(), done: true, ...(basis ? { basis: clean(basis) } : {}) });
      for (const s of SEATS) tx.set(sub(code, 'slot', s), slots[s]);
      for (const day of ['sat', 'sun']) tx.set(sub(code, 'handoffs', day), { ...handoffs[day], at: serverTimestamp() });
    });
  },

  // Scambio dei turni. proposeSwap crea la proposta o ne sostituisce una superata (voti azzerati); le regole negano se è già quella.
  async proposeSwap(code, p) {
    await uid();
    await setDoc(sub(code, 'reschedule', 'proposal'), { basis: clean(p.basis), gain: p.gain, driveSaved: p.driveSaved, overSaved: p.overSaved, votes: [], at: serverTimestamp() });
  },

  // `basis` = la fotografia della proposta che si sta votando: se nel frattempo è stata sostituita non si vota quella nuova
  async voteSwap(code, seat, on, basis) {
    await uid();
    const ref = sub(code, 'reschedule', 'proposal');
    try {
      await runTransaction(db, async (tx) => {
        const d = await tx.get(ref);
        if (!d.exists() || !sameBasis(d.data().basis, basis)) throw fail('changed', 'La proposta è cambiata: rivedila e vota di nuovo.');
        tx.update(ref, { votes: on ? arrayUnion(seat) : arrayRemove(seat) });
      });
    } catch (e) {
      if (e?.code === 'changed') throw e;
      if (denied(e)) throw fail('denied', 'Non puoi più votare: la proposta è cambiata o è scaduta.');
      throw e;
    }
  },

  // Con 4 voti: nuovi turni (calcolati dalla fotografia della proposta), nuova fotografia e proposta applicata, in un solo batch
  async applySwap(code, proposal, handoffs) {
    await uid();
    const slots = scheduleShifts(proposal.basis).slots;
    const b = writeBatch(db);
    for (const day of ['sat', 'sun']) if (handoffs?.[day]) b.set(sub(code, 'handoffs', day), { ...handoffs[day], at: serverTimestamp() });
    for (const s of SEATS) b.update(sub(code, 'slot', s), { shift: slots[s].shift });
    b.update(sub(code, 'schedule', 'result'), { basis: clean(proposal.basis) });
    b.update(sub(code, 'reschedule', 'proposal'), { applied: true });
    await b.commit();
  },

  async saveSummary(code, seat, summary) {
    await uid();
    await setDoc(sub(code, 'summary', seat), { ...clean(summary), at: serverTimestamp() });
  },

  async deleteSummary(code, seat) {
    await uid();
    try { await deleteDoc(sub(code, 'summary', seat)); } catch (e) {
      if (denied(e)) throw fail('scheduled', 'I turni sono già stati assegnati: il piano non si può più riaprire.');
      throw e;
    }
  },

  // Fetta di un posto: solo il titolare, o un membro quando è rivelata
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

  // Turno di un posto: solo il titolare, o un membro quando è rivelato
  async getSlot(code, owner) {
    await uid();
    try {
      const s = await getDoc(sub(code, 'slot', owner));
      return s.exists() ? { slot: s.data() } : { secret: true };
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

  // manualOrder (facoltativo) c'è solo quando la persona ha messo l'ordine a mano; assente = ordine automatico
  async savePlan(code, seat, stops, manualOrder = false) {
    await uid();
    try {
      await setDoc(sub(code, 'plans', seat), { stops: clean(stops), ...(manualOrder ? { manualOrder: true } : {}), updatedAt: serverTimestamp() });
    } catch (e) {
      if (denied(e)) throw fail('closed', 'Il turno è finito o il posto non è tuo: il piano non si può salvare.');
      throw e;
    }
  },

  // Alternative al piano principale: trips/{t}/alts/{seat} = { items: [{ title, stops }], updatedAt }.
  // getAlts segue lo schema di getPlan (titolare sempre, altri dopo la rivelazione): { alts: items | null } | { secret: true }
  async getAlts(code, owner) {
    await uid();
    try {
      const s = await getDoc(sub(code, 'alts', owner));
      return { alts: s.exists() && Array.isArray(s.data().items) ? s.data().items : null };
    } catch (e) {
      if (denied(e)) return { secret: true };
      throw e;
    }
  },

  async loadAlts(code, seat) {
    const r = await this.getAlts(code, seat);
    return r.alts || [];
  },

  // cb({ items }) a ogni cambiamento delle alternative del titolare; cb({ error }) se la lettura fallisce
  watchAlts(code, seat, cb) {
    let off = () => {};
    let dead = false;
    uid().then(() => {
      if (dead) return;
      off = onSnapshot(sub(code, 'alts', seat),
        (s) => cb({ items: s.exists() && Array.isArray(s.data().items) ? s.data().items : [] }),
        (e) => cb(denied(e) ? { items: [] } : { error: e }));
    }).catch((e) => cb({ error: e }));
    return () => { dead = true; off(); };
  },

  async saveAlts(code, seat, items) {
    await uid();
    try {
      await setDoc(sub(code, 'alts', seat), { items: clean(items), updatedAt: serverTimestamp() });
    } catch (e) {
      if (denied(e)) throw fail('closed', 'Il turno è finito o il posto non è tuo: le alternative non si possono salvare.');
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

  // Sblocco di un turno ('satA' ecc.): aggiunge o toglie solo il proprio posto; con 2 voti non si ritira più (lo nega la regola)
  async voteUnlock(code, seat, shift, on) {
    await uid();
    try {
      await updateDoc(tripRef(code), { [`unlock.${shift}`]: on ? arrayUnion(seat) : arrayRemove(seat) });
    } catch (e) {
      if (denied(e)) throw fail('denied', on ? 'Non riesco a dare il via: i turni non sono ancora assegnati.' : 'Il voto non si può più ritirare: il turno è già sbloccato.');
      throw e;
    }
  },

  // Giornata a Tirana insieme: un documento per posto (tirana/{id}), visibile a tutti i membri. cb({ places }) | cb({ error })
  watchTirana(code, cb) {
    let off = () => {};
    let dead = false;
    uid().then(() => {
      if (dead) return;
      off = onSnapshot(collection(db, 'trips', code, 'tirana'),
        (qs) => { const places = []; qs.forEach((d) => places.push({ ...d.data(), id: d.id, at: iso(d.data().at), created: iso(d.data().created) })); cb({ places }); },
        (e) => cb(denied(e) ? { places: [] } : { error: e }));
    }).catch((e) => cb({ error: e }));
    return () => { dead = true; off(); };
  },

  // Crea o riscrive un proprio posto (by = il proprio posto, at = ora del server)
  async savePlace(code, seat, id, place) {
    await uid();
    try {
      await setDoc(sub(code, 'tirana', id), { ...clean({ ...place, id: undefined }), by: seat, created: serverTimestamp(), at: serverTimestamp() });
    } catch (e) {
      if (denied(e)) throw fail('denied', 'Non riesco a salvare il posto: non è tuo o i dati non sono validi.');
      throw e;
    }
  },

  // L'autore cambia solo i campi toccati (più `at`): `picked` e `created` non si riscrivono. undefined = campo tolto.
  async updatePlace(code, id, patch) {
    await uid();
    const data = { at: serverTimestamp() };
    for (const [k, v] of Object.entries(patch)) data[k] = v === undefined ? deleteField() : v;
    try { await updateDoc(sub(code, 'tirana', id), data); } catch (e) {
      if (denied(e)) throw fail('denied', 'Non riesco a salvare il posto: non è tuo o i dati non sono validi.');
      throw e;
    }
  },

  // Qualunque membro: solo il campo "Da vedere"
  async pickPlace(code, id, on) {
    await uid();
    await updateDoc(sub(code, 'tirana', id), { picked: !!on });
  },

  async deletePlace(code, id) {
    await uid();
    try { await deleteDoc(sub(code, 'tirana', id)); } catch (e) {
      if (denied(e)) throw fail('denied', 'Puoi togliere solo i posti che hai aggiunto tu.');
      throw e;
    }
  },

  // Proposte per un pasto (id: 'sat-pranzo' ecc.). cb({ meal } | { secret: true } | { error }); meal = { options, votes, at } | null
  watchMeal(code, id, cb) {
    return onSnapshot(sub(code, 'meals', id),
      (s) => cb({ meal: s.exists() ? { ...s.data(), at: iso(s.data().at) } : null }),
      (e) => cb(denied(e) ? { secret: true } : { error: e }));
  },

  // Chi propone riscrive il documento: i voti ripartono da zero
  async saveMeal(code, id, options) {
    await uid();
    try {
      await setDoc(sub(code, 'meals', id), { options: clean(options), votes: {}, at: serverTimestamp() });
    } catch (e) {
      if (denied(e)) throw fail('closed', 'Il turno è finito o non tocca a te: le proposte non si possono salvare.');
      throw e;
    }
  },

  async voteMeal(code, id, seat, idx) {
    await uid();
    try {
      await updateDoc(sub(code, 'meals', id), { [`votes.${seat}`]: idx });
    } catch (e) {
      if (denied(e)) throw fail('denied', 'Non puoi votare ora.');
      throw e;
    }
  },

  // Chat con l'AI, privata: trips/{t}/chats/{seat}, la legge e la scrive solo il titolare. Ultime 60 voci.
  async loadChat(code, seat) {
    await uid();
    try {
      const s = await getDoc(sub(code, 'chats', seat));
      return s.exists() && Array.isArray(s.data().messages) ? s.data().messages : [];
    } catch (e) {
      if (denied(e)) return [];
      throw e;
    }
  },

  async saveChat(code, seat, messages) {
    await uid();
    const list = messages.slice(-60).map((m) => ({ role: m.role, text: String(m.text).slice(0, 4000) }));
    await setDoc(sub(code, 'chats', seat), { messages: list, at: serverTimestamp() });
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
