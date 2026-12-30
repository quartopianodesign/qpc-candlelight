/**
 * Cifre — dal testo alle candele e al percorso della camera.
 *
 * Ogni cifra è un tratto unico, scritto come path SVG in un riquadro 6×10 con
 * la y verso il basso: è la linea su cui viaggia la camera. Le candele stanno
 * sul contorno di quel tratto, come se fosse disegnato con un pennarello dalla
 * punta tonda: due file, con la camera in mezzo.
 *
 * Misure in unità di scena: 1 = 10 cm.
 */
const CIFRE = {
  0: 'M3 10C5.2 10 6 7.6 6 5S5.2 0 3 0 0 2.4 0 5 .8 10 3 10',
  1: 'M1 2.2 3.4 0V10',
  2: 'M.3 2.9C.3 1.1 1.5 0 3.1 0S5.8 1.1 5.8 2.8C5.8 5.3 1.6 6.8 .2 10H6',
  3: 'M.4 1.5C1 .5 2 0 3 0 4.6 0 5.6 1 5.6 2.4S4.4 4.7 2.8 4.7C4.7 4.7 6 5.8 6 7.4S4.7 10 2.9 10C1.6 10 .6 9.4 0 8.4',
  4: 'M4.4 10V0L0 7H6',
  5: 'M5.4 0H1L.6 4.6C1.4 4 2.2 3.8 3 3.8 4.8 3.8 6 5 6 6.8S4.8 10 2.9 10C1.6 10 .6 9.4 0 8.5',
  6: 'M5 .3C2 1.4 0 4 0 6.9 0 8.8 1.3 10 3 10S6 8.8 6 6.9 4.8 3.9 3 3.9 .3 5.2 0 6.9',
  7: 'M0 0H6C4.2 3 2.8 6.4 2.4 10',
  8: 'M3 4.7C1.4 4.7 .5 3.7 .5 2.4S1.4 0 3 0 5.5 1 5.5 2.4 4.6 4.7 3 4.7C1.2 4.7 0 5.8 0 7.3S1.2 10 3 10 6 8.9 6 7.3 4.8 4.7 3 4.7',
  9: 'M6 3.1C5.7 4.8 4.8 6.1 3 6.1S0 5 0 3.1 1.3 0 3 0 6 1.2 6 3.1C6 6 4 8.6 1 9.7',
};

const SCALA = 2.1;     // da riquadro a scena: una cifra è alta 21
const STACCO = 6.5;    // spazio fra le cifre
const ACAPO = 8.5;     // spazio fra le righe
const CORSIA = 1.6;    // dalla camera a ciascuna fila
const PASSO = 1.5;     // distanza media fra le candele, se il testo non è un anno
const STRETTE = 1.12;  // più vicine di così si toccherebbero
const SGUARDO = 1.95;  // altezza della camera nel corridoio
const VOLO = 3.4;      // quanto si alza per passare da una cifra all'altra

// numeri a caso, ma sempre gli stessi: la scena non cambia a ogni visita
function dado(seme) {
  return () => {
    seme = (seme + 0x6D2B79F5) | 0;
    let t = Math.imul(seme ^ (seme >>> 15), 1 | seme);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// una candela per ogni giorno dell'anno
const giorni = anno => (new Date(anno, 1, 29).getMonth() === 1 ? 366 : 365);

// i punti del tratto, uno ogni 0,2, spostati dove sta la cifra
function traccia(cifra, x0, z0) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', CIFRE[cifra]);
  const lungo = path.getTotalLength();
  const n = Math.round(lungo * SCALA / 0.2);
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = path.getPointAtLength(lungo * i / n);
    return { x: x0 + p.x * SCALA, z: z0 + p.y * SCALA };
  });
}

const distanza = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2); // Math.hypot qui è troppo lento
function minima(p, punti) {
  let m = Infinity;
  for (const q of punti) m = Math.min(m, distanza(p, q));
  return m;
}

// il contorno: i punti a distanza CORSIA dal tratto, nell'ordine in cui la penna li sfiora
function contorno(tratto) {
  return tratto.flatMap(p => Array.from({ length: 28 }, (_, k) => {
    const a = k / 28 * Math.PI * 2;
    return { a, x: p.x + Math.cos(a) * CORSIA, z: p.z + Math.sin(a) * CORSIA };
  })).filter(c => minima(c, tratto) >= CORSIA - 0.02);
}

// verso del tratto in partenza (capo = 0) o in arrivo (capo = 1)
function verso(tratto, capo) {
  const n = tratto.length - 1;
  const [a, b] = capo ? [tratto[n - 4], tratto[n]] : [tratto[0], tratto[4]];
  const d = distanza(a, b);
  return { x: (b.x - a.x) / d, z: (b.z - a.z) / d };
}

// da una cifra all'altra: una curva che parte e arriva lungo i tratti, e
// intanto si alza sopra le candele
function volo(da, a) {
  const [p, q] = [da.at(-1), a[0]];
  const [u, v] = [verso(da, 1), verso(a, 0)];
  const forza = distanza(p, q) * 0.45;
  const curva = new THREE.CubicBezierCurve3(
    new THREE.Vector3(p.x, 0, p.z),
    new THREE.Vector3(p.x + u.x * forza, 0, p.z + u.z * forza),
    new THREE.Vector3(q.x - v.x * forza, 0, q.z - v.z * forza),
    new THREE.Vector3(q.x, 0, q.z),
  );
  const n = Math.round(curva.getLength() / 0.4);
  return curva.getSpacedPoints(n).slice(1, -1)
    .map(({ x, z }, i) => ({ x, z, y: SGUARDO + VOLO * Math.sin(Math.PI * (i + 1) / n) }));
}

// ogni punto diventa la media dei vicini: gli spigoli delle cifre si arrotondano
function ammorbidisci(punti, raggio = 4) {
  return punti.map((_, i) => {
    const r = Math.min(raggio, i, punti.length - 1 - i);
    const vicini = punti.slice(i - r, i + r + 1);
    const media = k => vicini.reduce((s, p) => s + p[k], 0) / vicini.length;
    return { x: media('x'), y: media('y'), z: media('z') };
  });
}

/**
 * Dispone le candele e disegna il percorso
 * @param {string} cifre
 * @param {number} colonne - cifre per riga: con 2, «2027» va su due righe
 * @returns {{ candele: Array<{x, z, r, h, ordine, fiamma}>, percorso: THREE.CatmullRomCurve3,
 *   lungo: number, sguardo: number, larga: number, alta: number }}
 */
export function disponi(cifre, colonne) {
  const righe = Math.ceil(cifre.length / colonne);
  const larga = colonne * 6 * SCALA + (colonne - 1) * STACCO;
  const alta = righe * 10 * SCALA + (righe - 1) * ACAPO;

  const tratti = [...cifre].map((c, i) => traccia(c,
    (i % colonne) * (6 * SCALA + STACCO) - larga / 2,
    Math.floor(i / colonne) * (10 * SCALA + ACAPO) - alta / 2));

  // --- percorso: si entra da fuori, si percorre ogni cifra, si vola alla prossima
  const u = verso(tratti[0], 0);
  const punti = Array.from({ length: 14 }, (_, i) => {
    const d = (14 - i) * 0.4;
    return { x: tratti[0][0].x - u.x * d, z: tratti[0][0].z - u.z * d };
  });
  tratti.forEach((tratto, i) => {
    punti.push(...tratto.filter((_, k) => k % 2 === 0));
    if (tratti[i + 1]) punti.push(...volo(tratto, tratti[i + 1]));
  });
  const corsa = ammorbidisci(ammorbidisci(punti.map(p => ({ y: SGUARDO, ...p }))));
  const percorso = new THREE.CatmullRomCurve3(corsa.map(p => new THREE.Vector3(p.x, p.y, p.z)));
  percorso.arcLengthDivisions = 1500;

  // --- candele: si prova ogni punto del contorno, e si tiene se è abbastanza
  // lontano dalle altre. La camera deve poter passare: dove entra ed esce dalle
  // cifre si apre un varco
  const contorni = tratti.map(contorno);
  const libero = c => corsa.every(p => p.y > c.h + 1.7 || distanza(p, c) > c.r + 0.8);
  let caso, fra;

  function posa(passo) {
    const candele = [];
    caso = dado(2027);
    fra = (a, b) => a + (b - a) * caso();
    contorni.forEach((punti, i) => {
      const posate = [];
      punti.forEach(({ a, x, z }) => {
        if (minima({ x, z }, posate) < passo * fra(0.86, 1.2)) return;

        // le basse sono larghe, le alte sottili
        const alta = caso();
        const c = { x, z, r: fra(0.32, 0.4) + (1 - alta) * 0.08, h: 0.45 + alta };
        posate.push(c);
        candele.push(c);

        // una su tre ha accanto una compagna più piccola, sul lato esterno
        if (caso() > 0.34) return;
        const b = a + fra(-0.9, 0.9);
        const r = fra(0.24, 0.3);
        const d = r + 0.52;
        const e = { x: x + Math.cos(b) * d, z: z + Math.sin(b) * d, r, h: fra(0.28, 0.7), piccola: true };
        if (minima(e, tratti[i]) > CORSIA + 0.3 && minima(e, posate) > d - 0.02) { posate.push(e); candele.push(e); }
      });
    });
    return candele.filter(libero);
  }

  // un anno ha tante candele quanti sono i suoi giorni: si cerca la distanza
  // giusta per tentativi, e quelle di troppo si tolgono fra le piccole
  let candele = posa(PASSO);
  if (cifre.length === 4) {
    const quante = giorni(cifre);
    let [stretto, largo] = [STRETTE, 2.2];
    candele = posa(stretto);
    for (let k = 0; k < 8; k++) {
      const passo = (stretto + largo) / 2;
      const prova = posa(passo);
      if (prova.length < quante) largo = passo;
      else { stretto = passo; candele = prova; }
    }
    while (candele.length > quante) candele.splice(candele.findLastIndex(c => c.piccola), 1);
  }

  // ordine: a che punto del percorso si incontra la candela, da 0 a 1
  candele.forEach(c => {
    c.fiamma = fra(0.84, 1.16);
    let vicino = Infinity;
    corsa.forEach((p, i) => {
      const d = distanza(p, c);
      if (d < vicino - 0.01) { vicino = d; c.ordine = i / corsa.length; }
    });
  });

  return { candele, percorso, lungo: percorso.getLength(), sguardo: SGUARDO, larga: larga + CORSIA * 2, alta: alta + CORSIA * 2 };
}
