# QPC Candlelight

Un viale di candele accese su un pavimento dorato, da percorrere con la rotella del mouse. Alla fine del percorso la camera si alza da sola e svela che le candele scrivono **2027**.

L'utility nasce per la CodePen Challenge "create a Pen with a warm winter glow". L'obiettivo è un augurio per l'anno nuovo che si scopre solo allontanandosi: da vicino è una passeggiata fra le candele, da lontano è un numero.

**Demo su CodePen:** https://codepen.io/qpcmos/pen/01a2c8df-9c33-77bf-a8a3-f160d90bad3c

Tutto è disegnato dal codice, senza immagini, modelli 3D o file audio: 365 candele diverse, una per ogni giorno dell'anno, alte da 3 a 14 cm, lungo un percorso di 25 metri. Three.js fa da motore, gli shader sono scritti su misura.

- **Rotella, swipe verticale o frecce** (su va avanti, giù torna indietro): si cammina fra le candele; in fondo la camera sale da sola, e scorrendo indietro si torna giù
- **Pinch, Ctrl + rotella o tasti + e −**: ci si allontana fino alla vista dall'alto
- **Click o tap su una candela**: la spegne, con un soffio e un filo di fumo; su una candela spenta arriva un cerino che la riaccende
- **Tieni premuto**: si prende in mano il cerino, che accende le candele che tocca, trascinandolo o camminando
- **Pulsanti**: vista dall'alto, torna all'inizio, colore della fiamma, audio. Da tastiera, Home torna all'inizio e Fine porta in alto
- **Colore della fiamma**: nove elementi chimici, dal litio al magnesio, più la candela e «Tutti», che li mescola. Il colore nuovo parte da dove si è e corre di candela in candela
- **Suoni**: da fermi appena qualche scoppiettio; camminando le candele vicine crepitano, ognuna dalla sua parte, e correndo le fiamme sventolano
- **Schermo verticale**: le cifre vanno su due righe, 20 sopra e 27 sotto
- **Movimento ridotto**: con `prefers-reduced-motion` le candele sono già accese, le fiamme stanno ferme e il fumo non c'è; i pulsanti cambiano vista con una dissolvenza invece del volo, il pannello dei colori appare senza muoversi e il colore cambia tutto insieme

## Uso

```html
<section class="qpc-candlelight" aria-label="2027 scritto con le candele">
  <canvas class="qpc-candlelight__stage" aria-hidden="true"></canvas>

  <!-- facoltativi: un consiglio alla volta, finché il gesto non è stato fatto -->
  <ul class="qpc-candlelight__hints">
    <li class="qpc-candlelight__hint" data-hint="scroll">🕯️ Scorri per camminare fra le candele fino alla fine! 🕯️</li>
    <li class="qpc-candlelight__hint" data-hint="out">Clicca una candela per spegnerla</li>
    <li class="qpc-candlelight__hint" data-hint="lit">Tieni premuto: un cerino la riaccende</li>
  </ul>

  <!-- facoltativi: ogni pulsante fa quello che dice data-action -->
  <div class="qpc-candlelight__controls" role="group" aria-label="Comandi">
    <button class="qpc-candlelight__button" type="button" data-action="overview">Vista dall'alto</button>
    <button class="qpc-candlelight__button" type="button" data-action="start">Torna all'inizio</button>
    <button class="qpc-candlelight__button" type="button" popovertarget="qpc-flames">Colore fiamma</button>
    <button class="qpc-candlelight__button" type="button" data-action="sound">Audio</button>
  </div>

  <!-- facoltativo: i colori della fiamma, uno per pulsante (qui solo i primi) -->
  <div class="qpc-candlelight__flames" id="qpc-flames" role="group" aria-label="Colore della fiamma" popover>
    <p class="qpc-candlelight__caption">Ogni elemento colora la fiamma a modo suo</p>
    <button class="qpc-candlelight__flame" type="button" data-flame="candle"><b>C</b> Candela</button>
    <button class="qpc-candlelight__flame" type="button" data-flame="lithium"><b>Li</b> Litio</button>
    <button class="qpc-candlelight__flame" type="button" data-flame="mix"><b>+</b> Tutti</button>
  </div>
</section>

<script>
  document.addEventListener('DOMContentLoaded', () => {
    QPC.candlelight({
      text: '2027',
      flame: 'candle',
      flicker: 1,
      smoke: 1,
      roughness: 0.5,
      volume: 0.6
    });
  });
</script>
```

`DOMContentLoaded` serve perché lo script inline viene letto prima dello script dell'utility: così la chiamata parte quando `QPC` esiste già. Il blocco è `fixed` a tutta pagina e serve un browser con WebGL2. Il pannello dei colori è un `popover` del browser: si apre dal pulsante, si chiude con Esc o cliccando fuori.

| Opzione | Default | Cosa fa |
| --- | --- | --- |
| `text` | `'2027'` | le cifre disegnate dalle candele; tutto quello che non è una cifra viene ignorato. Quattro cifre sono un anno: una candela per ogni suo giorno |
| `flame` | `'candle'` | colore iniziale della fiamma: `'candle'`, `'lithium'`, `'sodium'`, `'potassium'`, `'calcium'`, `'strontium'`, `'barium'`, `'copper'`, `'iron'`, `'magnesium'`, oppure `'mix'` per averli tutti |
| `flicker` | `1` | tremolio delle fiamme; `0` le ferma |
| `smoke` | `1` | fumo; `0` lo spegne |
| `roughness` | `0.5` | ruvidità del pavimento: `0` è uno specchio, `1` è molto ruvido |
| `volume` | `0.6` | volume dei suoni; con `0` parte muto, e si accende dal pulsante |
| `el` | il primo | l'elemento `.qpc-candlelight` su cui montarla |

La scena si pilota anche dal vivo:

```js
const candele = document.querySelector('.qpc-candlelight').qpcCandlelight;

candele.go(0.5);          // a metà del percorso (da 0 a 1)
candele.overview();       // vista dall'alto
candele.start();          // torna all'inizio
candele.flame('copper');  // fiamme verde acqua
candele.sound(false);     // muto
```

I suoni partono al primo click, tap o tasto: prima il browser non lo permette.

## Come funziona

- **365 luci al costo di una.** Una luce vera per ogni candela sarebbe troppo per qualunque scheda video. A ogni fotogramma le candele vengono prima disegnate viste dall'alto in una piccola texture, la mappa di luce: ognuna somma il suo alone, con il suo colore, già tagliato dalle ombre delle sei candele più vicine. Le candele che non possono illuminare niente di inquadrato si saltano. Pavimento e cera leggono la mappa una volta sola, quindi il costo di un pixel non dipende da quante candele ci sono.
- **Un solo tremolio.** L'intensità di ogni fiamma viene da una funzione di rumore con il suo seme: un respiro lento e ogni tanto un guizzo. La usano la fiamma, la cera e la mappa di luce, così quando una fiamma trema il pavimento attorno trema con lei.
- **Il pavimento.** La scena viene disegnata una seconda volta, capovolta e a metà risoluzione: è il riflesso. Ogni pixel del pavimento la legge in 8 punti, spostati dalle pendenze di un rilievo generato all'avvio. Da vicino ogni rilievo riflette un pezzo diverso di fiamma e nascono le scintille; da lontano i rilievi non si distinguono più, e la stessa ruvidità diventa una scia morbida.
- **La polvere d'oro.** Dall'alto i rilievi sono più piccoli di un pixel e il pavimento sarebbe una macchia piatta. Lo shader ci sparge allora delle faccette, ognuna girata a caso: brillano solo quelle orientate nel modo giusto fra la candela e l'occhio, e siccome tremano appena si accendono e si spengono.
- **Il colore della fiamma.** È il saggio alla fiamma dei chimici: ogni elemento la colora a modo suo. Di ognuno il codice conosce un solo colore, quello della luce; il cuore pallido, il bordo carico, la cera, il pavimento e l'alone si ricavano da quello. Ogni candela ha il suo, quindi si possono anche mescolare.
- **Il cerino.** In mano sta vicino agli occhi, davanti a tutto; quando trova uno stoppino spento ci si piega sopra. Vicino alla fiamma la carta è già carbone, e sul confine c'è la brace.
- **La cera.** Tutte le candele partono dallo stesso profilo e lo shader le deforma una per una: altezza, diametro, orlo sciolto, colature. La luce della fiamma le attraversa e scendendo si spegne prima il blu, poi il verde, poi il rosso: per questo in alto sono chiare e in basso arancio. Quelle vicine hanno 72 facce attorno, quelle lontane 22.
- **Il fumo.** Un filo che si apre in tre lembi, ognuno con un lato netto e uno che sfuma, come un velo piegato. Quando si spegne una candela il fumo sale dallo stoppino, che resta rosso ancora per un po'.
- **Le cifre.** Ogni cifra è un solo tratto SVG: è la linea su cui viaggia la camera, e le candele stanno sul suo contorno, su due file. Dove il percorso incrocia una fila le candele si tolgono, o ci si passa sopra. Quattro cifre sono un anno e hanno tante candele quanti sono i suoi giorni, 366 se è bisestile: il codice cerca per tentativi la distanza giusta fra l'una e l'altra. In certi anni, come 1999 o 1111, le cifre sono troppo corte e ne tengono meno. Le variazioni sono casuali ma con un seme fisso: la scena non cambia a ogni visita.
- **La salita.** La quota cresce in modo esponenziale: vicino alle candele la camera parte piano, in alto corre, e all'occhio la velocità sembra costante.
- **I suoni.** Generati con Web Audio, con le proporzioni misurate su registrazioni di candele vere con lo stoppino di legno: decine di scoppiettii al secondo, quasi tutti deboli e lunghi da uno a tre millesimi, e sotto lo sbuffo basso della fiamma. Le sei candele accese più vicine hanno ciascuna la sua voce, che con la distanza cambia volume, nitidezza e lato. Una fiamma ferma scoppietta piano e di rado: è chi cammina a muovere l'aria, e allora il crepitio si infittisce e correndo le fiamme sventolano. Dall'alto resta il mormorio di tutte insieme. Anche il soffio e lo sfregare del cerino sono rumore filtrato.
- **Dispositivi lenti.** Se i fotogrammi scendono sotto i 48 al secondo la risoluzione cala un gradino alla volta; se non migliora niente il problema non sono i pixel, e si torna a quella di prima.

## Struttura

```
src/
  index.html       template unico della pagina
  js/app.js        entry: API window.QPC + helper mos() + initCode()
  js/modules/      candlelight.js (regia: camera, candele accese, pulsanti),
                   scena.js (three.js: geometrie, passate di disegno),
                   shader.js (GLSL: luce, cera, fiamma, fumo, pavimento),
                   cifre.js (dal testo alle candele e al percorso),
                   fiamme.js (i colori degli elementi),
                   gesti.js (rotella, mouse, dita, tastiera),
                   suoni.js (Web Audio: una voce per ogni candela vicina),
                   crepitio.js (le onde del fuoco, campione per campione),
                   info.js (icona info + modale con il link al repo)
  scss/style.scss  entry: @use di abstracts e components
  scss/abstracts/  _css-variables (colori), _reset
  scss/components/ un parziale per blocco: _qpc-candlelight, _qpc-info
dist/              build del sito (generata, non nel repo)
codepen/           build per CodePen (generata, non nel repo)
```

## Comandi

```bash
npm install
npm run dev     # watch + BrowserSync su localhost:3000 (serve dist/)
npm run build   # dist/ (minificato, three.js incluso) + codepen/ (leggibile, three.js da CDN)
```

## CodePen

`dist/` e `codepen/` non sono nel repo: si generano con `npm install && npm run build`.

`codepen/` contiene i tre file del pen, pronti per CodePen 2.0 o per essere copiati così come sono:

| File | Contenuto |
| --- | --- |
| `index.html` | documento completo: font, `style.css`, three.js dalla CDN, markup, chiamata all'API, `script.js` |
| `style.css` | CSS leggibile, compilato da `src/scss/style.scss` |
| `script.js` | JS leggibile, senza runtime di webpack |

## Licenza

Codice MIT. Three.js è MIT, © autori di three.js. Font: Inter (SIL Open Font License), da Google Fonts.
