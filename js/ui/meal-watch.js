// Ascolta le proposte di pranzo e cena solo quando le regole le lasciano leggere (canReadMeal), così non ci sono letture negate.
// Un timer sull'ora di apertura riprova da solo. Usato da Pasti, editor (pranzo vincitore) e rivelazione.
import { now } from '../clock.js';
import { canReadMeal, mealOpenShift, tallyMeal } from '../logic.js';

export const mealOpensAt = (ctx, id) => new Date(ctx.state.trip.shifts[mealOpenShift(id)].start);
export const mealIsOpen = (ctx, id) => Object.keys(ctx.state.trip.votes || {}).length === 4 || now() >= mealOpensAt(ctx, id);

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
    return !!st?.slot && canReadMeal({ viewer: ctx.seat, id, slots: { [ctx.seat]: st.slot }, votes: st.trip.votes || {}, now: now(), shifts: st.trip.shifts });
  };
  function sync() {
    if (dead) return;
    clearTimeout(timer);
    let next = Infinity;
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
        if (ctx.state?.slot) next = Math.min(next, mealOpensAt(ctx, id) - now());
      }
    }
    if (next > 0 && next < 2 ** 31 - 1) timer = setTimeout(() => { sync(); onChange(); }, next + 250);
  }
  function destroy() { dead = true; clearTimeout(timer); subs.forEach((u) => u?.()); subs.clear(); }
  return { ids, data, sync, destroy, readable };
}
