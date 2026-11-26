# Dispersi in Albania: specifica

Web app condivisa per 4 amici in viaggio a Tirana con un'auto. Sabato e domenica sono le sole giornate piene; ognuna ha 2 turni:

- Turno A: mattina, pranzo, primo pomeriggio (indicativamente 09:00-15:00)
- Turno B: pomeriggio, cena, dopocena (indicativamente 15:00-23:30)

In totale 4 turni (sab A, sab B, dom A, dom B) e 4 persone: ognuno organizza un turno.

## Idea di gioco

1. **Estrazione.** Ognuno pesca a sorte una "fetta" attorno a Tirana (Nord, Est, Sud, Ovest) e un turno. L'estrazione avviene una volta sola, quando i 4 sono entrati, ed è bloccata e uguale per tutti (transazione Firestore che scrive il marcatore `draw/result` e un documento `assign/{s}` per posto). Animazione di sorteggio: ognuno vede girare solo la propria carta, le altre restano "segreto".
2. **Pianificazione segreta.** Ognuno vede solo la propria fetta, il proprio turno e il proprio piano: fetta e turno degli altri non si vedono, né in app né dalle regole, fino alla rivelazione. Aggiunge le tappe del proprio turno (luogo, orario indicativo, note). Nessuno vede cosa vogliono fare gli altri.
3. **Controllo zona.** Ogni tappa viene geolocalizzata e l'app verifica che sia nella fetta assegnata (settore angolare di 90° centrato su Tirana, con raggio massimo configurabile, predefinito 100 km). Se è fuori, lo dice e propone alternative nella zona.
4. **Assistente AI.** Chat per fare domande sulla propria zona, ricevere suggerimenti e generare un piano completo del turno (tappe con orari, tempi di guida, pranzo o cena). L'AI conosce zona, turno, orari, punto di partenza e i vincoli di consegna.
5. **Coordinamento senza spoiler.** L'app conosce tutti i piani e garantisce che i turni si incastrino: chi ha il turno B di un giorno riceve solo il "passaggio di consegne" (orario e area approssimata dove sarà l'auto alla fine del turno A, distanza e tempo di guida da Tirana), mai le tappe. Chi ha il turno A riceve il vincolo "entro le 15:00 l'auto deve trovarsi entro 60 minuti di guida da Tirana" (`handoffMaxMin`; l'app segnala se il piano A finisce troppo lontano): così il turno B può partire in qualunque direzione e il turno A non ha bisogno di sapere la fetta del B. Il passaggio di consegne è formulato "Il turno prima del tuo finisce intorno alle HH:MM vicino a <area>", senza nomi né fetta, e lo legge solo chi ha il turno B di quel giorno. La domenica sera si rientra a Tirana.
6. **Rivelazione.** Fetta, turno e piano di ogni posto si sbloccano per tutti all'inizio del proprio turno (data e ora del viaggio configurabili), oppure con un pulsante "rivela tutto" a fine viaggio. Mappa finale con tutti gli itinerari.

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
- **Database:** Cloud Firestore. Accesso: Firebase Auth anonima + ingresso con nome e PIN personale del viaggio (codice viaggio condiviso). Le regole Firestore impediscono di leggere `assign/{s}` (fetta e turno) e `plans/{s}` altrui fino al momento di rivelazione; `draw/result` è un semplice marcatore dell'estrazione. Il passaggio di consegne vive in un documento separato con dati approssimati, leggibile solo dal turno B di quel giorno. Limite: il client che esegue l'estrazione ha in memoria tutte le assegnazioni.
- **AI:** Firebase AI Logic (SDK `firebase/ai`, backend Gemini Developer API), modello economico `gemini-2.5-flash-lite`, nessuna chiave nel codice; App Check consigliato. Livello di astrazione `ai.js` per poter passare in seguito a un proxy (es. Cloudflare Worker verso OpenRouter o Claude Haiku) senza toccare il resto. Limite di messaggi per persona per evitare spese impreviste.
- **Configurazione:** `config.js` con `firebaseConfig`, date del viaggio, orari dei turni, raggio. Valori segnaposto finché non arriva il progetto Firebase reale.
- **Modalità demo locale:** se `firebaseConfig` è un segnaposto, l'app funziona in locale con localStorage e AI simulata, così si può provare tutto prima di collegare Firebase. Con `?prova=1` compare il selettore "sei: posto N" ("Modalità prova: simula gli altri amici") per fare i 4 giocatori da un solo dispositivo; senza, la demo si comporta come l'app vera.

## Interfaccia

Lingua italiana, mobile first (si usa dal telefono). Schermate: ingresso nel viaggio, sala d'attesa ed estrazione, "la mia missione" (zona, turno, vincoli, mappa della fetta), editor delle tappe con verifica zona, chat AI, riepilogo e rivelazione. Tono giocoso ma chiaro.

## Consegna

Repository GitHub con README (istruzioni per creare il progetto Firebase, abilitare Auth anonima, Firestore, AI Logic, incollare la config, pubblicare su Pages), `firestore.rules`, codice dell'app.
