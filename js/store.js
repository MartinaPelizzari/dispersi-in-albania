// Interfaccia unica dei dati. Sceglie il backend: Firestore o localStorage (demo).
// Metodi del backend (tutti async tranne watchTrip):
//   createTrip(names) -> code            peekTrip(code) -> { names, seats } | null
//   join(code, seat, pin) -> { resumed } (errori: bad-pin, other-seat, no-trip)
//   watchTrip(code, seat, cb) -> unsub   cb({ trip, seats, drawn, mine, handoffs } | { error })
//   runDraw(code) (scrive marcatore + assign/{s})   getAssign(code, owner, viewer) -> { assign } | { secret: true }
//   getPlan(code, owner, viewer) -> { plan } | { secret: true }
//   savePlan(code, seat, shiftKey, stops)  saveHandoff(code, day, handoff)  vote(code, seat)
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
