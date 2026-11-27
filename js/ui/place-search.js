// Ricerca di un luogo (Nominatim, con cache e 1 richiesta al secondo: vedi geo.js), condivisa da editor e Pasti.
// Restituisce un form con campo, pulsante e risultati. onPick(riga, boxRisultati, campo) decide cosa fare con la scelta.
import * as geo from '../geo.js';
import { h, clear, icon } from './dom.js';

export function resultRow(name, sub, onclick) {
  return h('li', null, h('button', { class: 'result', type: 'button', onclick }, icon('MapPin'), h('span', null, h('strong', null, name), h('small', null, sub)), icon('Plus')));
}

export function placeSearch({ id, label = 'Cerca un luogo', placeholder = 'es. Berat, castello di Krujë...', title, cls = 'stack', onPick }) {
  const q = h('input', { id, type: 'search', placeholder, autocomplete: 'off' });
  const results = h('div', { class: 'stack', 'aria-live': 'polite' });
  async function run(e) {
    e.preventDefault();
    const text = q.value.trim();
    if (!text) return;
    clear(results);
    results.append(h('p', { class: 'note' }, 'Cerco...'));
    try {
      const rows = await geo.search(text);
      clear(results);
      if (!rows.length) { results.append(h('p', { class: 'alert alert--info' }, 'Non trovo nulla: prova un altro nome o scrivilo in modo diverso.')); return; }
      results.append(h('ul', { class: 'results' }, rows.map((r) => resultRow(r.name, r.display, () => onPick(r, results, q)))));
    } catch {
      clear(results);
      results.append(h('p', { class: 'alert', role: 'alert' }, 'La ricerca non risponde (servizio gratuito, a volte è lento). Riprova tra poco.'));
    }
  }
  return h('form', { class: cls, onsubmit: run },
    title ? h('h2', null, title) : null,
    h('div', { class: 'field' }, h('label', { class: 'sr', for: id }, label),
      h('div', { class: 'search-row' }, h('div', { class: 'search' }, icon('Search'), q), h('button', { class: 'btn btn--primary', type: 'submit' }, 'Cerca'))),
    results);
}
