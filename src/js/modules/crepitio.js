/**
 * Crepitio — i suoni del fuoco, scritti campione per campione: nessun file.
 *
 * Le proporzioni vengono dalle misure su candele vere con lo stoppino di legno:
 * decine di scoppiettii al secondo, quasi tutti deboli e lunghi da uno a tre
 * millesimi, che risuonano attorno a 1,7 kHz; e sotto, due o tre volte al
 * secondo, lo sbuffo basso della fiamma che si muove.
 *
 * Ogni funzione riempie un nastro (Float32Array) che si ripete senza giunte.
 */
const rumore = () => Math.random() * 2 - 1;

// un andamento morbido e casuale fra -1 e 1, che alla fine del nastro torna da capo
function ondeggia(passi) {
  const v = Array.from({ length: passi }, rumore);
  return x => { // x da 0 a 1
    const p = x * passi, i = Math.floor(p), f = p - i;
    return v[i % passi] + (v[(i + 1) % passi] - v[i % passi]) * f * f * (3 - 2 * f);
  };
}

/**
 * Una candela che brucia
 * @param {number} [vita=1] - quanto è agitata dall'aria. Sotto 0,05 è quieta: pochi colpi, mai forti
 */
export function brucia(d, rate, vita = 1) {
  const n = d.length, secondi = n / rate;
  const [lento, svelto] = [ondeggia(Math.round(secondi * 0.8)), ondeggia(Math.round(secondi * 4))];

  // frigge: colpetti fittissimi e appena udibili, che fanno risuonare la cera
  for (let t = 0; t < n; t += Math.ceil(Math.random() * rate / 300)) {
    d[t] = rumore() ** 5 * (0.01 + 0.006 * lento(t / n)) * vita;
  }
  const [r, giro] = [0.93, 2 * Math.cos(1700 / rate * Math.PI * 2)];
  let [y, z] = [0, 0];
  for (let i = 0; i < n; i++) [y, z] = [d[i] = d[i] + r * giro * y - r * r * z, y];

  // scoppietta: a raffiche e pause, tanti colpi deboli e pochi forti
  for (let t = 0; t < n;) {
    const ritmo = 32 * vita * Math.exp(lento(t / n) + 0.7 * svelto(t / n));
    t += Math.ceil(-Math.log(1 - Math.random()) / ritmo * rate);
    const forza = Math.min(3 + 7 * vita, Math.random() ** -0.58) / 10;
    const nota = 1700 * 2 ** (rumore() * 0.4) / rate * Math.PI * 2;
    const cala = (0.00025 + 0.0005 * Math.random() + 0.0012 * forza) * rate;
    for (let i = 0; i < cala * 7; i++) {
      d[(t + i) % n] += forza * Math.exp(-i / cala) * (Math.cos(i * nota) * 0.5 + rumore() * 0.7);
    }
  }

  // gli acuti si smussano, altrimenti sembra un disco graffiato
  let a = 0;
  for (let i = 0; i < n; i++) d[i] = a += (d[i] - a) * 0.55;

  // sbuffa: rumore basso, attacco secco e coda morbida
  for (let k = 0; k < secondi * 2.8 * vita; k++) {
    const t = Math.floor(Math.random() * n);
    const forza = 0.15 + Math.random() ** 2;
    const cala = (0.03 + 0.07 * Math.random()) * rate;
    const taglio = (150 + 170 * Math.random()) / rate * Math.PI * 2;
    const f = [0, 0, 0];
    for (let i = 0; i < cala * 5; i++) {
      let x = rumore();
      for (let j = 0; j < 3; j++) x = f[j] += (x - f[j]) * taglio;
      d[(t + i) % n] += x * forza * 1.3 * Math.min(1, i / (rate * 0.004)) * Math.exp(-i / cala);
    }
  }
}

/** Una fiamma che sventola nell'aria */
export function sventola(d, rate) {
  const n = d.length, secondi = n / rate;
  const [batte, respira] = [ondeggia(Math.round(secondi * 26)), ondeggia(Math.round(secondi * 5))];
  const taglio = 420 / rate * Math.PI * 2, sotto = 60 / rate * Math.PI * 2;
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) {
    a += (rumore() - a) * taglio;
    b += (a - b) * taglio;
    c += (b - c) * sotto;
    const quanto = Math.max(0, 0.45 + 0.55 * batte(i / n)) ** 1.6 * (0.7 + 0.3 * respira(i / n));
    d[i] = (b - c) * quanto * 3.2 * Math.min(1, i / 400, (n - i) / 400);
  }
}

/** L'eco di una stanza piccola: dà ai suoni un posto dove stare */
export function stanza(d, rate) {
  let a = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / rate;
    a += (rumore() - a) * (0.55 * Math.exp(-t * 6) + 0.06);
    d[i] = a * Math.exp(-t * 11) * Math.min(1, t / 0.004);
  }
}

/** Rumore bianco: la materia prima di soffio e cerino */
export function fruscia(d) {
  for (let i = 0; i < d.length; i++) d[i] = rumore();
}
