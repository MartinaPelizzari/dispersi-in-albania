// Scambio dei turni: calcolo della proposta, sincronizzazione (creazione, applicazione con 4 sì, passaggio di consegne di chi ora ha il turno A)
// e promemoria del turno cambiato. Le regole stanno in firestore.rules (reschedule/proposal, slot e schedule/result in update).
import { localKey } from './keys.js';
import { now } from './clock.js';
import { shiftDay, swapProposal, sameBasis, scheduleShifts, scheduleBreakdown, mapOfSlots, canApplySwap } from './logic.js';
import { handoffFor, handoffsOf } from './schedule.js';

// -> null, oppure { p, doc, votes, count, noOver, deadline }: p = proposta calcolata sui riassunti di adesso,
// doc = il documento condiviso se è quello giusto (basis uguale a p.basis), noOver = col nuovo ordine nessuno sfora il turno
export function swapState(st, at = now()) {
  if (!st?.scheduled || !st.basis || !st.trip?.shifts?.satA) return null;
  const deadline = st.trip.shifts.satA.start;
  const unlock = st.trip.unlock; // con un turno già sbloccato lo scambio non è più consentito
  const p = swapProposal({ basis: st.basis, summaries: st.summaries, now: at, deadline, unlock });
  if (!p) return null;
  const doc = st.proposal && !st.proposal.applied && sameBasis(st.proposal.basis, p.basis) ? st.proposal : null;
  const after = scheduleBreakdown(mapOfSlots(scheduleShifts(p.basis).slots, st.summaries));
  const votes = doc?.votes || [];
  return { p, doc, votes, count: votes.length, noOver: after.overMin === 0, deadline, unlock };
}

let busy = false;       // scambio in corso
let busyHandoff = false; // riscrittura del passaggio di consegne in corso
let lastTry = { key: '', at: 0 };
const throttled = (key) => {
  if (lastTry.key === key && Date.now() - lastTry.at < 30000) return true;
  lastTry = { key, at: Date.now() };
  return false;
};

// Il primo client che vede la proposta mancante o superata la scrive; il primo che vede i 4 voti la applica
export function syncSwap(ctx, st) {
  if (busy) return;
  const sw = swapState(st);
  if (!sw) return;
  const run = (fn, key) => { if (throttled(key)) return; busy = true; fn().catch(() => {}).finally(() => { busy = false; }); };
  if (!sw.doc) run(() => ctx.store.proposeSwap(ctx.code, sw.p), `p:${JSON.stringify(sw.p.basis)}`);
  else if (canApplySwap({ viewer: ctx.seat, proposal: sw.doc, now: now(), deadline: sw.deadline, unlock: sw.unlock })) run(applyWithHandoffs(ctx, sw.doc), `a:${JSON.stringify(sw.doc.basis)}`);
}

// I due passaggi di consegne si scrivono nello stesso batch dello scambio; se il calcolo fallisce (rete) li riscrive poi il nuovo A (syncHandoff)
const applyWithHandoffs = (ctx, doc) => async () => {
  let handoffs = null;
  try { handoffs = await handoffsOf(scheduleShifts(doc.basis).slots, doc.basis); } catch { /* senza rete: niente passaggi nel batch */ }
  return ctx.store.applySwap(ctx.code, doc, handoffs);
};

const handoffMark = (ctx) => localKey(`handoff-sync:${ctx.code}:${ctx.seat}`);
// Riserva: dopo uno scambio applicato chi ora ha il turno A di un giorno, ma prima non lo aveva, riscrive il passaggio di consegne di quel giorno
// (un A rimasto uguale non lo riscrive: il suo passaggio può essere stato misurato dall'editor)
export function syncHandoff(ctx, st) {
  const sh = st.slot?.shift;
  const pr = st.proposal;
  if (busyHandoff || !sh || !sh.endsWith('A') || !pr?.applied || !st.basis || !sameBasis(pr.basis, st.basis) || !st.summaries?.[ctx.seat]) return;
  const pv = prevShift(ctx);
  if (!pv || pv === sh) return;
  const mark = `${pr.at}|${sh}`;
  let done = null;
  try { done = localStorage.getItem(handoffMark(ctx)); } catch { /* senza storage si riprova a ogni apertura */ }
  if (done === mark || throttled(`h:${mark}`)) return;
  busyHandoff = true;
  handoffFor(st.summaries[ctx.seat])
    .then((h) => ctx.store.saveHandoff(ctx.code, shiftDay(sh), h))
    .then(() => { try { localStorage.setItem(handoffMark(ctx), mark); } catch { /* niente */ } })
    .catch(() => {})
    .finally(() => { busyHandoff = false; });
}

// Promemoria del turno cambiato: si ricorda l'ultimo turno visto e, se cambia, si tiene { from, to } finché non lo si chiude
const seenKey = (ctx) => localKey(`shift-seen:${ctx.code}:${ctx.seat}`);
const noteKey = (ctx) => localKey(`shift-note:${ctx.code}:${ctx.seat}`);
const prevKey = (ctx) => localKey(`shift-prev:${ctx.code}:${ctx.seat}`); // turno che avevo prima dell'ultimo cambio
const prevShift = (ctx) => { try { return localStorage.getItem(prevKey(ctx)); } catch { return null; } };
export function trackShift(ctx, st) {
  const cur = st.slot?.shift;
  if (!cur) return;
  try {
    const prev = localStorage.getItem(seenKey(ctx));
    if (prev && prev !== cur) { localStorage.setItem(noteKey(ctx), JSON.stringify({ from: prev, to: cur })); localStorage.setItem(prevKey(ctx), prev); }
    localStorage.setItem(seenKey(ctx), cur);
  } catch { /* niente */ }
}
export function shiftNote(ctx, shift) {
  try {
    const n = JSON.parse(localStorage.getItem(noteKey(ctx)));
    return n && n.to === shift && n.from !== n.to ? n : null;
  } catch { return null; }
}
export function clearShiftNote(ctx) { try { localStorage.removeItem(noteKey(ctx)); } catch { /* niente */ } }
