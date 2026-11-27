# Dispersi in Albania: specifica

Web app condivisa per 4 amici in viaggio a Tirana con un'auto. Sabato e domenica sono le sole giornate piene; ognuna ha 2 turni:

- Turno A: mattina, pranzo, primo pomeriggio (indicativamente 09:00-15:00)
- Turno B: pomeriggio, cena, dopocena (indicativamente 15:00-23:30)

In totale 4 turni (sab A, sab B, dom A, dom B) e 4 persone: ognuno organizza un turno.

## Idea di gioco

0. **Un solo viaggio.** Id fisso (`tripId`) e 4 persone fisse (Eli, Marti, Cami, Nic): niente creazione né codice. Si entra scegliendo la persona e un PIN a 6 cifre (ripetuto la prima volta, inserito per rientrare da un altro dispositivo). Il documento del viaggio lo crea il primo che entra; le regole lo validano.
1. **Estrazione delle fette.** Si estrae solo la fetta (Nord, Est, Sud, Ovest) di ciascuno, quando i 4 sono entrati: transazione che scrive il marcatore `draw/result` e `assign/{s}`. Animazione: ognuno vede girare solo la propria carta, le altre restano "Segreto".
2. **Pianificazione segreta, senza orari.** Ognuno vede solo la propria fetta e il proprio piano. Le tappe non hanno orario: hanno una durata di sosta e un'etichetta facoltativa (serve luce, meglio di sera, pasto). Il piano mostra la durata totale stimata (soste più guida) e avvisa oltre 6 ore (solo pomeriggio) e oltre 8 ore e mezza (nessun turno). Il turno non è noto: il piano deve funzionare di mattina e di pomeriggio.
3. **Controllo zona.** Ogni tappa viene geolocalizzata e l'app verifica che sia nella fetta assegnata (settore angolare di 90° centrato su Tirana, con raggio massimo configurabile, predefinito 100 km). Se è fuori, lo dice e propone alternative nella zona.
4. **Assistente AI.** Chat per fare domande sulla propria zona, ricevere suggerimenti e generare un piano (tappe con durate ed etichette, niente orari). Prima della pianificazione sa che il turno non è deciso, ragiona sulla luce di dicembre (alba verso le 7, tramonto verso le 16), sulla durata ideale (5-6 ore) e su una sosta pasto; dopo conosce il proprio turno e il passaggio di consegne.
5. **"Il mio piano è pronto" e pianificazione dei turni.** Il pulsante scrive `summary/{s}`: celle da 0,05° di inizio e fine, durata a 10 minuti, minuti "serve luce" e "meglio di sera", pasto. Quando tutti e 4 sono pronti, il primo client che se ne accorge prova le 24 permutazioni dei turni (satA, satB, sunA, sunB) usando solo i riassunti e minimizza: guida Tirana-inizio del turno A, fine A-inizio B dello stesso giorno, fine B-Tirana (stime in linea d'aria), penalità forti per la durata oltre il turno (A 6 h, B 8 h 30), penalità per soste "serve luce" dopo le 16:00 e "meglio di sera" prima delle 17:00; a parità vince la prima permutazione lessicografica. Scrive in un batch `schedule/result`, `slot/{s}` e `handoffs/sat`, `handoffs/sun`. Ognuno vede solo il proprio turno.
6. **Coordinamento senza spoiler.** Chi ha il turno B di un giorno riceve solo il "passaggio di consegne" (orario e area approssimata dove sarà l'auto alla fine del turno A, distanza e tempo di guida da Tirana), mai le tappe, formulato "Il turno prima del tuo finisce intorno alle HH:MM vicino a <area>". Il turno A ha il vincolo "entro le 15:00 l'auto deve trovarsi entro 60 minuti di guida da Tirana" (`handoffMaxMin`). Dopo la pianificazione il piano mostra gli orari calcolati e le modifiche aggiornano riassunto e passaggio di consegne. La domenica sera si rientra a Tirana.
7. **Rivelazione.** Fetta, turno e piano di ogni posto si sbloccano per tutti all'inizio del turno assegnato, oppure con un pulsante "rivela tutto". Mappa finale con tutti gli itinerari.

## Fette (settori)

Centro Tirana 41.3275, 19.8187. Rilevamento (bearing) dal centro:

- Nord: 315°-45°
- Est: 45°-135°
- Sud: 135°-225°
- Ovest: 225°-315°

Una fascia urbana (es. raggio < 3 km) è neutra: va bene per tutti (cena in città, partenze). Ovest è corto (costa a ~35 km): l'AI deve saperlo e valorizzare costa, Durrës, Capo Rodoni, ecc.

## Architettura (da confermare dal pianificatore)

- **Frontend statico** senza build step: HTML + ES modules + CSS, pubblicabile su GitHub Pages. Firebase via CDN gstatic, Leaflet + tessere OpenStreetMap per la mappa.
- **Geocodifica:** Nominatim (OSM), con limite di 1 richiesta al secondo e cache.
- **Tempi di guida:** OSRM demo pubblico (router.project-osrm.org).
- **Database:** Cloud Firestore. Accesso: Firebase Auth anonima + ingresso con la persona fissa e un PIN personale (un solo viaggio, senza codice). Le regole Firestore impediscono di leggere `assign/{s}` (fetta), `slot/{s}` (turno) e `plans/{s}` altrui fino al momento di rivelazione; `draw/result` e `schedule/result` sono semplici marcatori. `summary/{s}` (aree approssimate e durate) è leggibile dai membri perché serve a calcolare i turni: limite noto, un client manomesso può leggerle. Il passaggio di consegne vive in un documento separato con dati approssimati, leggibile solo dal turno B di quel giorno. Limite: il client che esegue l'estrazione ha in memoria tutte le fette, e quello che pianifica tutti i riassunti.
- **AI:** Firebase AI Logic (SDK `firebase/ai`, backend Gemini Developer API), modello economico `gemini-2.5-flash-lite`, nessuna chiave nel codice; App Check consigliato. Livello di astrazione `ai.js` per poter passare in seguito a un proxy (es. Cloudflare Worker verso OpenRouter o Claude Haiku) senza toccare il resto. Limite di messaggi per persona per evitare spese impreviste.
- **Configurazione:** `config.js` con `firebaseConfig`, date del viaggio, orari dei turni, raggio. Valori segnaposto finché non arriva il progetto Firebase reale.
- **Modalità demo locale:** se `firebaseConfig` è un segnaposto, l'app funziona in locale con localStorage e AI simulata, così si può provare tutto prima di collegare Firebase. Con `?prova=1` compare il selettore "sei: posto N" ("Modalità prova: simula gli altri amici") per fare i 4 giocatori da un solo dispositivo; senza, la demo si comporta come l'app vera.

## Interfaccia

Lingua italiana, mobile first (si usa dal telefono). Schermate: ingresso ("Chi sei?"), sala d'attesa ed estrazione, "la mia missione" (zona, turno, vincoli, mappa della fetta), editor delle tappe con verifica zona, chat AI, riepilogo e rivelazione. Tono giocoso ma chiaro.

## Consegna

Repository GitHub con README (istruzioni per creare il progetto Firebase, abilitare Auth anonima, Firestore, AI Logic, incollare la config, pubblicare su Pages), `firestore.rules`, codice dell'app.
