# Dispersi in Albania

Web app per 4 amici in viaggio a Tirana con un'auto. Sabato 5 e domenica 6 dicembre hanno due turni ciascuno, senza pasti (mattina A: 09:00-13:00, pomeriggio B: 15:00-19:00); pranzo e cena si decidono insieme. Un'estrazione assegna a ognuno una fetta attorno a Tirana (Nord, Est, Sud, Ovest); ognuno prepara in segreto un solo piano senza sapere il turno, e quando tutti e 4 sono pronti l'app incastra i piani nei 4 turni. Poi chi ha la mattina propone i posti per il pranzo e chi ha il pomeriggio quelli per la cena, e tutti votano. I piani si rivelano all'inizio di ogni turno. La specifica completa è in `SPEC.md`.

Nessun build step: HTML, moduli ES e CSS. Firebase e Leaflet arrivano da CDN.

## Provare subito in locale (modalità demo)

Finché `apiKey` in `js/config.js` inizia con "INSERISCI", l'app usa localStorage e un'AI simulata.

```
python3 -m http.server 8080
```

Apri http://localhost:8080 (con il progetto Firebase già configurato aggiungi `?demo=1`, per esempio `http://localhost:8080/?demo=1&prova=1`). Il viaggio è uno solo (`tripId` in `js/config.js`) con 4 persone fisse (`people`: Eli, Marti, Cami, Nic): scegli chi sei e un PIN; come nell'app vera sei un solo utente e vedi solo la tua fetta, il tuo turno e il tuo piano. Per fare tutti e 4 i giocatori da un solo dispositivo apri `http://localhost:8080/?prova=1`: compare il selettore "sei: posto N" con l'etichetta "Modalità prova: simula gli altri amici" (senza il parametro il selettore non c'è). In demo `?now=` sposta l'orologio per provare le rivelazioni, per esempio `http://localhost:8080/?now=2026-12-05T16:00:00%2B01:00`.

Test della logica: `node --test` (67 test unitari; su Node 24 non passare la cartella `tests/`).

### Test delle regole Firestore (emulatore)

La cartella `tests-rules/` prova `firestore.rules` con l'emulatore Firestore, ripetendo le scritture di `js/store-firebase.js` (147 casi, compresi sblocco a voto, giornata a Tirana e `manualOrder`: creazione del viaggio, ingresso e rientro col PIN, estrazione, riassunti, pianificazione, rivelazioni, passaggio di consegne, voto, proposte e voti dei pasti, alternative al piano, costi, fotografia dei turni, proposta e scambio dei turni, contatore). Non fa parte del sito e `node --test` nella radice non la esegue. Serve Java 21 (macOS: `brew install openjdk@21`).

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
9. **Date e orari dei turni.** Le regole Firestore fissano gli 8 orari (`validShifts`: mattina 09:00-13:00 e pomeriggio 15:00-19:00, sabato e domenica), così chi crea un viaggio non può anticipare le rivelazioni. Se cambi `shifts` in `js/config.js`, aggiorna anche le regole: `node tools/rules-times.mjs` stampa la funzione `validShifts` coi valori in millisecondi da incollare al posto di quella esistente, poi ripubblica le regole.

## Pubblicare su GitHub Pages

1. Crea un repository su GitHub e fai il push di questa cartella.
2. Settings > Pages > Source: ramo `main`, cartella `/ (root)`.
3. Il file `.nojekyll` è già presente. Il sito sarà su `https://<utente>.github.io/<repository>/`.

## Aggiornare l'app senza perdere dati

Gli aggiornamenti (grafica e funzioni) non devono mai far perdere fetta, itinerario, chat, turno, proposte e voti.

- Non cambiare `tripId` (`dispersi-2026`), gli id dei documenti né i nomi dei campi senza una migrazione che sposti i dati già scritti.
- Le regole nuove devono accettare anche i documenti già scritti (aggiungi campi facoltativi, non renderli obbligatori).
- Le chiavi del browser sono separate per modalità: la demo usa solo `dispersi-demo:...`, l'app vera `dispersi:...` (sessione, chat, bozze). Azzerare la demo non tocca mai le chiavi vere; non rinominare quelle vere.
- Il service worker cancella solo le sue cache (`dispersi-v*`): non tocca localStorage né IndexedDB, dove Firebase Auth tiene l'utente anonimo, e non ricarica la pagina.
- Le alternative al piano stanno in `trips/{t}/alts/{posto}` (documento nuovo, privato come il piano): `plans/{posto}` non cambia né nel formato né nelle regole, quindi piani, riassunti e turni già scritti restano validi. Le bozze locali delle alternative usano la chiave `draft:alts:...` (per modalità, come le altre).
- Costo delle tappe, fotografia e scambio dei turni sono campi e documenti facoltativi: `cost` nelle tappe, `summary/{s}.costEur`, `schedule/result.basis` e `reschedule/proposal`. Un piano o un risultato senza questi campi funziona come prima (nessuna proposta senza `basis`). Le regole di `firestore.rules` vanno pubblicate prima del sito. Dopo uno scambio approvato (4 sì, prima del sabato 09:00) il batch che lo applica riscrive anche i due passaggi di consegne; pasti e bozze dei pasti non si cancellano (la bozza è legata al pasto). Limiti noti: `basis` e `costEur` sono leggibili da ogni membro tramite il database (l'interfaccia mostra solo la somma delle spese e il proprio turno); le regole non possono verificare che i turni scritti siano l'ottimo, quindi Missione avvisa se il proprio turno non coincide con `scheduleShifts(basis)`. `CONFIG.budgetMaxEur` (null = nessun tetto) è il tetto delle tappe, in euro a persona, sulla somma dei 4 piani.
- La chat con Gemini sta su Firestore (`trips/{t}/chats/{posto}`, privata); le modifiche non salvate di itinerario e proposte dei pasti sono bozze locali, ripristinate alla riapertura.

## Installare l'app sul telefono

Una volta pubblicata, il sito si installa come un'app, con icona e schermo intero.

- **iPhone (Safari):** apri il sito, tocca Condividi, poi "Aggiungi alla schermata Home" e conferma con "Aggiungi".
- **Android (Chrome):** apri il sito, tocca il menu con i tre puntini, poi "Installa app" (o "Aggiungi a schermata Home") e conferma.

L'app si aggiorna da sola: con la connessione carica sempre l'ultima versione.

## Come si gioca

1. Ognuno apre il sito, tocca il proprio nome ("Chi sei?") e sceglie un PIN di 6 cifre (ripetuto). Su un posto già occupato basta il PIN, per rientrare da un altro dispositivo. Il documento del viaggio lo crea il primo che entra: le regole accettano solo i 4 nomi fissi e i turni fissi.
2. Con i 4 dentro, chiunque preme "Estrai!". Si estrae **solo la fetta**; ognuno vede girare soltanto la propria carta, le altre restano "Segreto".
3. Ognuno prepara **un solo piano, senza pasti e senza orari**: ogni tappa ha una durata di sosta e un'etichetta facoltativa ("serve luce", "meglio di sera"). Durata ideale 3-3,5 ore viaggi compresi (guida dalla partenza alla prima tappa e tra le tappe, più le soste); a inizio dicembre il sole tramonta verso le 16, quindi di pomeriggio la luce c'è solo fino a quell'ora. L'editor mostra la durata totale (soste più guida, con OSRM e fallback) e avvisa oltre 3,5 ore; i due turni durano 4 ore ciascuno, guida compresa, quindi oltre 4 ore "Il mio piano è pronto" resta bloccato.
4. "Il mio piano è pronto" pubblica un **riassunto** (`summary/{s}`: celle da 0,05 gradi di inizio e fine, durata arrotondata a 10, minuti "serve luce" e "meglio di sera"). Prima della pianificazione il piano si può riaprire. Accanto al piano principale puoi tenere fino a 3 **alternative** (scheda Tappe: "Se piove", "Più corta"...): non contano per i turni, sono riserve per gli imprevisti; con "Rendi principale" una alternativa prende il posto del piano principale (che diventa a sua volta un'alternativa). Gli altri le vedono solo dopo la rivelazione. Ogni tappa può avere un costo in euro a persona (solo le tappe), con totale per piano e un giudizio (rosso, giallo, verde) rispetto al proprio turno; "Riordina le tappe" propone l'ordine che riduce guida e penalità. Se i piani cambiano dopo l'assegnazione, l'app può proporre uno scambio dei turni: servono i sì di tutti e 4 entro sabato 09:00.
5. Quando tutti e 4 sono pronti, il primo client che se ne accorge assegna i turni (satA, satB, sunA, sunB): prova le 24 permutazioni usando solo i riassunti e sceglie quella di costo minore. Costo = guida da Tirana all'inizio del turno A, dalla fine dell'A all'inizio del B dello stesso giorno e dal B a Tirana (stima in linea d'aria x 1,4 a 55 km/h, niente chiamate OSRM), più forti penalità se un piano supera il turno (A 4 h 30 compresa la guida da Tirana, B 4 h) e penalità per le soste "serve luce" oltre le 16:00 e per le "meglio di sera" prima delle 16:30. A parità vince la prima permutazione in ordine lessicografico. In un solo batch scrive `schedule/result`, `slot/{s}` e `handoffs/sat`, `handoffs/sun`. Ognuno vede solo il proprio turno ("Il tuo piano va sabato pomeriggio, dalle 15:00. Partirai da: ...").
6. Dopo la pianificazione l'editor mostra gli orari calcolati di ogni tappa (le 09:00 da Tirana per la mattina; le 15:00 dal posto del pranzo per il pomeriggio, oppure dall'area del passaggio di consegne finché il pranzo non è visibile). Le modifiche restano possibili e aggiornano il riassunto e, per la mattina, il passaggio di consegne; il turno non cambia, ma compaiono gli avvisi se il piano non ci sta più. La mattina deve finire entro le 13:00 vicino a un posto adatto al pranzo e a non più di 60 minuti di guida da Tirana (`handoffMaxMin`); il pomeriggio parte alle 15:00 da lì e finisce entro le 19:00. Chi ha il pomeriggio legge "La mattina finisce verso le HH:MM vicino a <area>: lì vicino si pranza insieme e alle 15:00 parti da lì".
7. **Pasti** (scheda con l'icona delle posate). Dopo l'assegnazione dei turni, chi ha la mattina di un giorno propone 2 o 3 posti per il pranzo (13:00-15:00) entro 30 minuti di guida dall'ultima tappa (`mealMaxMin`), chi ha il pomeriggio 2 o 3 posti per la cena (dalle 19:00). Si cerca il luogo (Nominatim) o si chiedono 3 proposte all'AI (conta nel limite messaggi); un avviso segnala i posti troppo lontani. Le proposte si possono cambiare fino all'inizio del pasto e ogni modifica azzera i voti. Appena i turni sono assegnati, Missione e scheda Pasti dicono a ciascuno quale pasto deve proporre. Le proposte non mostrano chi le ha fatte. La serata si decide fuori dall'app. Gli altri le vedono dalle 09:00 del giorno, o prima con i 4 voti "rivela tutto", e votano una sola proposta (il voto si può cambiare): vince la più votata, a parità la prima. Prima dell'apertura la scheda dice "Segreto fino a sabato alle 09:00" e l'app non legge nulla (niente letture negate).
8. Fetta, turno e piano di ognuno si aprono per tutti quando almeno 2 persone sbloccano quel turno (Piani), oppure quando tutti e 4 premono "Rivela tutto". Prima di allora nessuno vede nulla degli altri. La scheda Piani (`#/piani`) mostra i piani sbloccati in ordine di tempo; la scheda Missione, per il giorno in corso, mattina, pranzo vincitore, pomeriggio e cena vincitrice. La chat AI si apre dall'icona in intestazione. Su Tirana, "Dove mangiare e uscire" usa lo stesso documento `tirana/{id}` con il campo facoltativo `kind`: ripubblica le regole Firestore.

## Note

- **AI.** Firebase AI Logic con la Gemini Developer API, piano gratuito: i contenuti inviati potrebbero essere usati da Google per migliorare i prodotti. Non scrivere dati personali sensibili nella chat. Il modello è `aiModel` in `js/config.js`; il limite per persona è `aiMsgLimit` (le regole Firestore accettano al massimo 80 messaggi: se alzi il valore, aggiorna anche `firestore.rules`).
- **Proxy.** `js/ai.js` è l'unico punto che sceglie il backend. Per passare a un proxy (per esempio un Cloudflare Worker verso OpenRouter o Claude Haiku) crea `js/ai-proxy.js` con le stesse funzioni `chat`, `generatePlan` e `generateMeals`, imposta `aiBackend: 'proxy'` in config e abilita la riga corrispondente in `ai.js`.
- **Geocodifica e percorsi.** Nominatim (OpenStreetMap) e il server demo OSRM sono servizi pubblici "best effort": limite di 1 richiesta al secondo (rispettato dalla coda con cache) e nessuna garanzia di disponibilità. Se OSRM non risponde, i tempi di guida sono stimati (distanza in linea d'aria x 1,4 a 55 km/h) e l'app lo segnala. Per un uso intenso vanno sostituiti con servizi propri.
- **Privacy.** `draw/result` è un marcatore; `assign/{s}` contiene solo la fetta `{zone}`, `slot/{s}` solo il turno `{shift}`. Le regole Firestore permettono di leggere `assign/{s}`, `slot/{s}`, `plans/{s}` e `alts/{s}` solo al titolare del posto, o a un membro dopo la rivelazione (2 voti sul turno o 4 voti). Il passaggio di consegne di un giorno lo legge solo chi ha il turno B di quel giorno e vede solo una cella di 0,05 gradi (circa 5 km), l'ora arrotondata a 10 minuti, i km a 5 e i minuti a 10.
- **Proposte dei pasti.** `meals/{id}` (`sat-pranzo`, `sat-cena`, `sun-pranzo`, `sun-cena`) lo scrive solo chi ha il turno del pasto, fino alla fine di quel turno; lo legge l'autore sempre, gli altri dalle 09:00 del giorno o con i 4 voti. Rischio accettato: le proposte per la cena, visibili dalle 09:00, lasciano intuire dove finisce il pomeriggio.
- **Limite dei riassunti.** `summary/{s}` è leggibile da tutti i membri (serve per calcolare i turni) e contiene aree approssimate (celle da circa 5 km) e durate: l'interfaccia non le mostra mai, ma un client manomesso può leggerle e dedurre dove andrà ciascuno. Allo stesso modo il client che pianifica ha in memoria tutti i riassunti.
- **App Check in locale.** Con `recaptchaSiteKey` impostata, da `localhost` App Check rifiuta le richieste: imposta `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` nella console del browser prima di caricare la pagina, copia il debug token che compare in console e registralo in Firebase console > App Check > Gestisci i token di debug.
- **Cambio di posto.** Prima dell'estrazione chi ha scelto il nome sbagliato usa "Non sono io, cambia posto" nella sala d'attesa: le regole permettono al titolare di cancellare il proprio posto, il segreto del PIN e la propria iscrizione solo finché l'estrazione delle fette non esiste. Dopo l'estrazione il posto è definitivo.
- **Limiti delle regole.** Il client che esegue l'estrazione ha in memoria tutte le fette per un istante (le regole non possono impedirlo), e un client modificato può scegliersi l'estrazione (le regole controllano solo che sia una permutazione valida, non che sia casuale). Tra amici è accettabile. Le regole nuove non sono state provate con l'emulatore Firestore: provale (estrazione, lettura delle carte altrui, limite di 10 accessi per richiesta) prima di pubblicarle.
- **Demo.** I dati demo hanno un numero di versione (`dispersi-demo:version`): se cambia il formato, al primo avvio lo stato vecchio in localStorage viene cancellato.
- **Orari.** Turni a +01:00 (Albania, inverno). Il PIN è salvato come hash sha256(tripId:posto:PIN) calcolato nel browser.

## Novità: sblocco a voto, casa, Tirana

- **Sblocco a voto.** Niente più rivelazioni a orario: ogni turno si apre con 2 voti di persone diverse (`trips/{t}.unlock`, campo facoltativo); "rivela tutto" resta a 4 voti. Le regole vanno ripubblicate (`firebase deploy --only firestore:rules`) prima di usare l'app aggiornata.
- **Casa.** `CONFIG.home` è la partenza del turno A e il rientro; `CONFIG.center` resta il centro delle fette.
- **Ordine automatico.** Le tappe si riordinano da sole; l'ordine a mano si salva come `manualOrder: true` (campo facoltativo di `plans/{s}` e delle alternative).
- **Tirana.** Scheda "Tirana" con `tirana/{id}` (`CONFIG.tiranaDay`, raggio `tiranaRadiusKm`), percorso a piedi o in macchina e link Google Maps.
- **Cache.** Il service worker è alla versione `dispersi-v8`.
