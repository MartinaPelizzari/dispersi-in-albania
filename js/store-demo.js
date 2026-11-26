// Backend demo: tutto in localStorage, stessa interfaccia di store-firebase.js.
// Permessi simulati con logic.canReadAssign, canReadPlan e canReadHandoff (specchio di firestore.rules).
// Come il backend vero, al client arriva solo la propria assegnazione; le altre si leggono con getAssign quando sono rivelate.
import { CONFIG } from './config.js';
import { now } from './clock.js';
import { drawAssignments, canReadAssign, canReadPlan, canReadHandoff, genCode, pinHash, fail, SEATS } from './logic.js';

// Versione del formato dei dati demo: se cambia, lo stato vecchio (con tutte le assegnazioni in chiaro) viene svuotato.
const VERSION = '2';
try {
  if (localStorage.getItem('dispersi-demo:version') !== VERSION) {
    for (const k of Object.keys(localStorage)) {
      if (/^(dispersi-demo:|dispersi:seen-draw:|dispersi:chat:)/.test(k) || k === 'dispersi:session') localStorage.removeItem(k);
    }
    localStorage.setItem('dispersi-demo:version', VERSION);
  }
} catch { /* senza storage la demo non funziona comunque */ }

const key = (code) => `dispersi-demo:${code}`;
const read = (code) => { try { return JSON.parse(localStorage.getItem(key(code))); } catch { return null; } };
const write = (code, t) => {
  localStorage.setItem(key(code), JSON.stringify(t));
  window.dispatchEvent(new Event('dispersi-demo'));
};
const need = (code) => { const t = read(code); if (!t) throw fail('no-trip', 'Viaggio non trovato.'); return t; };
const seatNum = (s) => Number(s.slice(1));

export default {
  async createTrip(names) {
    const code = genCode();
    write(code, {
      trip: { names, shifts: CONFIG.shifts, votes: {}, createdAt: now().toISOString() },
      seats: {}, pins: {}, draw: null, assign: null, plans: {}, handoffs: {}, usage: {},
    });
    return code;
  },

  async peekTrip(code) {
    const t = read(code);
    return t ? { names: t.trip.names, seats: t.seats } : null;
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
      const t = read(code);
      if (!t) return cb({ error: fail('no-trip', 'Viaggio non trovato.') });
      const handoffs = {};
      for (const day of ['sat', 'sun']) if (canReadHandoff({ viewer: seat, day, assign: t.assign })) handoffs[day] = t.handoffs[day] || null;
      cb({ trip: t.trip, seats: t.seats, drawn: !!t.draw, mine: (seat && t.assign?.[seat]) || null, handoffs });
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

  async getAssign(code, owner, viewer) {
    const t = need(code);
    const ok = canReadAssign({ viewer, owner, assign: t.assign, votes: t.trip.votes, now: now(), shifts: t.trip.shifts });
    return ok ? { assign: t.assign[owner] } : { secret: true };
  },

  async getPlan(code, owner, viewer) {
    const t = need(code);
    const ok = canReadPlan({ viewer, owner, assign: t.assign, votes: t.trip.votes, now: now(), shifts: t.trip.shifts });
    if (!ok) return { secret: true };
    return { plan: t.plans[owner] || null };
  },

  async savePlan(code, seat, shiftKey, stops) {
    const t = need(code);
    if (now() >= new Date(t.trip.shifts[shiftKey].end)) throw fail('closed', 'Il turno è finito: il piano non si può più modificare.');
    t.plans[seat] = { shift: shiftKey, stops, updatedAt: now().toISOString() };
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
