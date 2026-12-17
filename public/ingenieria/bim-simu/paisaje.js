// Paisaje: fondo 360° real del desierto (HDRI de Poly Haven, CC0) que cambia de día a atardecer con la hora,
// y piedras y matorrales del desierto repartidos por la meseta (cada forma se dibuja una vez y se repite miles de veces).
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// ruido simple y estable (valor con interpolación suave) para relieve y reparto
function azar(s) { return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function ruido1(x, sem) { const i = Math.floor(x), f = x - i, h = n => { const v = Math.sin((n + sem * 131.7) * 127.1) * 43758.5453; return v - Math.floor(v); }; const u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; }

export function crearPaisaje({ scene, renderer, sueloEn, MESETA, RT, PISO, libre }) {
  // ---------- fondo 360°: dos fotos HDRI (día y atardecer) recortadas al cielo y el horizonte ----------
  // se dibujan en una esfera que sigue a la cámara y gira para que el sol de la foto quede donde está el sol de la escena
  let pend = 2, aviso = null, ultimo = -1; function listo() { if (--pend === 0) { ultimo = -1; aviso?.(); } }
  const PARTE = .515, U_SOL = .6; // cielo puro (sin paisaje de la foto): llega apenas bajo el horizonte; el sol de ambas fotos está en u≈0,6
  const carga = new THREE.TextureLoader(), tx = u => { const t = carga.load(u, () => listo()); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const uni = { tDia: { value: tx('../env/cielo-dia.webp') }, tOca: { value: tx('../env/cielo-ocaso.webp') }, mezcla: { value: 0 }, luz: { value: 1 }, bruma: { value: new THREE.Color() }, noche: { value: new THREE.Color(0x0b1220) } };
  const matCielo = new THREE.ShaderMaterial({
    uniforms: uni, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform sampler2D tDia, tOca; uniform float mezcla, luz; uniform vec3 noche, bruma; varying vec2 vUv;
      void main(){ vec3 c = mix(texture2D(tDia, vUv).rgb, texture2D(tOca, vUv).rgb, mezcla); c = mix(noche, c * luz, clamp(luz * 1.4, 0., 1.));
      c = mix(bruma, c, smoothstep(.02, .1, vUv.y)); gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  matCielo.toneMapped = false; // la foto ya viene con su exposición
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 96, 40, 0, Math.PI * 2, 0, Math.PI * PARTE), matCielo);
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  // reflejos: se calculan desde la misma esfera
  const envEsc = new THREE.Scene(), skyEnv = new THREE.Mesh(sky.geometry, matCielo); envEsc.add(skyEnv);
  const pm = new THREE.PMREMGenerator(renderer); let envRT = null;
  const montes = new THREE.Group(); // compatibilidad: ya no hay cerros dibujados, los da la foto

  // ---------- piedras y matorrales ----------
  const r = azar(9071);
  function piedraGeo(sem) {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, rr = azar(sem), v = V();
    const sx = .8 + rr() * .7, sy = .45 + rr() * .4, sz = .7 + rr() * .6;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = .78 + rr() * .4; p.setXYZ(i, v.x * k * sx, Math.max(-.25, v.y * k * sy), v.z * k * sz); }
    g.deleteAttribute('normal'); g.deleteAttribute('uv'); const ng = g.toNonIndexed(); ng.computeVertexNormals(); return ng; // facetada, como roca partida
  }
  function matorralGeo(sem) { // tola: mata redonda y baja de ramitas secas
    const rr = azar(sem), partes = [];
    for (let i = 0; i < 7; i++) { const g = new THREE.IcosahedronGeometry(.35 + rr() * .25, 0), a = rr() * 6.28, d = rr() * .45; g.translate(Math.cos(a) * d, .25 + rr() * .25, Math.sin(a) * d); partes.push(g); }
    const pos = [], v = V(); for (const g of partes) { const ng = g.index ? g.toNonIndexed() : g, p = ng.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.x += (rr() - .5) * .12; v.z += (rr() - .5) * .12; pos.push(v.x, v.y, v.z); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  }
  const matPiedra = new THREE.MeshStandardMaterial({ color: 0xb19a7e, roughness: .95, flatShading: true });
  const matMata = new THREE.MeshStandardMaterial({ color: 0x8f8550, roughness: 1, flatShading: true });
  const sembrados = [];
  function sembrar(geo, mat, n, donde, esc, sombra) {
    const im = new THREE.InstancedMesh(geo, mat, n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = V(), p = V(), c = new THREE.Color();
    let k = 0;
    for (let t = 0; t < n * 6 && k < n; t++) {
      const pt = donde(); if (!pt) continue;
      const y = sueloEn(pt.x, pt.z); if (!isFinite(y)) continue;
      const sc = esc(); p.set(pt.x, y - sc * .12, pt.z); e.set((r() - .5) * .3, r() * 6.28, (r() - .5) * .3); q.setFromEuler(e); s.set(sc * (.8 + r() * .4), sc * (.8 + r() * .4), sc * (.8 + r() * .4));
      im.setMatrixAt(k, m.compose(p, q, s)); im.setColorAt(k, c.setHSL(.08 + r() * .04, .18 + r() * .14, .5 + r() * .16)); k++;
    }
    im.count = k; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = sombra; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); sembrados.push(im); return im;
  }
  const enMeseta = () => { const a = r() * 6.283, R = RT + 14 + Math.sqrt(r()) * (860 - RT - 14), x = Math.cos(a) * R, z = Math.sin(a) * R; return libre(x, z) ? { x, z } : null; };
  const alPie = () => { const a = r() * 6.283, R = PISO - 2 - r() ** 2 * 24, x = Math.cos(a) * R, z = Math.sin(a) * R; return libre(x, z) ? { x, z } : null; };
  // piedras del tamaño real del desierto (gravilla gruesa y algunas de 30–50 cm); sin matorrales
  for (let i = 0; i < 3; i++) sembrar(piedraGeo(11 + i * 7), matPiedra, 900, enMeseta, () => .08 + r() ** 3 * .32, false);
  sembrar(piedraGeo(91), matPiedra, 260, alPie, () => .2 + r() ** 2 * .7, true); // bolones caídos al pie de los bancos
  void matorralGeo; void matMata;

  // ---------- hora del día ----------
  const DIA = new THREE.Color(0xcfc6b4), OCASO = new THREE.Color(0xc79a78), NOCHE = new THREE.Color(0x1a2230), sunV = V();
  const uHaze = { value: new THREE.Color() };
  const angTex = Math.atan2(Math.sin(U_SOL * Math.PI * 2), -Math.cos(U_SOL * Math.PI * 2));
  function actualizar(solDir, k) {
    sunV.copy(solDir).normalize();
    const ocaso = Math.max(0, Math.min(1, 1 - (sunV.y - .12) * 2.6)); // sol bajo: foto del atardecer
    uni.mezcla.value = ocaso; uni.luz.value = Math.max(.04, Math.min(1, k * 1.05 + ocaso * .15));
    sky.rotation.y = skyEnv.rotation.y = angTex - Math.atan2(sunV.z, sunV.x);
    uHaze.value.copy(NOCHE).lerp(DIA.clone().lerp(OCASO, ocaso), Math.min(1, k + ocaso * .3)).convertSRGBToLinear();
    uni.bruma.value.copy(uHaze.value);
    const clave = Math.round(ocaso * 10) * 1000 + Math.round(uni.luz.value * 20) * 10 + Math.round(sky.rotation.y * 4);
    if (clave !== ultimo) { ultimo = clave; envRT?.dispose(); envRT = pm.fromScene(envEsc, 0, .1, 3000); }
    return envRT.texture;
  }
  // la bruma del terreno pasa por el tonemapping ACES y el cielo no: se le aplica la misma curva para que el horizonte calce
  function ponerBruma(col, exp) { // exp nulo: la imagen pasa después por el tonemapping de los efectos
    if (exp == null) return uni.bruma.value.copy(col);
    const f = v => (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .432951) + .238081), k = exp / .6, r = col.r * k, g = col.g * k, b = col.b * k;
    const x = f(.59719 * r + .35458 * g + .04823 * b), y = f(.076 * r + .90834 * g + .01566 * b), z = f(.0284 * r + .13383 * g + .83777 * b);
    const cl = v => Math.max(0, Math.min(1, v));
    return uni.bruma.value.setRGB(cl(1.60475 * x - .53108 * y - .07367 * z), cl(-.10208 * x + 1.10813 * y - .00605 * z), cl(-.00327 * x - .07276 * y + 1.07602 * z));
  }
  // al terminar de cargar las fotos se rehace el mapa de reflejos
  function seguir(cam) { sky.position.copy(cam.position); }
  return { sky, montes, actualizar, seguir, sembrados, uHaze, ponerBruma, alCargar: f => aviso = f };
}
