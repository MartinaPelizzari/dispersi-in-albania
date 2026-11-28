// Luoghi reali curati per fetta. Le coordinate sono approssimate al centro dell'abitato o del sito;
// tests/zone.test.mjs verifica che ognuno cada davvero nella sua fetta.
export const PLACES = [
  // Nord
  { zone: 'N', name: 'Krujë, castello e bazar', lat: 41.5092, lng: 19.7928, tag: 'storia', desc: 'Città di Skanderbeg, museo nel castello e bazar ottomano.' },
  { zone: 'N', name: 'Laç, santuario di Sant\'Antonio', lat: 41.6358, lng: 19.7144, tag: 'storia', desc: 'Santuario in collina, meta di pellegrinaggio.' },
  { zone: 'N', name: 'Mamurras', lat: 41.5833, lng: 19.7167, tag: 'citta', desc: 'Cittadina nella piana a nord di Tirana, lungo la strada per Lezhë.' },
  { zone: 'N', name: 'Kamëz', lat: 41.3811, lng: 19.7600, tag: 'citta', desc: 'Grande sobborgo a nord di Tirana, mercati e vita di tutti i giorni.' },
  { zone: 'N', name: 'Fushë-Krujë', lat: 41.4667, lng: 19.7167, tag: 'citta', desc: 'Cittadina ai piedi di Krujë, snodo della strada per il nord.' },
  { zone: 'N', name: 'Krujë, Sari Salltik', lat: 41.5233, lng: 19.8003, tag: 'natura', desc: 'Grotta-santuario sul monte sopra Krujë, vista sulla piana.' },
  { zone: 'N', name: 'Lezhë, tomba di Skanderbeg', lat: 41.7836, lng: 19.6436, tag: 'storia', desc: 'Cattedrale-memoriale e castello sopra la città.' },
  { zone: 'N', name: 'Shëngjin, spiaggia', lat: 41.8128, lng: 19.5961, tag: 'mare', desc: 'Spiaggia lunga e pesce fresco sul lungomare.' },
  { zone: 'N', name: 'Laguna di Kune-Vain', lat: 41.7747, lng: 19.5767, tag: 'natura', desc: 'Laguna e riserva naturale, ottima per uccelli e silenzio.' },
  // Est
  { zone: 'E', name: 'Dajti Ekspres, stazione a valle', lat: 41.3483, lng: 19.9033, tag: 'natura', desc: 'Funivia sul monte Dajti, vista su Tirana.' },
  { zone: 'E', name: 'Parco Nazionale del Dajti, vetta', lat: 41.3667, lng: 19.9458, tag: 'natura', desc: 'Faggeti, sentieri e ristoranti con vista.' },
  { zone: 'E', name: 'Bulqizë', lat: 41.4933, lng: 20.2217, tag: 'natura', desc: 'Montagne dell\'est, miniera di cromo e valli verdi.' },
  { zone: 'E', name: 'Librazhd', lat: 41.1833, lng: 20.3167, tag: 'natura', desc: 'Valle dello Shkumbin e strada panoramica verso est.' },
  { zone: 'E', name: 'Lago di Bovilla', lat: 41.4217, lng: 19.9856, tag: 'natura', desc: 'Lago-serbatoio tra i monti, sentieri e viste sul Dajti.' },
  { zone: 'E', name: 'Lago di Farka', lat: 41.3167, lng: 19.8833, tag: 'natura', desc: 'Piccolo lago artificiale alle porte di Tirana, per una passeggiata.' },
  { zone: 'E', name: 'Peshkopi', lat: 41.6846, lng: 20.4286, tag: 'natura', desc: 'Terme di Banja e Monte Korab sullo sfondo.' },
  // Sud
  { zone: 'S', name: 'Petrelë, castello', lat: 41.2394, lng: 19.8634, tag: 'storia', desc: 'Castello su una collina a pochi minuti da Tirana.' },
  { zone: 'S', name: 'Elbasan, castello e centro', lat: 41.1125, lng: 20.0822, tag: 'storia', desc: 'Mura romane e ottomane nel cuore della città.' },
  { zone: 'S', name: 'Divjakë, laguna di Karavasta', lat: 40.9917, lng: 19.5236, tag: 'natura', desc: 'Parco nazionale con pellicani e pineta sul mare.' },
  { zone: 'S', name: 'Peqin, castello', lat: 41.0467, lng: 19.7517, tag: 'storia', desc: 'Piccola città con il castello ottomano e le mura.' },
  { zone: 'S', name: 'Cërrik', lat: 41.0331, lng: 19.9806, tag: 'citta', desc: 'Cittadina sulla via per Elbasan, tra uliveti e colline.' },
  { zone: 'S', name: 'Rrogozhinë', lat: 41.0764, lng: 19.6733, tag: 'citta', desc: 'Cittadina sulla strada per Fier, vicina alla costa e a Divjakë.' },
  { zone: 'S', name: 'Gramsh', lat: 40.8667, lng: 20.1833, tag: 'natura', desc: 'Entroterra verde e laghi artificiali.' },
  { zone: 'S', name: 'Berat, la città dalle mille finestre', lat: 40.7058, lng: 19.9522, tag: 'storia', desc: 'Patrimonio UNESCO: quartiere Mangalem e castello abitato.' },
  { zone: 'S', name: 'Ardenica, monastero', lat: 40.7686, lng: 19.6314, tag: 'storia', desc: 'Monastero medievale su un colle, vista sulla piana di Myzeqe.' },
  { zone: 'S', name: 'Fier', lat: 40.7239, lng: 19.5561, tag: 'citta', desc: 'Tappa verso Apollonia, mercato locale.' },
  { zone: 'S', name: 'Apollonia, sito archeologico', lat: 40.7192, lng: 19.4733, tag: 'storia', desc: 'Rovine greche e romane con monastero.' },
  // Ovest
  { zone: 'O', name: 'Durrës, anfiteatro romano', lat: 41.3125, lng: 19.4458, tag: 'storia', desc: 'Il più grande anfiteatro dei Balcani.' },
  { zone: 'O', name: 'Durrës, lungomare', lat: 41.3190, lng: 19.4430, tag: 'mare', desc: 'Passeggiata sul mare e pesce nei locali del porto.' },
  { zone: 'O', name: 'Golem, spiaggia', lat: 41.2417, lng: 19.4667, tag: 'mare', desc: 'Lunga spiaggia sabbiosa a sud di Durrës.' },
  { zone: 'O', name: 'Shkëmbi i Kavajës', lat: 41.2047, lng: 19.4500, tag: 'mare', desc: 'Roccia sul mare con la torre e la pineta.' },
  { zone: 'O', name: 'Kavajë', lat: 41.1856, lng: 19.5569, tag: 'citta', desc: 'Cittadina tra Tirana e la costa.' },
  { zone: 'O', name: 'Golfo di Lalëz', lat: 41.4333, lng: 19.4583, tag: 'mare', desc: 'Baia sabbiosa a nord di Durrës.' },
  { zone: 'O', name: 'Capo Rodoni', lat: 41.5826, lng: 19.4283, tag: 'mare', desc: 'Promontorio con castello di Skanderbeg sul mare.' },
  { zone: 'O', name: 'Porto Romano', lat: 41.3667, lng: 19.4667, tag: 'mare', desc: 'Costa a nord del porto di Durrës.' },
];

export const placesOf = (zone) => PLACES.filter((p) => p.zone === zone);
