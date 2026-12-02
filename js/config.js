// Configurazione dell'app. Sostituisci i segnaposto "INSERISCI_..." con i valori del tuo progetto Firebase.
// Finché apiKey inizia con "INSERISCI", oppure con ?demo=1 nell'indirizzo, l'app gira in modalità demo (localStorage e AI simulata).
export const firebaseConfig = {
  apiKey: 'AIzaSyA48ycsWe876ql9SmGQJI4ymuaiyGsZDjU',
  authDomain: 'dispersi-in-albania.firebaseapp.com',
  projectId: 'dispersi-in-albania',
  storageBucket: 'dispersi-in-albania.firebasestorage.app',
  messagingSenderId: '735975664981',
  appId: '1:735975664981:web:9517fd7e8f12cbef5853dc',
};

// Con ?demo=1 nell'indirizzo l'app resta in modalità demo anche con il progetto vero configurato
const demoParam = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');
export const DEMO = demoParam || String(firebaseConfig.apiKey).startsWith('INSERISCI');
// Modalità prova (solo demo, con ?prova=1): il selettore "sei: posto N" simula gli altri amici da un solo dispositivo
export const PROVA = DEMO && new URLSearchParams(globalThis.location?.search || '').get('prova') === '1';

export const CONFIG = {
  tripId: 'dispersi-2026',            // un solo viaggio, con id fisso (creato dal primo che entra)
  people: ['Eli', 'Marti', 'Cami', 'Nic'], // le 4 persone fisse, posti s1..s4 in quest'ordine (le regole Firestore li ripetono)
  tripDates: { sat: '2026-12-05', sun: '2026-12-06' },
  // Orari dei turni (fuso +01:00, Albania in inverno)
  shifts: {
    satA: { start: '2026-12-05T09:00:00+01:00', end: '2026-12-05T13:00:00+01:00' },
    satB: { start: '2026-12-05T15:00:00+01:00', end: '2026-12-05T19:00:00+01:00' },
    sunA: { start: '2026-12-06T09:00:00+01:00', end: '2026-12-06T13:00:00+01:00' },
    sunB: { start: '2026-12-06T15:00:00+01:00', end: '2026-12-06T19:00:00+01:00' },
  },
  center: { lat: 41.3275, lng: 19.8187 }, // Tirana: centro delle fette e del raggio
  // Casa: partenza del turno A (09:00, in macchina) e rientro dopo il turno B. Il repository è pubblico: qui le coordinate sono arrotondate a 3 decimali;
  // quelle precise stanno nel documento del viaggio (campo `home`, scritto dall'amministratore) e l'app le usa al posto di queste (vedi app.js).
  home: { lat: 41.332, lng: 19.828, label: 'Casa' },
  tiranaDay: '2026-12-07', // lunedì 7 dicembre: giornata a Tirana insieme ('YYYY-MM-DD'); null = "Giornata a Tirana" senza data
  tiranaRadiusKm: 8,  // i posti della giornata a Tirana stanno entro questo raggio dal centro
  radiusKm: 80,       // raggio massimo delle fette
  urbanKm: 3,         // fascia urbana neutra
  tolDeg: 5,          // tolleranza angolare al confine
  tolKm: 1.5,         // tolleranza in km al confine
  handoffMaxMin: 60,  // minuti massimi di guida da casa alla fine del turno A (13:00)
  stopMin: 45,        // sosta stimata nell'ultima tappa (per calcolare la fine del turno)
  budgetMaxEur: null, // tetto di spesa delle tappe, in euro a persona, sulla somma dei 4 piani (null = nessun tetto)
  mealMaxMin: 30,     // minuti massimi di guida stimata dall'ultima tappa al posto proposto per pranzo o cena
  aiModel: 'gemini-3.5-flash-lite',
  aiMsgLimit: 80,     // messaggi AI per persona
  aiBackend: null,    // null = automatico ('firebase' se non demo, altrimenti 'mock'); in futuro 'proxy'
  recaptchaSiteKey: '', // vuota = niente App Check
  pinLength: 6,
};
