# Dispersi in Albania: direzione grafica

Documento per chi sviluppa. Tutto quello che serve per rifare la grafica è qui: token, font, CSS dei componenti, struttura delle schermate e corrispondenza con le classi attuali. Dove c'è CSS, va incollato così com'è in `css/style.css` (che si può riscrivere da zero, nell'ordine delle sezioni 2, 3, 4).

Il progetto tiene conto della nuova logica di visibilità: ognuno vede solo la propria fetta e il proprio turno, "Chi fa cosa" sparisce, nell'estrazione si gira solo la propria carta e le altre restano coperte con il timbro "Segreto".

---

## 1. Concept

**"Dossier di spedizione".** Carta calda, inchiostro quasi nero e il rosso albanese usato con parsimonia, come su un taccuino di viaggio curato; ogni fetta ha un colore e una lettera di bussola che la accompagnano ovunque.
Il gioco segreto si vede negli oggetti: carte coperte, timbri "Segreto" e "Riservato", un biglietto con il codice del viaggio. Il resto è un'app di viaggio moderna, pulita e leggibile al sole.
Un solo momento teatrale: la carta che si gira all'estrazione. Niente emoji, niente colori da cartone animato.

**Il segno grafico:** la "rosa delle fette", un cerchio diviso in quattro spicchi (N in alto, E, S, O) nei quattro colori di zona, con un punto rosso al centro (Tirana). Fa da logo nell'app bar, da emblema sul retro delle carte e da illustrazione nell'ingresso.

```html
<!-- Rosa delle fette: 120x120, si scala con width/height -->
<svg class="rose" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
  <path class="rose-n" d="M60 60 L24.64 24.64 A50 50 0 0 1 95.36 24.64 Z"/>
  <path class="rose-e" d="M60 60 L95.36 24.64 A50 50 0 0 1 95.36 95.36 Z"/>
  <path class="rose-s" d="M60 60 L95.36 95.36 A50 50 0 0 1 24.64 95.36 Z"/>
  <path class="rose-o" d="M60 60 L24.64 95.36 A50 50 0 0 1 24.64 24.64 Z"/>
  <circle cx="60" cy="60" r="9" class="rose-center"/>
</svg>
```

---

## 2. Token CSS

### 2.1 Contrasti verificati

Rapporti calcolati con la formula WCAG 2.x (script locale), non stimati.

| Coppia | Rapporto | Uso |
|---|---|---|
| Bianco su Nord `#4338CA` | 7,90 | testo su fetta piena |
| Bianco su Est `#B45309` | 5,02 | testo su fetta piena |
| Bianco su Sud `#047857` | 5,48 | testo su fetta piena |
| Bianco su Ovest `#0369A1` | 5,93 | testo su fetta piena |
| `#10131A` su Nord scuro `#8E9BFF` | 7,33 | tema scuro |
| `#10131A` su Est scuro `#F2A24A` | 8,89 | tema scuro |
| `#10131A` su Sud scuro `#45C79A` | 8,75 | tema scuro |
| `#10131A` su Ovest scuro `#9BDCFF` | 12,45 | tema scuro |
| Est testo `#9A4706` su tinta `#FDF1E4` | 5,76 | chip zona chiari |
| Bianco su rosso `#C8102E` | 5,88 | pulsante primario |
| `--ink-3` `#646978` su `--bg` | 4,90 | testo secondario minimo |
| Bordo campi `#8C8272` su bianco | 3,78 | contrasto non testuale (min 3) |
| Verde, ambra, rosso stato sulle loro tinte | 4,69 / 5,65 / 5,55 | badge |

Distinguibilità dei 4 colori di zona (distanza CIELAB minima fra coppie, simulazione Machado 2009): visione normale 58, deuteranopia 38, protanopia 34, tritanopia 10 (Sud/Ovest, condizione rara). Per questo il colore non è mai l'unico segnale: ogni zona porta sempre anche la lettera (N, E, S, O) e il nome.

### 2.2 Da incollare

```css
:root {
  color-scheme: light;

  /* Neutri */
  --bg: #F5F2EC;
  --surface: #FFFFFF;
  --surface-2: #EEE9E0;
  --surface-sunk: #E7E1D6;
  --line: #E2DBCF;
  --line-strong: #8C8272;
  --ink: #15171E;
  --ink-2: #4B5060;
  --ink-3: #646978;

  /* Marchio */
  --brand: #C8102E;
  --brand-hover: #A50D26;
  --brand-press: #8A0B20;
  --brand-soft: #FCE8EB;
  --on-brand: #FFFFFF;
  --focus: #1F4FE0;
  --focus-ring: rgb(31 79 224 / .22);

  /* Carte e superfici scure fisse (uguali nei due temi) */
  --night: #15171E;
  --night-2: #23262F;
  --on-night: #F5F2EC;

  /* Fette: pieno, tinta, testo su tinta */
  --zN: #4338CA; --zN-soft: #EEF0FF; --zN-ink: #4338CA;
  --zE: #B45309; --zE-soft: #FDF1E4; --zE-ink: #9A4706;
  --zS: #047857; --zS-soft: #E3F6EE; --zS-ink: #047857;
  --zO: #0369A1; --zO-soft: #E3F2FB; --zO-ink: #0369A1;
  --on-zone: #FFFFFF;
  --urban: #4B5060; --urban-soft: #ECEBEF;

  /* Stati della verifica zona */
  --ok: #0B7A3E;   --ok-soft: #DDF4E6;
  --warn: #8A5300; --warn-soft: #FFF1D1;
  --bad: #B42318;  --bad-soft: #FDE7E5;

  /* Raggi */
  --r-xs: 6px; --r-sm: 10px; --r-md: 14px; --r-lg: 20px; --r-xl: 28px; --r-pill: 999px;

  /* Ombre */
  --sh-1: 0 1px 2px rgb(21 23 30 / .06), 0 1px 1px rgb(21 23 30 / .04);
  --sh-2: 0 4px 12px rgb(21 23 30 / .08), 0 1px 3px rgb(21 23 30 / .06);
  --sh-3: 0 16px 40px rgb(21 23 30 / .16), 0 4px 12px rgb(21 23 30 / .08);

  /* Spaziature (griglia da 4) */
  --s-1: 4px; --s-2: 8px; --s-3: 12px; --s-4: 16px; --s-5: 20px; --s-6: 24px;
  --s-8: 32px; --s-10: 40px; --s-12: 48px; --s-16: 64px;
  --gutter: 16px;
  --content: 680px;
  --wide: 1120px;
  --appbar-h: 56px;
  --tabbar-h: 64px;
  --safe-t: env(safe-area-inset-top, 0px);
  --safe-b: env(safe-area-inset-bottom, 0px);

  /* Tipografia */
  --font-display: "Bricolage Grotesque", "Inter", system-ui, sans-serif;
  --font-body: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace;
  --fs-display: clamp(2.25rem, 1.6rem + 3vw, 3.5rem);
  --fs-h1: clamp(1.75rem, 1.45rem + 1.4vw, 2.25rem);
  --fs-h2: 1.25rem;
  --fs-h3: 1.0625rem;
  --fs-body: 1rem;
  --fs-sm: .875rem;
  --fs-xs: .75rem;

  /* Movimento */
  --ease-out: cubic-bezier(.2, .7, .2, 1);
  --ease-in-out: cubic-bezier(.65, 0, .35, 1);
  --ease-spring: cubic-bezier(.34, 1.56, .64, 1);
  --t-fast: 120ms;
  --t-base: 200ms;
  --t-slow: 320ms;
  --t-flip: 900ms;

  /* Motivi grafici (maschere: il colore lo decide currentColor o background) */
  --topo: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160' fill='none' stroke='%23000' stroke-width='1'%3E%3Cpath d='M0 20c30-14 50 10 80 0s50-14 80 0M0 52c30-14 50 10 80 0s50-14 80 0M0 84c30-14 50 10 80 0s50-14 80 0M0 116c30-14 50 10 80 0s50-14 80 0M0 148c30-14 50 10 80 0s50-14 80 0'/%3E%3C/svg%3E");
  --i-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='10'/%3E%3Cpath d='M12 8v4M12 16h.01'/%3E%3C/svg%3E");
  --i-warn: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01'/%3E%3C/svg%3E");
  --i-ok: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='10'/%3E%3Cpath d='m9 12 2 2 4-4'/%3E%3C/svg%3E");
  --i-info: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='10'/%3E%3Cpath d='M12 16v-4M12 8h.01'/%3E%3C/svg%3E");
  --i-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect width='18' height='11' x='3' y='11' rx='2'/%3E%3Cpath d='M7 11V7a5 5 0 0 1 10 0v4'/%3E%3C/svg%3E");
  --i-chevron: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23646978' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
}

/* Tema scuro: segue il sistema, salvo scelta esplicita con data-theme */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --bg: #0D1015; --surface: #151A21; --surface-2: #1C222B; --surface-sunk: #0A0D11;
    --line: #29313C; --line-strong: #66727F;
    --ink: #ECEEF2; --ink-2: #A9B0BC; --ink-3: #8A93A0;
    --brand: #FF6B78; --brand-hover: #FF8A94; --brand-press: #FF4D5D; --brand-soft: #3A141A; --on-brand: #1A0508;
    --focus: #7AA2FF; --focus-ring: rgb(122 162 255 / .28);
    --night: #1B2029; --night-2: #262C37; --on-night: #ECEEF2;
    --zN: #8E9BFF; --zN-soft: #1E2240; --zN-ink: #8E9BFF;
    --zE: #F2A24A; --zE-soft: #2E2112; --zE-ink: #F2A24A;
    --zS: #45C79A; --zS-soft: #102A22; --zS-ink: #45C79A;
    --zO: #9BDCFF; --zO-soft: #10263A; --zO-ink: #9BDCFF;
    --on-zone: #10131A;
    --urban: #A9B0BC; --urban-soft: #1C222B;
    --ok: #4ADE80; --ok-soft: #13261B;
    --warn: #FBBF24; --warn-soft: #2A2009;
    --bad: #F87171; --bad-soft: #2E1416;
    --sh-1: 0 1px 2px rgb(0 0 0 / .4);
    --sh-2: 0 4px 14px rgb(0 0 0 / .45), 0 1px 3px rgb(0 0 0 / .4);
    --sh-3: 0 18px 44px rgb(0 0 0 / .55), 0 4px 12px rgb(0 0 0 / .4);
    --i-chevron: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238A93A0' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  }
}
/* Copia identica del blocco scuro, per chi forzerà il tema in futuro */
:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #0D1015; --surface: #151A21; --surface-2: #1C222B; --surface-sunk: #0A0D11;
  --line: #29313C; --line-strong: #66727F;
  --ink: #ECEEF2; --ink-2: #A9B0BC; --ink-3: #8A93A0;
  --brand: #FF6B78; --brand-hover: #FF8A94; --brand-press: #FF4D5D; --brand-soft: #3A141A; --on-brand: #1A0508;
  --focus: #7AA2FF; --focus-ring: rgb(122 162 255 / .28);
  --night: #1B2029; --night-2: #262C37; --on-night: #ECEEF2;
  --zN: #8E9BFF; --zN-soft: #1E2240; --zN-ink: #8E9BFF;
  --zE: #F2A24A; --zE-soft: #2E2112; --zE-ink: #F2A24A;
  --zS: #45C79A; --zS-soft: #102A22; --zS-ink: #45C79A;
  --zO: #9BDCFF; --zO-soft: #10263A; --zO-ink: #9BDCFF;
  --on-zone: #10131A;
  --urban: #A9B0BC; --urban-soft: #1C222B;
  --ok: #4ADE80; --ok-soft: #13261B;
  --warn: #FBBF24; --warn-soft: #2A2009;
  --bad: #F87171; --bad-soft: #2E1416;
  --sh-1: 0 1px 2px rgb(0 0 0 / .4);
  --sh-2: 0 4px 14px rgb(0 0 0 / .45), 0 1px 3px rgb(0 0 0 / .4);
  --sh-3: 0 18px 44px rgb(0 0 0 / .55), 0 4px 12px rgb(0 0 0 / .4);
  --i-chevron: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238A93A0' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
}

/* Fetta corrente: si imposta con data-zone="N|E|S|O" su qualsiasi contenitore
   (o con la classe z-N ecc. sui tracciati Leaflet). Sostituisce gli style="--c:..." inline. */
[data-zone="N"], .z-N { --z: var(--zN); --z-soft: var(--zN-soft); --z-ink: var(--zN-ink); }
[data-zone="E"], .z-E { --z: var(--zE); --z-soft: var(--zE-soft); --z-ink: var(--zE-ink); }
[data-zone="S"], .z-S { --z: var(--zS); --z-soft: var(--zS-soft); --z-ink: var(--zS-ink); }
[data-zone="O"], .z-O { --z: var(--zO); --z-soft: var(--zO-soft); --z-ink: var(--zO-ink); }

/* Rosa delle fette */
.rose-n { fill: var(--zN); } .rose-e { fill: var(--zE); }
.rose-s { fill: var(--zS); } .rose-o { fill: var(--zO); }
.rose-center { fill: var(--brand); stroke: var(--surface); stroke-width: 4; }
```

Perché questi colori: Nord indaco (montagne e notte), Est ocra (terra dell'entroterra), Sud smeraldo (colline e vigneti), Ovest blu (il mare di Durrës). Il rosso resta al marchio e alle azioni principali e non è mai il colore di una fetta, così non si confonde con l'errore.

---

## 3. Tipografia

### 3.1 Caricamento

In `index.html`, prima di `css/style.css`:

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600..800&family=Inter:wght@400..700&family=JetBrains+Mono:wght@500;700&display=swap">
```

URL verificato: risponde con le tre famiglie.

| Famiglia | Pesi | Ruolo |
|---|---|---|
| Bricolage Grotesque | 600, 700, 800 (variabile, asse opsz) | titoli, nome della fetta, marchio |
| Inter | 400, 500, 600, 700 (variabile) | tutto il testo, pulsanti, campi |
| JetBrains Mono | 500, 700 | codice viaggio, orari, PIN, lettere di bussola, timbri, contatori |

### 3.2 Scala

| Livello | Token | Mobile → desktop | Famiglia, peso | Interlinea, spaziatura |
|---|---|---|---|---|
| Display | `--fs-display` | 36 → 56 px | Bricolage 800 | 1.0, -0.02em |
| H1 | `--fs-h1` | 28 → 36 px | Bricolage 700 | 1.1, -0.015em |
| H2 | `--fs-h2` | 20 px | Bricolage 700 | 1.2, -0.01em |
| H3 | `--fs-h3` | 17 px | Inter 600 | 1.3 |
| Corpo | `--fs-body` | 16 px | Inter 400 | 1.55 |
| Lead | 1.125rem | 18 px | Inter 500 | 1.45 |
| Piccolo | `--fs-sm` | 14 px | Inter 400/500 | 1.45 |
| Etichetta | `--fs-xs` | 12 px | Inter 600, maiuscolo | 1.2, +0.08em |

### 3.3 Regole d'uso

- Un solo display per schermata: il nome della fetta nella missione, il titolo nell'ingresso.
- I titoli non vanno mai in maiuscolo; il maiuscolo spaziato è solo per le etichette (`.eyebrow`) e i timbri.
- Orari, codice e PIN sempre in mono con cifre tabellari, così le colonne della timeline si allineano.
- Corpo minimo 16 px nei campi, altrimenti iOS ingrandisce la pagina al tocco.
- Righe di testo lunghe al massimo 68 caratteri (`max-width: 68ch` sui paragrafi nelle card larghe).
- Grassetto solo per nomi di luoghi e persone, non per frasi intere.

---

## 4. Base, layout e componenti (CSS)

### 4.1 Base e layout

```css
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0; min-height: 100dvh;
  font: 400 var(--fs-body)/1.55 var(--font-body);
  color: var(--ink); background: var(--bg);
  -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
  -webkit-tap-highlight-color: transparent;
}
body.has-tabs { padding-bottom: calc(var(--tabbar-h) + var(--safe-b) + var(--s-6)); }

main { max-width: var(--content); margin: 0 auto; padding: var(--s-4) var(--gutter) var(--s-10); outline: none; }
@media (min-width: 1024px) {
  main[data-view="missione"], main[data-view="tappe"], main[data-view="rivela"], main[data-view="ingresso"] { max-width: var(--wide); }
}

h1, h2, h3 { margin: 0; color: var(--ink); text-wrap: balance; }
h1 { font: 700 var(--fs-h1)/1.1 var(--font-display); letter-spacing: -.015em; }
h2 { font: 700 var(--fs-h2)/1.2 var(--font-display); letter-spacing: -.01em; }
h3 { font: 600 var(--fs-h3)/1.3 var(--font-body); }
p { margin: 0; text-wrap: pretty; }
ul, ol { margin: 0; padding-left: 1.25em; }
a { color: var(--focus); text-underline-offset: 3px; }
small { font-size: var(--fs-sm); color: var(--ink-3); }
svg.icon { flex: none; width: 20px; height: 20px; }

.stack { display: grid; gap: var(--s-4); align-content: start; }
.stack.tight { gap: var(--s-1); }
.stack.loose { gap: var(--s-6); }
.row { display: flex; gap: var(--s-2); align-items: center; flex-wrap: wrap; }
.row > input { flex: 1 1 140px; }
.between { justify-content: space-between; flex-wrap: nowrap; }
.center { text-align: center; justify-items: center; }

.eyebrow { margin: 0; font: 600 var(--fs-xs)/1.2 var(--font-body); letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); }
.lead { font-size: 1.125rem; font-weight: 500; line-height: 1.45; color: var(--ink); }
.note, .hint { font-size: var(--fs-sm); color: var(--ink-3); }
.mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }

/* Intestazione di pagina (Tappe, Chat, Rivela) */
.page-head { display: grid; gap: var(--s-2); padding: var(--s-2) 0 var(--s-2); }
.page-head .row { gap: var(--s-2); }
.secret-note { display: inline-flex; align-items: center; gap: var(--s-2); font-size: var(--fs-sm); color: var(--ink-3); }
.secret-note::before { content: ""; width: 16px; height: 16px; background: currentColor; -webkit-mask: var(--i-lock) center/contain no-repeat; mask: var(--i-lock) center/contain no-repeat; }

/* Due colonne su desktop: contenuto + mappa fissa */
.split { display: grid; gap: var(--s-4); }
@media (min-width: 1024px) {
  .split { grid-template-columns: minmax(0, 1fr) 440px; gap: var(--s-6); align-items: start; }
  .split-aside { position: sticky; top: calc(var(--appbar-h) + var(--safe-t) + var(--s-4)); display: grid; gap: var(--s-4); }
}

.skip { position: absolute; left: -999px; top: var(--s-2); z-index: 2000; padding: var(--s-2) var(--s-4); background: var(--surface); color: var(--ink); border-radius: var(--r-sm); box-shadow: var(--sh-2); }
.skip:focus { left: var(--s-2); }
.sr { position: absolute !important; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; }
```

### 4.2 App bar (header)

Chiara, compatta, traslucida. Sinistra: rosa delle fette + nome. Destra: codice viaggio a forma di biglietto e pulsante d'uscita a sola icona. In demo, una seconda riga tratteggiata contiene il selettore del posto e l'orologio, così le funzioni di prova non si confondono con l'app vera.

```html
<header id="top" class="appbar">
  <a class="brand" href="#/"><svg class="rose brand-mark">...</svg><span>Dispersi in Albania</span></a>
  <div class="appbar-actions">
    <button class="trip-code" type="button" aria-label="Copia il codice del viaggio ue4b72">[Copy] <span>ue4b72</span></button>
    <button class="btn btn--ghost btn--icon" type="button" aria-label="Esci dal viaggio">[LogOut]</button>
  </div>
  <div class="demo-bar"><span class="demo-tag">Demo</span><label class="sr" for="who">Sei</label><select id="who">...</select><p class="clockbar">...</p></div>
</header>
```

```css
.appbar {
  position: sticky; top: 0; z-index: 900;
  display: flex; flex-wrap: wrap; align-items: center; column-gap: var(--s-2);
  padding: var(--safe-t) var(--gutter) 0;
  background: color-mix(in srgb, var(--bg) 86%, transparent);
  -webkit-backdrop-filter: saturate(1.4) blur(14px); backdrop-filter: saturate(1.4) blur(14px);
  border-bottom: 1px solid var(--line);
}
.brand {
  display: inline-flex; align-items: center; gap: var(--s-2);
  min-height: var(--appbar-h); margin-right: auto;
  font: 800 1.0625rem/1 var(--font-display); letter-spacing: -.01em;
  color: var(--ink); text-decoration: none; white-space: nowrap;
}
.brand-mark { width: 28px; height: 28px; }
.appbar-actions { display: flex; align-items: center; gap: var(--s-1); }
.trip-code {
  display: inline-flex; align-items: center; gap: 6px;
  min-height: 44px; padding: 0 var(--s-3);
  border: 1.5px dashed var(--line-strong); border-radius: var(--r-sm);
  background: var(--surface); color: var(--ink);
  font: 700 var(--fs-sm)/1 var(--font-mono); letter-spacing: .08em; cursor: pointer;
}
.trip-code svg { width: 16px; height: 16px; color: var(--ink-3); }
.trip-code:hover { border-style: solid; }
.demo-bar {
  flex-basis: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2);
  margin: 0 0 var(--s-2); padding: var(--s-2) var(--s-3);
  border: 1.5px dashed var(--warn); border-radius: var(--r-md);
  background: var(--warn-soft); color: var(--warn); font-size: var(--fs-sm); font-weight: 600;
}
.demo-tag { font: 700 var(--fs-xs)/1 var(--font-mono); letter-spacing: .12em; text-transform: uppercase; }
.demo-bar select { flex: 1 1 180px; min-height: 44px; font-size: var(--fs-sm); }
.clockbar { flex-basis: 100%; font: 500 var(--fs-xs)/1.3 var(--font-mono); color: var(--warn); }
@media (max-width: 380px) { .brand span { font-size: 1rem; } }
```

### 4.3 Navigazione principale

Tab bar in basso su mobile con icona sopra l'etichetta e pillola di stato dietro l'icona attiva. Da 1024 px la stessa `nav` sale nell'app bar, centrata, come controllo segmentato: nessun cambio di HTML.

```html
<nav id="tabs" aria-label="Sezioni">
  <a class="tabbtn" href="#/missione" aria-current="page">[Compass]<span>Missione</span></a>
  <a class="tabbtn" href="#/tappe">[Route]<span>Tappe</span></a>
  <a class="tabbtn" href="#/chat">[Sparkles]<span>Chat AI</span></a>
  <a class="tabbtn" href="#/rivela">[Eye]<span>Rivela</span></a>
</nav>
```

```css
nav#tabs {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 1000;
  display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--s-1);
  padding: var(--s-1) var(--s-2) calc(var(--s-1) + var(--safe-b));
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px);
  border-top: 1px solid var(--line);
}
nav#tabs[hidden] { display: none; }
.tabbtn {
  position: relative; display: grid; justify-items: center; align-content: center; gap: 4px;
  min-height: 56px; border-radius: var(--r-md);
  color: var(--ink-3); text-decoration: none;
  font: 600 var(--fs-xs)/1.2 var(--font-body); letter-spacing: .01em;
  transition: color var(--t-base) var(--ease-out);
}
.tabbtn::before {
  content: ""; position: absolute; top: 6px; left: 50%; width: 56px; height: 30px; margin-left: -28px;
  border-radius: var(--r-pill); background: var(--brand-soft);
  opacity: 0; transform: scaleX(.5);
  transition: opacity var(--t-base) var(--ease-out), transform var(--t-slow) var(--ease-spring);
}
.tabbtn svg, .tabbtn span { position: relative; }
.tabbtn svg { width: 24px; height: 24px; stroke-width: 1.75; }
.tabbtn[aria-current="page"] { color: var(--brand); }
.tabbtn[aria-current="page"]::before { opacity: 1; transform: none; }
.tabbtn[aria-current="page"] svg { stroke-width: 2.25; }
@media (hover: hover) { .tabbtn:hover { color: var(--ink); } }

@media (min-width: 1024px) {
  body.has-tabs { padding-bottom: var(--s-10); }
  nav#tabs {
    top: var(--safe-t); bottom: auto; left: 50%; right: auto; transform: translateX(-50%);
    height: var(--appbar-h); padding: 0; grid-template-columns: repeat(4, auto); align-items: center;
    background: none; border: 0; -webkit-backdrop-filter: none; backdrop-filter: none;
  }
  .tabbtn { grid-auto-flow: column; gap: var(--s-2); min-height: 40px; padding: 0 var(--s-4); font-size: var(--fs-sm); }
  .tabbtn svg { width: 18px; height: 18px; }
  .tabbtn::before { inset: 0; top: 0; left: 0; width: auto; height: auto; margin: 0; }
}
```

### 4.4 Card

```css
.card {
  background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-lg);
  padding: var(--s-5); box-shadow: var(--sh-1);
}
.card > * + * { margin-top: var(--s-3); }
.card.stack > * + * { margin-top: 0; }
.card--flat { background: var(--surface-2); border-color: transparent; box-shadow: none; }
.card-head { display: flex; align-items: center; gap: var(--s-3); }
.card-icon {
  display: grid; place-items: center; flex: none; width: 40px; height: 40px;
  border-radius: var(--r-sm); background: var(--z-soft, var(--surface-2)); color: var(--z-ink, var(--ink-2));
}

/* Carta della missione: la fetta a tutto colore */
.mission-card {
  position: relative; isolation: isolate; overflow: hidden;
  display: grid; gap: var(--s-3);
  padding: var(--s-6) var(--s-5) var(--s-5);
  border-radius: var(--r-xl); background: var(--z); color: var(--on-zone);
  box-shadow: var(--sh-2);
}
.mission-card::before {
  content: ""; position: absolute; inset: 0; z-index: -1; background: currentColor; opacity: .14;
  -webkit-mask: var(--topo) 0 0/160px 160px repeat; mask: var(--topo) 0 0/160px 160px repeat;
}
.mission-card .eyebrow { color: inherit; opacity: .85; }
.mission-card h1 { color: inherit; font: 800 var(--fs-display)/1 var(--font-display); letter-spacing: -.02em; }
.mission-card .lead { color: inherit; }
.mission-top { display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); }
.zone-disc {
  display: grid; place-items: center; flex: none; width: 56px; height: 56px;
  border: 2px solid currentColor; border-radius: 50%;
  font: 700 1.375rem/1 var(--font-mono);
}
.mission-meta { display: flex; flex-wrap: wrap; gap: var(--s-2); }
.meta-pill {
  display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 var(--s-3);
  border-radius: var(--r-pill); background: rgb(255 255 255 / .16); color: inherit;
  font: 600 var(--fs-sm)/1 var(--font-body);
}
:root[data-theme="dark"] .meta-pill { background: rgb(0 0 0 / .12); }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .meta-pill { background: rgb(0 0 0 / .12); } }
.meta-pill .mono { font-weight: 700; }
.meta-pill svg { width: 16px; height: 16px; }

/* Timbro (Riservato, Segreto) */
.stamp {
  display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px;
  border: 2px solid currentColor; border-radius: var(--r-xs);
  font: 700 var(--fs-xs)/1 var(--font-mono); letter-spacing: .16em; text-transform: uppercase;
  transform: rotate(-6deg); opacity: .92; white-space: nowrap;
}
.stamp::before { content: ""; width: 12px; height: 12px; background: currentColor; -webkit-mask: var(--i-lock) center/contain no-repeat; mask: var(--i-lock) center/contain no-repeat; }
```

### 4.5 Pulsanti

```css
.btn {
  --btn-bg: var(--brand); --btn-fg: var(--on-brand); --btn-bd: transparent; --btn-bg-hover: var(--brand-hover);
  display: inline-flex; align-items: center; justify-content: center; gap: var(--s-2);
  min-height: 48px; padding: 0 var(--s-5);
  border: 1.5px solid var(--btn-bd); border-radius: var(--r-md);
  background: var(--btn-bg); color: var(--btn-fg);
  font: 600 1rem/1.2 var(--font-body); letter-spacing: -.005em; text-decoration: none; text-align: center;
  cursor: pointer; user-select: none;
  transition: background-color var(--t-fast) var(--ease-out), border-color var(--t-fast) var(--ease-out), transform var(--t-fast) var(--ease-out);
}
.btn svg { width: 20px; height: 20px; flex: none; }
@media (hover: hover) { .btn:hover:not(:disabled) { background: var(--btn-bg-hover); } }
.btn:active:not(:disabled) { transform: scale(.98); }
.btn:disabled, .btn[aria-disabled="true"] { opacity: .45; cursor: not-allowed; }

.btn--primary { /* valori di default */ }
.btn--secondary { --btn-bg: var(--surface); --btn-fg: var(--ink); --btn-bd: var(--line-strong); --btn-bg-hover: var(--surface-2); }
.btn--ghost { --btn-bg: transparent; --btn-fg: var(--ink-2); --btn-bd: transparent; --btn-bg-hover: var(--surface-2); }
.btn--danger { --btn-bg: var(--bad-soft); --btn-fg: var(--bad); --btn-bd: transparent; --btn-bg-hover: var(--bad-soft); }
@media (hover: hover) { .btn--danger:hover:not(:disabled) { border-color: var(--bad); } .btn--ghost.is-danger:hover { color: var(--bad); } }

.btn--lg { min-height: 56px; padding: 0 var(--s-6); font-size: 1.0625rem; border-radius: var(--r-lg); }
.btn--sm { min-height: 44px; padding: 0 var(--s-3); font-size: var(--fs-sm); border-radius: var(--r-sm); }
.btn--block { width: 100%; }
.btn--icon { width: 44px; min-height: 44px; padding: 0; border-radius: var(--r-pill); }
.btn.is-loading svg.spin { animation: spin 1s linear infinite; }

.actions { display: grid; gap: var(--s-2); }
@media (min-width: 420px) { .actions { grid-template-columns: 1fr 1fr; } }
```

Regole: un solo primario per schermata; il secondario affianca il primario ("Chiedi all'AI" accanto a "Pianifica le tappe"); il ghost per azioni di poco peso ("Non sono io, cambia posto", "Togli"); il pericolo solo per azioni che fanno perdere dati (oggi nessuna; "Esci" resta ghost).

### 4.6 Campi e ricerca

```css
label, .label { font: 600 var(--fs-sm)/1.3 var(--font-body); color: var(--ink); }
.field { display: grid; gap: var(--s-2); }
input:not([type="radio"]):not([type="checkbox"]), select, textarea {
  width: 100%; min-height: 48px; padding: 12px 14px;
  font: 400 1rem/1.4 var(--font-body); color: var(--ink);
  background: var(--surface); border: 1.5px solid var(--line-strong); border-radius: var(--r-md);
  transition: border-color var(--t-fast) var(--ease-out), box-shadow var(--t-fast) var(--ease-out);
}
::placeholder { color: var(--ink-3); opacity: 1; }
input:focus-visible, select:focus-visible, textarea:focus-visible { outline: none; border-color: var(--focus); box-shadow: 0 0 0 4px var(--focus-ring); }
input:disabled, select:disabled, textarea:disabled { background: var(--surface-2); color: var(--ink-3); border-color: var(--line); }
[aria-invalid="true"] { border-color: var(--bad) !important; }
select { appearance: none; padding-right: 44px; background: var(--surface) var(--i-chevron) right 12px center/20px no-repeat; }
textarea { min-height: 96px; resize: vertical; }
input[type="time"], .input--mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; font-weight: 500; }
.input--code { font: 700 1.375rem/1 var(--font-mono); letter-spacing: .14em; text-align: center; }
.input--pin { font: 700 1.5rem/1 var(--font-mono); letter-spacing: .5em; text-align: center; }
.input--quiet { border-color: transparent; background: var(--surface-2); }

/* Ricerca con icona */
.search-row { display: flex; gap: var(--s-2); }
.search { position: relative; flex: 1; }
.search > svg { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); width: 20px; height: 20px; color: var(--ink-3); pointer-events: none; }
.search input { padding-left: 44px; border-radius: var(--r-pill); }
.search-row .btn { border-radius: var(--r-pill); }

/* Risultati e idee rapide */
.results { list-style: none; margin: 0; padding: 0; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-md); overflow: hidden; }
.results li + li { border-top: 1px solid var(--line); }
.result {
  display: grid; grid-template-columns: 20px minmax(0, 1fr) 20px; align-items: center; gap: var(--s-3);
  width: 100%; min-height: 56px; padding: var(--s-3) var(--s-4);
  background: none; border: 0; text-align: left; font: inherit; color: inherit; cursor: pointer;
}
.result > svg { color: var(--ink-3); width: 20px; height: 20px; }
.result > svg:last-child { color: var(--brand); }
.result strong { display: block; font-weight: 600; }
.result small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (hover: hover) { .result:hover { background: var(--surface-2); } }

/* Scelta del posto (radio a card) */
fieldset { border: 0; padding: 0; margin: 0; display: grid; gap: var(--s-2); min-width: 0; }
legend { padding: 0; margin-bottom: var(--s-2); font: 700 var(--fs-h3)/1.3 var(--font-body); }
.choice {
  display: flex; align-items: center; gap: var(--s-3); min-height: 56px; padding: var(--s-2) var(--s-4);
  border: 1.5px solid var(--line); border-radius: var(--r-md); background: var(--surface);
  font-weight: 600; cursor: pointer; transition: border-color var(--t-fast), background-color var(--t-fast);
}
.choice input { appearance: none; flex: none; width: 22px; height: 22px; margin: 0; border: 2px solid var(--line-strong); border-radius: 50%; background: var(--surface); }
.choice input:checked { border-color: var(--brand); background: var(--brand); box-shadow: inset 0 0 0 4px var(--surface); }
.choice:has(input:checked) { border-color: var(--brand); background: var(--brand-soft); }
.choice:has(input:focus-visible) { outline: 2.5px solid var(--focus); outline-offset: 2px; }
.choice:has(input:disabled) { opacity: .55; cursor: not-allowed; }
.choice small { margin-left: auto; font-weight: 500; }

/* Controllo segmentato (Entra / Crea) */
.segmented { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; background: var(--surface-2); border-radius: var(--r-pill); }
.segmented [role="tab"] {
  min-height: 44px; border: 0; border-radius: var(--r-pill); background: transparent;
  color: var(--ink-2); font: 600 var(--fs-sm)/1 var(--font-body); cursor: pointer;
  transition: background-color var(--t-base) var(--ease-out), color var(--t-base) var(--ease-out);
}
.segmented [role="tab"][aria-selected="true"] { background: var(--surface); color: var(--ink); box-shadow: var(--sh-1); }

/* Sezioni apribili (Idee rapide) */
.disclosure { border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); }
.disclosure > summary {
  display: flex; align-items: center; justify-content: space-between; gap: var(--s-3);
  min-height: 56px; padding: 0 var(--s-5); list-style: none; cursor: pointer; font-weight: 600;
}
.disclosure > summary::-webkit-details-marker { display: none; }
.disclosure > summary::after { content: ""; width: 20px; height: 20px; background: var(--i-chevron) center/contain no-repeat; transition: transform var(--t-base) var(--ease-out); }
.disclosure[open] > summary::after { transform: rotate(180deg); }
.disclosure > :not(summary) { margin: 0 var(--s-4) var(--s-4); }
```

### 4.7 Chip e tag di zona

```css
.chips { display: flex; flex-wrap: wrap; gap: var(--s-2); }
.chips--scroll {
  flex-wrap: nowrap; overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: none;
  margin-inline: calc(var(--gutter) * -1); padding: 2px var(--gutter);
}
.chips--scroll::-webkit-scrollbar { display: none; }
.chip {
  display: inline-flex; align-items: center; gap: 6px; flex: none; scroll-snap-align: start;
  min-height: 44px; padding: 0 var(--s-4);
  border: 1.5px solid var(--line); border-radius: var(--r-pill); background: var(--surface);
  color: var(--ink); font: 500 var(--fs-sm)/1.2 var(--font-body); white-space: nowrap; cursor: pointer;
  transition: border-color var(--t-fast), background-color var(--t-fast);
}
.chip svg { width: 16px; height: 16px; color: var(--ink-3); }
@media (hover: hover) { .chip:hover { border-color: var(--line-strong); background: var(--surface-2); } }

.zone-tag {
  display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px 0 4px;
  border-radius: var(--r-pill); background: var(--z-soft); color: var(--z-ink);
  font: 600 var(--fs-sm)/1 var(--font-body); white-space: nowrap;
}
.zone-letter {
  display: grid; place-items: center; flex: none; width: 20px; height: 20px; border-radius: 50%;
  background: var(--z); color: var(--on-zone); font: 700 .6875rem/1 var(--font-mono);
}
.zone-tag--solid { background: var(--z); color: var(--on-zone); }
.zone-tag--solid .zone-letter { background: var(--on-zone); color: var(--z); }
```

Il tag zona contiene sempre lettera e nome: `<span class="zone-tag" data-zone="O"><span class="zone-letter">O</span>Ovest</span>`.

### 4.8 Badge di stato della tappa

| Livello (`check.level`) | Classe | Icona Lucide | Testo |
|---|---|---|---|
| `dentro` | `status status--ok` | `CircleCheck` | In zona |
| `urbana` | `status status--ok` | `Building2` | Fascia urbana |
| `confine` | `status status--warn` | `TriangleAlert` | Sul confine |
| `fuori` | `status status--bad` | `CircleX` | Fuori zona |

```css
.status {
  display: inline-flex; align-items: center; gap: 4px; flex: none;
  height: 24px; padding: 0 8px 0 6px; border-radius: var(--r-pill);
  font: 600 var(--fs-xs)/1 var(--font-body); white-space: nowrap;
}
.status svg { width: 14px; height: 14px; stroke-width: 2.25; }
.status--ok { background: var(--ok-soft); color: var(--ok); }
.status--warn { background: var(--warn-soft); color: var(--warn); }
.status--bad { background: var(--bad-soft); color: var(--bad); }
```

### 4.9 Lista tappe: timeline verticale

Due varianti: in lettura (rivelazione, proposta AI) con colonna degli orari a sinistra; in modifica (editor) con l'orario dentro la card, perché un campo `time` non sta in 64 px.

```html
<!-- Lettura -->
<ol class="timeline" data-zone="O">
  <li class="tl-item tl-item--marker"><span class="tl-time">09:00</span><span class="tl-rail"><span class="tl-dot">[House]</span></span><div class="tl-body">Partenza da Tirana</div></li>
  <li class="tl-item"><span class="tl-time">10:30</span><span class="tl-rail"><span class="tl-dot">1</span></span>
    <div class="tl-body"><div class="tl-title"><strong>Durrës, anfiteatro</strong><span class="status status--ok">...</span></div><p class="tl-note">Colazione vista mare</p></div></li>
  <li class="tl-item tl-item--marker"><span class="tl-time">15:00</span><span class="tl-rail"><span class="tl-dot">[Car]</span></span><div class="tl-body">Fine turno: consegna dell'auto</div></li>
</ol>

<!-- Modifica -->
<ol class="timeline timeline--edit" data-zone="O">
  <li class="tl-item"><span class="tl-rail"><span class="tl-dot">1</span></span>
    <div class="tl-body">
      <div class="tl-title"><label class="sr" for="t0">Orario di Durrës</label><input id="t0" class="time-pill" type="time"><span class="status status--ok">...</span>
        <button class="btn btn--ghost btn--icon is-danger tl-remove" aria-label="Togli Durrës">[Trash2]</button></div>
      <strong class="tl-name">Durrës, anfiteatro</strong>
      <label class="sr" for="o0">Note su Durrës</label><input id="o0" class="input--quiet" type="text" placeholder="Note (pranzo, cosa vedere...)">
    </div></li>
</ol>
```

```css
.timeline { list-style: none; margin: 0; padding: 0; display: grid; }
.tl-item { position: relative; display: grid; grid-template-columns: 52px 28px minmax(0, 1fr); column-gap: var(--s-3); padding-bottom: var(--s-4); }
.tl-item:last-child { padding-bottom: 0; }
.timeline--edit .tl-item { grid-template-columns: 28px minmax(0, 1fr); }

.tl-time { padding-top: 10px; text-align: right; font: 700 var(--fs-sm)/1.2 var(--font-mono); font-variant-numeric: tabular-nums; color: var(--ink); }
.tl-rail { position: relative; display: flex; justify-content: center; }
.tl-rail::before {
  content: ""; position: absolute; left: 50%; top: 0; bottom: calc(var(--s-4) * -1); width: 2px; margin-left: -1px;
  background: var(--z, var(--line-strong)); opacity: .35;
}
.tl-item:first-child .tl-rail::before { top: 20px; }
.tl-item:last-child .tl-rail::before { bottom: auto; height: 20px; }
.tl-item:only-child .tl-rail::before { display: none; }
.tl-dot {
  position: relative; z-index: 1; display: grid; place-items: center;
  width: 28px; height: 28px; margin-top: 6px; border-radius: 50%;
  background: var(--z, var(--ink)); color: var(--on-zone);
  font: 700 .8125rem/1 var(--font-mono); box-shadow: 0 0 0 4px var(--bg);
}
.tl-dot svg { width: 14px; height: 14px; }
.tl-body {
  min-width: 0; display: grid; gap: var(--s-2);
  padding: var(--s-3) var(--s-4); background: var(--surface);
  border: 1px solid var(--line); border-radius: var(--r-md); box-shadow: var(--sh-1);
}
.tl-title { display: flex; align-items: center; gap: var(--s-2); justify-content: space-between; }
.tl-title strong, .tl-name { font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
.tl-note { font-size: var(--fs-sm); color: var(--ink-2); }
.tl-remove { margin-left: auto; margin-right: calc(var(--s-2) * -1); }

/* Punti fissi: partenza e consegna */
.tl-item--marker .tl-dot { background: var(--surface); color: var(--ink-2); box-shadow: 0 0 0 2px var(--line-strong), 0 0 0 6px var(--bg); }
.tl-item--marker .tl-body { padding: 8px 0; background: none; border: 0; box-shadow: none; font-size: var(--fs-sm); color: var(--ink-2); }
.tl-item--marker .tl-time { color: var(--ink-3); }

.time-pill {
  width: auto !important; min-height: 44px !important; padding: 0 12px !important;
  border: 0 !important; border-radius: var(--r-pill) !important; background: var(--z-soft) !important; color: var(--z-ink) !important;
  font: 700 var(--fs-sm)/1 var(--font-mono) !important;
}
.tl-item.is-new .tl-body { animation: rise var(--t-slow) var(--ease-out) both; }
```

### 4.10 Chat AI: bolle e campo di invio

Le classi `bubble user`, `bubble ai`, `bubble err` restano (vengono da `m.role`): cambia solo il CSS.

```css
.chat { display: grid; gap: var(--s-3); }
.chat-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--s-3); }

.log {
  display: flex; flex-direction: column; gap: var(--s-2);
  min-height: 40dvh; padding: var(--s-2) 0; overflow-y: auto; overscroll-behavior: contain;
}
.bubble {
  max-width: min(85%, 560px); padding: 10px 14px; border-radius: 20px;
  font-size: .9375rem; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere;
  animation: bubble-in var(--t-base) var(--ease-out) both;
}
.bubble.user { align-self: flex-end; background: var(--ink); color: var(--bg); border-bottom-right-radius: 6px; }
.bubble.ai { align-self: flex-start; background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-bottom-left-radius: 6px; box-shadow: var(--sh-1); }
.bubble.err {
  align-self: stretch; max-width: none; display: grid; grid-template-columns: 20px 1fr; gap: var(--s-3);
  background: var(--bad-soft); color: var(--bad); border-radius: var(--r-md); font-weight: 500;
}
.bubble.err::before { content: ""; width: 20px; height: 20px; background: currentColor; -webkit-mask: var(--i-alert) center/contain no-repeat; mask: var(--i-alert) center/contain no-repeat; }
.bubble.typing { display: inline-flex; gap: 4px; align-items: center; padding: 14px 16px; }
.bubble.typing span { width: 6px; height: 6px; border-radius: 50%; background: var(--ink-3); animation: typing 1.2s infinite var(--ease-in-out); }
.bubble.typing span:nth-child(2) { animation-delay: .15s; }
.bubble.typing span:nth-child(3) { animation-delay: .3s; }

.composer {
  position: sticky; bottom: calc(var(--tabbar-h) + var(--safe-b) + var(--s-2)); z-index: 5;
  display: flex; align-items: flex-end; gap: var(--s-2); padding: 6px;
  background: var(--surface); border: 1.5px solid var(--line-strong); border-radius: var(--r-xl); box-shadow: var(--sh-2);
}
.composer:focus-within { border-color: var(--focus); box-shadow: 0 0 0 4px var(--focus-ring), var(--sh-2); }
.composer textarea {
  flex: 1; min-height: 44px; max-height: 160px; padding: 10px 12px;
  border: 0 !important; background: transparent; box-shadow: none !important; resize: none;
}
.composer textarea:focus-visible { outline: none; }
.composer .btn--icon { flex: none; }
@media (min-width: 1024px) { .composer { bottom: var(--s-4); } }
```

### 4.11 Stato vuoto, caricamento, avvisi e toast

```css
.empty {
  display: grid; justify-items: center; gap: var(--s-2); text-align: center;
  padding: var(--s-8) var(--s-5); border: 2px dashed var(--line); border-radius: var(--r-lg); color: var(--ink-2);
}
.empty-icon {
  display: grid; place-items: center; width: 56px; height: 56px; margin-bottom: var(--s-1);
  border-radius: 50%; background: var(--z-soft, var(--surface-2)); color: var(--z-ink, var(--ink-2));
}
.empty-icon svg { width: 28px; height: 28px; }
.empty h3 { font: 700 var(--fs-h3)/1.3 var(--font-display); }
.empty p { max-width: 34ch; font-size: var(--fs-sm); }
.empty .btn { margin-top: var(--s-2); }
.state-screen { min-height: 60dvh; place-content: center; border: 0; }

.skeleton {
  display: block; height: 16px; border-radius: var(--r-xs);
  background: linear-gradient(90deg, var(--surface-2) 0%, var(--surface-sunk) 50%, var(--surface-2) 100%) 0 0/200% 100%;
  animation: shimmer 1.4s linear infinite;
}
.skeleton--card { height: 72px; border-radius: var(--r-md); }

/* Avviso in linea: l'icona è in CSS, così funziona anche con textContent */
.alert {
  display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: var(--s-3); align-items: start;
  padding: var(--s-3) var(--s-4); border-radius: var(--r-md);
  background: var(--bad-soft); color: var(--bad); font-size: var(--fs-sm); font-weight: 500; line-height: 1.45;
}
.alert::before { content: ""; width: 20px; height: 20px; background: currentColor; -webkit-mask: var(--i-alert) center/contain no-repeat; mask: var(--i-alert) center/contain no-repeat; }
.alert:empty { display: none; }
.alert--warn { background: var(--warn-soft); color: var(--warn); }
.alert--warn::before { -webkit-mask-image: var(--i-warn); mask-image: var(--i-warn); }
.alert--ok { background: var(--ok-soft); color: var(--ok); }
.alert--ok::before { -webkit-mask-image: var(--i-ok); mask-image: var(--i-ok); }
.alert--info { background: var(--surface-2); color: var(--ink-2); }
.alert--info::before { -webkit-mask-image: var(--i-info); mask-image: var(--i-info); }
.alert > :is(div, ul, p) { min-width: 0; }
.alert ul { padding-left: 1.1em; display: grid; gap: var(--s-1); }
.alert .chips { margin-top: var(--s-2); }

/* Toast: conferme brevi (codice copiato, piano salvato) */
.toast-region {
  position: fixed; left: 50%; bottom: calc(var(--tabbar-h) + var(--safe-b) + var(--s-3)); transform: translateX(-50%);
  z-index: 1100; display: grid; gap: var(--s-2); width: min(100% - 2 * var(--gutter), 420px); pointer-events: none;
}
body:not(.has-tabs) .toast-region { bottom: calc(var(--safe-b) + var(--s-4)); }
.toast {
  pointer-events: auto; display: flex; align-items: center; gap: var(--s-3);
  padding: var(--s-3) var(--s-4); border-radius: var(--r-md);
  background: var(--ink); color: var(--bg); box-shadow: var(--sh-3);
  font: 500 var(--fs-sm)/1.4 var(--font-body);
  animation: toast-in var(--t-slow) var(--ease-out) both;
}
.toast svg { width: 18px; height: 18px; }
.toast.is-leaving { animation: toast-out var(--t-base) var(--ease-in-out) both; }
.toast--error svg { color: var(--bad-soft); }
```

Toast: un `<div class="toast-region" role="status" aria-live="polite">` fisso in `index.html`, dopo `nav`; helper `toast(testo, { icon })` in `dom.js` che aggiunge un `.toast`, dopo 2600 ms mette `.is-leaving` e lo rimuove a fine animazione. Usarlo per "Codice copiato", "Piano salvato", "Tappa aggiunta". Gli errori che richiedono un'azione restano `.alert` in linea, vicino al punto in cui si risolvono.

### 4.12 Contatore messaggi AI

```html
<div class="ai-meter" role="status" data-level="ok">
  <span class="ai-meter-label">Messaggi AI</span>
  <span class="ai-meter-count"><b>12</b> su 80</span>
  <span class="ai-meter-bar" aria-hidden="true"><span style="--p: .15"></span></span>
</div>
```

```css
.ai-meter { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 6px var(--s-3); min-width: 132px; }
.ai-meter-label { font: 600 var(--fs-xs)/1.2 var(--font-body); letter-spacing: .06em; text-transform: uppercase; color: var(--ink-3); }
.ai-meter-count { font: 500 var(--fs-xs)/1 var(--font-mono); color: var(--ink-2); }
.ai-meter-count b { font-weight: 700; color: var(--ink); }
.ai-meter-bar { grid-column: 1 / -1; height: 4px; border-radius: 2px; background: var(--surface-2); overflow: hidden; }
.ai-meter-bar > span { display: block; height: 100%; width: calc(var(--p, 0) * 100%); border-radius: inherit; background: var(--ink-2); transition: width var(--t-slow) var(--ease-out); }
.ai-meter[data-level="low"] .ai-meter-bar > span { background: var(--warn); }
.ai-meter[data-level="out"] .ai-meter-bar > span { background: var(--bad); }
.ai-meter[data-level="out"] .ai-meter-count b { color: var(--bad); }
```

`data-level`: `ok` sotto il 75%, `low` dal 75%, `out` al 100% (in quel caso il campo di invio va disabilitato e sotto compare un `.alert--info` "Hai finito i messaggi AI per questo viaggio").

### 4.13 Animazioni condivise

```css
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes rise { from { opacity: 0; transform: translateY(12px); } }
@keyframes bubble-in { from { opacity: 0; transform: translateY(6px) scale(.98); } }
@keyframes toast-in { from { opacity: 0; transform: translateY(12px) scale(.96); } }
@keyframes toast-out { to { opacity: 0; transform: translateY(8px); } }
@keyframes shimmer { to { background-position: -200% 0; } }
@keyframes typing { 0%, 80%, 100% { opacity: .3; transform: none; } 40% { opacity: 1; transform: translateY(-3px); } }
@keyframes pulse-soft { 50% { opacity: .45; } }
.screen-enter { animation: rise var(--t-slow) var(--ease-out) both; }
```

`main` riceve `.screen-enter` a ogni cambio di rotta (toglierla e rimetterla), così le schermate entrano con una leggera salita invece di comparire di colpo.

---

## 5. Schermata per schermata

Su ogni schermata: `main` riceve `data-view` con il nome della rotta (`ingresso`, `lobby`, `missione`, `tappe`, `chat`, `rivela`). Larghezza: 680 px per lettura e moduli, 1120 px per le schermate con mappa (vedi 4.1). Margine laterale 16 px fino a 768 px, poi 24 px (`--gutter: 24px` in una media query `min-width: 768px`).

### 5.1 Ingresso (crea o entra)

Gerarchia: identità del gioco, poi una sola decisione (entrare o creare), poi il modulo.

Mobile, dall'alto:
1. **Hero** `.hero` a fondo notte fisso (`--night`), testo `--on-night`, motivo topografico al 10%. Dentro: rosa delle fette 88 px, titolo "Dispersi in Albania" in display, sottotitolo (testo attuale), chip data "5-6 dicembre 2026, Tirana" (`.meta-pill`). Se demo: `.alert--info` sotto, non dentro l'hero.
2. **Controllo segmentato** "Entra in un viaggio" / "Crea un viaggio".
3. **Card modulo**: entra = codice (`.input--code`) e pulsante "Continua"; poi scelta del posto (`.choice`, con iniziale in `.avatar` a sinistra), PIN (`.input--pin`), "Entra" primario `btn--lg btn--block`. Crea = 4 campi nome con l'iniziale che si aggiorna in un piccolo `.avatar` dentro il campo, poi "Crea il viaggio".
4. **Viaggio creato**: il biglietto `.ticket` (vedi 5.2) con "Copia il codice" secondario e "Entra ora" primario.

Desktop (≥1024): griglia `1.1fr 1fr`, gap 48 px; hero a sinistra alto quanto il viewport meno l'app bar, rosa 160 px; modulo a destra largo al massimo 440 px, centrato verticalmente.

```css
.hero {
  position: relative; isolation: isolate; overflow: hidden; display: grid; gap: var(--s-4);
  padding: var(--s-8) var(--s-6); border-radius: var(--r-xl);
  background: var(--night); color: var(--on-night);
}
.hero::before { content: ""; position: absolute; inset: 0; z-index: -1; background: currentColor; opacity: .08; -webkit-mask: var(--topo) 0 0/160px repeat; mask: var(--topo) 0 0/160px repeat; }
.hero h1 { color: inherit; font: 800 var(--fs-display)/1 var(--font-display); letter-spacing: -.02em; }
.hero p { color: inherit; opacity: .82; max-width: 40ch; }
.hero .rose { width: 88px; height: 88px; }
.hero .rose-center { stroke: var(--night); }
.hero .meta-pill { background: rgb(255 255 255 / .1); }
.entry { display: grid; gap: var(--s-4); }
@media (min-width: 1024px) {
  .entry { grid-template-columns: 1.1fr 1fr; gap: var(--s-12); align-items: center; min-height: calc(100dvh - var(--appbar-h) - var(--s-16)); }
  .hero { min-height: 100%; align-content: end; padding: var(--s-12); }
  .hero .rose { width: 160px; height: 160px; }
  .entry-form { max-width: 440px; width: 100%; justify-self: center; }
}
.avatar {
  position: relative; display: grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: 50%;
  background: var(--surface-2); color: var(--ink-2); font: 700 1rem/1 var(--font-display);
}
```

### 5.2 Sala d'attesa

Gerarchia: chi manca (stato del gruppo), il codice da condividere, il pulsante "Estrai!".

1. Titolo `h1` "Sala d'attesa" + `.hint` "L'estrazione si fa una volta sola, quando ci siete tutti e 4."
2. **Biglietto** `.ticket`: etichetta "Codice viaggio", codice grande mono, divisore tratteggiato, riga "Tirana, 5-6 dicembre" a sinistra e pulsante "Copia" (secondario `btn--sm` con icona `Copy`) a destra. Il clic mostra il toast "Codice copiato".
3. **Equipaggio** `.crew`: griglia 2x2 su mobile, 4 colonne da 768 px. Ogni persona: avatar con iniziale, nome, stato ("Sei tu", "È dentro", "Non ancora entrato"). Chi è dentro: avatar pieno `--ink` e pallino verde; chi manca: bordo tratteggiato e avatar che pulsa piano.
4. Contatore "3 su 4 a bordo" sopra il pulsante, poi `btn--primary btn--lg btn--block` con icona `Dices`: disabilitato "Mancano 1 persone" diventa "Manca 1 persona" al singolare (correzione di testo da fare in `lobby.js`).
5. In fondo `btn--ghost btn--block` "Non sono io, cambia posto".

Desktop: tutto in colonna da 680 px centrata; il biglietto resta largo al massimo 420 px.

```css
.ticket {
  display: grid; gap: var(--s-3); justify-items: center; text-align: center;
  padding: var(--s-6) var(--s-5) var(--s-4); background: var(--surface); border-radius: var(--r-lg);
  filter: drop-shadow(0 4px 12px rgb(21 23 30 / .08));
  -webkit-mask: radial-gradient(circle 12px at 0 62%, #0000 98%, #000) left/51% 100% no-repeat, radial-gradient(circle 12px at 100% 62%, #0000 98%, #000) right/51% 100% no-repeat;
  mask: radial-gradient(circle 12px at 0 62%, #0000 98%, #000) left/51% 100% no-repeat, radial-gradient(circle 12px at 100% 62%, #0000 98%, #000) right/51% 100% no-repeat;
}
.ticket-code { font: 700 clamp(2rem, 9vw, 2.75rem)/1 var(--font-mono); letter-spacing: .16em; color: var(--ink); }
.ticket-divider { width: 100%; border: 0; border-top: 2px dashed var(--line); margin: var(--s-2) 0 0; }
.ticket-foot { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); font-size: var(--fs-sm); color: var(--ink-3); }
@media (min-width: 768px) { .ticket { max-width: 420px; justify-self: center; width: 100%; } }

.crew { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s-2); }
@media (min-width: 768px) { .crew { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
.crew li { display: flex; align-items: center; gap: var(--s-3); padding: var(--s-3); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); min-width: 0; }
.crew li.out { background: transparent; border-style: dashed; }
.crew .in .avatar { background: var(--ink); color: var(--bg); }
.crew .in .avatar::after { content: ""; position: absolute; right: -1px; bottom: -1px; width: 12px; height: 12px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 2px var(--surface); }
.crew .out .avatar { animation: pulse-soft 2s var(--ease-in-out) infinite; }
.crew-name { display: block; font-weight: 600; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.crew-state { display: block; font-size: var(--fs-xs); color: var(--ink-3); }
```

### 5.3 Estrazione: la carta che si gira

Con la nuova logica nel DOM si costruisce **solo** il fronte della propria carta. Le altre tre hanno solo il retro: niente zona né turno altrui nell'HTML, nemmeno nascosti.

Struttura:

```html
<section class="draw">
  <h1>Estrazione</h1>
  <p class="hint" role="status">Si mescola...</p>
  <div class="deck is-dealing" role="list">
    <div class="draw-card is-mine" role="listitem" style="--i:0" data-zone="O">
      <div class="draw-card-inner">
        <div class="face face--back" aria-hidden="true"><svg class="rose">...</svg><span class="face-brand">Dispersi</span></div>
        <div class="face face--front">
          <div class="mission-top"><span class="eyebrow">A te</span><span class="zone-disc">O</span></div>
          <span class="face-zone">Ovest</span>
          <span class="face-shift">Domenica, turno A</span>
          <span class="face-hours mono">09:00-15:00</span>
        </div>
      </div>
      <p class="draw-card-name">Tu</p>
    </div>
    <div class="draw-card" role="listitem" style="--i:1">
      <div class="draw-card-inner"><div class="face face--back" aria-hidden="true">...</div></div>
      <span class="stamp draw-stamp">Segreto</span>
      <p class="draw-card-name">Marta</p>
    </div>
    <!-- altre due carte coperte -->
  </div>
  <button class="btn btn--primary btn--lg btn--block draw-go" hidden>Vai alla mia missione [ChevronRight]</button>
</section>
```

La propria carta va per prima nella griglia (in alto a sinistra), le altre nell'ordine dei posti.

Sequenza (il JS aggiunge le classi con `setTimeout`, come oggi):

| Tempo | Classe | Cosa succede | Testo in `role="status"` |
|---|---|---|---|
| 0 ms | `.deck.is-dealing` | le carte arrivano dal basso, sfalsate di 90 ms | "Si mescola..." |
| 700 ms | `.deck.is-shuffling` (togli `is-dealing`) | le 4 carte oscillano per 1100 ms | |
| 1800 ms | `.is-mine.is-lifted`, altre `.is-dim` | la tua carta si alza, le altre si attenuano | |
| 2100 ms | `.is-mine.is-flipped` | rotazione 3D di 900 ms con piccolo rimbalzo, poi riflesso di luce | |
| 3100 ms | altre `.is-sealed` | i timbri "Segreto" cadono sulle carte coperte, sfalsati di 90 ms | "A te è toccata la fetta Ovest, domenica, turno A." |
| 3600 ms | `.draw-go` visibile e con focus | il pulsante sale | |

Con `prefers-reduced-motion` tutti i tempi vanno a 0 tranne una dissolvenza di 200 ms del fronte (gestita dal CSS sotto); il JS usa già `reduced()`.

```css
.draw { display: grid; gap: var(--s-4); text-align: center; justify-items: center; }
.deck { width: 100%; max-width: 760px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s-4) var(--s-3); }
@media (min-width: 768px) { .deck { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s-5); } }

.draw-card {
  position: relative; perspective: 1000px;
  transition: transform var(--t-slow) var(--ease-spring), opacity 400ms var(--ease-out), filter 400ms var(--ease-out);
}
.draw-card-inner { position: relative; aspect-ratio: 5 / 7; transform-style: preserve-3d; }
.face {
  position: absolute; inset: 0; overflow: hidden; border-radius: var(--r-lg);
  -webkit-backface-visibility: hidden; backface-visibility: hidden;
  display: grid; align-content: center; justify-items: center; gap: var(--s-2); padding: var(--s-4);
}
.face--back { background: var(--night); color: var(--on-night); box-shadow: var(--sh-2), inset 0 0 0 1px rgb(255 255 255 / .08); }
.face--back::before { content: ""; position: absolute; inset: 10px; border: 1px solid rgb(255 255 255 / .14); border-radius: calc(var(--r-lg) - 6px); }
.face--back::after { content: ""; position: absolute; inset: 0; background: currentColor; opacity: .07; -webkit-mask: var(--topo) 0 0/120px repeat; mask: var(--topo) 0 0/120px repeat; }
.face--back .rose { width: 56%; max-width: 96px; height: auto; position: relative; z-index: 1; }
.face--back .rose-center { stroke: var(--night); }
.face-brand { position: relative; z-index: 1; font: 700 var(--fs-xs)/1 var(--font-mono); letter-spacing: .2em; text-transform: uppercase; opacity: .7; }

.face--front {
  transform: rotateY(180deg); align-content: space-between; justify-items: start; text-align: left;
  background: var(--z); color: var(--on-zone); box-shadow: var(--sh-3);
}
.face--front::before { content: ""; position: absolute; inset: 0; background: currentColor; opacity: .14; -webkit-mask: var(--topo) 0 0/120px repeat; mask: var(--topo) 0 0/120px repeat; }
.face--front::after {
  content: ""; position: absolute; inset: -20% auto -20% 0; width: 45%;
  background: linear-gradient(90deg, transparent, rgb(255 255 255 / .45), transparent);
  transform: translateX(-120%) skewX(-20deg); opacity: 0;
}
.face--front > * { position: relative; z-index: 1; }
.face--front .mission-top { width: 100%; }
.face--front .eyebrow { color: inherit; opacity: .85; }
.face--front .zone-disc { width: 40px; height: 40px; font-size: 1rem; }
.face-zone { font: 800 clamp(1.5rem, 7vw, 2rem)/1 var(--font-display); letter-spacing: -.02em; }
.face-shift { font-weight: 600; font-size: var(--fs-sm); }
.face-hours { font: 700 var(--fs-sm)/1 var(--font-mono); }

.draw-card-name { margin-top: var(--s-2); font-weight: 600; font-size: var(--fs-sm); color: var(--ink-2); }
.draw-card.is-mine .draw-card-name { color: var(--ink); }
.draw-stamp {
  position: absolute; left: 50%; top: 40%; z-index: 2; translate: -50% -50%;
  color: var(--brand); background: color-mix(in srgb, var(--night) 70%, transparent);
  opacity: 0; transform: scale(1.8) rotate(-14deg);
}

/* Fasi */
.deck.is-dealing .draw-card { animation: deal 520ms var(--ease-out) backwards; animation-delay: calc(var(--i) * 90ms); }
.deck.is-shuffling .draw-card { animation: shuffle 1100ms var(--ease-in-out); animation-delay: calc(var(--i) * 40ms); }
.draw-card.is-lifted { transform: translateY(-10px) scale(1.04); z-index: 2; }
.draw-card.is-dim { opacity: .6; transform: scale(.96); filter: saturate(.4); }
.draw-card.is-flipped .draw-card-inner { transform: rotateY(180deg); animation: flip var(--t-flip) var(--ease-out); }
.draw-card.is-flipped .face--front::after { animation: shine 700ms var(--ease-out) var(--t-flip) both; }
.draw-card.is-sealed .draw-stamp { animation: stamp-in 280ms var(--ease-out) forwards; animation-delay: calc((var(--i) - 1) * 90ms); }
.draw-go:not([hidden]) { animation: rise var(--t-slow) var(--ease-out) both; }

@keyframes deal { from { opacity: 0; transform: translateY(40px) rotate(-6deg) scale(.92); } }
@keyframes shuffle {
  0%, 100% { transform: none; }
  20% { transform: translateX(-6px) rotate(-3deg); }
  40% { transform: translateX(5px) rotate(2deg); }
  60% { transform: translateX(-3px) rotate(-1deg); }
  80% { transform: translateX(2px) rotate(.5deg); }
}
@keyframes flip {
  0% { transform: rotateY(0); }
  65% { transform: rotateY(194deg); }
  85% { transform: rotateY(176deg); }
  100% { transform: rotateY(180deg); }
}
@keyframes shine { 0% { opacity: 1; transform: translateX(-120%) skewX(-20deg); } 100% { opacity: 1; transform: translateX(320%) skewX(-20deg); } }
@keyframes stamp-in {
  0% { opacity: 0; transform: scale(1.8) rotate(-14deg); }
  70% { opacity: 1; transform: scale(.94) rotate(-5deg); }
  100% { opacity: 1; transform: scale(1) rotate(-6deg); }
}
```

### 5.4 Missione

Gerarchia: la tua fetta e il tuo turno (enorme, a colori), cosa fare adesso (due azioni), poi passaggio di consegne, mappa, vincoli. "Chi fa cosa" non c'è più.

Mobile, dall'alto:
1. **`.mission-card`** con `data-zone`: riga superiore con eyebrow "La tua missione" e timbro `.stamp` "Riservato"; `.zone-disc` con la lettera; `h1` "Fetta Ovest" in display; `.mission-meta` con due `.meta-pill`: `CalendarDays` "Domenica 6 dicembre" e `Clock` "09:00-15:00"; sotto, la frase sulla partenza in `.lead` ridotta (`font-size: 1rem; opacity: .9`).
2. **`.actions`**: "Pianifica le tappe" primario con icona `Route`, "Chiedi all'AI" secondario con `Sparkles`. Uno sotto l'altro fino a 420 px, affiancati sopra.
3. **Passaggio di consegne** (solo turno B): `.card` con `.card-head` (icona `Car` in `.card-icon` su `--brand-soft`/`--brand`, titolo "Passaggio di consegne"), poi tre numeri in fila `.facts` ("Dalle 15:00", "32 km", "40 min") e il testo. Se manca il piano A: `.alert--info` con il testo attuale.
4. **Mappa** in `.map-card`: mappa 280 px, legenda sotto (tua fetta, fascia urbana, porta del turno B o area dell'auto).
5. **Vincoli**: `.card` con titolo e `ul.rules`: ogni voce con un rombo nel colore della fetta al posto del pallino.

Desktop: `.split`; a sinistra 1, 2, 3, 5; a destra la `.map-card` fissa con mappa alta `calc(100dvh - 200px)`, massimo 640 px.

```css
.facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s-2); }
.fact { display: grid; gap: 2px; padding: var(--s-3); border-radius: var(--r-md); background: var(--surface-2); }
.fact b { font: 700 1.125rem/1.1 var(--font-mono); color: var(--ink); }
.fact span { font-size: var(--fs-xs); color: var(--ink-3); }
.rules { list-style: none; padding: 0; display: grid; gap: var(--s-3); }
.rules li { position: relative; padding-left: var(--s-6); color: var(--ink-2); }
.rules li::before { content: ""; position: absolute; left: 4px; top: .55em; width: 9px; height: 9px; transform: rotate(45deg); border-radius: 2px; background: var(--z, var(--ink-3)); }
.rules strong { color: var(--ink); }
```

### 5.5 Tappe

Gerarchia: la sequenza delle tappe (il piano), poi come aggiungerne, poi il controllo dei vincoli, infine il salvataggio sempre a portata di pollice.

Mobile:
1. **`.page-head`**: riga con `.zone-tag` della fetta e `.eyebrow` "Domenica, turno A, 09:00-15:00"; `h1` "Le tue tappe"; `.secret-note` "Solo tu vedi queste tappe, fino alla rivelazione".
2. **Timeline in modifica** `.timeline--edit` con marcatori fissi: in testa "Partenza da Tirana" (o "L'auto ti aspetta a ..." per il turno B), in coda "Fine turno, 15:00" o "Rientro a Tirana entro le 23:30". Vuota: `.empty` con icona `MapPinned`, titolo "Ancora nessuna tappa", testo attuale, pulsante secondario "Chiedi all'AI".
3. **Aggiungi una tappa**: `.card` con `h2` "Aggiungi una tappa", `.search-row` (campo con `Search` + "Cerca"), risultati `.results`; esito dell'aggiunta come `.alert--ok/--warn`; fuori zona come `.alert` rosso con le alternative in `.chips` e "Aggiungi lo stesso" ghost. Sotto, `details.disclosure` "Idee rapide per la fetta Ovest" con `.results`.
4. **Mappa** `.map--sm` 240 px in `.map-card`.
5. **Vincoli di consegna**: `.card` con avvisi `.alert--warn` o `.alert--ok` "Tutto in regola" e la nota sulla stima in `.hint`.
6. **Barra di salvataggio** `.savebar` fissa sopra la tab bar.

Desktop: `.split`; a sinistra 1, 2, 3; a destra mappa (360 px), vincoli e `.savebar` non più fissa.

Caricamento: al posto di "Carico il tuo piano..." tre `.skeleton--card` nella timeline.

```css
.savebar {
  position: sticky; bottom: calc(var(--tabbar-h) + var(--safe-b) + var(--s-2)); z-index: 5;
  display: grid; gap: var(--s-1); padding: var(--s-2); border-radius: var(--r-lg);
  background: color-mix(in srgb, var(--bg) 88%, transparent); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
}
.savebar-state { display: none; align-items: center; justify-content: center; gap: 6px; font-size: var(--fs-xs); font-weight: 600; color: var(--warn); }
.savebar-state::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
.savebar[data-dirty="true"] .savebar-state { display: flex; }
@media (min-width: 1024px) { .savebar { position: static; padding: 0; background: none; -webkit-backdrop-filter: none; backdrop-filter: none; } }
```

Oggi `editor.js` cambia il testo del pulsante in "Salva il piano (modifiche non salvate)": al suo posto impostare `data-dirty="true"` su `.savebar` e lasciare il pulsante "Salva il piano"; `.savebar-state` contiene "Modifiche non salvate".

### 5.6 Chat AI

Gerarchia: la conversazione occupa lo schermo; sopra, il minimo per orientarsi; sotto, il campo sempre visibile.

Mobile:
1. **`.chat-head`**: a sinistra `h1` "Assistente AI" (dimensione `--fs-h2` qui, la chat non ha bisogno di un titolo grande) e `.secret-note` "Conosce solo la tua fetta e il tuo turno"; a destra `.ai-meter`.
2. **Genera il mio piano**: `btn--secondary btn--block` con `WandSparkles`. Durante la generazione: `is-loading` con `LoaderCircle.spin` e testo "Preparo il piano...".
3. **`.log`**: vuoto = `.empty` con `Sparkles`, "Chiedi qualcosa sulla fetta Ovest", testo attuale. Mentre l'AI risponde, una `.bubble.ai.typing` con tre puntini.
4. **Proposta di piano**: `.card` con bordo sinistro di 4 px `--z`, `h2` "Proposta di piano", sintesi, timeline in lettura, nota sulle tappe fuori fetta, primario "Usa questo piano".
5. **Suggerimenti** `.chips.chips--scroll` subito sopra il campo (scorrono in orizzontale, non vanno a capo).
6. **`.composer`**: `textarea` con etichetta `.sr` "Il tuo messaggio", pulsante `btn--primary btn--icon` con `ArrowUp` e `aria-label="Invia"`. Invio con Invio, a capo con Maiusc+Invio.

Desktop: colonna da 760 px centrata (`main[data-view="chat"] { max-width: 760px; }`), `.composer` fisso in basso a 16 px.

### 5.7 Rivelazione

Gerarchia: il voto "rivela tutto" (unica azione), poi le carte delle persone, poi la mappa. Quando tutto è rivelato, la mappa sale in cima e diventa la protagonista.

Prima della rivelazione totale:
1. **`.page-head`**: `h1` "Rivelazione" e il testo attuale.
2. **Voto** `.vote` in `.card`: quattro avatar in fila (pieni per chi ha votato, tratteggiati per gli altri), "2 su 4 hanno votato", primario `btn--lg btn--block` con `Eye` "Rivela tutto" oppure, dopo il voto, disabilitato con `Check` "Hai votato".
3. **Carte persona** `.person-card`:
   - `is-sealed` (piano ancora segreto): fondo `--night` con motivo, avatar, nome, timbro `.stamp` "Segreto" in `--brand`, riga "Si apre quando inizia il suo turno". Niente zona, niente turno.
   - `is-open`: card chiara con fascia superiore di 6 px nel colore della fetta, avatar, nome, `.zone-tag`, turno e orari in `.eyebrow`, timeline in lettura; senza tappe, `.hint` "Nessuna tappa inserita".
   - la propria carta è sempre `is-open` per sé, con "(tu)" dopo il nome.
4. **Mappa** `.map--tall` con legenda.

Dopo la rivelazione totale: `h1` "Il viaggio, tutto insieme", subito la mappa alta, poi le quattro carte aperte.

Desktop: carte in griglia a 2 colonne da 768 px; mappa a tutta larghezza, alta 480 px.

```css
.vote-avatars { display: flex; gap: var(--s-2); justify-content: center; }
.vote-avatars .avatar { width: 36px; height: 36px; font-size: .875rem; }
.vote-avatars .avatar.is-voted { background: var(--brand); color: var(--on-brand); }
.vote-avatars .avatar:not(.is-voted) { background: transparent; border: 2px dashed var(--line-strong); }

.people { display: grid; gap: var(--s-3); }
@media (min-width: 768px) { .people { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.person-card { display: grid; gap: var(--s-3); padding: var(--s-5); border-radius: var(--r-lg); background: var(--surface); border: 1px solid var(--line); box-shadow: var(--sh-1); }
.person-card.is-open { border-top: 6px solid var(--z); }
.person-card-head { display: flex; align-items: center; gap: var(--s-3); }
.person-card-head h2 { flex: 1; min-width: 0; font-size: var(--fs-h3); }
.person-card.is-sealed {
  position: relative; isolation: isolate; overflow: hidden;
  background: var(--night); color: var(--on-night); border-color: transparent; min-height: 140px; align-content: center;
}
.person-card.is-sealed::before { content: ""; position: absolute; inset: 0; z-index: -1; background: currentColor; opacity: .07; -webkit-mask: var(--topo) 0 0/140px repeat; mask: var(--topo) 0 0/140px repeat; }
.person-card.is-sealed h2 { color: inherit; }
.person-card.is-sealed .avatar { background: var(--night-2); color: var(--on-night); }
.person-card.is-sealed .stamp { color: var(--brand); }
.person-card.is-sealed .hint { color: inherit; opacity: .7; }
.person-card.is-opening { animation: rise var(--t-slow) var(--ease-out) both; }
```

### 5.8 Messaggi di sistema (viaggio non trovato, errori di caricamento)

`message()` in `app.js` usa `.empty.state-screen` con icona (`CircleHelp` per "non trovato", `CircleAlert` per errori), `h3` e pulsante primario "Torna all'ingresso".

---

## 6. Mappa Leaflet

Il contenitore della mappa riceve `data-zone` della propria fetta; i tracciati ricevono una `className`, e il colore lo decide il CSS, così il tema scuro funziona senza toccare il JS. I valori CSS prevalgono sugli attributi SVG che Leaflet scrive.

```css
.map-card { display: grid; gap: var(--s-3); }
.map { position: relative; z-index: 0; isolation: isolate; height: 280px; border-radius: var(--r-lg); overflow: hidden; border: 1px solid var(--line); background: var(--surface-2); }
.map--sm { height: 240px; }
.map--tall { height: min(62dvh, 480px); }
@media (min-width: 1024px) { .split-aside .map { height: min(calc(100dvh - 220px), 640px); } }

.leaflet-container { font-family: var(--font-body); background: var(--surface-2); }
.leaflet-container :focus-visible { outline: 2.5px solid var(--focus); outline-offset: 2px; }
.leaflet-bar { border: 0 !important; border-radius: var(--r-md) !important; overflow: hidden; box-shadow: var(--sh-2) !important; }
.leaflet-bar a, .leaflet-touch .leaflet-bar a {
  width: 44px; height: 44px; line-height: 44px;
  background: var(--surface); color: var(--ink); border-bottom: 1px solid var(--line);
  font: 500 1.25rem/44px var(--font-body);
}
.leaflet-bar a:last-child { border-bottom: 0; }
.leaflet-bar a:hover { background: var(--surface-2); color: var(--ink); }
.leaflet-bar a.leaflet-disabled { background: var(--surface); color: var(--ink-3); }
.leaflet-control-attribution { background: color-mix(in srgb, var(--surface) 82%, transparent) !important; color: var(--ink-2); font-size: 11px; padding: 2px 8px; border-top-left-radius: var(--r-sm); }
.leaflet-control-attribution a { color: var(--ink-2); }
.leaflet-popup-content-wrapper { background: var(--surface); color: var(--ink); border-radius: var(--r-md); box-shadow: var(--sh-3); }
.leaflet-popup-tip { background: var(--surface); }
.leaflet-popup-content { margin: 12px 14px; font: 500 var(--fs-sm)/1.4 var(--font-body); }
.leaflet-popup-content .mono { font-weight: 700; }
.leaflet-container a.leaflet-popup-close-button { width: 32px; height: 32px; font: 400 20px/32px var(--font-body); color: var(--ink-3); }
.leaflet-tooltip { background: var(--ink); color: var(--bg); border: 0; border-radius: var(--r-sm); box-shadow: var(--sh-2); padding: 6px 10px; font: 500 .8125rem/1.3 var(--font-body); }
.leaflet-tooltip-top::before { border-top-color: var(--ink); }
.leaflet-tooltip-bottom::before { border-bottom-color: var(--ink); }
.leaflet-tooltip-left::before { border-left-color: var(--ink); }
.leaflet-tooltip-right::before { border-right-color: var(--ink); }

/* Tessere OSM scurite nel tema scuro */
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .leaflet-tile-pane { filter: invert(1) hue-rotate(180deg) brightness(.92) contrast(.88) saturate(.55); } }
:root[data-theme="dark"] .leaflet-tile-pane { filter: invert(1) hue-rotate(180deg) brightness(.92) contrast(.88) saturate(.55); }

/* Forme */
.zone-sector { stroke: var(--z); fill: var(--z); fill-opacity: .12; stroke-width: 2.5; stroke-linejoin: round; }
.urban-ring { stroke: var(--ink-2); fill: var(--ink-2); fill-opacity: .07; stroke-width: 1.5; stroke-dasharray: 4 6; }
.handoff-area { stroke: var(--brand); fill: var(--brand); fill-opacity: .12; stroke-width: 2; stroke-dasharray: 6 6; }
.route-casing { stroke: var(--surface); stroke-width: 8; stroke-linecap: round; stroke-linejoin: round; fill: none; }
.route-line { stroke: var(--z); stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; fill: none; opacity: .95; }

/* Marker */
.pin-icon { background: none; border: 0; }
.pin {
  display: grid; place-items: center; width: 32px; height: 32px;
  border-radius: 50% 50% 50% 4px; transform: rotate(-45deg);
  background: var(--z, var(--ink)); box-shadow: 0 0 0 2.5px var(--surface), 0 4px 10px rgb(0 0 0 / .3);
}
.pin > * { transform: rotate(45deg); }
.pin-num { color: var(--on-zone); font: 700 .8125rem/1 var(--font-mono); }
.pin svg { width: 16px; height: 16px; }
.pin--gate { background: var(--warn); color: var(--surface); }
.pin--car { background: var(--brand); color: var(--on-brand); }
.pin--home { width: 26px; height: 26px; border-radius: 50%; transform: none; background: var(--ink); color: var(--bg); }
.pin--home > * { transform: none; }

/* Legenda */
.map-legend { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--s-2) var(--s-4); font-size: var(--fs-sm); color: var(--ink-2); }
.map-legend li { display: inline-flex; align-items: center; gap: var(--s-2); }
.swatch { width: 14px; height: 14px; border-radius: 4px; background: var(--z); flex: none; }
.swatch--urban { background: transparent; border: 1.5px dashed var(--ink-2); border-radius: 50%; }
.swatch--area { background: var(--brand-soft); border: 1.5px dashed var(--brand); }
.swatch--gate { background: var(--warn); transform: rotate(45deg); border-radius: 2px; }
```

Modifiche in `js/ui/map.js` (indicazioni, il codice lo scrive lo sviluppatore):

| Elemento | Oggi | Nuovo |
|---|---|---|
| Fetta | `{ color: z.color, weight: 2, fillOpacity: .15 }` | `{ className: 'zone-sector' }` e `data-zone` sul contenitore |
| Fascia urbana | `{ color: '#666', ... }` | `{ className: 'urban-ring' }` |
| Area dell'auto | rettangolo rosso | stesso rettangolo con `{ className: 'handoff-area' }` più un marker `.pin.pin--car` con icona `Car` al centro |
| Porta del turno B | `circleMarker` giallo | `divIcon` `.pin.pin--gate` con icona `Flag`; tooltip "Porta del turno B" senza nome della fetta |
| Tappe | `.pin` tondo con colore inline | `divIcon({ className: 'pin-icon', html: '<span class="pin z-O"><span class="pin-num">1</span></span>', iconSize: [32, 32], iconAnchor: [16, 38], popupAnchor: [0, -34] })` |
| Percorsi (rivelazione) | `polyline` con `SEAT_COLORS` | due `polyline` sugli stessi punti: `{ className: 'route-casing' }` sotto e `{ className: 'route-line z-O' }` sopra; colore per fetta, non per posto |
| Centro di Tirana | nessuno | `.pin.pin--home` con icona `House`, tooltip "Tirana" |
| Popup | `<strong>orario nome</strong>` | `<span class="mono">10:30</span> <strong>Nome</strong>` |

`SEAT_COLORS` si può eliminare: nella rivelazione ogni persona ha una sola fetta, quindi il colore della fetta identifica anche la persona e la palette resta di quattro colori.

---

## 7. Icone

**Set:** Lucide 0.460.0 (licenza ISC), versione verificata: il file risponde e contiene tutte le icone elencate sotto.

```html
<script src="https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js"></script>
```

Va in `index.html` prima di `js/app.js`. Siccome il DOM è costruito in JS, conviene creare le icone direttamente come nodi con un helper in `dom.js` (provato nel browser: `lucide.createElement(lucide.icons.MapPin)` restituisce un `<svg>`), invece di usare `lucide.createIcons()` dopo ogni render:

```js
export function icon(name, { size = 20, label } = {}) {
  const node = window.lucide?.icons?.[name];
  if (!node) return null;               // se il CDN non risponde l'interfaccia resta usabile, solo senza icone
  const svg = window.lucide.createElement(node);
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('class', 'icon');
  svg.setAttribute('focusable', 'false');
  if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); }
  else svg.setAttribute('aria-hidden', 'true');
  return svg;
}
```

| Dove | Icona (nome in `lucide.icons`) |
|---|---|
| Tab Missione / Tappe / Chat AI / Rivela | `Compass` / `Route` / `Sparkles` / `Eye` |
| App bar: codice viaggio, esci | `Copy`, `LogOut` |
| Sala d'attesa: estrai, copia | `Dices`, `Copy` |
| Estrazione: vai alla missione | `ChevronRight` |
| Missione: data, orari, pianifica, chiedi, consegne | `CalendarDays`, `Clock`, `Route`, `Sparkles`, `Car` |
| Tappe: ricerca, risultato, aggiungi, togli, vuoto | `Search`, `MapPin`, `Plus`, `Trash2`, `MapPinned` |
| Timeline: partenza, consegna | `House`, `Car` |
| Badge zona | `CircleCheck`, `Building2`, `TriangleAlert`, `CircleX` |
| Chat: genera piano, invia, caricamento | `WandSparkles`, `ArrowUp`, `LoaderCircle` |
| Rivelazione: rivela, votato | `Eye`, `Check` |
| Mappa: porta, auto, Tirana | `Flag`, `Car`, `House` |
| Messaggi di sistema | `CircleHelp`, `CircleAlert` |
| Segreti e timbri | lucchetto in CSS (`--i-lock`), nessun nodo |

Regole: 20 px nei pulsanti, 24 px nella tab bar, 16 px dentro chip e pill, 14 px nei badge; tratto 2 (1.75 nella tab bar non attiva). Le icone accompagnano un testo e hanno `aria-hidden`; le sole eccezioni sono i pulsanti a sola icona (esci, invia, togli), che hanno `aria-label` sul pulsante. Via le emoji dall'interfaccia, compreso il 🤫 di `reveal.js`, sostituito dal timbro "Segreto".

---

## 8. Accessibilità

```css
:focus-visible { outline: 2.5px solid var(--focus); outline-offset: 2px; border-radius: var(--r-xs); }
.btn:focus-visible, .chip:focus-visible, .tabbtn:focus-visible, .trip-code:focus-visible { outline-offset: 3px; }
/* Su superfici colorate o scure il bordo diventa del colore del testo, con alone scuro per staccarsi */
.mission-card :focus-visible, .hero :focus-visible, .face :focus-visible, .person-card.is-sealed :focus-visible {
  outline-color: currentColor; box-shadow: 0 0 0 6px rgb(0 0 0 / .35);
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 1ms !important; animation-iteration-count: 1 !important; animation-delay: 0ms !important; transition-duration: 1ms !important; scroll-behavior: auto !important; }
  .draw-card.is-flipped .draw-card-inner { animation: none; transform: none; }
  .draw-card.is-flipped .face--back { opacity: 0; transition: opacity 200ms linear !important; }
  .draw-card.is-flipped .face--front { transform: none; opacity: 1; transition: opacity 200ms linear !important; }
  .draw-card:not(.is-flipped) .face--front { opacity: 0; }
  .draw-stamp { transform: rotate(-6deg); }
  .crew .out .avatar, .skeleton { animation: none !important; }
}

@media (forced-colors: active) {
  .status, .zone-tag, .alert, .stamp, .btn { border: 1px solid CanvasText; }
  .tabbtn[aria-current="page"] { outline: 2px solid Highlight; }
}
```

Regole da rispettare nel markup:
- **Aree toccabili** di almeno 44x44 px: pulsanti (48 standard, 44 piccoli), chip, tab (56), righe dei risultati (56), scelte del posto (56), campi (48), controlli della mappa (44), pill degli orari (44). Il vecchio `.btn.small` da 40 px sparisce.
- **Contrasto**: tutti i testi su colore sono verificati (sezione 2.1). Non usare `--ink-3` per testo sotto i 12 px né su `--surface-sunk`.
- **Colore mai da solo**: zona = colore + lettera + nome; stato tappa = colore + icona + testo; avatar di voto = pieno + testo "2 su 4".
- **Ordine di lettura**: nel DOM l'ordine è quello visivo mobile; le due colonne desktop non riordinano (niente `order`). La `nav` resta dopo `main` nel DOM: va bene, il link "Vai al contenuto" resta il primo elemento.
- **Annunci**: restano `role="status"` per l'estrazione, l'esito delle aggiunte e il contatore; `role="alert"` solo per gli errori; la regione dei toast è `aria-live="polite"`.
- **Focus dopo le azioni**: dopo l'estrazione sul pulsante "Vai alla mia missione" (già così); dopo l'aggiunta di una tappa sul suo campo orario; dopo "Usa questo piano" sul titolo della pagina Tappe.
- **Zoom**: tutto in `rem`; la pagina deve reggere il testo al 200% senza scorrimento orizzontale (le chip della chat sono l'unico scorrimento orizzontale voluto).
- **Tema**: `<meta name="theme-color" content="#F5F2EC" media="(prefers-color-scheme: light)">` e `<meta name="theme-color" content="#0D1015" media="(prefers-color-scheme: dark)">` al posto dell'attuale `#c1121f`.

---

## 9. Mappatura dalle classi attuali alle nuove

"Resta" significa che il nome non cambia nel JS e cambia solo il CSS.

| Oggi | Dove | Nuovo |
|---|---|---|
| `header#top` | `app.js` | `header#top.appbar` |
| `.brand` (testo) | `app.js` | `.brand` con rosa `svg.rose.brand-mark` + `<span>` |
| `.row.top-right` | `app.js` | `.appbar-actions` |
| `.demo` + `select#who` + `.clockbar` | `app.js` | un unico `.demo-bar` con `.demo-tag`, `select`, `.clockbar` |
| `.chip` del codice nell'header | `app.js` | `button.trip-code` con icona `Copy`; conferma con toast |
| `.chip` "Esci" | `app.js` | `.btn.btn--ghost.btn--icon` con `LogOut` e `aria-label="Esci dal viaggio"` |
| `.tabbtn` (solo testo) | `app.js` | resta, con icona + `<span>` |
| `main` | `app.js` | aggiungere `data-view` e `.screen-enter` a ogni rotta |
| `.card.stack.center` di `message()` | `app.js` | `.empty.state-screen` |
| `.stack`, `.stack.tight`, `.row`, `.between`, `.center`, `.sr`, `.skip` | ovunque | restano |
| `.card` | ovunque | resta |
| `.card.hero` | `join.js` | `.hero` dentro `.entry` (non più `.card`) |
| `.tablist`, `.tab`, `.tab.on` | `join.js` | `.segmented`, `[role=tab]`, `aria-selected` (togliere `.on`) |
| `.radio` | `join.js` | `.choice` con `.avatar` |
| input codice / PIN | `join.js` | aggiungere `.input--code` / `.input--pin` |
| `.code` | `join.js`, `lobby.js` | `.ticket` con `.ticket-code`, `.ticket-divider`, `.ticket-foot` |
| `.note` | ovunque | resta (equivale a `.hint`) |
| `.lead`, `.eyebrow` | ovunque | restano |
| `.msg` | ovunque | `.alert` (errori), `.alert.alert--ok` per il `notice` dell'editor dopo il salvataggio |
| `.btn` | ovunque | `.btn.btn--primary` |
| `.btn.ghost` | ovunque | `.btn.btn--secondary` per "Copia il codice", "Chiedi all'AI", "Genera il mio piano"; `.btn.btn--ghost` per "Non sono io, cambia posto", "Togli", "Aggiungi lo stesso" |
| `.btn.big` | ovunque | `.btn--lg.btn--block` |
| `.btn.small` | `editor.js` | `.btn--sm`, oppure `.btn--icon` per "Togli" |
| `.actions` | `mission.js` | resta (nuovo CSS) |
| `.chip`, `.chips` | ovunque | restano; in chat `.chips.chips--scroll` |
| `.field`, `label`, `input` | ovunque | restano |
| `.seats`, `li.in/.out`, `.dot` | `lobby.js` | `.crew`, `li.in/.out` (restano), `.avatar` con iniziale, `.crew-name`, `.crew-state` |
| `.flips` | `lobby.js` | `.deck` |
| `.flip`, `.flip.on` | `lobby.js` | `.draw-card` (+ `.is-mine`, `.is-lifted`, `.is-dim`, `.is-flipped`, `.is-sealed`); `style="--i:n"` per lo sfalsamento |
| `.inner` | `lobby.js` | `.draw-card-inner` |
| `.face.back`, `.face.front` | `lobby.js` | `.face.face--back`, `.face.face--front` (fronte solo per la propria carta) |
| `.zone` | `lobby.js` | `.face-zone`, più `.face-shift`, `.face-hours` |
| `style="--c:${z.color}"` | `lobby.js`, `mission.js` | `data-zone="${z.key}"` |
| `.card.mission` | `mission.js` | `.mission-card` con `.mission-top`, `.zone-disc`, `.mission-meta`, `.meta-pill`, `.stamp` |
| sezione "Chi fa cosa", `.plain` | `mission.js` | eliminate |
| `ul` dei vincoli | `mission.js` | `ul.rules` |
| `.map`, `.map.small`, `.map.tall` | `mission.js`, `editor.js`, `reveal.js` | `.map`, `.map.map--sm`, `.map.map--tall` dentro `.map-card` con `data-zone` |
| `.pin` | `map.js` | `.pin-icon` (divIcon) > `.pin.z-X` > `.pin-num` |
| `.stops`, `.stop`, `.num` | `editor.js`, `chat.js`, `reveal.js` | `.timeline` (in `editor.js` `.timeline.timeline--edit`), `.tl-item`, `.tl-dot`, `.tl-time`, `.tl-body`, `.tl-title`, `.tl-note` |
| `.stops .empty` | `editor.js` | `.empty` con `.empty-icon` |
| `.badge.dentro/.urbana/.confine/.fuori` | `dom.js` `levelBadge` | `.status.status--ok/--ok/--warn/--bad` con icona (tabella 4.8) |
| `.verdict.dentro/.urbana`, `.verdict.confine` | `editor.js` | `.alert.alert--ok`, `.alert.alert--warn` |
| `.card.verdict.fuori` | `editor.js` | `.alert` (rosso) con `.chips` delle alternative |
| `ul.warn` | `editor.js` | `.alert.alert--warn` che contiene la `ul` |
| `.results`, `.result` | `editor.js` | restano, con icone `MapPin` a sinistra e `Plus` a destra |
| `details.card` + `summary` | `editor.js` | `details.disclosure` |
| form di ricerca | `editor.js` | `.search-row` > `.search` (con `Search`) + `.btn` |
| pulsante "Salva il piano" | `editor.js` | dentro `.savebar` con `.savebar-state`; `data-dirty` al posto del testo modificato |
| `.log` | `chat.js` | resta |
| `.bubble.user/.ai/.err` | `chat.js` | restano; nuovo `.bubble.ai.typing` |
| `.note.counter` | `chat.js` | `.ai-meter` con `data-level` |
| form con `textarea` + "Invia" | `chat.js` | `.composer` con `btn--icon` `ArrowUp` |
| `.card.person` | `reveal.js` | `.person-card` con `.is-sealed` / `.is-open` e `data-zone` |
| `.zonetag` con `background` inline | `reveal.js` | `.zone-tag` con `data-zone` e `.zone-letter` |
| `.secret` con 🤫 | `reveal.js` | `.stamp` "Segreto" dentro `.person-card.is-sealed` |
| `.legend`, `.sw` | `reveal.js` | `.map-legend`, `.swatch` con `data-zone` |
| `SEAT_COLORS` | `map.js`, `reveal.js` | eliminato, colore per fetta |
| `ZONES[x].color` | `zone.js` | non più usato dall'interfaccia (si può tenere come riserva) |

---

## 10. Note per chi sviluppa la logica di visibilità

Sono effetti della grafica attuale che contraddicono la nuova regola "ognuno vede solo la propria fetta e il proprio turno":

1. **Vincolo del turno A** (`mission.js`): il testo dice "dalla 'porta' della fetta Nord", quindi rivela la fetta del turno B. Proposta: "dalla porta del turno B (il segnaposto con la bandierina sulla mappa)". Anche il tooltip in `map.js` va senza nome di fetta.
2. **Carte segrete in Rivelazione** (`reveal.js`): "Segreto fino a domenica 6 dicembre alle 15:00" rivela il turno altrui. Proposta: "Si apre quando inizia il suo turno".
3. **Estrazione** (`lobby.js`): oggi i fronti di tutte e quattro le carte sono nel DOM. Con la nuova logica devono esistere solo il proprio fronte e tre retri (vedi 5.3).
4. **Passaggio di consegne per il turno B**: l'area dell'auto suggerisce la direzione della fetta A. È una scelta di gioco già presente nella specifica, non la tocco; da confermare se si vuole un'area più vaga.

---

## 11. Ordine di applicazione consigliato

1. `index.html`: font, Lucide, `theme-color`, regione dei toast.
2. `css/style.css`: sezioni 2, 4.1-4.13, 5 (blocchi CSS), 6, 8, nell'ordine.
3. `dom.js`: `icon()`, `toast()`, `levelBadge()` con le nuove classi.
4. Schermate in quest'ordine: app bar e tab bar, missione, tappe, chat, sala d'attesa ed estrazione, rivelazione, ingresso.
5. Controllo finale a 375 px e a 1280 px, in chiaro e in scuro, e con "riduci movimento" attivo.
