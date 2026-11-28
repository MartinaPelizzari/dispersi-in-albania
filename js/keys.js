// Chiavi del browser (localStorage / sessionStorage), separate per modalità: la demo e l'app vera stanno sulla stessa
// origine e non devono mai toccarsi. In modalità reale i nomi restano `dispersi:...` (chi ha già dati non perde nulla).
import { DEMO } from './config.js';

export const REAL_PREFIX = 'dispersi:';
export const DEMO_PREFIX = 'dispersi-demo:';
export const DEMO_VERSION_KEY = `${DEMO_PREFIX}version`;

export const prefixOf = (demo) => (demo ? DEMO_PREFIX : REAL_PREFIX);
export const localKey = (name) => prefixOf(DEMO) + name;

// Quali chiavi cancellare per azzerare la demo: solo `dispersi-demo:`, mai la modalità reale (e mai la chiave versione).
export const demoKeysToClear = (keys) => [...keys].filter((k) => k.startsWith(DEMO_PREFIX) && k !== DEMO_VERSION_KEY);
