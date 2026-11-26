// Chat con l'assistente AI e generazione del piano.
import { CONFIG } from '../config.js';
import { chat, generatePlan, explainAiError } from '../ai.js';
import { classify } from '../zone.js';
import { h, clear, levelBadge } from './dom.js';
import { PROPOSAL_KEY } from './editor.js';

export function mount(root, ctx) {
  const key = `dispersi:chat:${ctx.code}:${ctx.seat}`;
  let history = [];
  try { history = JSON.parse(localStorage.getItem(key)) || []; } catch { history = []; }
  const save = () => { try { localStorage.setItem(key, JSON.stringify(history.slice(-60))); } catch { /* niente */ } };

  const log = h('div', { class: 'log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversazione con l\'assistente' });
  const counter = h('p', { class: 'note counter' });
  const proposalBox = h('div', { class: 'stack' });
  const input = h('textarea', { id: 'msg', rows: 2, placeholder: 'Chiedi qualcosa sulla tua fetta...' });
  const sendBtn = h('button', { class: 'btn', type: 'submit' }, 'Invia');
  const planBtn = h('button', { class: 'btn ghost', type: 'button', onclick: makePlan }, 'Genera il mio piano');
  let used = 0;
  let busy = false;
  let dead = false;

  const bubble = (m) => h('div', { class: `bubble ${m.role}` }, h('span', { class: 'sr' }, m.role === 'user' ? 'Tu: ' : 'Assistente: '), m.text);
  function paintLog() {
    clear(log);
    if (!history.length) log.append(h('p', { class: 'note' }, 'Fai una domanda sulla tua fetta, oppure scegli un suggerimento qui sotto.'));
    history.forEach((m) => log.append(bubble(m)));
    log.scrollTop = log.scrollHeight;
  }
  function paintCounter() {
    counter.textContent = `Messaggi usati: ${used} su ${CONFIG.aiMsgLimit}`;
    const over = used >= CONFIG.aiMsgLimit;
    sendBtn.disabled = busy || over; planBtn.disabled = busy || over;
  }

  const setBusy = (b) => { busy = b; paintCounter(); };
  function say(role, text) { history.push({ role, text }); save(); paintLog(); }

  async function spend() {
    try {
      used = await ctx.store.bumpUsage(ctx.code, ctx.seat, CONFIG.aiMsgLimit);
    } catch (e) {
      if (e?.code === 'permission-denied') { const l = new Error('Messaggi finiti.'); l.limit = true; throw l; } // le regole rifiutano oltre il limite
      throw e;
    }
    paintCounter();
  }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    setBusy(true);
    let pushed = false;
    try {
      await spend();
      say('user', text);
      pushed = true;
      const reply = await chat(history, await ctx.aiContext());
      if (!dead) say('ai', reply);
    } catch (e) {
      if (pushed && history.at(-1)?.role === 'user') { history.pop(); save(); if (!dead) { paintLog(); input.value ||= text; } } // il messaggio senza risposta non resta in cronologia
      if (!dead) { log.append(h('div', { class: 'bubble err', role: 'alert' }, explainAiError(e))); log.scrollTop = log.scrollHeight; }
    }
    if (!dead) setBusy(false);
  }

  async function makePlan() {
    if (busy) return;
    setBusy(true);
    clear(proposalBox);
    proposalBox.append(h('p', { class: 'note' }, 'L\'AI sta preparando il piano...'));
    try {
      await spend();
      const plan = await generatePlan(await ctx.aiContext());
      if (dead) return;
      const stops = plan.stops.filter((s) => s && s.name && Number.isFinite(s.lat) && Number.isFinite(s.lng));
      const checked = stops.map((s) => ({ s, c: classify(s, ctx.state.draw[ctx.seat].zone) }));
      clear(proposalBox);
      if (!checked.length) { proposalBox.append(h('p', { class: 'msg' }, 'L\'AI non ha proposto tappe valide. Riprova o chiedile consigli a voce.')); }
      else proposalBox.append(h('section', { class: 'card stack' },
        h('h2', null, 'Proposta di piano'),
        plan.summary ? h('p', null, plan.summary) : null,
        h('ol', { class: 'stops' }, checked.map(({ s, c }) => h('li', { class: 'stop' },
          h('div', { class: 'stack tight' }, h('div', { class: 'row between' }, h('strong', null, `${s.time || ''} ${s.name}`), levelBadge(c)), s.note ? h('small', null, s.note) : null)))),
        checked.some((x) => !x.c.ok) ? h('p', { class: 'note' }, 'Le tappe fuori fetta non verranno inserite.') : null,
        h('button', { class: 'btn', type: 'button', onclick: () => {
          try { sessionStorage.setItem(PROPOSAL_KEY, JSON.stringify(stops)); } catch { /* niente */ }
          ctx.go('/tappe');
        } }, 'Inserisci nell\'editor')));
    } catch (e) {
      clear(proposalBox);
      proposalBox.append(h('p', { class: 'msg', role: 'alert' }, explainAiError(e)));
    }
    if (!dead) setBusy(false);
  }

  const chips = ['Cosa posso fare nella mia fetta?', 'Dove si mangia bene?', 'Quanto ci mette in auto?'].map((t) =>
    h('button', { class: 'chip', type: 'button', onclick: () => send(t) }, t));

  root.append(h('div', { class: 'stack' },
    h('section', { class: 'card' }, h('h1', null, 'Assistente AI'), h('p', { class: 'note' }, 'Conosce la tua fetta, il tuo turno e i vincoli. Non vede i piani degli altri.'), counter),
    log,
    h('div', { class: 'chips' }, chips),
    h('form', { class: 'card stack', onsubmit: (e) => { e.preventDefault(); const t = input.value; input.value = ''; send(t); } },
      h('div', { class: 'field' }, h('label', { for: 'msg' }, 'Il tuo messaggio'), input),
      h('div', { class: 'row' }, sendBtn, planBtn)),
    proposalBox));

  paintLog();
  paintCounter();
  ctx.store.getUsage(ctx.code, ctx.seat).then((n) => { used = n; paintCounter(); }).catch(() => {});
  let draft = null;
  try { draft = sessionStorage.getItem('dispersi:chatdraft'); sessionStorage.removeItem('dispersi:chatdraft'); } catch { /* niente */ }
  if (draft) input.value = draft;

  return { update() {}, destroy() { dead = true; } };
}
