// Stampa la funzione validShifts() per firestore.rules, con gli orari di js/config.js in millisecondi.
// Uso: node tools/rules-times.mjs  (poi incolla il risultato in firestore.rules al posto della funzione esistente)
import { CONFIG } from '../js/config.js';

const lines = Object.entries(CONFIG.shifts).flatMap(([k, v]) => [
  `s.${k}.start == timestamp.value(${Date.parse(v.start)})`,
  `s.${k}.end == timestamp.value(${Date.parse(v.end)})`,
]);
console.log(`  function validShifts(s) { return s.keys().hasOnly(['satA','satB','sunA','sunB'])\n    && ${lines.join('\n    && ')}; }`);
