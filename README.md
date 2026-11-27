# Dispersi in Albania

Web app per 4 amici in viaggio a Tirana con un'auto. Sabato e domenica hanno due turni ciascuno (A: 09:00-15:00, B: 15:00-23:30). Un'estrazione assegna a ognuno una fetta attorno a Tirana (Nord, Est, Sud, Ovest); ognuno prepara in segreto un piano di mezza giornata senza sapere il turno, e quando tutti e 4 sono pronti l'app incastra i piani nei 4 turni. I piani si rivelano all'inizio di ogni turno. La specifica completa è in `SPEC.md`.

Nessun build step: HTML, moduli ES e CSS. Firebase e Leaflet arrivano da CDN.

## Provare subito in locale (modalità demo)

Finché `apiKey` in `js/config.js` inizia con "INSERISCI", l'app usa localStorage e un'AI simulata.

```
python3 -m http.server 8080
```

Apri http://localhost:8080. Il viaggio è uno solo (`tripId` in `js/config.js`) con 4 persone fisse (`people`: Eli, Marti, Cami, Nic): scegli chi sei e un PIN; come nell'app vera sei un solo utente e vedi solo la tua fetta, il tuo turno e il tuo piano. Per fare tutti e 4 i giocatori da un solo dispositivo apri `http://localhost:8080/?prova=1`: compare il selettore "sei: posto N" con l'etichetta "Modalità prova: simula gli altri amici" (senza il parametro il selettore non c'è). In demo `?now=` sposta l'orologio per provare le rivelazioni, per esempio `http://localhost:8080/?now=2026-12-05T16:00:00%2B01:00`.

Test della logica: `node --test` (su Node 24 non passare la cartella `tests/`).

### Test delle regole Firestore (emulatore)

La cartella `tests-rules/` prova `firestore.rules` con l'emulatore Firestore, ripetendo le scritture di `js/store-firebase.js` (70 casi: creazione del viaggio, ingresso e rientro col PIN, estrazione, riassunti, pianificazione, rivelazioni, passaggio di consegne, voto, contatore). Non fa parte del sito e `node --test` nella radice non la esegue. Serve Java 21 (macOS: `brew install openjdk@21`).

```
cd tests-rules
npm install
export JAVA_HOME=/opt/homebrew/opt/openjdk@21 PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH
npm test
```

`npm test` avvia l'emulatore sulla porta 8089 (non usa Firebase vero) e carica `../firestore.rules` direttamente dal test: `firebase.json` non indica le regole perché Firebase rifiuta percorsi fuori dalla cartella del progetto. Ogni richiesta può leggere al massimo 10 documenti nelle regole (20 per un batch o una transazione): l'emulatore lo applica, quindi un'operazione che supera il limite fa fallire il test.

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

1. Ognuno apre il sito, tocca il proprio nome ("Chi sei?") e sceglie un PIN di 6 cifre (ripetuto). Su un posto già occupato basta il PIN, per rientrare da un altro dispositivo. Il documento del viaggio lo crea il primo che entra: le regole accettano solo i 4 nomi fissi e i turni fissi.
2. Con i 4 dentro, chiunque preme "Estrai!". Si estrae **solo la fetta**; ognuno vede girare soltanto la propria carta, le altre restano "Segreto".
3. Ognuno prepara un piano senza orari: ogni tappa ha una **durata di sosta** e un'etichetta facoltativa ("serve luce", "meglio di sera", "pasto"). A inizio dicembre a Tirana il sole tramonta verso le 16. L'editor mostra la durata totale (soste più guida, con OSRM e fallback) e avvisa: oltre 6 ore entra solo di pomeriggio, oltre 8 ore e mezza in nessun turno.
4. "Il mio piano è pronto" pubblica un **riassunto** (`summary/{s}`: celle da 0,05 gradi di inizio e fine, durata arrotondata a 10, minuti "serve luce" e "meglio di sera", pasto sì/no). Prima della pianificazione il piano si può riaprire.
5. Quando tutti e 4 sono pronti, il primo client che se ne accorge assegna i turni (satA, satB, sunA, sunB): prova le 24 permutazioni usando solo i riassunti e sceglie quella di costo minore. Costo = guida da Tirana all'inizio del turno A, dalla fine dell'A all'inizio del B dello stesso giorno e dal B a Tirana (stima in linea d'aria x 1,4 a 55 km/h, niente chiamate OSRM), più forti penalità se un piano supera il turno (A 6 h, B 8 h 30) e penalità per le soste "serve luce" oltre le 16:00 e per le "meglio di sera" prima delle 17:00. A parità vince la prima permutazione in ordine lessicografico. In un solo batch scrive `schedule/result`, `slot/{s}` e `handoffs/sat`, `handoffs/sun`. Ognuno vede solo il proprio turno ("Il tuo piano va sabato pomeriggio, dalle 15:00. Partirai da: ...").
6. Dopo la pianificazione l'editor mostra gli orari calcolati di ogni tappa (inizio del turno o del passaggio di consegne, più guida e soste). Le modifiche restano possibili e aggiornano il riassunto e, per il turno A, il passaggio di consegne; il turno non cambia, ma compaiono gli avvisi se il piano non ci sta più. Il vincolo del turno A è che entro le 15:00 l'auto sia a non più di 60 minuti di guida da Tirana (`handoffMaxMin`).
7. Fetta, turno e piano di ognuno si aprono per tutti all'inizio del suo turno assegnato, oppure quando tutti e 4 premono "Rivela tutto". Prima di allora nessuno vede nulla degli altri.

## Note

- **AI.** Firebase AI Logic con la Gemini Developer API, piano gratuito: i contenuti inviati potrebbero essere usati da Google per migliorare i prodotti. Non scrivere dati personali sensibili nella chat. Il modello è `aiModel` in `js/config.js`; il limite per persona è `aiMsgLimit` (le regole Firestore accettano al massimo 80 messaggi: se alzi il valore, aggiorna anche `firestore.rules`).
- **Proxy.** `js/ai.js` è l'unico punto che sceglie il backend. Per passare a un proxy (per esempio un Cloudflare Worker verso OpenRouter o Claude Haiku) crea `js/ai-proxy.js` con le stesse funzioni `chat` e `generatePlan`, imposta `aiBackend: 'proxy'` in config e abilita la riga corrispondente in `ai.js`.
- **Geocodifica e percorsi.** Nominatim (OpenStreetMap) e il server demo OSRM sono servizi pubblici "best effort": limite di 1 richiesta al secondo (rispettato dalla coda con cache) e nessuna garanzia di disponibilità. Se OSRM non risponde, i tempi di guida sono stimati (distanza in linea d'aria x 1,4 a 55 km/h) e l'app lo segnala. Per un uso intenso vanno sostituiti con servizi propri.
- **Privacy.** `draw/result` è un marcatore; `assign/{s}` contiene solo la fetta `{zone}`, `slot/{s}` solo il turno `{shift}`. Le regole Firestore permettono di leggere `assign/{s}`, `slot/{s}` e `plans/{s}` solo al titolare del posto, o a un membro dopo la rivelazione (inizio del turno assegnato o 4 voti). Il passaggio di consegne di un giorno lo legge solo chi ha il turno B di quel giorno e vede solo una cella di 0,05 gradi (circa 5 km), l'ora arrotondata a 10 minuti, i km a 5 e i minuti a 10.
- **Limite dei riassunti.** `summary/{s}` è leggibile da tutti i membri (serve per calcolare i turni) e contiene aree approssimate (celle da circa 5 km) e durate: l'interfaccia non le mostra mai, ma un client manomesso può leggerle e dedurre dove andrà ciascuno. Allo stesso modo il client che pianifica ha in memoria tutti i riassunti.
- **App Check in locale.** Con `recaptchaSiteKey` impostata, da `localhost` App Check rifiuta le richieste: imposta `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` nella console del browser prima di caricare la pagina, copia il debug token che compare in console e registralo in Firebase console > App Check > Gestisci i token di debug.
- **Cambio di posto.** Prima dell'estrazione chi ha scelto il nome sbagliato usa "Non sono io, cambia posto" nella sala d'attesa: le regole permettono al titolare di cancellare il proprio posto, il segreto del PIN e la propria iscrizione solo finché l'estrazione delle fette non esiste. Dopo l'estrazione il posto è definitivo.
- **Limiti delle regole.** Il client che esegue l'estrazione ha in memoria tutte le fette per un istante (le regole non possono impedirlo), e un client modificato può scegliersi l'estrazione (le regole controllano solo che sia una permutazione valida, non che sia casuale). Tra amici è accettabile. Le regole nuove non sono state provate con l'emulatore Firestore: provale (estrazione, lettura delle carte altrui, limite di 10 accessi per richiesta) prima di pubblicarle.
- **Demo.** I dati demo hanno un numero di versione (`dispersi-demo:version`): se cambia il formato, al primo avvio lo stato vecchio in localStorage viene cancellato.
- **Orari.** Turni a +01:00 (Albania, inverno). Il PIN è salvato come hash sha256(tripId:posto:PIN) calcolato nel browser.
