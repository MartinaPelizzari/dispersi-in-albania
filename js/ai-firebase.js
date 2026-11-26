// Backend AI con Firebase AI Logic (Gemini Developer API). Nessuna chiave nel codice.
import { CONFIG } from './config.js';
import { getFirebaseApp } from './firebase-app.js';
import { systemPrompt, planPrompt } from './prompts.js';

let ai;
async function model(ctx, generationConfig) {
  const { getAI, getGenerativeModel, GoogleAIBackend } = await import('firebase/ai');
  const app = await getFirebaseApp();
  ai ||= getAI(app, { backend: new GoogleAIBackend() });
  return getGenerativeModel(ai, { model: CONFIG.aiModel, systemInstruction: systemPrompt(ctx), generationConfig });
}

export async function chat(history, ctx) {
  const m = await model(ctx);
  const last = history.at(-1);
  const past = history.slice(0, -1).map((x) => ({ role: x.role === 'ai' ? 'model' : 'user', parts: [{ text: x.text }] }));
  while (past.length && past[0].role !== 'user') past.shift(); // Gemini vuole la cronologia che parte da "user"
  const session = m.startChat({ history: past.slice(-20) });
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
            time: Schema.string(),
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
