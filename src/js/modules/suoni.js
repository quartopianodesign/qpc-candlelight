/**
 * Suoni — il fuoco che si sente camminando fra le candele, con Web Audio.
 *
 * Ognuna delle candele accese più vicine ha la sua voce: più è vicina più è forte
 * e nitida, e quando le si passa accanto scivola di lato. Da fermi scoppiettano
 * piano e di rado; camminando si muove l'aria e il crepitio si infittisce, correndo
 * le fiamme sventolano. Dall'alto resta il mormorio di tutte insieme.
 *
 * I nastri li scrive crepitio.js, subito: così al primo gesto non c'è attesa. I
 * browser non fanno partire l'audio prima: il contesto nasce con sveglia(), al
 * primo click, tap o tasto.
 */
import { brucia, sventola, stanza, fruscia } from './crepitio.js';

export const VOCI = 6;

function nastro(secondi, scrivi, canali = 1, sampleRate = 48000) {
  const b = new AudioBuffer({ length: Math.round(sampleRate * secondi), numberOfChannels: canali, sampleRate });
  for (let c = 0; c < canali; c++) scrivi(b.getChannelData(c), sampleRate);
  return b;
}

/**
 * @param {number} volume - da 0 a 1
 */
export function creaSuoni(volume) {
  const [candela, aria, bianco] = [nastro(17, brucia), nastro(7, sventola), nastro(3, fruscia)];
  const quieta = nastro(23, (d, rate) => brucia(d, rate, 0.02));
  let ctx, uscita, eco, coro;
  let voci = [];
  let attivo = true;
  let prossimo = 0;

  // collega i nodi in fila e restituisce il primo
  function fila(...nodi) {
    nodi.reduce((a, b) => a.connect(b));
    return nodi[0];
  }

  const filtro = (type, frequency, Q = 0.7) => new BiquadFilterNode(ctx, { type, frequency, Q });
  const forza = gain => new GainNode(ctx, { gain });

  // un nastro che gira da un punto a caso: due voci non suonano mai uguali
  function gira(buffer, playbackRate) {
    const s = new AudioBufferSourceNode(ctx, { buffer, loop: true, playbackRate });
    s.start(0, Math.random() * buffer.duration);
    return s;
  }

  const verso = (parametro, valore, tempo = 0.06) => parametro.setTargetAtTime(valore, ctx.currentTime, tempo);

  // un colpo di fruscio: sale, sta, cala. pan: da -1 (sinistra) a 1
  function colpo(pan, { tipo, nota, Q, quanto, dopo = 0, sale, sta, cala }) {
    const t = ctx.currentTime + dopo;
    const g = forza(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(quanto, t + sale);
    g.gain.setTargetAtTime(0, t + sale + sta, cala);
    const s = gira(bianco, 1);
    const lato = new StereoPannerNode(ctx, { pan });
    fila(s, filtro(tipo, nota, Q), g, lato, uscita);
    lato.connect(eco);
    s.stop(t + sale + sta + cala * 7);
  }

  function accorda() {
    uscita = forza(attivo ? volume : 0);
    fila(uscita, new DynamicsCompressorNode(ctx, { threshold: -18, ratio: 8, attack: 0.001 }), ctx.destination);
    eco = new ConvolverNode(ctx, { buffer: nastro(0.6, stanza, 2, ctx.sampleRate) });
    fila(eco, forza(0.5), uscita);

    voci = Array.from({ length: VOCI }, (_, k) => {
      const passo = 0.85 + k * 0.07;
      const v = { passo, fuoco: gira(candela, passo), brio: forza(0), vento: forza(0), tono: filtro('lowpass', 2000), volume: forza(0), lato: new StereoPannerNode(ctx) };
      fila(gira(quieta, passo), forza(0.55), v.tono, v.volume, v.lato, uscita);
      fila(v.fuoco, v.brio, v.tono);
      fila(gira(aria, 0.8 + k * 0.09), v.vento, v.tono);
      v.lato.connect(eco);
      return v;
    });

    // tutte le altre, lontane: due nastri rallentati ai lati, soprattutto nell'eco
    coro = forza(0);
    [-0.6, 0.6].forEach(pan => fila(gira(candela, 0.75 - pan * 0.15), new StereoPannerNode(ctx, { pan }), coro));
    const lontano = filtro('lowpass', 2200);
    fila(coro, lontano, uscita);
    lontano.connect(eco);
  }

  return {
    /** Da chiamare dentro un gesto dell'utente */
    sveglia() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      ctx = new AudioContext();
      document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume()));
      accorda();
    },

    attiva(si) {
      attivo = si;
      if (ctx) verso(uscita.gain, si ? volume : 0, 0.08);
    },

    /**
     * Cosa c'è attorno a chi ascolta
     * @param {Array<{i, lontano, lato}>} vicine - le candele accese più vicine, al massimo VOCI
     * @param {number} corsa - quanto si va veloci, da 0 a 1
     * @param {number} altre - quanto si sentono tutte le altre, da 0 a 1
     */
    attorno(vicine, corsa, altre) {
      if (!ctx || ctx.currentTime < prossimo) return;
      prossimo = ctx.currentTime + 0.04;
      // una candela tiene la sua voce finché resta fra le vicine
      const nuove = vicine.filter(c => !voci.some(v => v.i === c.i));
      voci.forEach(v => {
        const c = vicine.find(c => c.i === v.i) ?? nuove.shift();
        v.i = c?.i;
        const quanto = c ? 1 / (1 + (c.lontano / 1.7) ** 2) : 0;
        verso(v.volume.gain, quanto * (3.8 + corsa));
        verso(v.brio.gain, Math.min(1, corsa * 10), 0.3); // basta un passo, e fermandosi si calma
        verso(v.vento.gain, corsa * 0.25);
        verso(v.fuoco.playbackRate, v.passo * (1 + corsa * 0.35), 0.2);
        verso(v.tono.frequency, 1200 + 9000 * quanto);
        if (c) verso(v.lato.pan, c.lato);
      });
      verso(coro.gain, altre, 0.3);
    },

    /** Un soffio, poi lo stoppino che sfrigola appena */
    spegni(pan) {
      if (!ctx) return;
      colpo(pan, { tipo: 'bandpass', nota: 720, Q: 0.9, quanto: 1, sale: 0.045, sta: 0.1, cala: 0.035 });
      colpo(pan, { tipo: 'highpass', nota: 3200, quanto: 0.03, sale: 0.05, sta: 0.12, cala: 0.22 });
    },

    /** Il cerino: sfrega, scatta, sibila */
    sfrega(pan) {
      if (!ctx) return;
      colpo(pan, { tipo: 'bandpass', nota: 2600, Q: 0.6, quanto: 0.24, sale: 0.012, sta: 0.05, cala: 0.012 });
      colpo(pan, { tipo: 'lowpass', nota: 7000, quanto: 0.24, dopo: 0.07, sale: 0.01, sta: 0.025, cala: 0.03 });
      colpo(pan, { tipo: 'bandpass', nota: 620, Q: 0.6, quanto: 0.2, dopo: 0.09, sale: 0.04, sta: 0.08, cala: 0.13 });
      colpo(pan, { tipo: 'highpass', nota: 4200, quanto: 0.028, dopo: 0.1, sale: 0.03, sta: 0.3, cala: 0.25 });
    },

    /** Lo stoppino prende: un piccolo sbuffo */
    accendi(pan) {
      if (ctx) colpo(pan, { tipo: 'lowpass', nota: 380, quanto: 0.5, sale: 0.02, sta: 0.02, cala: 0.06 });
    },
  };
}
