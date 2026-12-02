// Pianificazione dei turni: la fa il primo client che vede i 4 riassunti pronti (vedi app.js).
// Usa solo i riassunti (aree approssimate e durate): nessuna tappa. Poi calcola il passaggio di consegne dei due turni A.
import { CONFIG } from './config.js';
import * as geo from './geo.js';
import { A_START, scheduleShifts, roundHandoff, cellPoint, estDrive, basisOf, SEATS } from './logic.js';

// Passaggio di consegne ricavato dal solo riassunto di chi ha il turno A (stessa stima dell'assegnazione iniziale)
export async function handoffFor(sm) {
  const start = cellPoint(sm.startCell);
  const end = cellPoint(sm.endCell);
  // il turno A parte da casa e il punto di consegna si misura da casa
  const [d, label] = await Promise.all([geo.drive(CONFIG.home, end), geo.reverseLabel(end.lat, end.lng)]);
  const endMin = A_START + estDrive(CONFIG.home, start) + sm.durMin;
  return { ...roundHandoff({ lat: end.lat, lng: end.lng, km: d.km, min: d.min, endMin }), label: label.slice(0, 40) };
}

// Passaggi di consegne dei due giorni da una fotografia (riassunti) e dai turni: chi ha la mattina del giorno dà il punto di consegna
export async function handoffsOf(slots, summaries) {
  const handoffs = {};
  for (const day of ['sat', 'sun']) handoffs[day] = await handoffFor(summaries[SEATS.find((s) => slots[s].shift === day + 'A')]);
  return handoffs;
}

// -> { slots: { s1: {shift}, ... }, handoffs: { sat, sun }, basis } da scrivere con store.writeSchedule.
// basis = fotografia dei 4 riassunti usati: l'assegnazione di adesso è sempre scheduleShifts(basis).
export async function buildSchedule(summaries) {
  const { slots } = scheduleShifts(summaries);
  const handoffs = {};
  for (const day of ['sat', 'sun']) {
    const seat = SEATS.find((s) => slots[s].shift === day + 'A');
    handoffs[day] = await handoffFor(summaries[seat]);
  }
  return { slots, handoffs, basis: basisOf(summaries) };
}
