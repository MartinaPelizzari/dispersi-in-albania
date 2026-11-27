// Interfaccia unica dei dati. Sceglie il backend: Firestore o localStorage (demo).
// Il viaggio è uno solo (CONFIG.tripId, 4 persone fisse): `code` negli argomenti è sempre quell'id.
// Metodi del backend (tutti async tranne watchTrip):
//   peekTrip(code) -> { names, seats } (crea il viaggio se manca)   join(code, seat, pin) -> { resumed }
//   watchTrip(code, seat, cb) -> unsub   cb({ trip, seats, drawn, mine, summaries, scheduled, slot, handoffs } | { error })
//   runDraw(code) (estrae le sole fette)   writeSchedule(code, { slots, handoffs })   saveSummary / deleteSummary(code, seat)
//   getAssign / getSlot / getPlan(code, owner, viewer) -> { assign | slot | plan } | { secret: true }
//   savePlan(code, seat, stops)  saveHandoff(code, day, handoff)  vote(code, seat)
//   bumpUsage(code, seat, limit) -> n    getUsage(code, seat) -> n
import { DEMO } from './config.js';


export const store = (await import(DEMO ? './store-demo.js' : './store-firebase.js')).default;

const SESSION = 'dispersi:session';
export function getSession() {
  try { return JSON.parse(localStorage.getItem(SESSION)) || null; } catch { return null; }
}
export function setSession(s) {
  try { localStorage.setItem(SESSION, JSON.stringify(s)); } catch { /* senza storage la sessione dura finché la pagina resta aperta */ }
}
export function clearSession() {
  try { localStorage.removeItem(SESSION); } catch { /* niente da fare */ }
}
