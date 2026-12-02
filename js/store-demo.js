// Backend demo: tutto in localStorage, stessa interfaccia di store-firebase.js.
// Permessi simulati con logic.canReadAssign, canReadPlan e canReadHandoff (specchio di firestore.rules).
// Come il backend vero, al client arriva solo la propria assegnazione; le altre si leggono con getAssign quando sono rivelate.
import { CONFIG } from './config.js';
import { demoKeysToClear, DEMO_VERSION_KEY, localKey } from './keys.js';
import { now } from './clock.js';
import { drawAssignments, canReadAssign, canReadPlan, canReadHandoff, canReadMeal, canWriteMeal, canAccessChat, validChat, canReadAlts, canWriteAlts, validAlts, canVoteMeal, validMealOptions, validStop, canVoteSwap, canApplySwap, anyUnlocked, canVoteUnlock, withUnlock, canCreatePlace, canEditPlace, canPickPlace, canDeletePlace, withVote, sameBasis, scheduleShifts, pinHash, fail, SEATS } from './logic.js';

// Versione del formato dei dati demo: se cambia, lo stato vecchio (con tutte le assegnazioni in chiaro) viene svuotato.
const VERSION = '5';
try {
  if (localStorage.getItem(DEMO_VERSION_KEY) !== VERSION) {
    for (const k of demoKeysToClear(Object.keys(localStorage))) localStorage.removeItem(k); // solo chiavi demo: i dati reali non si toccano
    localStorage.setItem(DEMO_VERSION_KEY, VERSION);
  }
} catch { /* senza storage la demo non funziona comunque */ }

const key = (code) => `dispersi-demo:${code}`;
const read = (code) => { try { return JSON.parse(localStorage.getItem(key(code))); } catch { return null; } };
const write = (code, t) => {
  localStorage.setItem(key(code), JSON.stringify(t));
  window.dispatchEvent(new Event('dispersi-demo'));
};
// Il viaggio è uno solo: si crea da solo al primo accesso
const need = (code) => {
  let t = read(code);
  if (!t) {
    t = {
      trip: { names: CONFIG.people, shifts: CONFIG.shifts, votes: {}, createdAt: now().toISOString() },
      seats: {}, pins: {}, draw: null, assign: null, summary: {}, sched: null, slots: null, plans: {}, alts: {}, handoffs: {}, meals: {}, usage: {}, tirana: {},
    };
    write(code, t);
  }
  return t;
};
const currentSeat = () => { try { return JSON.parse(localStorage.getItem(localKey('session')))?.seat || null; } catch { return null; } };
const seatNum = (s) => Number(s.slice(1));

export default {
  async peekTrip(code) {
    const t = need(code);
    return { names: t.trip.names, seats: t.seats };
  },

  async join(code, seat, pin) {
    const t = need(code);
    const hash = await pinHash(code, seat, pin);
    if (t.seats[seat]) {
      if (t.pins[seat] !== hash) throw fail('bad-pin', 'PIN sbagliato.');
      return { resumed: true };
    }
    t.seats[seat] = { name: t.trip.names[seatNum(seat) - 1], uid: 'demo' };
    t.pins[seat] = hash;
    write(code, t);
    return { resumed: false };
  },

  // Solo demo: occupa un posto senza PIN, per cambiare identità dal selettore
  async switchSeat(code, seat) {
    const t = need(code);
    if (!t.seats[seat]) {
      t.seats[seat] = { name: t.trip.names[seatNum(seat) - 1], uid: 'demo' };
      t.pins[seat] = await pinHash(code, seat, '0'.repeat(CONFIG.pinLength));
      write(code, t);
    }
  },

  async release(code, seat) {
    const t = need(code);
    if (t.draw) throw fail('drawn', 'L\'estrazione è già avvenuta.');
    delete t.seats[seat];
    delete t.pins[seat];
    write(code, t);
  },

  watchTrip(code, seat, cb) {
    const emit = () => {
      const t = need(code);
      const handoffs = {};
      for (const day of ['sat', 'sun']) if (canReadHandoff({ viewer: seat, day, slots: t.slots })) handoffs[day] = t.handoffs[day] || null;
      cb({
        trip: t.trip, seats: t.seats, drawn: !!t.draw, mine: (seat && t.assign?.[seat]) || null,
        summaries: t.summary, scheduled: !!t.sched, basis: t.sched?.basis || null, proposal: t.reschedule || null, slot: (seat && t.slots?.[seat]) || null, handoffs,
      });
    };
    window.addEventListener('dispersi-demo', emit);
    window.addEventListener('storage', emit);
    emit();
    return () => { window.removeEventListener('dispersi-demo', emit); window.removeEventListener('storage', emit); };
  },

  async runDraw(code) {
    const t = need(code);
    if (t.draw) return;
    if (!SEATS.every((s) => t.seats[s])) throw fail('not-full', 'Servono tutti e 4 i posti.');
    t.assign = drawAssignments();
    t.draw = { at: now().toISOString(), done: true };
    write(code, t);
  },

  async writeSchedule(code, { slots, handoffs, basis }) {
    const t = need(code);
    if (t.sched) return;
    t.slots = slots;
    t.handoffs = Object.fromEntries(Object.entries(handoffs).map(([d, h]) => [d, { ...h, at: now().toISOString() }]));
    t.sched = { at: now().toISOString(), done: true, ...(basis ? { basis } : {}) };
    write(code, t);
  },

  // Scambio dei turni: stesse condizioni delle regole su reschedule/proposal, slot e schedule/result
  async proposeSwap(code, p) {
    const t = need(code);
    if (!t.sched || now() >= new Date(t.trip.shifts.satA.start) || anyUnlocked(t.trip.unlock)) throw fail('denied', 'Non si può più proporre uno scambio.');
    if (t.reschedule && sameBasis(t.reschedule.basis, p.basis)) throw fail('denied', 'La proposta c\'è già.');
    t.reschedule = { basis: p.basis, gain: p.gain, driveSaved: p.driveSaved, overSaved: p.overSaved, votes: [], at: now().toISOString() };
    write(code, t);
  },

  async voteSwap(code, seat, on, basis) {
    const t = need(code);
    if (!t.reschedule || !sameBasis(t.reschedule.basis, basis)) throw fail('changed', 'La proposta è cambiata: rivedila e vota di nuovo.');
    if (!canVoteSwap({ viewer: seat, proposal: t.reschedule, now: now(), deadline: t.trip.shifts.satA.start, unlock: t.trip.unlock })) throw fail('denied', 'Non puoi più votare: la proposta è cambiata o è scaduta.');
    t.reschedule.votes = withVote(t.reschedule.votes, seat, on);
    write(code, t);
  },

  async applySwap(code, proposal, handoffs) {
    const t = need(code);
    const p = t.reschedule;
    if (!canApplySwap({ viewer: 'demo', proposal: p, now: now(), deadline: t.trip.shifts.satA.start, unlock: t.trip.unlock }) || !sameBasis(p.basis, proposal.basis)) throw fail('denied', 'Lo scambio non è più applicabile.');
    t.slots = scheduleShifts(p.basis).slots;
    t.sched = { ...t.sched, basis: p.basis };
    p.applied = true;
    for (const day of ['sat', 'sun']) if (handoffs?.[day]) t.handoffs[day] = { ...handoffs[day], at: now().toISOString() };
    write(code, t);
  },

  async saveSummary(code, seat, summary) {
    const t = need(code);
    if (!t.draw) throw fail('not-drawn', 'Le fette non sono ancora state estratte.');
    t.summary[seat] = { ...summary, at: now().toISOString() };
    write(code, t);
  },

  async deleteSummary(code, seat) {
    const t = need(code);
    if (t.sched) throw fail('scheduled', 'I turni sono già stati assegnati: il piano non si può più riaprire.');
    delete t.summary[seat];
    write(code, t);
  },

  async getAssign(code, owner, viewer) {
    const t = need(code);
    const ok = canReadAssign({ viewer, owner, slots: t.slots, votes: t.trip.votes, unlock: t.trip.unlock });
    return ok && t.assign?.[owner] ? { assign: t.assign[owner] } : { secret: true };
  },

  async getSlot(code, owner, viewer) {
    const t = need(code);
    const ok = canReadAssign({ viewer, owner, slots: t.slots, votes: t.trip.votes, unlock: t.trip.unlock });
    return ok && t.slots?.[owner] ? { slot: t.slots[owner] } : { secret: true };
  },

  async getPlan(code, owner, viewer) {
    const t = need(code);
    const ok = canReadPlan({ viewer, owner, slots: t.slots, votes: t.trip.votes, unlock: t.trip.unlock });
    if (!ok) return { secret: true };
    return { plan: t.plans[owner] || null };
  },

  async savePlan(code, seat, stops, manualOrder = false) {
    const t = need(code);
    const sh = t.slots?.[seat]?.shift;
    if (sh && now() >= new Date(t.trip.shifts[sh].end)) throw fail('closed', 'Il turno è finito: il piano non si può più modificare.');
    if (!Array.isArray(stops) || stops.length > 12 || !stops.every(validStop)) throw fail('invalid', 'Le tappe non sono valide: il costo di ogni tappa va da 0 a 500 euro.');
    t.plans[seat] = { stops, ...(manualOrder ? { manualOrder: true } : {}), updatedAt: now().toISOString() };
    write(code, t);
  },

  // Alternative al piano principale (stessi permessi di alts/{s} nelle regole)
  async getAlts(code, owner, viewer) {
    const t = need(code);
    if (!canReadAlts({ viewer, owner, slots: t.slots, votes: t.trip.votes, unlock: t.trip.unlock })) return { secret: true };
    return { alts: t.alts?.[owner]?.items || null };
  },

  async loadAlts(code, seat) {
    return (await this.getAlts(code, seat, seat)).alts || [];
  },

  watchAlts(code, seat, cb) {
    const emit = () => cb({ items: need(code).alts?.[seat]?.items || [] });
    window.addEventListener('dispersi-demo', emit);
    window.addEventListener('storage', emit);
    emit();
    return () => { window.removeEventListener('dispersi-demo', emit); window.removeEventListener('storage', emit); };
  },

  async saveAlts(code, seat, items) {
    const t = need(code);
    if (!canWriteAlts({ viewer: seat, owner: seat, drawn: !!t.draw, slots: t.slots, now: now(), shifts: t.trip.shifts })) {
      throw fail('closed', 'Il turno è finito o il posto non è tuo: le alternative non si possono salvare.');
    }
    if (!validAlts(items)) throw fail('invalid', 'Le alternative non sono valide: massimo 3, ognuna con un titolo di 1-40 caratteri.');
    t.alts = { ...t.alts, [seat]: { items: JSON.parse(JSON.stringify(items)), updatedAt: now().toISOString() } };
    write(code, t);
  },

  async saveHandoff(code, day, h) {
    const t = need(code);
    t.handoffs[day] = { ...h, at: now().toISOString() };
    write(code, t);
  },

  async vote(code, seat) {
    const t = need(code);
    t.trip.votes[seat] = true;
    write(code, t);
  },

  // Sblocco di un turno a voto (specchio delle regole: dopo l'assegnazione, solo il proprio posto, non ritirabile oltre 2 voti)
  async voteUnlock(code, seat, shift, on) {
    const t = need(code);
    if (!canVoteUnlock({ viewer: seat, shift, unlock: t.trip.unlock, on, scheduled: !!t.sched })) {
      throw fail('denied', on ? 'Non riesco a dare il via: i turni non sono ancora assegnati.' : 'Il voto non si può più ritirare: il turno è già sbloccato.');
    }
    t.trip.unlock = withUnlock(t.trip.unlock, shift, seat, on);
    write(code, t);
  },

  // Giornata a Tirana insieme
  watchTirana(code, cb) {
    const emit = () => cb({ places: Object.entries(need(code).tirana || {}).map(([id, p]) => ({ ...p, id })) });
    window.addEventListener('dispersi-demo', emit);
    window.addEventListener('storage', emit);
    emit();
    return () => { window.removeEventListener('dispersi-demo', emit); window.removeEventListener('storage', emit); };
  },

  async savePlace(code, seat, id, place) {
    const t = need(code);
    t.tirana ||= {};
    const old = t.tirana[id];
    const next = { ...place, by: seat, at: now().toISOString(), ...(old ? { created: old.created } : { created: now().toISOString() }) };
    delete next.id;
    if (!(old ? canEditPlace({ viewer: seat, old, place: next }) : canCreatePlace({ viewer: seat, place: next }))) throw fail('denied', 'Non riesco a salvare il posto: non è tuo o i dati non sono validi.');
    t.tirana[id] = next;
    write(code, t);
  },

  async updatePlace(code, id, patch, seat) {
    const t = need(code);
    const old = t.tirana?.[id];
    const next = { ...old, ...patch, at: now().toISOString() };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    if (!old || !canEditPlace({ viewer: seat ?? currentSeat(), old, place: next })) throw fail('denied', 'Non riesco a salvare il posto: non è tuo o i dati non sono validi.');
    t.tirana[id] = next;
    write(code, t);
  },

  async pickPlace(code, id, on, seat) {
    const t = need(code);
    const old = t.tirana?.[id];
    const next = old && { ...old, picked: !!on };
    if (!canPickPlace({ viewer: seat ?? currentSeat(), old, place: next })) throw fail('denied', 'Non riesco a cambiare la scelta.');
    t.tirana[id] = next;
    write(code, t);
  },

  async deletePlace(code, id, seat) {
    const t = need(code);
    if (!canDeletePlace({ viewer: seat ?? currentSeat(), old: t.tirana?.[id] })) throw fail('denied', 'Puoi togliere solo i posti che hai aggiunto tu.');
    delete t.tirana[id];
    write(code, t);
  },

  // `seat` (4° argomento) serve solo alla demo: nel backend vero chi guarda è l'utente autenticato
  watchMeal(code, id, cb, seat) {
    const emit = () => {
      const t = need(code);
      const ok = canReadMeal({ viewer: seat, id, slots: t.slots, votes: t.trip.votes, unlock: t.trip.unlock });
      cb(ok ? { meal: t.meals?.[id] || null } : { secret: true });
    };
    window.addEventListener('dispersi-demo', emit);
    window.addEventListener('storage', emit);
    emit();
    return () => { window.removeEventListener('dispersi-demo', emit); window.removeEventListener('storage', emit); };
  },

  // Come nel backend vero: ogni scrittura dell'autore azzera i voti
  async saveMeal(code, id, options, seat) {
    const t = need(code);
    const viewer = seat ?? currentSeat();
    if (!canWriteMeal({ viewer, id, slots: t.slots, now: now(), shifts: t.trip.shifts }) || !validMealOptions(options)) {
      throw fail('closed', 'Il turno è finito o non tocca a te: le proposte non si possono salvare.');
    }
    t.meals = { ...t.meals, [id]: { options, votes: {}, at: now().toISOString() } };
    write(code, t);
  },

  async voteMeal(code, id, seat, idx) {
    const t = need(code);
    const m = t.meals?.[id];
    if (!m || !canVoteMeal({ viewer: seat, seat, id, idx, n: m.options.length, slots: t.slots, votes: t.trip.votes, unlock: t.trip.unlock })) {
      throw fail('denied', 'Non puoi votare ora.');
    }
    m.votes[seat] = idx;
    write(code, t);
  },

  // Chat privata: solo il titolare del posto (come nelle regole), ultime 60 voci
  async loadChat(code, seat) {
    if (!canAccessChat({ viewer: currentSeat(), owner: seat })) return [];
    try { const m = JSON.parse(localStorage.getItem(localKey(`chat-doc:${code}:${seat}`)))?.messages; return Array.isArray(m) ? m : []; } catch { return []; }
  },

  async saveChat(code, seat, messages) {
    if (!canAccessChat({ viewer: currentSeat(), owner: seat }) || !validChat(messages)) throw fail('denied', 'Non puoi salvare questa chat.');
    localStorage.setItem(localKey(`chat-doc:${code}:${seat}`), JSON.stringify({ messages, at: now().toISOString() }));
  },

  async bumpUsage(code, seat, limit) {
    const t = need(code);
    const n = (t.usage[seat] || 0) + 1;
    if (n > limit) { const e = fail('limit', 'Messaggi finiti.'); e.limit = true; throw e; }
    t.usage[seat] = n;
    write(code, t);
    return n;
  },

  async getUsage(code, seat) {
    return need(code).usage[seat] || 0;
  },
};
