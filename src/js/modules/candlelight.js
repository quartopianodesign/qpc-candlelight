/**
 * QPC Candlelight — un viale di candele accese da percorrere con la rotella:
 * dall'alto le candele scrivono un numero.
 *
 * Markup atteso (consigli, pulsanti e colori sono facoltativi):
 *   <section class="qpc-candlelight">
 *     <canvas class="qpc-candlelight__stage"></canvas>
 *     <ul class="qpc-candlelight__hints"><li class="qpc-candlelight__hint" data-hint="scroll">…</li></ul>
 *     <div class="qpc-candlelight__controls"><button data-action="overview">…</button></div>
 *     <div class="qpc-candlelight__flames" popover><button data-flame="copper">…</button></div>
 *   </section>
 *
 * Qui c'è la regia: dove sta la camera, quali candele sono accese, cosa fanno
 * gesti e pulsanti. Le immagini le fa scena.js.
 */
import { disponi } from './cifre.js';
import { creaScena } from './scena.js';
import { creaSuoni, VOCI } from './suoni.js';
import { ascolta } from './gesti.js';
import { FIAMME } from './fiamme.js';

const ROTELLA = 0.035;      // unità di percorso per ogni px di rotella
const VANTAGGIO = 14;       // la camera insegue la rotella da non più lontano: è la sua velocità massima
const ACCENSIONE = 3.4;     // secondi per accendere tutte le candele, all'inizio
const ONDA = 1.8;           // secondi perché un colore nuovo arrivi alla candela più lontana
const FINE = 0.96;          // scendendo dall'alto si torna poco prima della fine, non sull'ultimo punto
const PIXEL = 3.4e6;        // oltre questi px il canvas non cresce: con questa luce non si nota
const PULSANTI = 128;       // px occupati in basso da consigli e pulsanti

/**
 * Accende le candele
 * @param {Object} [opts]
 * @param {string} [opts.text='2027'] - cifre disegnate dalle candele
 * @param {string} [opts.flame='candle'] - colore della fiamma: un elemento di fiamme.js, o 'mix' per averli tutti
 * @param {number} [opts.flicker=1] - tremolio delle fiamme; 0 = ferme
 * @param {number} [opts.smoke=1] - fumo; 0 = spento
 * @param {number} [opts.roughness=0.5] - ruvidità del pavimento: 0 specchio, 1 molto ruvido
 * @param {number} [opts.volume=0.6] - suoni; 0 = parte muto
 * @param {Element} [opts.el] - .qpc-candlelight (default: il primo della pagina)
 * @returns {Element} el; la scena si pilota da el.qpcCandlelight:
 *   go(0-1), start(), overview(), flame('copper'), sound(false)
 */
export function createCandlelight({
  text = '2027',
  flame = 'candle',
  flicker = 1,
  smoke = 1,
  roughness = 0.5,
  volume = 0.6,
  el,
} = {}) {
  // qui dentro e non in cima al file: su CodePen THREE arriva dopo script.js
  const { clamp, degToRad, radToDeg, smoothstep, smootherstep } = THREE.MathUtils;

  let stage;
  if (!el) mos('.qpc-candlelight', c => { el ||= c; }); // il primo della pagina
  mos('.qpc-candlelight__stage', c => { stage ||= c; }, el);

  const rm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scena = creaScena(stage);
  const { uniform } = scena;
  const suoni = creaSuoni(volume || 0.6); // con 0 si parte muti, ma il pulsante li accende
  const camera = new THREE.PerspectiveCamera(48, 1, 0.05, 400);

  const cifre = String(text).replace(/\D/g, ''); // si disegnano solo le cifre
  let mondo;            // candele e percorso
  let dati;             // base, vivo e tinta: quello che gli shader sanno di ogni candela
  let accese = [];
  let tempo = 0;

  // ------------------------------------------------------------ inquadrature

  // dove si va e dove si è: s lungo il percorso (0-1), q in quota (0 fra le candele, 1 dall'alto)
  const va = { s: 0, q: 0 };
  const qui = { s: 0, q: 0, vs: 0, vq: 0 };
  const mouse = { x: 0, y: 0 };   // da -1 a 1
  const testa = { x: 0, y: 0 };   // segue il mouse in ritardo
  let volo = null;                // passaggio guidato da un'inquadratura all'altra

  const posa = () => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 48, alto: 0 });
  function copia(da, a) {
    a.p.copy(da.p);
    a.q.copy(da.q);
    return Object.assign(a, { fov: da.fov, alto: da.alto });
  }
  const [bassa, alta, misto, finale] = [posa(), posa(), posa(), posa()];
  const [vA, vB, giro, matrice] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Matrix4()];
  const SU = new THREE.Vector3(0, 1, 0);

  // fra le candele: lo sguardo anticipa la curva, un po' verso il basso
  function corridoio() {
    mondo.percorso.getPointAt(qui.s, bassa.p);
    mondo.percorso.getTangentAt(Math.min(1, qui.s + 2.4 / mondo.lungo), vA);
    const sotto = 14 + (bassa.p.y - mondo.sguardo) * 5;
    giro.set(degToRad(-sotto - testa.y * 3), Math.atan2(-vA.x, -vA.z) - testa.x * 0.12, 0);
    bassa.q.setFromEuler(giro);
    // in verticale il campo si allarga, altrimenti le file resterebbero fuori
    bassa.fov = Math.max(48, radToDeg(2 * Math.atan(Math.tan(degToRad(17)) / camera.aspect)));
  }

  // dall'alto: abbastanza lontano da vedere tutto il numero, nello spazio sopra i pulsanti
  function dallAlto() {
    const fov = 28, piega = degToRad(34);
    const tan = Math.tan(degToRad(fov / 2));
    const { larga: w, alta: h } = mondo;
    const libero = 1 - PULSANTI / stage.clientHeight;
    const lontano = h / 2 * Math.sin(piega)
      + Math.max(w / 2 / (tan * camera.aspect * 0.9), h / 2 * Math.cos(piega) / (tan * libero * 0.86));
    alta.p.set(testa.x * lontano * 0.05, Math.cos(piega) * lontano, Math.sin(piega) * lontano - testa.y * lontano * 0.05);
    vA.set(0, 0, lontano * tan * (1 - libero) / Math.cos(piega));
    alta.q.setFromRotationMatrix(matrice.lookAt(alta.p, vA, SU));
    Object.assign(alta, { fov, alto: 1 });
  }

  // da un'inquadratura all'altra. La velocità cresce con la quota: vicino alle
  // candele la camera parte piano, in alto corre, e all'occhio sembra costante
  function mescola(a, b, t, dove) {
    const r = b.p.y / a.p.y;
    const k = Math.abs(r - 1) < 0.02 ? t : (r ** t - 1) / (r - 1);
    // a parità di quota si passa sopra le candele, non in mezzo
    const arco = Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z) * 0.22 * Math.min(r, 1 / r);
    dove.p.lerpVectors(a.p, b.p, k);
    dove.p.y += Math.sin(Math.PI * t) * arco;
    dove.q.slerpQuaternions(a.q, b.q, t);
    dove.fov = a.fov + (b.fov - a.fov) * t;
    dove.alto = a.alto + (b.alto - a.alto) * t;
    return dove;
  }

  // molla smorzata: parte piano, arriva piano e si può interrompere quando si vuole
  function insegui(k, tempoMolla, dt) {
    const w = 2 / tempoMolla, x = w * dt;
    const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const d = qui[k] - va[k];
    const v = (qui['v' + k] + w * d) * dt;
    qui['v' + k] = (qui['v' + k] - w * v) * e;
    qui[k] = clamp(va[k] + (d + v) * e, 0, 1);
  }

  // si parte da dove la camera è adesso, ovunque sia
  function vola(s, q, durata) {
    const parti = () => {
      volo = rm.matches ? null : { da: copia(finale, posa()), t: 0, durata };
      Object.assign(va, { s, q });
      Object.assign(qui, { s, q, vs: 0, vq: 0 });
      premi('overview', q === 1);
    };
    if (!rm.matches) return parti();
    // movimento ridotto: niente volo, una dissolvenza (una alla volta)
    if (el.classList.contains('is-fading')) return;
    el.classList.add('is-fading');
    setTimeout(() => { parti(); el.classList.remove('is-fading'); }, 350);
  }

  const inizio = () => vola(0, 0, 3.4);
  const sali = () => vola(Math.min(va.s, FINE), 1, 4.6);
  const scendi = () => vola(va.s, 0, 3.6);

  // ------------------------------------------------------------ candele

  // ferme al loro posto finché lo schermo non passa da largo a stretto
  function allestisci() {
    const colonne = camera.aspect < 1 && cifre.length > 2 ? Math.ceil(cifre.length / 2) : cifre.length;
    if (mondo?.colonne === colonne) return;
    mondo = { ...disponi(cifre, colonne), colonne };
    dati = scena.disponi(mondo);
    if (colore) tingi(0);
    // girando il telefono le candele spente restano spente
    const pronte = rm.matches || tempo > ACCENSIONE;
    accese = mondo.candele.map((_, i) => accese[i] ?? pronte);
    accese.forEach((si, i) => { dati.vivo[i * 4] = si ? 1 : 0; });
    const primo = Math.min(...mondo.candele.map(c => c.ordine));
    mondo.fila = pronte ? [] : mondo.candele.map((c, i) => [c.ordine - primo, i]).sort((a, b) => a[0] - b[0]);
  }

  // la candela sotto il puntatore: fra quelle colpite la più vicina, altrimenti
  // quella sfiorata di meno entro il margine
  function sotto(x, y, margine) {
    const { left, top, width: w, height: h } = stage.getBoundingClientRect();
    const fuoco = h / 2 / Math.tan(degToRad(camera.fov / 2));
    let scelta = -1, voto = Infinity;
    mondo.candele.forEach((c, i) => {
      vA.set(c.x, 0, c.z).applyMatrix4(camera.matrixWorldInverse);
      const lontano = -vA.z;
      if (lontano < 0.3) return; // alle spalle
      vA.applyMatrix4(camera.projectionMatrix);
      vB.set(c.x, c.h + 0.6, c.z).project(camera);
      // distanza dal segmento che va dal piede alla punta della fiamma, in px
      const ax = (vA.x + 1) / 2 * w + left, ay = (1 - vA.y) / 2 * h + top;
      const bx = (vB.x + 1) / 2 * w + left - ax, by = (1 - vB.y) / 2 * h + top - ay;
      const t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by), 0, 1);
      const d = Math.hypot(ax + bx * t - x, ay + by * t - y) - c.r / lontano * fuoco;
      const v = d < 0 ? lontano : 1e4 + d;
      if (d < margine && v < voto) { voto = v; scelta = i; }
    });
    return scelta;
  }

  const lato = x => clamp(x / window.innerWidth * 2 - 1, -1, 1) * 0.7; // da che parte viene il suono

  // un click spegne; se è già spenta arriva un cerino e la riaccende
  function tocca(x, y) {
    const i = sotto(x, y, 22);
    if (i < 0) return;
    if (!accese[i]) return sfrega(x, y, i);
    accese[i] = false;
    dati.vivo[i * 4 + 1] = tempo; // da qui parte il fumo
    suoni.spegni(lato(x));
    fatto('out');
  }

  // ------------------------------------------------------------ cerino

  // sta in mano finché si preme, e accende le candele che incontra
  let cerino = null;            // dove punta la mano (x, y), su quale candela sta e fino a quando; solo: non lo tiene nessuno
  let [entra, chino, grande] = [0, 0, 1]; // quanto è in scena, quanto è piegato sullo stoppino, quanto è grande
  const punta = new THREE.Vector3();
  const [RITTO, PIEGATO] = [new THREE.Vector3(0.5, -0.82, 0.28), new THREE.Vector3(0.8, 0.16, 0.58)]; // verso la mano, visto dalla camera

  function sfrega(x, y, su = -1) {
    if (cerino?.solo) appicca(cerino.su); // quello di prima non fa in tempo ad arrivare
    cerino = { x, y, su, solo: su >= 0, fino: su < 0 ? 0 : tempo + 0.9 };
    suoni.sfrega(lato(x));
  }

  function appicca(i) {
    if (accese[i]) return;
    accese[i] = true;
    suoni.accendi(lato(cerino.x));
    fatto('lit');
  }

  function accendi(x, y) {
    if (!cerino || cerino.solo) sfrega(x, y);
    const { x: x0, y: y0 } = cerino;
    const passi = Math.ceil(Math.hypot(x - x0, y - y0) / 12) || 1;
    for (let k = 1; k <= passi; k++) { // anche se la mano è veloce non se ne salta una
      const i = sotto(x0 + (x - x0) * k / passi, y0 + (y - y0) * k / passi, 20);
      if (i < 0 || accese[i]) continue;
      appicca(i);
      Object.assign(cerino, { su: i, fino: tempo + 0.35 });
    }
    Object.assign(cerino, { x, y });
    stage.style.cursor = 'none';
  }

  // dove sta la capocchia: sullo stoppino da accendere, oppure a portata di mano
  function mano(c) {
    if (c) return vA.set(c.x, c.h + 0.1, c.z);
    const { left, top, width: w, height: h } = stage.getBoundingClientRect();
    vA.set((cerino.x - left) / w * 2 - 1, 1 - (cerino.y - top) / h * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    // fra le candele è vicina agli occhi, davanti a tutto; dall'alto appena sopra le fiamme
    const lontano = Math.max(0.9, vA.y < -0.1 ? (camera.position.y - 2.6) / -vA.y : 0);
    return vA.multiplyScalar(lontano).add(camera.position);
  }

  function muoviCerino(dt) {
    const { base, vivo } = dati, k = mondo.candele.length * 4;
    const piano = svelto => (rm.matches ? 1 : 1 - Math.exp(-dt * svelto));
    if (cerino && tempo > cerino.fino) {
      if (cerino.solo) cerino = null;
      else cerino.su = -1;
    }
    if (cerino && !cerino.solo) accendi(cerino.x, cerino.y); // la mano è ferma, ma forse si cammina
    if (cerino) {
      const c = mondo.candele[cerino.su];
      punta.lerp(mano(c), entra < 0.02 ? 1 : piano(18));
      const lontano = punta.distanceTo(camera.position);
      const giusto = Math.max(lontano / 26, c ? 0.85 : Math.min(0.7, lontano * 0.29));
      grande += (giusto - grande) * (entra < 0.02 ? 1 : piano(18));
      chino += ((c ? 1 : 0) - chino) * (entra < 0.02 ? 1 : piano(12));
      if (c && entra > 0.85) appicca(cerino.su);
    }
    entra += ((cerino ? 1 : 0) - entra) * piano(9);
    vivo[k] += ((cerino ? 1 : 0) - vivo[k]) * piano(cerino ? 12 : 16);
    vivo[k + 1] = entra;
    vivo[k + 2] = grande;
    // entra ed esce dalla parte della mano
    const gambo = uniform.uGambo.value.lerpVectors(RITTO, PIEGATO, chino).normalize().applyQuaternion(camera.quaternion);
    vB.copy(punta).addScaledVector(gambo, (1 - entra) * 1.6 * grande);
    base.set([vB.x, vB.z, 0, vB.y - 0.06], k);
  }

  // ------------------------------------------------------------ colore

  let colore;           // l'elemento scelto
  let mete, quando;     // per ogni candela: il colore a cui va e il momento in cui comincia. In fondo il cerino, che cambia subito

  const css = c => c.map(v => Math.round(255 * v ** (1 / 2.2))).join(' ');

  // il colore nuovo parte da dove si è e corre lungo il percorso
  function tingi(durata) {
    const elementi = Object.values(FIAMME).slice(1);
    const da = qui.q > 0.5 ? 0 : qui.s;
    const n = mondo.candele.length;
    mete = Array.from({ length: n + 1 }, (_, i) => FIAMME[colore] ?? (i < n ? elementi[i % elementi.length] : FIAMME.candle));
    quando = mondo.candele.map(c => tempo + durata * Math.abs(c.ordine - da) ** 0.6);
    if (!durata) mete.forEach((c, i) => dati.tinta.set(c, i * 3));
  }

  function colora(nome) {
    if (nome !== 'mix' && !FIAMME[nome]) return;
    colore = nome;
    tingi(rm.matches ? 0 : ONDA);
    el.style.setProperty('--glow', css(FIAMME[nome] ?? FIAMME.candle)); // anche i pulsanti cambiano tinta
    mos('[data-flame]', b => b.setAttribute('aria-pressed', String(b.dataset.flame === nome)), el);
  }

  function sfuma(dt) {
    const quanto = 1 - Math.exp(-dt * 6);
    mete.forEach((c, i) => {
      if (tempo < quando[i]) return;
      for (let k = 0; k < 3; k++) dati.tinta[i * 3 + k] += (c[k] - dati.tinta[i * 3 + k]) * quanto;
    });
  }

  // ------------------------------------------------------------ orecchie

  const orecchio = new THREE.Vector3();
  let corsa = 0;        // quanto si va veloci, da 0 a 1

  function senti(dt, quante) {
    const { x, y, z } = camera.position;
    corsa += (Math.min(1, orecchio.distanceTo(camera.position) / dt / 12) - corsa) * (1 - Math.exp(-dt * 7));
    orecchio.copy(camera.position);
    const [dx, , dz] = camera.matrixWorld.elements; // la destra di chi guarda
    const vicine = [];
    mondo.candele.forEach((c, i) => {
      const lontano = Math.hypot(c.x - x, c.h + 0.3 - y, c.z - z);
      if (accese[i] && lontano < 9) vicine.push({ i, lontano, lato: ((c.x - x) * dx + (c.z - z) * dz) / lontano * 0.85 });
    });
    vicine.sort((a, b) => a.lontano - b.lontano);
    suoni.attorno(vicine.slice(0, VOCI), corsa ** 1.5, quante / accese.length * (0.03 + 0.08 * finale.alto));
  }

  // ------------------------------------------------------------ pulsanti e consigli

  const premi = (azione, si) => mos(`[data-action="${azione}"]`, b => b.setAttribute('aria-pressed', String(si)), el);

  let audio = volume > 0;
  function suona(si) {
    audio = si;
    suoni.attiva(si);
    premi('sound', si);
  }

  // un consiglio alla volta: quando il gesto è stato fatto si passa al prossimo
  let consigli = [];
  mos('.qpc-candlelight__hint', li => consigli.push(li), el);
  function fatto(nome) {
    consigli.forEach(li => li.classList.remove('is-active'));
    consigli = consigli.filter(li => li.dataset.hint !== nome);
    consigli[0]?.classList.add('is-active');
  }

  const azioni = {
    overview: () => (va.q === 1 ? scendi() : sali()),
    start: inizio,
    sound: () => suona(!audio),
  };
  mos('[data-action]', b => b.addEventListener('click', () => { suoni.sveglia(); azioni[b.dataset.action](); }), el);
  mos('[data-flame]', (b, n) => {
    b.style.setProperty('--n', n); // aprendo il pannello si accendono in fila
    // più carico della luce: è il colore che la fiamma ha sul bordo
    const c = FIAMME[b.dataset.flame];
    if (c) b.style.setProperty('--flame', css(c.map(v => v ** 2.5)));
    b.addEventListener('click', () => { suoni.sveglia(); colora(b.dataset.flame); });
  }, el);

  // il click che chiude i colori non deve anche spegnere una candela
  let chiuso = 0;
  mos('.qpc-candlelight__flames', p => p.addEventListener('beforetoggle', e => { if (e.newState === 'closed') chiuso = performance.now(); }), el);

  ascolta(el, stage, {
    gesto: suoni.sveglia,
    tocca(x, y) {
      let aperto = false;
      mos('.qpc-candlelight__flames:popover-open', () => { aperto = true; }, el);
      if (!aperto && performance.now() - chiuso > 100) tocca(x, y);
    },
    accendi,
    lascia() {
      if (!cerino?.solo) cerino = null;
      stage.style.cursor = '';
    },
    guarda(x, y) {
      mouse.x = x / window.innerWidth * 2 - 1;
      mouse.y = y / window.innerHeight * 2 - 1;
      if (!cerino || cerino.solo) stage.style.cursor = sotto(x, y, 12) < 0 ? '' : 'pointer';
    },
    inizio,
    sali,
    avanza(px) {
      if (volo && volo.t < 0.75) return;
      // dall'alto si torna giù; dopo il finale solo scorrendo indietro
      if (va.q === 1) { if (px < 0 || va.s < FINE) scendi(); return; }
      const lungo = VANTAGGIO / mondo.lungo;
      va.s = clamp(clamp(va.s + px * ROTELLA / mondo.lungo, qui.s - lungo, qui.s + lungo), 0, 1);
      if (va.s > 0.02) fatto('scroll');
    },
    zoom(quanto) {
      va.q = clamp(va.q + quanto * 0.5, 0, 1);
      premi('overview', va.q === 1);
    },
  });

  // ------------------------------------------------------------ misure

  let densita = 1;      // scende se il dispositivo non tiene il passo
  let cambiato = false; // misure nuove, da applicare al prossimo fotogramma: così il canvas non lampeggia

  function misura() {
    cambiato = false;
    const { clientWidth: w, clientHeight: h } = el;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio, 2, Math.sqrt(PIXEL / (w * h))) * densita;
    camera.aspect = w / h;
    scena.misura(Math.round(w * dpr), Math.round(h * dpr));
    allestisci();
  }

  // ogni 30 fotogrammi: se per due volte sono lenti si tolgono pixel. Se non
  // serve a niente il freno non è la scheda video, e si torna indietro
  const ritmo = { n: 0, somma: 0, lenti: 0, prima: 0, fermo: false };
  function regola(dt) {
    ritmo.somma += dt;
    if (++ritmo.n < 30) return;
    const media = ritmo.somma / ritmo.n;
    ritmo.n = ritmo.somma = 0;
    if (ritmo.fermo || document.hidden) return;
    if (ritmo.prima && media > ritmo.prima * 0.92) {
      densita /= 0.78;
      ritmo.fermo = true;
      return misura();
    }
    ritmo.prima = 0;
    ritmo.lenti = media > 1 / 48 ? ritmo.lenti + 1 : 0;
    if (ritmo.lenti < 2 || densita < 0.5) return;
    densita *= 0.78;
    ritmo.prima = media;
    misura();
  }

  // ------------------------------------------------------------ fotogramma

  let prima = performance.now();
  function passo(ora) {
    requestAnimationFrame(passo);
    const vero = (ora - prima) / 1000;
    if (vero <= 0) return; // Firefox e Safari possono dare lo stesso orario a due fotogrammi: la velocità sarebbe 0/0
    const dt = Math.min(vero, 0.05); // dopo una pausa non salta
    prima = ora;
    tempo += dt;
    if (cambiato) misura();
    if (tempo > 1.5) regola(vero);

    // all'inizio le candele si accendono una dopo l'altra, lungo il percorso:
    // piano quelle davanti agli occhi, poi sempre più in fretta
    while (mondo.fila[0]?.[0] <= Math.max(0, (tempo - 0.2) / (ACCENSIONE - 0.2)) ** 3) accese[mondo.fila.shift()[1]] = true;
    let quante = 0;
    accese.forEach((si, i) => {
      quante += si ? 1 : 0;
      dati.vivo[i * 4] += ((si ? 1 : 0) - dati.vivo[i * 4]) * (1 - Math.exp(-dt * (si ? 5 : 14)));
    });
    // camera
    const mossa = rm.matches ? 0 : 1 - Math.exp(-dt * 2.6);
    testa.x += (mouse.x - testa.x) * mossa;
    testa.y += (mouse.y - testa.y) * mossa;
    insegui('s', rm.matches ? 0.12 : 0.5, dt);
    insegui('q', rm.matches ? 0.12 : 0.45, dt);
    // in fondo al percorso la camera sale da sola e svela il numero
    if (va.s === 1 && qui.s > 0.99 && va.q === 0 && !volo) sali();
    corridoio();
    dallAlto();
    let scelta = mescola(bassa, alta, smoothstep(qui.q, 0, 1), misto);
    if (volo) {
      volo.t = Math.min(1, volo.t + dt / volo.durata);
      scelta = mescola(volo.da, misto, smootherstep(volo.t, 0, 1), finale);
      if (volo.t === 1) volo = null;
    }
    copia(scelta, finale);
    camera.position.copy(finale.p);
    camera.quaternion.copy(finale.q);
    camera.fov = finale.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    muoviCerino(dt);
    sfuma(dt);
    senti(dt, quante);
    uniform.uTremolio.value = rm.matches ? 0 : flicker * (1 + corsa); // correndo si muove l'aria
    uniform.uFumo.value = rm.matches ? 0 : smoke;

    scena.disegna(camera, tempo, finale.alto);
  }

  // ------------------------------------------------------------ avvio

  uniform.uRuvido.value = 0.2 * roughness;
  suona(audio);
  fatto();
  misura();
  colora(FIAMME[flame] || flame === 'mix' ? flame : 'candle');
  tingi(0);
  new ResizeObserver(() => { cambiato = true; }).observe(el);
  requestAnimationFrame(passo);
  el.classList.add('is-ready');

  el.qpcCandlelight = {
    go: s => vola(clamp(s, 0, 1), 0, 3),
    start: inizio,
    overview: sali,
    flame: colora,
    sound: suona,
  };

  return el;
}
