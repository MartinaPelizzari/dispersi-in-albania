// Pianificazione dei turni: la fa il primo client che vede i 4 riassunti pronti (vedi app.js).
// Usa solo i riassunti (aree approssimate e durate): nessuna tappa. Poi calcola il passaggio di consegne dei due turni A.
import { CONFIG } from './config.js';
import * as geo from './geo.js';
import { A_START, scheduleShifts, roundHandoff, cellPoint, estDrive, SEATS } from './logic.js';

// -> { slots: { s1: {shift}, ... }, handoffs: { sat, sun } } da scrivere con store.writeSchedule
export async function buildSchedule(summaries) {
  const { slots } = scheduleShifts(summaries);
  const handoffs = {};
  for (const day of ['sat', 'sun']) {
    const seat = SEATS.find((s) => slots[s].shift === day + 'A');
    const sm = summaries[seat];
    const start = cellPoint(sm.startCell);
    const end = cellPoint(sm.endCell);
    const [d, label] = await Promise.all([geo.drive(CONFIG.center, end), geo.reverseLabel(end.lat, end.lng)]);
    const endMin = A_START + estDrive(CONFIG.center, start) + sm.durMin;
    handoffs[day] = { ...roundHandoff({ lat: end.lat, lng: end.lng, km: d.km, min: d.min, endMin }), label: label.slice(0, 40) };
  }
  return { slots, handoffs };
}
