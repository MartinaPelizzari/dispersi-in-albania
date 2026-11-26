// Configurazione dell'app. Sostituisci i segnaposto "INSERISCI_..." con i valori del tuo progetto Firebase.
// Finché apiKey inizia con "INSERISCI" l'app gira in modalità demo (localStorage e AI simulata).
export const firebaseConfig = {
  apiKey: 'INSERISCI_API_KEY',
  authDomain: 'INSERISCI_PROGETTO.firebaseapp.com',
  projectId: 'INSERISCI_PROJECT_ID',
  storageBucket: 'INSERISCI_PROGETTO.firebasestorage.app',
  messagingSenderId: 'INSERISCI_SENDER_ID',
  appId: 'INSERISCI_APP_ID',
};

export const DEMO = String(firebaseConfig.apiKey).startsWith('INSERISCI');

export const CONFIG = {
  tripDates: { sat: '2026-12-05', sun: '2026-12-06' },
  // Orari dei turni (fuso +01:00, Albania in inverno)
  shifts: {
    satA: { start: '2026-12-05T09:00:00+01:00', end: '2026-12-05T15:00:00+01:00' },
    satB: { start: '2026-12-05T15:00:00+01:00', end: '2026-12-05T23:30:00+01:00' },
    sunA: { start: '2026-12-06T09:00:00+01:00', end: '2026-12-06T15:00:00+01:00' },
    sunB: { start: '2026-12-06T15:00:00+01:00', end: '2026-12-06T23:30:00+01:00' },
  },
  center: { lat: 41.3275, lng: 19.8187 }, // Tirana
  radiusKm: 100,      // raggio massimo delle fette
  urbanKm: 3,         // fascia urbana neutra
  tolDeg: 5,          // tolleranza angolare al confine
  tolKm: 1.5,         // tolleranza in km al confine
  handoffMaxMin: 75,  // minuti massimi di guida dalla fine del turno A alla "porta" del turno B
  stopMin: 45,        // sosta stimata nell'ultima tappa (per calcolare la fine del turno)
  gateKm: 15,         // distanza della "porta" dal centro, sulla bisettrice della fetta B
  aiModel: 'gemini-3.5-flash-lite',
  aiMsgLimit: 80,     // messaggi AI per persona
  aiBackend: null,    // null = automatico ('firebase' se non demo, altrimenti 'mock'); in futuro 'proxy'
  recaptchaSiteKey: '', // vuota = niente App Check
  pinLength: 6,
};
