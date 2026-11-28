// Interfaccia unica dei dati. Sceglie il backend: Firestore o localStorage (demo).
// Il viaggio è uno solo (CONFIG.tripId, 4 persone fisse): `code` negli argomenti è sempre quell'id.
// Metodi del backend (tutti async tranne watchTrip):
//   peekTrip(code) -> { names, seats } (crea il viaggio se manca)   join(code, seat, pin) -> { resumed }
//   watchTrip(code, seat, cb) -> unsub   cb({ trip, seats, drawn, mine, summaries, scheduled, slot, handoffs } | { error })
//   runDraw(code) (estrae le sole fette)   writeSchedule(code, { slots, handoffs })   saveSummary / deleteSummary(code, seat)
//   getAssign / getSlot / getPlan(code, owner, viewer) -> { assign | slot | plan } | { secret: true }
//   getAlts(code, owner, viewer) -> { alts: items | null } | { secret: true }   loadAlts(code, seat) -> items   watchAlts(code, seat, cb) -> unsub   cb({ items } | { error })
//   saveAlts(code, seat, items)  (alternative al piano principale: items = [{ title, stops }], al massimo 3)
//   savePlan(code, seat, stops)  saveHandoff(code, day, handoff)  vote(code, seat)
//   watchMeal(code, id, cb, seat?) -> unsub   cb({ meal: {options, votes, at} | null } | { secret: true } | { error })
//     (id in MEAL_IDS; `seat` serve solo alla demo per sapere chi guarda)
//   saveMeal(code, id, options)  (azzera i voti)   voteMeal(code, id, seat, idx)
//   loadChat(code, seat) -> [{ role: 'user'|'model', text }]  saveChat(code, seat, messages)  (privata: solo il titolare del posto)
//   bumpUsage(code, seat, limit) -> n    getUsage(code, seat) -> n
import { DEMO } from './config.js';
import { localKey } from './keys.js';


export const store = (await import(DEMO ? './store-demo.js' : './store-firebase.js')).default;

const SESSION = localKey('session');
export function getSession() {
  try { return JSON.parse(localStorage.getItem(SESSION)) || null; } catch { return null; }
}
export function setSession(s) {
  try { localStorage.setItem(SESSION, JSON.stringify(s)); } catch { /* senza storage la sessione dura finché la pagina resta aperta */ }
}
export function clearSession() {
  try { localStorage.removeItem(SESSION); } catch { /* niente da fare */ }
}
