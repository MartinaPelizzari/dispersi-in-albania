// Sblocco dei turni a voto: per ognuno dei 4 turni un pulsante "Sblocca". Il turno si sblocca con almeno 2 persone diverse
// (anche il titolare può votare); raggiunti i 2 voti non si ritira più. Il turno si indica solo per giorno e parte: non dice di chi è.
import { SHIFT_KEYS, UNLOCK_NEEDED, unlockList, shiftUnlocked, nextUnlockStep, allRevealed } from '../logic.js';
import { h, icon } from './dom.js';

export const TURN_NAMES = { satA: 'Sabato mattina', satB: 'Sabato pomeriggio', sunA: 'Domenica mattina', sunB: 'Domenica pomeriggio' };

export function unlockPanel(ctx) {
  const st = ctx.state;
  const unlock = st.trip.unlock;
  const all = allRevealed(st.trip.votes);
  const ready = !!st.scheduled && !!st.slot; // prima dell'assegnazione dei turni non c'è niente da sbloccare
  const next = nextUnlockStep(unlock);
  const msg = h('p', { class: 'alert', role: 'alert', hidden: true });
  const row = (k) => {
    const list = unlockList(unlock, k);
    const open = all || shiftUnlocked(unlock, k);
    const mine = list.includes(ctx.seat);
    const locked = !all && list.length >= UNLOCK_NEEDED; // 2 voti: definitivo
    const label = open ? 'Sbloccato' : mine ? 'Ritira il mio voto' : 'Sblocca';
    return h('li', { class: `unlock-row${open ? ' is-open' : ''}` },
      h('div', { class: 'unlock-info' },
        h('strong', null, TURN_NAMES[k]),
        h('span', { class: 'hint' }, open ? (all ? 'Sbloccato da "rivela tutto"' : 'Sbloccato: fetta e piano sono visibili') : `${list.length} su ${UNLOCK_NEEDED} hanno dato il via${mine ? ' (compreso il tuo)' : ''}`),
        !open && k === next ? h('span', { class: 'chip-next' }, 'Prossimo passo') : null),
      open
        ? h('span', { class: 'status status--ok' }, icon('LockOpen', { size: 14 }), label)
        : h('button', { class: mine ? 'btn btn--secondary btn--sm' : 'btn btn--primary btn--sm', type: 'button', disabled: !ready || (mine && locked),
          onclick: async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            try { await ctx.store.voteUnlock(ctx.code, ctx.seat, k, !mine); } catch (err) { msg.textContent = err.message; msg.hidden = false; btn.disabled = false; }
          } }, icon(mine ? 'Undo2' : 'Lock', { size: 16 }), label));
  };
  return h('section', { class: 'card stack unlock-card' },
    h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('LockOpen')), h('h2', null, 'Sblocca i turni')),
    h('p', { class: 'hint' }, `Un turno si apre quando almeno ${UNLOCK_NEEDED} persone diverse danno il via, anche chi lo ha. Raggiunti i ${UNLOCK_NEEDED} voti non si torna indietro. Non c'è nessuno sblocco a orario.`),
    ready ? null : h('p', { class: 'alert alert--info', role: 'status' }, 'I turni non sono ancora assegnati: i pulsanti si accendono appena l\'app li ha assegnati.'),
    h('ul', { class: 'unlock-rows' }, SHIFT_KEYS.map(row)),
    msg);
}
