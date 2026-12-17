// Paisaje: cielo físico (cambia con la hora), cordillera en el horizonte con bruma, y piedras y matorrales
// del desierto repartidos por la meseta (cada forma se dibuja una vez y se repite miles de veces).
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// ruido simple y estable (valor con interpolación suave) para relieve y reparto
function azar(s) { return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function ruido1(x, sem) { const i = Math.floor(x), f = x - i, h = n => { const v = Math.sin((n + sem * 131.7) * 127.1) * 43758.5453; return v - Math.floor(v); }; const u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; }

export function crearPaisaje({ scene, renderer, sueloEn, MESETA, RT, PISO, libre }) {
  // ---------- cielo ----------
  const sky = new Sky(); sky.scale.setScalar(1000); sky.frustumCulled = false; scene.add(sky);
  const U = sky.material.uniforms;
  U.turbidity.value = 4.5; U.rayleigh.value = 1.1; U.mieCoefficient.value = .004; U.mieDirectionalG.value = .82;
  const uEsc = { value: .55 };
  const escalar = m => { m.fog = false; m.onBeforeCompile = sh => { sh.uniforms.uEsc = uEsc; sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uEsc;\nvoid main() {').replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * uEsc, 1.0 );'); }; };
  escalar(sky.material);
  const cieloEnv = new THREE.Scene(), skyEnv = new Sky(); skyEnv.scale.setScalar(1000); cieloEnv.add(skyEnv); escalar(skyEnv.material);
  Object.assign(skyEnv.material.uniforms, THREE.UniformsUtils.clone(sky.material.uniforms));
  const pm = new THREE.PMREMGenerator(renderer); let envRT = null;

  // ---------- cordillera ----------
  const N = 540, M = 16, R0 = 1100, R1 = 2700;
  const pos = new Float32Array(N * M * 3), col = new Float32Array(N * M * 3), hz = new Float32Array(N * M), idx = [];
  const roca = new THREE.Color(), c1 = new THREE.Color(0xb08460), c2 = new THREE.Color(0x8c6a58), c3 = new THREE.Color(0xc9a27a), nieve = new THREE.Color(0xf2f0ea);
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    // al este (x+) la cordillera alta con nieve; al oeste cerros costeros bajos
    const este = Math.max(0, ca), alto = 150 + 470 * este ** 1.5;
    for (let j = 0; j < M; j++) {
      const t = j / (M - 1), R = R0 + (R1 - R0) * t;
      // formas amplias y erosionadas (cerros del desierto), con algo de detalle encima
      let h = 0, amp = 1, fr = 1, tot = 0;
      for (let o = 0; o < 5; o++) { const n = ruido1(a * 3.2 * fr + t * 2.2 * fr + o * 5.3, o); h += (o < 2 ? n : (1 - Math.abs(n * 2 - 1)) * .8) * amp; tot += amp; amp *= .42; fr *= 2.3; }
      h = Math.pow(h / tot, 1.3); const perfilT = Math.sin(Math.min(1, t * 1.25) * Math.PI) ** .7; // sube y baja hacia el fondo
      const pie = Math.min(1, Math.max(0, (t - .12) / .25)); // llano entre la meseta y el pie de los cerros
      let y = MESETA - 1.5 + h * alto * (0.35 + 0.65 * perfilT) * pie * pie;
      if (j === M - 1) y = MESETA - 60;
      const k = (i * M + j) * 3; pos[k] = ca * R; pos[k + 1] = y; pos[k + 2] = sa * R;
      roca.copy(c1).lerp(c2, ruido1(a * 40 + t * 7, 7)).lerp(c3, ruido1(a * 13 + j, 3) * .5);
      if (y - MESETA > 230 + ruido1(a * 30, 9) * 50) roca.lerp(nieve, Math.min(1, (y - MESETA - 230) / 50));
      col[k] = roca.r; col[k + 1] = roca.g; col[k + 2] = roca.b;
      hz[i * M + j] = .42 + .5 * t; // más lejos, más bruma
      if (j < M - 1) { const p = i * M + j, q = ((i + 1) % N) * M + j; idx.push(p, q, p + 1, q, q + 1, p + 1); }
    }
  }
  const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gm.setAttribute('color', new THREE.BufferAttribute(col, 3)); gm.setAttribute('hz', new THREE.BufferAttribute(hz, 1)); gm.setIndex(idx); gm.computeVertexNormals();
  const uHaze = { value: new THREE.Color(0xc8d2da) }, uAmt = { value: 1 };
  const matMontes = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false });
  matMontes.onBeforeCompile = sh => {
    sh.uniforms.uHaze = uHaze; sh.uniforms.uAmt = uAmt;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float hz; varying float vHz;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHz = hz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uHaze; uniform float uAmt; varying float vHz;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, clamp(vHz * uAmt, 0., .96));');
  };
  const montes = new THREE.Mesh(gm, matMontes); montes.frustumCulled = false; montes.renderOrder = -1; scene.add(montes);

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
    const pos = [], v = V(); for (const g of partes) { const ng = g.toNonIndexed(), p = ng.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.x += (rr() - .5) * .12; v.z += (rr() - .5) * .12; pos.push(v.x, v.y, v.z); } }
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
  for (let i = 0; i < 3; i++) sembrar(piedraGeo(11 + i * 7), matPiedra, 700, enMeseta, () => .25 + r() ** 3 * 1.6, true);
  sembrar(piedraGeo(91), matPiedra, 260, alPie, () => .4 + r() ** 2 * 1.8, true); // bolones caídos al pie de los bancos
  for (let i = 0; i < 2; i++) { const im = sembrar(matorralGeo(51 + i * 13), matMata, 900, enMeseta, () => .6 + r() * .9, false); for (let k = 0; k < im.count; k++) { const c = new THREE.Color(); im.getColorAt(k, c); c.setHSL(.13 + r() * .04, .25 + r() * .15, .32 + r() * .12); im.setColorAt(k, c); } im.instanceColor.needsUpdate = true; }

  // ---------- hora del día ----------
  const DIA = new THREE.Color(0xd3d6d6), OCASO = new THREE.Color(0xd9a27e), NOCHE = new THREE.Color(0x3a4256), sunV = V();
  let ultimo = -1;
  function actualizar(solDir, k, alto) {
    sunV.copy(solDir).normalize(); U.sunPosition.value.copy(sunV); skyEnv.material.uniforms.sunPosition.value.copy(sunV);
    const ocaso = Math.max(0, Math.min(1, 1 - Math.abs(sunV.y) * 3.2)); // cerca del horizonte, tonos cálidos
    U.rayleigh.value = 1.1 + ocaso * 1.4; U.turbidity.value = 4.5 + ocaso * 4; skyEnv.material.uniforms.rayleigh.value = U.rayleigh.value; skyEnv.material.uniforms.turbidity.value = U.turbidity.value;
    uHaze.value.copy(NOCHE).lerp(DIA.clone().lerp(OCASO, ocaso * .8), Math.max(k, ocaso * .55)).convertSRGBToLinear();
    matMontes.color.setScalar(.5 + .5 * k); uAmt.value = 1 + (1 - k) * .25;
    // el mapa de reflejos se rehace solo si la hora cambió bastante (es costoso)
    const clave = Math.round(sunV.y * 40) * 1000 + Math.round(Math.atan2(sunV.z, sunV.x) * 20);
    if (clave !== ultimo) { ultimo = clave; envRT?.dispose(); envRT = pm.fromScene(cieloEnv, 0, .1, 1000); }
    return envRT.texture;
  }
  function seguir(cam) { sky.position.copy(cam.position); montes.position.set(cam.position.x * .02, 0, cam.position.z * .02); }
  return { sky, montes, actualizar, seguir, sembrados, uHaze };
}
