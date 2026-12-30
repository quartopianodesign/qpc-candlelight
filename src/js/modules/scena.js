/**
 * Scena — candele, pavimento e luce, con three.js.
 *
 * 365 luci vere sarebbero troppe per qualunque scheda video. Qui ogni fotogramma
 * è fatto così:
 *   1. la mappa di luce: le candele viste dall'alto, ognuna somma il suo alone
 *      e le ombre delle vicine;
 *   2. il riflesso: le candele capovolte sotto il pavimento;
 *   3. il quadro: pavimento, candele, fiamme e fumo, che leggono le prime due;
 *   4. il bagliore attorno alle fiamme e la stampa sullo schermo.
 *
 * THREE è globale: dalla CDN su CodePen, iniettato da webpack nella build del sito.
 */
import * as GLSL from './shader.js';

const MARGINE = 8;     // quanto la mappa di luce esce dalle cifre
const LARGA = 1.25;    // il riflesso vede un po' più della camera: le candele appena fuori campo si riflettono lo stesso

// profilo di una candela, dal piede al centro della conca:
// raggio, quota (1 = dove inizia lo stoppino), altezza dell'orlo
const PROFILO = [
  [1.03, 0, 0], [1.005, 0.03, 0], [1, 0.16, 0], [1, 0.3, 0], [1, 0.44, 0], [1, 0.57, 0], [1, 0.69, 0], [1, 0.8, 0], [1, 0.9, 0], [1, 1, 0],
  [0.995, 1, 0.1], [0.965, 1, 0.17], [0.91, 1, 0.205], [0.84, 1, 0.2], [0.77, 1, 0.16], [0.7, 1, 0.1], [0.62, 1, 0.045], [0.5, 1, 0.012], [0.28, 1, 0], [0, 1, 0],
];

/**
 * @param {HTMLCanvasElement} canvas
 */
export function creaScena(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 1);

  const tela = opts => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, ...opts });
  const quadro = tela({ depthBuffer: true, samples: 4 });
  const riflesso = tela({ depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const luci = tela({ count: 2 }); // colore della luce, da che parte arriva
  const aloni = Array.from({ length: 6 }, () => tela());

  // un solo oggetto di uniform per tutti i materiali
  const u = {
    uTempo: { value: 0 },
    uTremolio: { value: 1 },
    uSpecchio: { value: 1 },
    uPianta: { value: new THREE.Vector4(0, 0, 1, 1) },
    uAlto: { value: 0 },
    uNebbia: { value: 0 },
    uFumo: { value: 1 },
    uRuvido: { value: 0.1 },
    uPatina: { value: 0 },
    uVista: { value: new THREE.Matrix4() },
    uGambo: { value: new THREE.Vector3(0, -1, 0) },
    uVicine: { value: null },
    uLuci: { value: luci.textures[0] },
    uVerso: { value: luci.textures[1] },
    uRiflesso: { value: riflesso.texture },
    uRilievo: { value: null },
    uQuadro: { value: quadro.texture },
    uAlone: { value: aloni[0].texture },
    uDa: { value: null },
    uPrimo: { value: 1 },
    uPeso: { value: 1 },
    uBagliore: { value: 0 },
    uEspone: { value: 1 },
  };

  // ------------------------------------------------------------ geometrie e materiali

  const geometrie = [];
  function istanze({ index, attributes }) {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(index);
    Object.entries(attributes).forEach(([nome, a]) => g.setAttribute(nome, a));
    geometrie.push(g);
    return g;
  }
  const stecco = istanze(new THREE.CylinderGeometry(1, 1, 1, 10, 30));

  function corpo(spicchi) {
    const g = new THREE.PlaneGeometry(1, 1, spicchi, PROFILO.length - 1);
    const pos = [], tan = [], giro = [];
    PROFILO.forEach((p, j) => {
      const a = PROFILO[Math.max(0, j - 1)], b = PROFILO[Math.min(PROFILO.length - 1, j + 1)];
      const d = b.map((v, k) => v - a[k]);
      const l = Math.hypot(...d);
      for (let i = 0; i <= spicchi; i++) {
        pos.push(...p);
        tan.push(...d.map(v => v / l));
        giro.push(i / spicchi * Math.PI * 2);
      }
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('tangente', new THREE.Float32BufferAttribute(tan, 3));
    g.setAttribute('giro', new THREE.Float32BufferAttribute(giro, 1));
    ['normal', 'uv'].forEach(k => g.deleteAttribute(k));
    return g;
  }

  const cartello = new THREE.PlaneGeometry(2, 2);
  const somma = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
  const pieno = { blending: THREE.NoBlending, side: THREE.DoubleSide };

  function materiale({ vertex = GLSL.SCHERMO, fragment }, opts = {}) {
    return new THREE.ShaderMaterial({ uniforms: u, vertexShader: vertex, fragmentShader: fragment, ...opts });
  }
  function oggetto(geometria, mat, ordine = 0) {
    const m = new THREE.Mesh(geometria, mat);
    m.frustumCulled = false;
    m.renderOrder = ordine;
    return m;
  }

  const terra = new THREE.PlaneGeometry(400, 400);
  const pavimento = oggetto(terra, materiale(GLSL.pavimento, pieno), 1);
  const velo = { ...somma, depthWrite: false, transparent: true, side: THREE.DoubleSide };
  const fumo = oggetto(istanze(cartello), materiale(GLSL.fumo, velo), 3);
  const vicine = oggetto(istanze(corpo(72)), materiale(GLSL.cera, { ...pieno, defines: { VICINA: 1 } }));
  const scena = new THREE.Scene().add(
    vicine,
    oggetto(istanze(corpo(22)), materiale(GLSL.cera, { ...pieno, defines: { VICINA: 0 } })),
    oggetto(istanze(new THREE.CylinderGeometry(1, 1, 1, 6, 5)), materiale(GLSL.stoppino, pieno)),
    oggetto(stecco, materiale(GLSL.cerino, pieno)),
    pavimento,
    oggetto(istanze(cartello), materiale(GLSL.fiamma, velo), 2),
    fumo,
  );
  const mappa = oggetto(istanze(cartello), materiale(GLSL.luci, {
    glslVersion: THREE.GLSL3, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false,
  }));

  // ------------------------------------------------------------ passate a tutto schermo

  const schermo = oggetto(cartello, null);
  const piatto = { blending: THREE.NoBlending, depthTest: false, depthWrite: false };
  const riduci = materiale({ fragment: GLSL.riduci }, piatto);
  const ingrandisci = materiale({ fragment: GLSL.ingrandisci }, { ...somma, blendSrcAlpha: null, blendDstAlpha: null, depthTest: false, depthWrite: false });
  const stampa = materiale({ fragment: GLSL.stampa }, piatto);
  const larga = new THREE.PerspectiveCamera();

  function passa(cosa, dove, camera = larga, pulisci = true) {
    renderer.setRenderTarget(dove);
    if (pulisci) renderer.clear();
    renderer.render(cosa, camera);
  }
  function filtra(mat, dove) {
    schermo.material = mat;
    passa(schermo, dove, larga, false);
  }

  // il rilievo del pavimento non cambia mai: basta disegnarlo una volta
  const rilievo = new THREE.WebGLRenderTarget(1024, 1024, {
    type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: renderer.capabilities.getMaxAnisotropy(),
  });
  const scolpisci = () => filtra(materiale({ fragment: GLSL.rilievo }, piatto), rilievo);
  scolpisci();
  canvas.addEventListener('webglcontextrestored', scolpisci); // un telefono può buttare via le texture
  u.uRilievo.value = rilievo.texture;

  // ------------------------------------------------------------ da fuori

  let attributi = [];

  return {
    renderer,
    uniform: u,

    /** Mette in scena le candele, più una senza corpo in fondo: il cerino */
    disponi({ candele, larga: w, alta: h }) {
      const n = candele.length;
      const base = new Float32Array((n + 1) * 4);
      const vivo = new Float32Array((n + 1) * 4);
      const tinta = new Float32Array((n + 1) * 3).fill(1);
      const attorno = new Float32Array((n + 1) * 6 * 4); // per ogni candela, le sei più vicine
      candele.forEach((c, i) => {
        base.set([c.x, c.z, c.r, c.h], i * 4);
        vivo.set([0, -1e3, c.fiamma, (i * 0.618) % 1], i * 4);
        candele.filter(v => v !== c)
          .map(v => [v.x, v.z, v.r, v.h, Math.hypot(v.x - c.x, v.z - c.z)])
          .sort((a, b) => a[4] - b[4]).slice(0, 6)
          .forEach((v, k) => attorno.set(v.slice(0, 4), (i * 6 + k) * 4));
      });
      vivo.set([0, 0, 1, 0.5], n * 4);

      const nomi = { aBase: [base, 4], aVivo: [vivo, 4], aTinta: [tinta, 3] };
      attributi = Object.entries(nomi).flatMap(([nome, [dati, lato]]) => {
        const a = new THREE.InstancedBufferAttribute(dati, lato);
        const ultima = new THREE.InstancedBufferAttribute(dati.subarray(n * lato), lato); // il bastoncino è uno solo
        geometrie.forEach(g => g.setAttribute(nome, g === stecco ? ultima : a));
        return [a, ultima].map(a => a.setUsage(THREE.DynamicDrawUsage));
      });
      geometrie.forEach(g => { g.instanceCount = g === stecco ? 1 : n + 1; });
      u.uVicine.value?.dispose();
      u.uVicine.value = new THREE.DataTexture(attorno, 6, n + 1, THREE.RGBAFormat, THREE.FloatType);
      u.uVicine.value.needsUpdate = true;

      const mezza = [w / 2 + MARGINE, h / 2 + MARGINE];
      u.uPianta.value.set(0, 0, ...mezza);
      luci.setSize(...mezza.map(m => Math.round(m * 2 * 11)));
      return { base, vivo, tinta };
    },

    /** Misure in px del canvas, già moltiplicate per la densità */
    misura(w, h) {
      renderer.setSize(w, h, false);
      quadro.setSize(w, h);
      riflesso.setSize(Math.round(w * LARGA / 2), Math.round(h * LARGA / 2));
      aloni.forEach((a, i) => a.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    },

    /** alto: 0 fra le candele, 1 dall'alto. Salendo la nebbia si dirada e il bagliore cresce */
    disegna(camera, tempo, alto) {
      u.uTempo.value = tempo;
      u.uAlto.value = alto;
      u.uNebbia.value = 0.045 * (1 - alto);
      u.uPatina.value = 0.09 + 0.09 * alto;
      u.uBagliore.value = 0.07 + 0.09 * alto;
      attributi.forEach(a => { a.needsUpdate = true; });

      larga.copy(camera);
      larga.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * LARGA));
      larga.updateProjectionMatrix();
      larga.updateMatrixWorld();
      u.uVista.value.multiplyMatrices(larga.projectionMatrix, larga.matrixWorldInverse);
      passa(mappa, luci);

      u.uSpecchio.value = -1;
      pavimento.visible = fumo.visible = vicine.visible = false;
      passa(scena, riflesso);

      u.uSpecchio.value = 1;
      pavimento.visible = vicine.visible = true;
      fumo.visible = u.uFumo.value > 0;
      passa(scena, quadro, camera);

      aloni.forEach((dove, i) => {
        u.uDa.value = i ? aloni[i - 1].texture : quadro.texture;
        u.uPrimo.value = i ? 0 : 1;
        filtra(riduci, dove);
      });
      for (let i = aloni.length - 1; i > 0; i--) {
        u.uDa.value = aloni[i].texture;
        filtra(ingrandisci, aloni[i - 1]);
      }
      filtra(stampa, null);
    },
  };
}
