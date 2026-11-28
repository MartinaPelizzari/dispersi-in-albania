# Dispersi in Albania: specifica

Web app condivisa per 4 amici in viaggio a Tirana con un'auto. Sabato 5 e domenica 6 dicembre 2026 sono le sole giornate piene; ognuna ha 2 turni, senza pasti:

- Turno A: mattina, 09:00-13:00
- Turno B: pomeriggio, 15:00-19:00

Pranzo (13:00-15:00) e cena (dalle 19:00) si decidono insieme, con voto (vedi "Pasti"); la serata si decide fuori dall'app. I due turni durano 4 ore ciascuno. In totale 4 turni (sab A, sab B, dom A, dom B) e 4 persone: ognuno organizza un turno.

## Idea di gioco

0. **Un solo viaggio.** Id fisso (`tripId`) e 4 persone fisse (Eli, Marti, Cami, Nic): niente creazione né codice. Si entra scegliendo la persona e un PIN a 6 cifre (ripetuto la prima volta, inserito per rientrare da un altro dispositivo). Il documento del viaggio lo crea il primo che entra; le regole lo validano.
1. **Estrazione delle fette.** Si estrae solo la fetta (Nord, Est, Sud, Ovest) di ciascuno, quando i 4 sono entrati: transazione che scrive il marcatore `draw/result` e `assign/{s}`. Animazione: ognuno vede girare solo la propria carta, le altre restano "Segreto".
2. **Pianificazione segreta, un piano senza pasti.** Ognuno vede solo la propria fetta e il proprio piano. Le tappe non hanno orario: hanno una durata di sosta e un'etichetta facoltativa (serve luce, meglio di sera); nel piano non ci sono pasti. Durata ideale 3-3,5 ore (180-210 minuti) VIAGGI COMPRESI: guida dalla partenza alla prima tappa e tra le tappe, più le soste (per A la partenza è Tirana alle 09:00, per B il posto del pranzo alle 15:00). Il piano mostra la durata totale stimata e avvisa oltre 3,5 ore; oltre 4 ore (la durata di entrambi i turni) non entra in nessun turno e "Il mio piano è pronto" è bloccato. Il rientro a Tirana dopo B è solo informativo. Il turno non è noto: il piano deve funzionare di mattina e di pomeriggio; di pomeriggio la luce c'è solo fino alle 16.
3. **Controllo zona.** Ogni tappa viene geolocalizzata e l'app verifica che sia nella fetta assegnata (settore angolare di 90° centrato su Tirana, con raggio massimo configurabile, predefinito 80 km). Se è fuori, lo dice e propone alternative nella zona.
4. **Assistente AI.** Chat per fare domande sulla propria zona, ricevere suggerimenti e generare un piano (tappe con durate ed etichette, niente orari né pasti). Prima della pianificazione sa che il turno non è deciso, ragiona sulla luce di dicembre (alba verso le 7, tramonto verso le 16), sulla durata ideale (3-3,5 ore) e sul piano senza pasti (2-4 tappe, etichette solo "luce" e "sera"); dopo conosce il proprio turno e il passaggio di consegne. Su richiesta propone 2-3 posti per il pranzo o la cena (`generateMeals`, conta nel limite messaggi).
5. **"Il mio piano è pronto" e pianificazione dei turni.** Il pulsante scrive `summary/{s}`: celle da 0,05° di inizio e fine, durata a 10 minuti, minuti "serve luce" e "meglio di sera". Quando tutti e 4 sono pronti, il primo client che se ne accorge prova le 24 permutazioni dei turni (satA, satB, sunA, sunB) usando solo i riassunti e minimizza: guida Tirana-inizio del turno A, fine A-inizio B dello stesso giorno, fine B-Tirana (stime in linea d'aria), penalità forti per la durata oltre il turno (4 h per A e per B, guida dalla partenza compresa), penalità per soste "serve luce" dopo le 16:00 e "meglio di sera" prima delle 16:30; a parità vince la prima permutazione lessicografica. Scrive in un batch `schedule/result`, `slot/{s}` e `handoffs/sat`, `handoffs/sun`. Ognuno vede solo il proprio turno.
6. **Passaggio di consegne senza spoiler.** Chi ha il pomeriggio di un giorno riceve solo il "passaggio di consegne" (orario e area approssimata dove finisce la mattina, distanza e tempo di guida da Tirana), mai le tappe, formulato "La mattina finisce verso le HH:MM vicino a <area>: lì vicino si pranza insieme e alle 15:00 parti da lì". La mattina finisce entro le 13:00 vicino a un posto adatto al pranzo e a non più di 60 minuti di guida da Tirana (`handoffMaxMin`). Il pomeriggio parte alle 15:00 dal posto del pranzo (il vincitore del voto, appena visibile; prima, l'area del passaggio di consegne) e finisce entro le 19:00. Dopo la pianificazione il piano mostra gli orari calcolati e le modifiche aggiornano riassunto e passaggio di consegne. La domenica sera si rientra a Tirana dopo la cena.
7. **Pasti.** Dopo l'assegnazione dei turni, chi ha la mattina di un giorno propone 2-3 posti per il pranzo di quel giorno (vicino a dove finisce la sua mattina, entro 30 minuti di guida stimata: `mealMaxMin`), chi ha il pomeriggio 2-3 posti per la cena (solo la cena: la serata si decide fuori dall'app). Appena i turni sono assegnati, Missione e scheda Pasti mostrano a ciascuno in modo evidente quale pasto deve proporre, e lo sa anche l'assistente AI. Le proposte (nome, coordinate, nota facoltativa) si cercano con Nominatim o si chiedono all'AI, si modificano fino all'inizio del pasto e ogni modifica azzera i voti. Diventano visibili a tutti dalle 09:00 del giorno o con i 4 voti "rivela tutto"; ognuno vota la preferita (scelta singola, cambiabile); vince la più votata, a parità la prima. Il resto del piano resta segreto; le proposte non mostrano l'autore e i voti sono solo conteggi. Scelte confermate: l'autore può modificare le proposte fino all'inizio del pasto (i voti si azzerano) e a parità di voti vince la prima proposta. Nelle regole, `meals/{id}` (id: sat-pranzo, sat-cena, sun-pranzo, sun-cena) si scrive solo da chi ha il turno del pasto; la vista Pasti sottoscrive il documento solo quando è leggibile. **Rischio accettato:** le proposte per la cena, visibili dalle 09:00, lasciano intuire dove finisce il pomeriggio.
8. **Rivelazione.** Fetta, turno e piano di ogni posto si sbloccano per tutti all'inizio del turno assegnato, oppure con un pulsante "rivela tutto". Vista d'insieme per giorno (mattina, pranzo vincitore, pomeriggio, cena vincitrice) e mappa finale con tutti gli itinerari.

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

Lingua italiana, mobile first (si usa dal telefono). Schermate: ingresso ("Chi sei?"), sala d'attesa ed estrazione, "la mia missione" (zona, turno, vincoli, mappa della fetta), editor delle tappe con verifica zona, Pasti (proposte e voto), chat AI, riepilogo e rivelazione. La tab bar ha 5 schede: Missione, Tappe, Pasti, Chat AI, Rivela. Tono giocoso ma chiaro.

## Consegna

Repository GitHub con README (istruzioni per creare il progetto Firebase, abilitare Auth anonima, Firestore, AI Logic, incollare la config, pubblicare su Pages), `firestore.rules`, codice dell'app.
