/**
 * Gesti — rotella, mouse, dita e tastiera tradotti in poche intenzioni.
 *
 *   avanza(px)      lungo il percorso: rotella, swipe verticale, frecce
 *   zoom(quanto)    pinch, Ctrl + rotella, tasti + e -; positivo si allontana
 *   tocca(x, y)     click o tap
 *   accendi(x, y)   pressione prolungata, e poi ogni spostamento
 *   lascia()        fine della pressione
 *   guarda(x, y)    il mouse si muove
 *   inizio()        tasto Home
 *   sali()          tasto Fine: vista dall'alto
 *   gesto()         un gesto qualunque: serve a sbloccare l'audio
 *
 * @param {Element} el - il blocco: rotella
 * @param {Element} stage - il canvas: mouse e dita
 * @param {Object} fai - una funzione per ogni intenzione
 */
const ATTESA = 220;      // ms prima che un click diventi una pressione
const TOLLERA = 8;       // px di tremolio della mano
const SOPRA = 48;        // px: il cerino sta più in alto del dito, che altrimenti lo copre

export function ascolta(el, stage, fai) {
  // ------------------------------------------------------------ rotella

  const inModale = e => e.target.closest?.('dialog'); // con la modale aperta la scena sta ferma

  el.addEventListener('wheel', e => {
    if (inModale(e)) return;
    e.preventDefault();
    const px = e.deltaY * (e.deltaMode === 1 ? 16 : 1); // Firefox conta le righe
    const d = Math.sign(px) * Math.min(Math.abs(px), 160);
    if (e.ctrlKey) fai.zoom(d / 100); // il pinch del trackpad arriva così
    else fai.avanza(d);
  }, { passive: false });

  // Safari sul Mac ha eventi suoi per il pinch del trackpad
  let scala = 1;
  el.addEventListener('gesturestart', e => { e.preventDefault(); scala = 1; });
  el.addEventListener('gesturechange', e => {
    e.preventDefault();
    if (!dita.size) fai.zoom(Math.log2(scala / e.scale) * 0.8);
    scala = e.scale;
  });

  // ------------------------------------------------------------ mouse e dita

  const dita = new Map();
  let modo = null;     // attesa, scorri, accendi, pinch
  let timer, da, mosso, spinta, prima;

  const apertura = () => { const [a, b] = [...dita.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const inizia = (x, y) => { modo = 'accendi'; fai.accendi(x, y); };
  function smetti() {
    clearTimeout(timer);
    if (modo === 'accendi') fai.lascia();
    modo = null;
  }

  stage.addEventListener('pointerdown', e => {
    if (e.button) return;
    if (e.pointerType === 'mouse') fai.gesto(); // con il dito l'audio si sblocca solo quando si alza
    stage.setPointerCapture(e.pointerId);
    dita.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dita.size === 2) { smetti(); modo = 'pinch'; prima = apertura(); }
    if (dita.size > 1) return;
    da = { x: e.clientX, y: e.clientY };
    mosso = false;
    spinta = 0;
    modo = 'attesa';
    timer = setTimeout(() => inizia(da.x, da.y), ATTESA);
  });

  stage.addEventListener('pointermove', e => {
    const { clientX: x, clientY: y } = e;
    if (e.pointerType === 'mouse') fai.guarda(x, y);
    const dito = dita.get(e.pointerId);
    if (!dito) return;
    const dy = dito.y - y;
    dita.set(e.pointerId, { x, y });

    if (modo === 'pinch' && dita.size === 2) {
      const ora = apertura();
      fai.zoom(Math.log2(prima / ora) * 0.9);
      prima = ora;
    }
    // il mouse trascina il fuoco, il dito scorre: per accendere deve prima fermarsi
    mosso ||= Math.hypot(x - da.x, y - da.y) > TOLLERA;
    if (modo === 'attesa' && mosso) {
      clearTimeout(timer);
      if (e.pointerType === 'mouse') inizia(da.x, da.y);
      else modo = 'scorri';
    }
    if (modo === 'accendi' && e.pointerType === 'mouse') fai.accendi(x, y);
    else if (modo === 'accendi' && mosso) fai.accendi(x, y - SOPRA);
    if (modo === 'scorri') { fai.avanza(dy * 2.4); spinta = spinta * 0.7 + dy * 0.3; }
  });

  function su(e) {
    if (!dita.delete(e.pointerId)) return;
    fai.gesto();
    if (modo === 'attesa' && e.type === 'pointerup') fai.tocca(e.clientX, e.clientY);
    if (modo === 'scorri') fai.avanza(spinta * 26); // lo slancio del dito
    if (!dita.size || modo !== 'pinch') smetti();
  }
  stage.addEventListener('pointerup', su);
  stage.addEventListener('pointercancel', su);
  stage.addEventListener('contextmenu', e => e.preventDefault()); // la pressione lunga del touch

  // ------------------------------------------------------------ tastiera

  // come in un gioco: freccia su va avanti
  const TASTI = {
    ArrowUp: 240, ArrowRight: 240, PageUp: 700, ' ': 700,
    ArrowDown: -240, ArrowLeft: -240, PageDown: -700,
  };
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || inModale(e)) return;
    if (e.key === ' ' && e.target.closest?.('button, a')) return; // lo spazio preme il pulsante
    if (e.key in TASTI) fai.avanza(TASTI[e.key]);
    else if (e.key === 'Home') fai.inizio();
    else if (e.key === 'End') fai.sali();
    else if (e.key === '+' || e.key === '-') fai.zoom(e.key === '-' ? 0.6 : -0.6);
    else return;
    e.preventDefault();
    fai.gesto();
  });
}
