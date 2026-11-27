// Livello di astrazione dell'AI. Backend: 'firebase' (Firebase AI Logic) | 'mock' (demo).
// Per passare a un proxy (es. Cloudflare Worker): crea js/ai-proxy.js con le stesse funzioni chat, generatePlan e generateMeals,
// imposta CONFIG.aiBackend = 'proxy' e aggiungi il caso qui sotto.
import { CONFIG, DEMO } from './config.js';

async function backend() {
  const name = CONFIG.aiBackend || (DEMO ? 'mock' : 'firebase');
  if (name === 'mock') return import('./ai-mock.js');
  if (name === 'firebase') return import('./ai-firebase.js');
  // if (name === 'proxy') return import('./ai-proxy.js');
  throw new Error(`Backend AI sconosciuto: ${name}`);
}

// history: [{ role: 'user' | 'ai', text }], l'ultimo è il messaggio da inviare. -> testo della risposta
export async function chat(history, ctx) {
  return (await backend()).chat(history, ctx);
}

// -> { summary, stops: [{ name, lat, lng, time, note }] }
export async function generatePlan(ctx) {
  return (await backend()).generatePlan(ctx);
}

// kind: 'pranzo' | 'cena' -> { options: [{ name, lat, lng, note }] }
export async function generateMeals(ctx, kind) {
  return (await backend()).generateMeals(ctx, kind);
}

export function explainAiError(e) {
  const msg = String(e?.message || e);
  const code = String(e?.code || '');
  if (e?.limit) return `Hai finito i ${CONFIG.aiMsgLimit} messaggi AI a disposizione.`;
  if (/app-?check|appcheck/i.test(code + msg)) return 'L\'AI ha rifiutato la richiesta: App Check non è configurato bene per questo sito (vedi README).';
  if (/404|not found|is not found|no longer available/i.test(msg)) return `Il modello AI "${CONFIG.aiModel}" non esiste o non è più disponibile: cambia aiModel in js/config.js.`;
  if (/429|quota|RESOURCE_EXHAUSTED|rate/i.test(msg)) return 'L\'AI ha finito la quota gratuita per ora. Riprova tra un po\'.';
  if (/403|permission|API key|not enabled|PERMISSION_DENIED|API_NOT_ENABLED/i.test(msg)) return 'L\'AI non è ancora attiva per questo progetto: serve abilitare Firebase AI Logic con la Gemini Developer API (vedi README).';
  if (/fetch|network|Failed to fetch/i.test(msg)) return 'Non riesco a raggiungere l\'AI: controlla la connessione.';
  return `Qualcosa è andato storto con l'AI: ${msg}`;
}
