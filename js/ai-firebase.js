// Backend AI con Firebase AI Logic (Gemini Developer API). Nessuna chiave nel codice.
import { CONFIG } from './config.js';
import { getFirebaseApp } from './firebase-app.js';
import { systemPrompt, planPrompt, mealPrompt } from './prompts.js';

let ai;
async function model(ctx, generationConfig) {
  const { getAI, getGenerativeModel, GoogleAIBackend } = await import('firebase/ai');
  const app = await getFirebaseApp();
  ai ||= getAI(app, { backend: new GoogleAIBackend() });
  return getGenerativeModel(ai, { model: CONFIG.aiModel, systemInstruction: systemPrompt(ctx), generationConfig });
}

// Ruoli che si alternano: i messaggi consecutivi dello stesso ruolo si fondono
function alternate(history) {
  const out = [];
  for (const x of history) {
    const role = x.role === 'ai' ? 'model' : 'user';
    if (out.at(-1)?.role === role) out.at(-1).text += `\n${x.text}`;
    else out.push({ role, text: x.text });
  }
  return out;
}

export async function chat(history, ctx) {
  const m = await model(ctx);
  const turns = alternate(history);
  const last = turns.pop(); // l'ultimo è il messaggio da inviare (ruolo user)
  while (turns.length && turns[0].role !== 'user') turns.shift(); // Gemini vuole la cronologia che parte da "user"
  const session = m.startChat({ history: turns.slice(-20).map((x) => ({ role: x.role, parts: [{ text: x.text }] })) });
  const res = await session.sendMessage(last.text);
  return res.response.text();
}

export async function generatePlan(ctx) {
  const { Schema } = await import('firebase/ai');
  const responseSchema = Schema.object({
    properties: {
      summary: Schema.string(),
      stops: Schema.array({
        items: Schema.object({
          properties: {
            name: Schema.string(),
            lat: Schema.number(),
            lng: Schema.number(),
            dur: Schema.number(),
            cost: Schema.number(),
            tag: Schema.string(),
            note: Schema.string(),
          },
        }),
      }),
    },
  });
  const m = await model(ctx, { responseMimeType: 'application/json', responseSchema });
  const res = await m.generateContent(planPrompt(ctx));
  const out = JSON.parse(res.response.text());
  return { summary: out.summary || '', stops: Array.isArray(out.stops) ? out.stops : [] };
}

export async function generateMeals(ctx, kind) {
  const { Schema } = await import('firebase/ai');
  const responseSchema = Schema.object({
    properties: {
      options: Schema.array({
        items: Schema.object({ properties: { name: Schema.string(), lat: Schema.number(), lng: Schema.number(), note: Schema.string() } }),
      }),
    },
  });
  const m = await model(ctx, { responseMimeType: 'application/json', responseSchema });
  const res = await m.generateContent(mealPrompt(ctx, kind));
  const out = JSON.parse(res.response.text());
  return { options: Array.isArray(out.options) ? out.options : [] };
}
