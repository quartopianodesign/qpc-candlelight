/**
 * Shader — tutto quello che si vede è disegnato qui, senza immagini.
 *
 * Ogni candela arriva allo shader come tre vettori:
 *   aBase   x, z, raggio, altezza (dove inizia lo stoppino)
 *   aVivo   quanto è accesa (0-1), quando è stata spenta, grandezza della fiamma, seme
 *   aTinta  colore della sua luce
 *
 * Misure in unità di scena: 1 = 10 cm.
 */

// comune a tutti: rumore, tremolio, coordinate della mappa di luce
const COMUNE = /* glsl */`
  uniform float uTempo;
  uniform float uTremolio;
  uniform float uSpecchio;  // 1 la scena, -1 la scena capovolta sotto il pavimento
  uniform vec4 uPianta;     // mappa di luce: centro e mezza misura, sul pavimento
  uniform float uAlto;      // 0 fra le candele, 1 dall'alto

  float caso(float n) {
    n = fract(n * .1031);
    n *= n + 33.33;
    n *= n + n;
    return fract(n);
  }

  // rumore morbido in una dimensione, fra -1 e 1
  float onda(float x) {
    float i = floor(x), f = fract(x);
    return mix(caso(i), caso(i + 1.), f * f * (3. - 2. * f)) * 2. - 1.;
  }

  // quanta luce fa una fiamma: un respiro lento e ogni tanto un guizzo. Gira intorno a 1
  float luce(float seme) {
    float t = uTempo + seme * 90.;
    float guizzo = smoothstep(.4, 1., onda(t * .37));
    return 1. + uTremolio * (.09 * onda(t * 1.7) + .06 * onda(t * 5.3) + (.03 + .2 * guizzo) * onda(t * 11.));
  }

  // di quanto si sposta la punta della fiamma, in orizzontale
  vec2 oscilla(float seme) {
    float t = uTempo + seme * 90.;
    float guizzo = .4 + smoothstep(.4, 1., onda(t * .37));
    return uTremolio * .09 * guizzo * vec2(onda(t * 1.3) + .5 * onda(t * 4.1), onda(t * 1.5 + 40.) + .5 * onda(t * 3.7 + 40.));
  }

  vec2 pianta(vec2 p) { return (p - uPianta.xy) / uPianta.zw * .5 + .5; }

  // il colore senza la forza: il canale più alto diventa 1
  vec3 tono(vec3 c) { return c / max(max(c.r, c.g), max(c.b, 1e-4)); }
`;

const ISTANZA = /* glsl */`
  attribute vec4 aBase;
  attribute vec4 aVivo;
  attribute vec3 aTinta;
`;

// a tutto schermo
export const SCHERMO = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = position.xy * .5 + .5;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

// ------------------------------------------------------------ mappa di luce

// la luce di tutte le candele, vista dall'alto. Ogni candela vi somma il suo
// alone; pavimento e cera leggono la mappa una volta sola, quindi il costo per
// pixel non dipende da quante sono
export const luci = {
  vertex: /* glsl */`
    ${COMUNE}${ISTANZA}
    uniform sampler2D uVicine;  // per ogni candela, le sei più vicine: x, z, raggio, altezza
    varying vec2 vQui;
    flat varying vec3 vLume;    // forza, altezza, raggio della candela
    flat varying vec3 vTinta;
    flat varying vec4 vVicine[6];

    void main() {
      float raggio = 8.;
      vTinta = aTinta;
      vec2 centro = aBase.xy + oscilla(aVivo.w);
      vLume = vec3(aVivo.x * luce(aVivo.w), aBase.w + .32, aBase.z);
      for (int i = 0; i < 6; i++) {
        vVicine[i] = texelFetch(uVicine, ivec2(i, gl_InstanceID), 0);
        vVicine[i].xy -= centro;
      }
      vQui = position.xy * raggio;
      gl_Position = vec4((centro + vQui - uPianta.xy) / uPianta.zw, 0., 1.);

      // niente da disegnare se è spenta, o se il suo alone resta tutto fuori dall'inquadratura
      vec3 v = (viewMatrix * vec4(centro.x, 0., centro.y, 1.)).xyz;
      vec2 apre = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
      vec2 fuori = (abs(v.xy) * apre + v.z) / sqrt(1. + apre * apre);
      if (vLume.x < .002 || max(v.z, max(fuori.x, fuori.y)) > raggio + 1.5) gl_Position = vec4(2., 2., 2., 1.);
    }
  `,
  fragment: /* glsl */`
    varying vec2 vQui;
    flat varying vec3 vLume;
    flat varying vec3 vTinta;
    flat varying vec4 vVicine[6];
    layout(location = 0) out vec4 oLuce;    // colore con le ombre; nell'alpha la forza senza ombre
    layout(location = 1) out vec4 oVerso;   // da che parte arriva, e la forza con le ombre

    void main() {
      float d2 = dot(vQui, vQui), d = sqrt(d2), h = vLume.y;
      float fine = max(0., 1. - d2 / 64.);
      float luce = vLume.x * h * pow(d2 + h * h, -1.5) * fine * fine;

      // ai piedi della candela è buio: il corpo copre la propria fiamma
      float ombra = smoothstep(vLume.z, vLume.z + .75, d) * .85 + .15;

      // le vicine: per ognuna, il punto del raggio di luce che le passa più accanto
      for (int i = 0; i < 6; i++) {
        vec4 c = vVicine[i];
        float t = clamp(dot(c.xy, vQui) / max(d2, 1e-4), 0., 1.);
        float lato = length(c.xy - vQui * t);
        float sfuma = .1 + .25 * (1. - t);  // più è lontana, più il bordo è morbido
        float quota = h * (1. - t);
        ombra *= 1. - .88 * smoothstep(c.z + sfuma, c.z - sfuma, lato) * smoothstep(c.w + .15, c.w - .1, quota);
      }

      float cade = luce * ombra;
      oLuce = vec4(vTinta * cade, luce);
      oVerso = vec4(vQui / max(d, 1e-3) * cade, cade, 0.);
    }
  `,
};

// ------------------------------------------------------------ cera

export const cera = {
  vertex: /* glsl */`
    ${COMUNE}${ISTANZA}
    attribute vec3 tangente;
    attribute float giro;
    varying vec3 vPos;
    varying vec3 vNormale;
    varying float vRaggio;      // 0 al centro, 1 sul fianco
    flat varying vec4 vBase;
    flat varying vec4 vFuoco;   // posizione della fiamma, forza
    flat varying vec3 vTinta;
    flat varying vec3 vAssorbe; // quanto in fretta la cera spegne rosso, verde e blu

    // il punto della superficie ad angolo a. p: raggio, quota, altezza dell'orlo
    vec3 superficie(float a, vec3 p) {
      float s = aVivo.w * 60., R = aBase.z, H = aBase.w;
      float onde = sin(a * 2. + s) * .5 + sin(a * 3. + s * 1.7) * .3 + sin(a * 5. + s * 2.9) * .2;
      float orlo = p.z * R * ((.4 + .9 * caso(s + 3.)) * (1. + onde * .32) + .03 * sin(a * 9. + s) * sin(a * 7. + s));
      float y = p.y * H + orlo;
      float r = p.x * R * (1. + .018 * onde + .012 * sin(y * 4. + a * 2. + s));

      // colature: scendono dall'orlo e finiscono in una goccia
      float fianco = smoothstep(.93, 1., p.x);
      for (int i = 0; i < 3; i++) {
        float n = caso(s * 7. + float(i) * 13.);
        if (n > .62) continue;
        float da = abs(mod(a - n * 10.13 + 3.1416, 6.2832) - 3.1416);
        float lunga = H * (.2 + .7 * caso(n * 97.));
        float giu = H - y;
        float largo = .13 + .07 * smoothstep(lunga * .5, lunga, giu);
        r += R * .075 * fianco * exp(-da * da / (largo * largo)) * smoothstep(lunga, lunga - .1, giu);
      }
      return vec3(cos(a) * r, y, sin(a) * r);
    }

    void main() {
      // ogni candela la disegna una sola delle due geometrie: vicino tante facce,
      // lontano e nel riflesso (che è sfocato) poche
      float dista = (projectionMatrix * viewMatrix * vec4(aBase.x, 0., aBase.y, 1.)).w;
      bool vicina = dista < 7. && uSpecchio > 0.;
      if (dista < -1. || vicina != (VICINA == 1) || aBase.z < .01) { gl_Position = vec4(2., 2., 2., 1.); return; }

      vec3 p = superficie(giro, position);
      vec3 lungo = superficie(giro, position + tangente * .02) - p;
      vec3 attorno = superficie(giro + .04, position) - p;
      vNormale = normalize(cross(lungo, attorno) + vec3(0., 1e-7, 0.));
      vPos = p + vec3(aBase.x, 0., aBase.y);
      vRaggio = position.x;
      vBase = aBase;
      vTinta = aTinta;
      // il colore della luce è quello che attraversa meglio la cera
      vec3 x = -log(aTinta);
      vAssorbe = 1.8 + 3.6 * x + 1.4 * x * x;
      vec2 o = oscilla(aVivo.w) * .5;
      vFuoco = vec4(aBase.x + o.x, aBase.w + .3, aBase.y + o.y, aVivo.x * luce(aVivo.w));
      gl_Position = projectionMatrix * viewMatrix * vec4(vPos.x, vPos.y * uSpecchio, vPos.z, 1.);
    }
  `,
  fragment: /* glsl */`
    ${COMUNE}
    uniform sampler2D uLuci;
    uniform sampler2D uRilievo;
    uniform float uNebbia;
    varying vec3 vPos;
    varying vec3 vNormale;
    varying float vRaggio;
    flat varying vec4 vBase;
    flat varying vec4 vFuoco;
    flat varying vec3 vTinta;
    flat varying vec3 vAssorbe;

    void main() {
      vec3 n = normalize(vNormale);
      vec3 occhio = cameraPosition * vec3(1., uSpecchio, 1.);
      vec3 v = normalize(occhio - vPos);

      // la grana della cera: lo stesso rilievo del pavimento, steso sui tre lati
      vec3 lati = n * n;
      vec2 sposta = vBase.xy * .37;
      vec4 grana = texture(uRilievo, vPos.zy * .3 + sposta) * lati.x + texture(uRilievo, vPos.xy * .3 + sposta) * lati.z + texture(uRilievo, vPos.xz * .4 + sposta) * lati.y;
      float solida = smoothstep(.45, .7, vRaggio);   // al centro la cera è fusa, e liscia
      n = normalize(n + vec3(grana.x, 0., grana.y) * .1 * solida);

      // la fiamma illumina la conca e l'orlo
      vec3 l = vFuoco.xyz - vPos;
      float d2 = dot(l, l);
      l /= sqrt(d2);
      float diretta = max(dot(n, l), 0.) * .05 / (d2 + .05);

      // e attraversa la cera: scendendo si spegne prima il blu, poi il verde, poi il rosso
      float via = length(vPos - vec3(vBase.x, vBase.w + .1, vBase.y)) - vBase.z * .4;
      vec3 dentro = exp(-max(via, 0.) * vAssorbe * mix(.8, 1.25, grana.a)) * mix(1., .5 + .6 * abs(dot(n, v)), solida);

      // le altre candele, dal lato in cui stanno. Si notano soprattutto se questa è spenta
      vec4 mappa = texture(uLuci, pianta(vBase.xy + n.xz * (vBase.z + .35)));
      vec3 altre = tono(mappa.rgb) * tono(mappa.rgb) * mappa.a * (.14 + .1 * max(n.y, 0.)) * mix(1., .3, min(vFuoco.w, 1.));

      // cera fusa: è liscia e riflette la fiamma
      vec3 r = reflect(-v, normalize(n + vec3(onda(vPos.x * 30.), 0., onda(vPos.z * 30.)) * .03));
      float lungo = clamp(dot(vFuoco.xyz - vPos, r), 0., 2.);
      vec3 manca = vPos + r * lungo - vFuoco.xyz;
      manca.y *= .35;
      float lucida = smoothstep(.08, .02, length(manca)) * smoothstep(.75, .5, vRaggio) * smoothstep(.0, .3, r.y) * smoothstep(24., 8., length(occhio - vPos));

      vec3 colore = vTinta * vFuoco.w * (diretta + sqrt(vTinta) * dentro * mix(.45, .74, solida) * (1. - .45 * uAlto)) + altre;
      colore += vTinta * vFuoco.w * lucida * 5.;

      colore *= exp(-length(cameraPosition - vPos) * uNebbia);
      gl_FragColor = vec4(colore, vPos.y / 4.);  // nel riflesso l'alpha è l'altezza
    }
  `,
};

// ------------------------------------------------------------ stoppino

export const stoppino = {
  vertex: /* glsl */`
    ${COMUNE}${ISTANZA}
    varying float vSu;
    flat varying float vBrace;
    void main() {
      vSu = position.y + .5;
      float a = aVivo.w * 6.2832;
      vec3 p = vec3(aBase.x, aBase.w - .02 + vSu * .19, aBase.y);
      p.xz += position.xz * .013 * (1.2 - .4 * vSu) + vec2(cos(a), sin(a)) * vSu * vSu * .05;
      // appena spenta la punta resta rossa, poi si raffredda
      vBrace = mix(exp(-(uTempo - aVivo.y) * .8), .25, aVivo.x);
      p.y *= uSpecchio;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      if (aBase.z < .01) gl_Position = vec4(2., 2., 2., 1.);
    }
  `,
  fragment: /* glsl */`
    varying float vSu;
    flat varying float vBrace;
    void main() {
      vec3 brace = vec3(3.2, .45, .06) * smoothstep(.45, 1., vSu) * vSu * vBrace;
      gl_FragColor = vec4(vec3(.024, .018, .014) * vBrace + brace, .5);
    }
  `,
};

// ------------------------------------------------------------ cerino

// il bastoncino che si tiene in mano: la fiamma è l'ultima delle istanze, una
// candela senza corpo. Per lui aVivo.y dice quanto è entrato in scena
export const cerino = {
  vertex: /* glsl */`
    ${COMUNE}${ISTANZA}
    uniform vec3 uGambo;        // dalla capocchia verso la mano
    varying vec3 vPos;
    varying vec3 vNormale;
    varying float vLungo;       // quanto è lontano dalla capocchia
    flat varying vec4 vFuoco;   // posizione della fiamma, forza
    flat varying vec4 vTinta;   // colore, grandezza
    void main() {
      float t = position.y + .5, grande = aVivo.z;
      vLungo = t * t * 2.;      // anelli più fitti verso la capocchia
      vec3 a = normalize(cross(uGambo, vec3(.3, 1., .2))), b = cross(a, uGambo);
      vNormale = a * position.x + b * position.z;
      float testa = (vLungo - .08) / .085;
      float raggio = max(.026 * smoothstep(0., .03, vLungo), .048 * sqrt(max(0., 1. - testa * testa)));
      vec3 capo = vec3(aBase.x, aBase.w + .06 + .12 * grande, aBase.y);
      vPos = capo + (uGambo * vLungo + vNormale * raggio) * grande;
      vFuoco = vec4(capo + vec3(0., .16 * grande, 0.), aVivo.x * luce(aVivo.w));
      vTinta = vec4(aTinta, grande);
      gl_Position = projectionMatrix * viewMatrix * vec4(vPos.x, vPos.y * uSpecchio, vPos.z, 1.);
      if (aVivo.y < .01) gl_Position = vec4(2., 2., 2., 1.);
    }
  `,
  fragment: /* glsl */`
    ${COMUNE}
    uniform sampler2D uLuci;
    varying vec3 vPos;
    varying vec3 vNormale;
    varying float vLungo;
    flat varying vec4 vFuoco;
    flat varying vec4 vTinta;
    void main() {
      // la carta cerata lascia passare la luce: un po' ne arriva anche dietro
      vec3 l = (vFuoco.xyz - vPos) / vTinta.w;
      float d2 = dot(l, l);
      float sua = vFuoco.w * (.6 + .4 * dot(normalize(vNormale), l / sqrt(d2))) * .2 / (d2 + .06);
      vec4 mappa = texture(uLuci, pianta(vPos.xz));
      vec3 altre = tono(mappa.rgb) * min(mappa.a, 1.5) * .14;

      // vicino alla fiamma è già carbone, e sul confine c'è la brace
      float punto = vLungo + .02 * onda(vLungo * 40. + vNormale.x * 3.);
      vec3 carta = mix(vec3(.03, .02, .016), vec3(.95, .85, .66), smoothstep(.2, .32, punto));
      vec3 colore = carta * (vTinta.rgb * sua + altre);
      colore += vec3(2.4, .36, .05) * vFuoco.w * smoothstep(.14, .2, punto) * smoothstep(.28, .22, punto);
      gl_FragColor = vec4(colore, vPos.y / 4.);
    }
  `,
};

// ------------------------------------------------------------ fiamma

export const fiamma = {
  vertex: /* glsl */`
    ${COMUNE}${ISTANZA}
    varying vec2 vUv;           // x in mezze larghezze, y da 0 alla base a 1 in punta
    flat varying vec4 vForma;   // forza, piega della punta, quanto si guarda dall'alto, seme
    flat varying vec3 vCuore;
    flat varying vec3 vBordo;
    void main() {
      // il bordo è più carico del cuore
      vCuore = pow(aTinta, vec3(1.3));
      vBordo = pow(aTinta, vec3(2.5));
      float vita = aVivo.x, seme = aVivo.w;
      float forza = luce(seme);
      // dall'alto quelle delle candele sono più grandi del vero: da così lontano sparirebbero nella cera
      float cresce = aBase.z > 0. ? uAlto : 0.;
      float alta = .63 * aVivo.z * (.35 + .65 * vita) * (.7 + .3 * forza) * (1. + .5 * cresce);
      float larga = .088 * aVivo.z * (.55 + .45 * vita) * (1. + .9 * cresce);

      vec3 centro = vec3(aBase.x, (aBase.w + .06 + alta * .5) * uSpecchio, aBase.y);
      vec3 v = normalize(cameraPosition - centro);
      vec3 destra = normalize(vec3(v.z + 1e-4, 0., -v.x));
      vec3 su = cross(v, destra) * uSpecchio;

      // un cartello rivolto alla camera: dall'alto la fiamma si accorcia fino a un disco
      float sopra = abs(v.y);
      float mezza = mix(alta * .5, larga * 1.15, smoothstep(.45, 1., sopra));
      vec2 o = oscilla(seme);
      vForma = vec4(vita * forza, dot(vec3(o.x, 0., o.y), destra) / larga, smoothstep(.45, 1., sopra), seme);
      vUv = vec2(position.x * 3., position.y * .7 + .5);
      vec3 p = centro + destra * position.x * 3. * larga + su * position.y * 1.4 * mezza;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      if (vita < .004) gl_Position = vec4(2., 2., 2., 1.);
    }
  `,
  fragment: /* glsl */`
    ${COMUNE}
    uniform float uNebbia;
    varying vec2 vUv;
    flat varying vec4 vForma;
    flat varying vec3 vCuore;
    flat varying vec3 vBordo;

    void main() {
      float y = vUv.y;
      float su = clamp(y, 0., 1.);
      // la punta oscilla, la base sta ferma sullo stoppino
      float x = vUv.x - vForma.y * su * su * (1. - vForma.z) - .12 * onda(su * 3. - uTempo * 3. + vForma.w * 50.) * su * uTremolio;

      // mezza larghezza a ogni altezza: stretta in basso, piena a un terzo, a punta in cima
      float goccia = 1.75 * pow(su, .5) * pow(1. - su, .8);
      float disco = 2. * sqrt(su * (1. - su));
      float largo = max(mix(goccia, disco, vForma.z), .001);
      float d = abs(x) / largo;
      float dentro = step(0., y) * step(y, 1.);

      float corpo = dentro * smoothstep(1.05, .6, d);
      float cuore = dentro * smoothstep(.98, .3, d) * mix(smoothstep(.1, .42, su), 1., vForma.z);
      // in basso è trasparente e si intravede lo stoppino
      float velo = mix(mix(.12, 1., smoothstep(.04, .38, su)), 1., vForma.z);

      vec3 colore = (vBordo * corpo * velo * 3. + vCuore * cuore * 11.) * (uSpecchio < 0. ? 1.7 : 1.);
      // alla base brucia azzurra, sul bordo
      colore += vec3(0., .06, .15) * dentro * smoothstep(.24, .02, su) * smoothstep(1.2, .75, d) * smoothstep(.2, .9, d) * (1. - vForma.z);
      // alone nell'aria
      float r = length(vec2(vUv.x * .5, (y - .45) * 2.));
      colore += vBordo * .35 * pow(max(0., 1. - r / 1.4), 3.);

      colore *= vForma.x * exp(-uNebbia * .75 / max(gl_FragCoord.w, 1e-4));
      gl_FragColor = vec4(colore, 1.);
    }
  `,
};

// ------------------------------------------------------------ fumo

export const fumo = {
  vertex: /* glsl */`
    ${COMUNE}${ISTANZA}
    varying vec2 vUv;
    flat varying vec3 vFumo;    // da quanto è spenta, filo delle candele accese, seme
    flat varying vec3 vTinta;
    void main() {
      vTinta = mix(vec3(1.), aTinta, .65);
      float spenta = (uTempo - aVivo.y) * (aVivo.x < .5 ? 1. : 1e3);
      float filo = step(.62, caso(aVivo.w * 313.)) * aVivo.x;   // fumano sempre solo alcune
      vFumo = vec3(spenta, filo, aVivo.w);
      vUv = vec2(position.x, position.y * .5 + .5);

      vec3 piede = vec3(aBase.x, aBase.w + mix(.17, .62, aVivo.x), aBase.y);
      vec3 v = cameraPosition - piede;
      vec3 destra = normalize(vec3(v.z + 1e-4, 0., -v.x));
      vec3 p = piede + destra * position.x * .75 + vec3(0., vUv.y * 4.4, 0.);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      if (aBase.z < .01 || (spenta > 9. && filo < .01) || length(v) < 1.) gl_Position = vec4(2., 2., 2., 1.);
    }
  `,
  fragment: /* glsl */`
    ${COMUNE}
    uniform float uFumo;
    uniform float uNebbia;
    varying vec2 vUv;
    flat varying vec3 vFumo;
    flat varying vec3 vTinta;

    void main() {
      float su = clamp(vUv.y, 0., 1.), x = vUv.x;
      float t = uTempo * .55 + vFumo.z * 70.;
      // un filo che salendo serpeggia e si apre in tre lembi, ognuno con un lato
      // netto e uno che sfuma: come un velo piegato
      float ampio = smoothstep(.0, .6, su), lembi = 0.;
      for (int i = 0; i < 3; i++) {
        float k = float(i);
        float c = ampio * .55 * onda(su * (3.2 + k * .5) - t + k * .7)
          + smoothstep(.03, .3, su) * (.13 * onda(su * (9. + k) - t * 2.6 + k * .9) + .05 * onda(su * 21. - t * 5. + k * 3.));
        float s = (x - c) * (i == 1 ? -1. : 1.);
        lembi += smoothstep(-.012, .012, s) * exp(-max(s, 0.) / (.03 + .2 * ampio)) * (.6 + .4 * onda(su * 7. - t * 2. + k * 3.));
      }

      // quello che si vede a quest'altezza è uscito dallo stoppino un po' di tempo fa
      float uscito = vFumo.x - su * 2.6;
      float sbuffo = smoothstep(0., .6, uscito) * exp(-uscito * .6) * 2.2;
      float forza = sbuffo + vFumo.y * .16;

      forza *= lembi * smoothstep(0., .015, su) * pow(1. - su, 1.4) * smoothstep(1., .75, abs(x));
      gl_FragColor = vec4(vTinta * forza * uFumo * .11 * exp(-uNebbia / max(gl_FragCoord.w, 1e-4)), 1.);
    }
  `,
};

// ------------------------------------------------------------ pavimento

// il rilievo, calcolato una volta sola in una texture che si ripete senza giunte.
// rg pendenza, b pendenza al quadrato, a macchie: allontanandosi le mipmap
// spianano la prima ma non la seconda, e la differenza dice quanto è ruvido
export const rilievo = /* glsl */`
  varying vec2 vUv;

  vec2 dado(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(.1031, .103, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }
  float punta(vec2 c, vec2 f) { float a = dado(c).x * 6.2832; return dot(vec2(cos(a), sin(a)), f); }
  float rumore(vec2 p, float giro) {
    vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);
    vec2 a = mod(i, giro), b = mod(i + 1., giro);
    return mix(mix(punta(a, f), punta(vec2(b.x, a.y), f - vec2(1., 0.)), u.x),
               mix(punta(vec2(a.x, b.y), f - vec2(0., 1.)), punta(b, f - 1.), u.x), u.y);
  }
  // bollicine, come un velo d'acqua su una pietra
  float bolle(vec2 p, float giro) {
    vec2 i = floor(p), f = p - i;
    float m = 1.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y), c = o + .1 + .8 * dado(mod(i + o, giro)) - f;
      m = min(m, dot(c, c));
    }
    return m;
  }
  float quota(vec2 u) {
    return rumore(u * 13., 13.) * .2 + rumore(u * 34., 34.) * .2 + rumore(u * 87., 87.) * .13 - bolle(u * 61., 61.) * .12;
  }

  void main() {
    const float e = 1. / 1024.;
    vec2 p = vec2(quota(vUv + vec2(e, 0.)) - quota(vUv - vec2(e, 0.)), quota(vUv + vec2(0., e)) - quota(vUv - vec2(0., e))) / (2. * e) / 9.;
    float macchie = rumore(vUv * 5., 5.) + .5 * rumore(vUv * 11., 11.) + .25 * rumore(vUv * 23., 23.);
    gl_FragColor = vec4(p, dot(p, p), macchie * .5 + .5);
  }
`;

export const pavimento = {
  vertex: /* glsl */`
    varying vec3 vPos;
    void main() {
      vPos = vec3(position.x, 0., position.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
    }
  `,
  fragment: /* glsl */`
    ${COMUNE}
    uniform sampler2D uLuci;
    uniform sampler2D uVerso;
    uniform sampler2D uRilievo;
    uniform sampler2D uRiflesso;  // la scena capovolta; nell'alpha l'altezza di ciò che si vede
    uniform mat4 uVista;          // con che camera è stata disegnata
    uniform float uRuvido;
    uniform float uNebbia;
    uniform float uPatina;         // quanto si vede la superficie, oltre ai riflessi
    varying vec3 vPos;

    const vec2 GIRI[8] = vec2[8](
      vec2(.24, .1), vec2(-.42, .3), vec2(.1, -.62), vec2(-.3, -.72), vec2(.95, .35), vec2(-1.05, -.15), vec2(.2, 1.3), vec2(.35, -1.45));

    // dove finisce lo sguardo rimbalzando su una pendenza. Nella scena capovolta
    // il raggio non rimbalza, prosegue sotto il pavimento: basta sapere a che
    // altezza sta quello che incontra
    vec2 rimbalza(vec3 verso, vec2 pendenza, float quota) {
      vec3 r = reflect(verso, normalize(vec3(-pendenza.x, 1., -pendenza.y)));
      r.y = max(r.y, .05);
      vec4 c = uVista * vec4(vPos + vec3(r.x, -r.y, r.z) * quota / r.y, 1.);
      return c.w < .05 ? vec2(-1.) : c.xy / c.w * .5 + .5;
    }

    vec4 dadi(vec2 p) {
      vec4 q = fract(p.xyxy * vec4(.1031, .103, .0973, .1099));
      q += dot(q, q.wzxy + 33.33);
      return fract((q.xxyz + q.yzzw) * q.zywx);
    }

    // dall'alto il rilievo è troppo fine per vedersi, ma luccica: è fatto di faccette
    // inclinate a caso, e brilla quella che riflette una fiamma proprio verso chi
    // guarda. Basta che la fiamma tremi, o che ci si sposti, e ne brilla un'altra
    float scintille(vec2 dove, float lato, vec2 serve, float pixel) {
      vec2 cella = floor(dove / lato);         // una faccetta per cella
      vec4 sorte = dadi(cella);
      vec4 altra = dadi(cella + 71.3);
      float a = sorte.y * 6.2832;
      float t = uTempo * min(uTremolio, 1.) * 1.7;
      vec2 trema = vec2(onda(t + altra.x * 90.), onda(t * 1.3 + altra.y * 90.)) * .15;
      vec2 manca = vec2(cos(a), sin(a)) * sqrt(-2. * log(sorte.x + 1e-4)) * .42 + trema - serve;

      // mai più piccola di un pixel, altrimenti sfarfalla; ma se si allarga si attenua
      float grande = max(.02, pixel * .8);
      vec2 qui = dove - (cella + .18 + .64 * sorte.zw) * lato;
      // tante deboli, poche forti
      return exp(-dot(manca, manca) / .025 - dot(qui, qui) / (grande * grande)) * (.12 + pow(altra.z, 5.) * 2.) * .8 / grande;
    }

    void main() {
      vec3 verso = vPos - cameraPosition;
      float dista = length(verso);
      verso /= dista;

      // due strati della stessa texture, girati e in scala diversa: non si vede che si ripete
      const mat2 GIRO = mat2(.8, .6, -.6, .8);
      vec4 a = texture(uRilievo, vPos.xz * .4);
      vec4 b = texture(uRilievo, GIRO * vPos.xz * .23 + .37);
      float macchie = a.a * .45 + b.a * .55;
      float ruvido = uRuvido * mix(.4, 1.3, smoothstep(.36, .62, b.a));
      vec2 pendenza = (a.xy + b.xy * GIRO * .8) * ruvido;
      float perso = max(0., a.b - dot(a.xy, a.xy)) + .64 * max(0., b.b - dot(b.xy, b.xy));
      float sparso = sqrt(perso * .5) * ruvido + .014 + .04 * uRuvido;

      // --- riflesso: vicino, ogni rilievo riflette un pezzo diverso di fiamma;
      // lontano i rilievi non si distinguono più e restano scie morbide
      float corpo = textureLod(uRiflesso, rimbalza(verso, vec2(0.), .5), 1.).a * 4.;
      float quota = min(corpo + .06, 1.7);
      vec2 qui = rimbalza(verso, pendenza, quota);
      vec2 passo = (rimbalza(verso, pendenza + vec2(0., sparso), quota) - qui) * vec2(textureSize(uRiflesso, 0));
      float lod = clamp(log2(length(passo) * .6 + 1e-3), 0., 6.);
      vec3 riflesso = vec3(0.);
      for (int i = 0; i < 8; i++) {
        vec2 uv = rimbalza(verso, pendenza + GIRI[i] * sparso, quota);
        vec2 bordo = smoothstep(vec2(0.), vec2(.04), uv) * smoothstep(vec2(1.), vec2(.96), uv);
        riflesso += textureLod(uRiflesso, uv, lod).rgb * bordo.x * bordo.y;
      }
      riflesso *= .125;
      float fresnel = .3 + .7 * pow(clamp(1. + verso.y, 0., 1.), 5.);

      // --- la superficie: scura, con una patina d'oro che si accende vicino alle fiamme
      vec3 luce = texture(uLuci, pianta(vPos.xz)).rgb;
      vec3 arriva = texture(uVerso, pianta(vPos.xz)).xyz;
      vec2 da = arriva.xy / max(arriva.z, 1e-3);
      float rilievo = max(0., 1. + dot(pendenza, da) * mix(1.1, .4, uAlto));
      float oro = mix(smoothstep(.3, .75, macchie), .75, uAlto);
      // dall'alto più contrasto: chiaro vicino alle fiamme, scuro fra una fila e l'altra
      float lume = mix(1., arriva.z * .8, uAlto);
      // il metallo rende la luce più carica: dove è buio il tono lo dà il riflesso
      vec3 metallo = tono(luce + riflesso * .01);
      vec3 superficie = luce * metallo * mix(.45, 1., oro) * lume * rilievo;

      // dall'alto i riflessi sono puntini sotto le candele: si spengono
      vec3 colore = superficie * uPatina + riflesso * fresnel * mix(vec3(1.), metallo * 1.6, .75) * (1. - uAlto);
      if (uAlto > .3) {
        // da quanta luce arriva si capisce quanto è lontana la fiamma, e che pendenza serve
        const float FIAMMA = 1.1;   // altezza media
        float via = sqrt(max(0., pow(FIAMMA / max(arriva.z, .02), .667) - FIAMMA * FIAMMA));
        vec3 n = normalize(vec3(-da.x * via, FIAMMA, -da.y * via)) - verso;
        float pixel = length(dFdx(vPos.xz));
        float brilla = scintille(GIRO * vPos.xz, .19, -n.xz / n.y, pixel) + scintille(vPos.zx * GIRO + 9., .31, -n.zx / n.y, pixel * 1.3);
        colore += metallo * brilla * lume * arriva.z * smoothstep(.3, 1., uAlto);
      }
      colore *= exp(-dista * uNebbia);
      gl_FragColor = vec4(colore, 1.);
    }
  `,
};

// ------------------------------------------------------------ bagliore e stampa

// l'alone delle fiamme: la scena rimpicciolita sei volte, poi risommata dalla
// più piccola alla più grande
export const riduci = /* glsl */`
  uniform sampler2D uDa;
  uniform float uPrimo;
  varying vec2 vUv;
  vec4 t(vec2 o) { return texture(uDa, vUv + o / vec2(textureSize(uDa, 0))); }
  // al primo giro i puntini accecanti pesano meno: niente sfarfallio
  vec4 media(vec4 a, vec4 b, vec4 c, vec4 d) {
    vec4 m = vec4(.25);
    if (uPrimo > .5) {
      m = 1. / (1. + vec4(max(a.r, a.b), max(b.r, b.b), max(c.r, c.b), max(d.r, d.b)));
      m /= dot(m, vec4(1.));
    }
    return a * m.x + b * m.y + c * m.z + d * m.w;
  }
  void main() {
    vec4 a = t(vec2(-2, 2)), b = t(vec2(0, 2)), c = t(vec2(2, 2)), d = t(vec2(-2, 0)), e = t(vec2(0)), f = t(vec2(2, 0));
    vec4 g = t(vec2(-2, -2)), h = t(vec2(0, -2)), i = t(vec2(2, -2));
    vec4 j = t(vec2(-1, 1)), k = t(vec2(1, 1)), l = t(vec2(-1, -1)), m = t(vec2(1, -1));
    gl_FragColor = media(j, k, l, m) * .5 + (media(a, b, d, e) + media(b, c, e, f) + media(d, e, g, h) + media(e, f, h, i)) * .125;
  }
`;

export const ingrandisci = /* glsl */`
  uniform sampler2D uDa;
  uniform float uPeso;
  varying vec2 vUv;
  void main() {
    vec2 p = 1. / vec2(textureSize(uDa, 0));
    vec3 c = texture(uDa, vUv).rgb * 4.;
    c += (texture(uDa, vUv + vec2(p.x, 0.)).rgb + texture(uDa, vUv - vec2(p.x, 0.)).rgb + texture(uDa, vUv + vec2(0., p.y)).rgb + texture(uDa, vUv - vec2(0., p.y)).rgb) * 2.;
    c += texture(uDa, vUv + p).rgb + texture(uDa, vUv - p).rgb + texture(uDa, vUv + vec2(p.x, -p.y)).rgb + texture(uDa, vUv + vec2(-p.x, p.y)).rgb;
    gl_FragColor = vec4(c / 16. * uPeso, 1.);
  }
`;

export const stampa = /* glsl */`
  uniform sampler2D uQuadro;
  uniform sampler2D uAlone;
  uniform float uBagliore;
  uniform float uEspone;
  uniform float uTempo;
  varying vec2 vUv;
  vec3 pellicola(vec3 c) { return clamp(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0., 1.); }
  void main() {
    // il bagliore è un po' più carico di quello che lo fa: così non sbianca
    vec3 a = texture(uAlone, vUv).rgb;
    a *= pow(a / max(max(a.r, a.g), max(a.b, 1e-4)), vec3(.37));
    vec3 c = texture(uQuadro, vUv).rgb + a * uBagliore;
    vec2 q = vUv - .5;
    c *= uEspone * (1. - .9 * dot(q, q));
    // curva da pellicola: le fiamme non bruciano, i neri restano neri
    // (i mezzi toni tengono la tinta, solo le luci forti vanno verso il bianco)
    float m = max(max(c.r, c.g), max(c.b, 1e-4));
    c = mix(c / m * pellicola(vec3(m)), pellicola(c), smoothstep(.4, 5., m) * .8 + .2);
    c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
    // un velo di grana, che toglie le bande dalle sfumature scure
    vec3 g = fract(vec3(gl_FragCoord.xyx) * vec3(.1031, .103, .0973) + fract(uTempo * 7.13));
    g += dot(g, g.yzx + 33.33);
    gl_FragColor = vec4(c + (fract((g.x + g.y) * g.z) - .5) * .018, 1.);
  }
`;
