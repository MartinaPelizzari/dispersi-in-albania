// Chat con l'assistente AI e generazione del piano.
import { CONFIG } from '../config.js';
import { chat, generatePlan, explainAiError } from '../ai.js';
import { classify, ZONES } from '../zone.js';
import { TAG_LABELS, stopCost } from '../logic.js';
import { h, clear, levelBadge, icon } from './dom.js';
import { PROPOSAL_KEY, ALT_PROPOSAL_KEY } from './editor.js';
import { localKey } from '../keys.js';

export function mount(root, ctx) {
  const key = localKey(`chat:${ctx.code}:${ctx.seat}`); // copia locale: cache e riserva offline della chat su Firestore
  const zone = ctx.state.mine.zone;
  const zname = ZONES[zone].name;
  let history = [];
  try { history = JSON.parse(localStorage.getItem(key)) || []; } catch { history = []; }
  // Chat su Firestore (privata, stesso formato con role 'model'); il locale resta cache e riserva offline.
  const toRemote = (list) => list.slice(-60).map((m) => ({ role: m.role === 'user' ? 'user' : 'model', text: String(m.text).slice(0, 4000) }));
  const fromRemote = (list) => list.map((m) => ({ role: m.role === 'user' ? 'user' : 'ai', text: m.text }));
  let syncTimer;
  let synced = false; // vero dopo il primo caricamento: prima non si scrive su Firestore, per non sovrascrivere la chat già salvata
  const push = () => { clearTimeout(syncTimer); syncTimer = setTimeout(() => { syncTimer = 0; if (synced) ctx.store.saveChat(ctx.code, ctx.seat, toRemote(history)).catch(() => {}); }, 800); };
  const save = () => { try { localStorage.setItem(key, JSON.stringify(history.slice(-60))); } catch { /* niente */ } push(); };

  const log = h('div', { class: 'log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversazione con l\'assistente' });
  const meter = h('div', { class: 'ai-meter', role: 'status', 'data-level': 'ok' });
  const outNote = h('p', { class: 'alert alert--info', hidden: true }, 'Hai finito i messaggi AI per questo viaggio.');
  const proposalBox = h('div', { class: 'stack' });
  const input = h('textarea', { id: 'msg', rows: 1, placeholder: 'Chiedi qualcosa sulla tua fetta...' });
  const sendBtn = h('button', { class: 'btn btn--primary btn--icon', type: 'submit', 'aria-label': 'Invia' }, icon('ArrowUp'));
  const planBtn = h('button', { class: 'btn btn--secondary btn--block', type: 'button', onclick: () => makePlan() });
  let used = 0;
  let busy = false;
  let typing = false;
  let planning = false;
  let dead = false;

  const bubble = (m) => h('div', { class: `bubble ${m.role}` }, h('span', { class: 'sr' }, m.role === 'user' ? 'Tu: ' : 'Assistente: '), m.text);
  function paintLog() {
    clear(log);
    if (!history.length && !typing) {
      log.append(h('div', { class: 'empty', 'data-zone': zone },
        h('span', { class: 'empty-icon' }, icon('Sparkles')),
        h('h3', null, `Chiedi qualcosa sulla fetta ${zname}`),
        h('p', null, 'Fai una domanda sulla tua fetta, oppure scegli un suggerimento qui sotto.')));
    }
    history.forEach((m) => log.append(bubble(m)));
    if (typing) log.append(h('div', { class: 'bubble ai typing', 'aria-label': 'L\'assistente sta scrivendo' }, h('span'), h('span'), h('span')));
    log.scrollTop = log.scrollHeight;
    if (history.length) log.lastElementChild?.scrollIntoView({ block: 'end' });
  }
  function paintCounter() {
    const p = Math.min(1, used / CONFIG.aiMsgLimit);
    const over = used >= CONFIG.aiMsgLimit;
    meter.dataset.level = over ? 'out' : p >= 0.75 ? 'low' : 'ok';
    clear(meter);
    meter.append(
      h('span', { class: 'ai-meter-label' }, 'Messaggi AI'),
      h('span', { class: 'ai-meter-count' }, h('b', null, used), ` su ${CONFIG.aiMsgLimit}`),
      h('span', { class: 'ai-meter-bar', 'aria-hidden': 'true' }, h('span', { style: `--p:${p}` })));
    outNote.hidden = !over;
    input.disabled = over;
    sendBtn.disabled = busy || over; planBtn.disabled = busy || over;
    clear(planBtn);
    planBtn.classList.toggle('is-loading', planning);
    planBtn.append(planning ? icon('LoaderCircle') : icon('WandSparkles'), planning ? 'Preparo il piano...' : 'Genera il mio piano');
    if (planning) planBtn.querySelector('svg')?.classList.add('spin');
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
      typing = true; paintLog();
      const reply = await chat(history, await ctx.aiContext());
      typing = false;
      if (!dead) say('ai', reply);
    } catch (e) {
      typing = false;
      if (pushed && history.at(-1)?.role === 'user') { history.pop(); save(); if (!dead) { paintLog(); input.value ||= text; } } // il messaggio senza risposta non resta in cronologia
      if (!dead) { paintLog(); log.append(h('div', { class: 'bubble err', role: 'alert' }, explainAiError(e))); log.scrollTop = log.scrollHeight; }
    }
    if (!dead) setBusy(false);
  }

  const stopRow = (s, c, n) => h('li', { class: 'tl-item' },
    h('span', { class: 'tl-time' }, s.dur ? `${s.dur}'` : ''),
    h('span', { class: 'tl-rail' }, h('span', { class: 'tl-dot' }, n + 1)),
    h('div', { class: 'tl-body' }, h('div', { class: 'tl-title' }, h('strong', null, s.name), levelBadge(c)), s.tag || stopCost(s) ? h('p', { class: 'tl-clock' }, [s.tag ? TAG_LABELS[s.tag] || '' : '', stopCost(s) ? `${s.tag ? ' · ' : ''}circa ${stopCost(s)} € a persona` : ''].join('')) : null, s.note ? h('p', { class: 'tl-note' }, s.note) : null));

  // variant: undefined (piano principale), 'rain' (piano B per la pioggia) o 'short' (alternativa più corta)
  async function makePlan(variant) {
    if (busy) return;
    planning = true;
    setBusy(true);
    clear(proposalBox);
    try {
      await spend();
      const plan = await generatePlan({ ...(await ctx.aiContext()), variant });
      if (dead) return;
      const stops = plan.stops.filter((s) => s && s.name && Number.isFinite(s.lat) && Number.isFinite(s.lng));
      const checked = stops.map((s) => ({ s, c: classify(s, zone) }));
      clear(proposalBox);
      if (!checked.length) { proposalBox.append(h('p', { class: 'alert', role: 'alert' }, 'L\'AI non ha proposto tappe valide. Riprova o chiedile consigli a voce.')); }
      else proposalBox.append(h('section', { class: 'card stack proposal', 'data-zone': zone },
        h('h2', null, variant === 'rain' ? 'Proposta di piano B per la pioggia' : variant === 'short' ? 'Proposta di alternativa più corta' : 'Proposta di piano'),
        plan.summary ? h('p', null, plan.summary) : null,
        h('ol', { class: 'timeline' }, checked.map(({ s, c }, n) => stopRow(s, c, n))),
        checked.some((x) => !x.c.ok) ? h('p', { class: 'hint' }, 'Le tappe fuori fetta non verranno inserite.') : null,
        h('div', { class: 'stack tight' },
          h('button', { class: variant ? 'btn btn--primary btn--block' : 'btn btn--secondary btn--block', type: 'button', onclick: () => {
            try { sessionStorage.setItem(ALT_PROPOSAL_KEY, JSON.stringify({ title: variant === 'rain' ? 'Se piove' : variant === 'short' ? 'Più corta' : 'Alternativa AI', stops })); } catch { /* niente */ }
            ctx.go('/tappe');
          } }, icon('Repeat', { size: 16 }), 'Salva come alternativa'),
          h('button', { class: variant ? 'btn btn--secondary btn--block' : 'btn btn--primary btn--block', type: 'button', onclick: () => {
            try { sessionStorage.setItem(PROPOSAL_KEY, JSON.stringify(stops)); } catch { /* niente */ }
            ctx.go('/tappe');
          } }, 'Usa nel piano principale'))));
    } catch (e) {
      clear(proposalBox);
      proposalBox.append(h('p', { class: 'alert', role: 'alert' }, explainAiError(e)));
    }
    planning = false;
    if (!dead) setBusy(false);
  }

  const chips = [
    ...['Cosa posso fare nella mia fetta?', 'Dove si mangia bene?', 'Quanto ci mette in auto?'].map((t) => h('button', { class: 'chip', type: 'button', onclick: () => send(t) }, t)),
    h('button', { class: 'chip', type: 'button', onclick: () => makePlan('rain') }, icon('Repeat'), 'Piano B se piove'),
    h('button', { class: 'chip', type: 'button', onclick: () => makePlan('short') }, icon('Repeat'), 'Alternativa più corta'),
  ];

  const form = h('form', { class: 'composer', onsubmit: (e) => { e.preventDefault(); const t = input.value; input.value = ''; send(t); } },
    h('label', { class: 'sr', for: 'msg' }, 'Il tuo messaggio'), input, sendBtn);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });

  root.append(h('div', { class: 'chat', 'data-zone': zone },
    h('div', { class: 'chat-head' },
      h('div', { class: 'stack tight' }, h('h1', null, 'Assistente AI'), h('p', { class: 'secret-note' }, 'Conosce solo la tua fetta e il tuo piano')),
      meter,
      h('button', { class: 'btn btn--ghost btn--icon chat-close', type: 'button', 'aria-label': 'Chiudi la chat', onclick: () => ctx.closeChat() }, icon('X'))),
    planBtn,
    log, proposalBox, outNote,
    h('div', { class: 'chat-dock' }, h('div', { class: 'chips chips--scroll' }, chips), form)));

  paintLog();
  paintCounter();
  // Apertura: la chat vera sta su Firestore. Se è vuota e c'è una chat locale vecchia, la migra una volta sola.
  ctx.store.loadChat(ctx.code, ctx.seat).then((remote) => {
    if (dead) return;
    synced = true;
    if (remote.length) {
      const mine = JSON.stringify(toRemote(history));
      const ahead = history.length > remote.length && mine.startsWith(JSON.stringify(remote).slice(0, -1)); // locale più avanti (offline): vince
      if (ahead) push();
      else if (!busy && mine !== JSON.stringify(remote)) { history = fromRemote(remote); try { localStorage.setItem(key, JSON.stringify(history)); } catch { /* niente */ } paintLog(); }
    } else if (history.length) { clearTimeout(syncTimer); ctx.store.saveChat(ctx.code, ctx.seat, toRemote(history)).catch(() => {}); }
  }).catch(() => {}); // offline: si resta con la copia locale
  ctx.store.getUsage(ctx.code, ctx.seat).then((n) => { used = n; paintCounter(); }).catch(() => {});
  let draft = null;
  try { draft = sessionStorage.getItem(localKey('chatdraft')); sessionStorage.removeItem(localKey('chatdraft')); } catch { /* niente */ }
  if (draft) input.value = draft;

  return { update() {}, destroy() {
    dead = true;
    if (syncTimer) { clearTimeout(syncTimer); if (synced) ctx.store.saveChat(ctx.code, ctx.seat, toRemote(history)).catch(() => {}); } // salva lo scambio ancora in attesa
  } };
}
