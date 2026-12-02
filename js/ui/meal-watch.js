// Ascolta le proposte di pranzo e cena solo quando le regole le lasciano leggere (canReadMeal), così non ci sono letture negate.
// Le proposte si aprono con lo sblocco del turno A del giorno (2 voti) o con "rivela tutto": a ogni aggiornamento dello stato si riprova. Usato da Pasti, editor (pranzo vincitore) e rivelazione.
import { now } from '../clock.js';
import { canReadMeal, mealOpenShift, tallyMeal, isRevealed } from '../logic.js';

export const mealIsOpen = (ctx, id) => isRevealed({ unlock: ctx.state.trip.unlock, votes: ctx.state.trip.votes, shift: mealOpenShift(id) });

// meal { options, votes } -> la proposta in testa (a parità la prima), oppure null
export function mealWinner(meal) {
  if (!meal?.options) return null;
  const { winner } = tallyMeal(meal.votes, meal.options.length);
  if (winner == null) return null;
  // final: hanno votato tutti e 4, altrimenti è solo il più votato finora
  return { ...meal.options[winner], final: tallyMeal(meal.votes, meal.options.length).total === 4 };
}

export function mealWatcher(ctx, ids, onChange) {
  const subs = new Map();
  const data = {}; // id -> { meal } | { secret } | { error }, assente finché non risponde
  let timer;
  let dead = false;
  const readable = (id) => {
    const st = ctx.state;
    return !!st?.slot && canReadMeal({ viewer: ctx.seat, id, slots: { [ctx.seat]: st.slot }, votes: st.trip.votes || {}, unlock: st.trip.unlock, now: now(), shifts: st.trip.shifts });
  };
  function sync() {
    if (dead) return;
    clearTimeout(timer);
    for (const id of ids) {
      if (readable(id)) {
        if (!subs.has(id)) {
          subs.set(id, null); // il segnaposto evita di riabbonarsi se la risposta arriva subito (demo)
          const un = ctx.store.watchMeal(ctx.code, id, (r) => {
            if (dead) return;
            data[id] = r;
            onChange();
            // Lettura negata ma attesa aperta (orologio del telefono avanti rispetto al server): riprova tra poco
            if (r?.secret) { subs.get(id)?.(); subs.delete(id); setTimeout(() => { if (!dead) { sync(); onChange(); } }, 45000); }
          }, ctx.seat);
          if (subs.has(id)) subs.set(id, un); else un();
        }
      } else {
        subs.get(id)?.(); subs.delete(id); delete data[id];
      }
    }
  }
  function destroy() { dead = true; clearTimeout(timer); subs.forEach((u) => u?.()); subs.clear(); }
  return { ids, data, sync, destroy, readable };
}
