// Pulsanti di navigazione: Mapy.com come scelta principale (in Albania funziona meglio), Google Maps come link secondario.
// mapy e google sono gli elenchi di parti restituiti da mapyLink / mapsLink; names(l) = nomi delle tappe coperte da una parte.
import { h, icon } from './dom.js';

export function navLinks({ mapy, google = [], names = null, title = '', big = false }) {
  if (!mapy.length) return null;
  const label = (l) => `Apri in Mapy.com${l.parts > 1 ? `, parte ${l.part}` : ''}`;
  const parts = mapy.map((l) => h('div', { class: 'maps-part' },
    h('a', {
      class: big ? 'btn btn--primary btn--lg btn--block' : 'btn btn--primary btn--sm', href: l.url, target: '_blank', rel: 'noopener',
      'aria-label': title ? `${label(l)}: ${title}` : null,
    }, icon('Navigation', { size: big ? 20 : 16 }), label(l)),
    names ? h('span', { class: 'hint' }, `${l.parts > 1 ? `Parte ${l.part}: ` : ''}${names(l).join(' → ')}`) : null));
  const alt = google.length ? h('p', { class: 'hint maps-alt' }, 'Oppure in ',
    ...google.flatMap((l, i) => [i ? ', ' : null, h('a', { href: l.url, target: '_blank', rel: 'noopener', 'aria-label': `Apri in Google Maps${title ? `: ${title}` : ''}${l.parts > 1 ? `, parte ${l.part}` : ''}` },
      l.parts > 1 ? `Google Maps (parte ${l.part})` : 'Google Maps')]).filter(Boolean)) : null;
  return h('div', { class: 'maps-box stack tight' }, ...parts, alt);
}
