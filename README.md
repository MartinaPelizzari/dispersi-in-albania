# Dispersi in Albania

Web app per 4 amici in viaggio a Tirana con un'auto. Sabato e domenica hanno due turni ciascuno (A: 09:00-15:00, B: 15:00-23:30). Un'estrazione assegna a ognuno una fetta attorno a Tirana (Nord, Est, Sud, Ovest) e un turno; ognuno prepara in segreto le sue tappe, l'app controlla che stiano nella fetta e che i turni si incastrino, e i piani si rivelano all'inizio di ogni turno. La specifica completa è in `SPEC.md`.

Nessun build step: HTML, moduli ES e CSS. Firebase e Leaflet arrivano da CDN.

## Provare subito in locale (modalità demo)

Finché `apiKey` in `js/config.js` inizia con "INSERISCI", l'app usa localStorage e un'AI simulata.

```
python3 -m http.server 8080
```

Apri http://localhost:8080. Crea un viaggio e entra: come nell'app vera sei un solo utente e vedi solo la tua fetta, il tuo turno e il tuo piano. Per fare tutti e 4 i giocatori da un solo dispositivo apri `http://localhost:8080/?prova=1`: compare il selettore "sei: posto N" con l'etichetta "Modalità prova: simula gli altri amici" (senza il parametro il selettore non c'è). In demo `?now=` sposta l'orologio per provare le rivelazioni, per esempio `http://localhost:8080/?now=2026-12-05T16:00:00%2B01:00`.

Test della logica: `node --test` (su Node 24 non passare la cartella `tests/`).

## Collegare Firebase (piano Spark, gratuito)

1. Crea un progetto su https://console.firebase.google.com (piano Spark).
2. Aggiungi un'app web (icona `</>`), copia l'oggetto `firebaseConfig` e incollalo in `js/config.js`.
3. Authentication > Metodo di accesso > abilita **Anonimo**.
4. Firestore Database > crea il database, poi nella scheda Regole incolla il contenuto di `firestore.rules` e pubblica.
5. Build > **AI Logic** > Inizia > scegli **Gemini Developer API** e abilita.
6. App Check, due strade:
   - registra il sito con reCAPTCHA v3 per il dominio `<utente>.github.io`, metti la chiave del sito in `recaptchaSiteKey` di `js/config.js` e attiva l'enforcement per AI Logic e Firestore;
   - oppure lascia `recaptchaSiteKey` vuota e non attivare l'enforcement di AI Logic (più semplice, meno protetto).
7. In Google Cloud Console > API e servizi > Credenziali, limita la chiave API del progetto ai referrer `https://<utente>.github.io/*` (e `http://localhost:8080/*` se vuoi continuare a provare in locale).
8. Ricontrolla in `js/config.js` il raggio e il modello AI (`aiModel`: se l'AI risponde "modello non trovato", cambialo).
9. **Date e orari dei turni.** Le regole Firestore fissano gli 8 orari (`validShifts` in `firestore.rules`), così chi crea un viaggio non può anticipare le rivelazioni. Se cambi `shifts` in `js/config.js`, aggiorna anche le regole: `node tools/rules-times.mjs` stampa la funzione `validShifts` coi valori in millisecondi da incollare al posto di quella esistente, poi ripubblica le regole.

## Pubblicare su GitHub Pages

1. Crea un repository su GitHub e fai il push di questa cartella.
2. Settings > Pages > Source: ramo `main`, cartella `/ (root)`.
3. Il file `.nojekyll` è già presente. Il sito sarà su `https://<utente>.github.io/<repository>/`.

## Come si gioca

1. Una persona crea il viaggio con i 4 nomi e passa agli altri il codice.
2. Ognuno entra scegliendo il suo nome e un PIN di 6 cifre (serve per rientrare da un altro telefono).
3. Con i 4 dentro, chiunque preme "Estrai!". L'estrazione è una sola, uguale per tutti, ma ognuno vede soltanto la propria carta: le altre restano "segreto".
4. "La mia missione" mostra fetta, turno, vincoli e mappa. Nell'editor si cercano i luoghi (fuori fetta non entrano) e il turno A, salvando, comunica a chi guida dopo solo un'area approssimata, l'orario e la distanza da Tirana. Il vincolo del turno A è che entro le 15:00 l'auto sia a non più di 60 minuti di guida da Tirana (`handoffMaxMin`), così il turno B può partire in qualunque direzione senza conoscere la fetta altrui.
5. Fetta, turno e piano di ognuno si aprono per tutti all'inizio del suo turno, oppure quando tutti e 4 premono "Rivela tutto". Prima di allora nessuno vede nulla degli altri.

## Note

- **AI.** Firebase AI Logic con la Gemini Developer API, piano gratuito: i contenuti inviati potrebbero essere usati da Google per migliorare i prodotti. Non scrivere dati personali sensibili nella chat. Il modello è `aiModel` in `js/config.js`; il limite per persona è `aiMsgLimit` (le regole Firestore accettano al massimo 80 messaggi: se alzi il valore, aggiorna anche `firestore.rules`).
- **Proxy.** `js/ai.js` è l'unico punto che sceglie il backend. Per passare a un proxy (per esempio un Cloudflare Worker verso OpenRouter o Claude Haiku) crea `js/ai-proxy.js` con le stesse funzioni `chat` e `generatePlan`, imposta `aiBackend: 'proxy'` in config e abilita la riga corrispondente in `ai.js`.
- **Geocodifica e percorsi.** Nominatim (OpenStreetMap) e il server demo OSRM sono servizi pubblici "best effort": limite di 1 richiesta al secondo (rispettato dalla coda con cache) e nessuna garanzia di disponibilità. Se OSRM non risponde, i tempi di guida sono stimati (distanza in linea d'aria x 1,4 a 55 km/h) e l'app lo segnala. Per un uso intenso vanno sostituiti con servizi propri.
- **Privacy.** Le assegnazioni stanno in un documento per posto (`assign/{s}`, `{zone, shift}`); `draw/result` è solo un marcatore `{at, done}`. Le regole Firestore permettono di leggere `assign/{s}` e `plans/{s}` solo al titolare del posto, o a un membro dopo la rivelazione (inizio del turno di quel posto o 4 voti): prima, fetta, turno e piano altrui non arrivano al client. Anche il passaggio di consegne di un giorno lo legge solo chi ha il turno B di quel giorno. Il turno B vede solo una cella di 0,05 gradi (circa 5 km), l'ora arrotondata a 10 minuti, i km arrotondati a 5 e i minuti a 10.
- **App Check in locale.** Con `recaptchaSiteKey` impostata, da `localhost` App Check rifiuta le richieste: imposta `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` nella console del browser prima di caricare la pagina, copia il debug token che compare in console e registralo in Firebase console > App Check > Gestisci i token di debug.
- **Cambio di posto.** Prima dell'estrazione chi ha scelto il nome sbagliato usa "Non sono io, cambia posto" nella sala d'attesa: le regole permettono al titolare di cancellare il proprio posto, il segreto del PIN e la propria iscrizione solo finché l'estrazione non esiste. Dopo l'estrazione il posto è definitivo.
- **Limiti delle regole.** Il client che esegue l'estrazione ha in memoria tutte le assegnazioni per un istante (le regole non possono impedirlo), e un client modificato può scegliersi l'estrazione (le regole controllano solo che sia una permutazione valida, non che sia casuale). Tra amici è accettabile. Le regole nuove non sono state provate con l'emulatore Firestore: provale (estrazione, lettura delle carte altrui, limite di 10 accessi per richiesta) prima di pubblicarle.
- **Demo.** I dati demo hanno un numero di versione (`dispersi-demo:version`): se cambia il formato, al primo avvio lo stato vecchio in localStorage viene cancellato.
- **Orari.** Turni a +01:00 (Albania, inverno). Il PIN è salvato come hash sha256(codice:posto:PIN) calcolato nel browser.
