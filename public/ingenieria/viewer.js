import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { capaCAD } from './cadcapa.js';
import { persona } from './persona.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const $ = id => document.getElementById(id);
const box = $('viewer'), prog = $('prog'), msgEl = $('msg'), pick = $('pick');
let msgT;
const progT = x => { prog.querySelector('span').textContent = x; };
const say = (t, ms = 4200) => { msgEl.textContent = t; msgEl.hidden = false; clearTimeout(msgT); if (ms) msgT = setTimeout(() => msgEl.hidden = true, ms); };
const isMobile = matchMedia('(max-width:700px)').matches;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- proceso (guion del video de capacitación) ----------
const STEPS = [
  { t: 'Sistema de levante y durmientes', d: 'Ingresan los cilindros hidráulicos de levante y se instalan los durmientes bajo las orugas.', a: 0, b: 22, k: /SISTEMA DE LEVANTE|SISTEMA CILINDRO|DURMIENTE/i, cam: [90, 10] },
  { t: 'Giro de la superestructura', d: 'La superestructura gira para dejar libre el acceso a la oruga que se interviene.', a: 22, b: 40, k: null, cam: [60, 14] },
  { t: 'Retiro de transmisión propel', d: 'Destorque de pernos de la transmisión de propulsión y retiro con gancho y cadena.', a: 40, b: 66, k: /TRASM|TRANSMISION|PROPULSION|MONTAJE MOTOR|ACOPLAMIENTO|FRENO|VENTILADOR|CAPSULA|RETEN DE ROD|TAPA FINAL/i, cam: [-35, 14] },
  { t: 'Reposicionamiento', d: 'La pala vuelve a su posición de trabajo y se chequea el área antes de liberar el bastidor.', a: 66, b: 79, k: null, cam: [120, 14] },
  { t: 'Retiro de pernos del bastidor', d: 'Destorque de tensores Supernut y retiro de tornillos niveladores, cuerpos tensores y pernos.', a: 79, b: 94, k: /SUPERNUT|NIVELADORES|CUERPO TENSOR|^tornillo/i, cam: [75, 10], r: 4.5 },
  { t: 'Desacople de rueda tensora', d: 'Retiro de pasadores, lainas y collarín, y desacople de la rueda tensora.', a: 94, b: 106, k: /RUEDA TENS|PASADOR|LAINAS|COLLARIN|BLOQUE Y BUJE|BARRA DE APOYO/i, cam: [30, 10] },
  { t: 'Levante de la pala', d: 'Los cilindros hidráulicos levantan la pala para descargar el bastidor de oruga.', a: 106, b: 121, k: /SISTEMA DE LEVANTE|SISTEMA CILINDRO/i, cam: [100, 8] },
  { t: 'Maniobra con grúa horquilla', d: 'Ingresa la grúa horquilla, se iza con gancho y cadena y se reubican los durmientes.', a: 121, b: 166, k: /\|Mat\.00|GANCHO|CADENA|Pulley Hook|DURMIENTE/i, cam: [105, 22], r: 14, ov: true },
  { t: 'Retiro del bastidor de oruga', d: 'Se retira el bastidor con sus polines y la rueda tensora trasera; cierre del proceso.', a: 166, b: 999, k: /BASTIDOR|CARBODY|POLIN|RUEDA TENSORA TRASERA/i, cam: [75, 20], r: 12, ov: true }
];
// elementos para comparar con escala humana (2D)
const ELEMS = [ // se toma la pieza más grande que calza con re y se le suman las que la tocan (holgura g, en m)
  { n: 'Cilindro hidráulico de levante', re: /SISTEMA CILINDRO|SISTEMA DE LEVANTE/i, g: .15 },
  { n: 'Pala completa', re: null, ex: /GANCHO|CADENA|Pulley|DURMIENTE|\|Mat\.00|\|col_mater|CANCAMOS/i, g: .4 },
  { n: 'Transmisión propel', re: /TRASMISION DE PROPULSION|BASE MONTAJE MOTOR|ACOPLAMIENTO DE MOTOR|FRENO DE PROPULSION|VENTILADOR DEL MOTOR/i, g: .3 },
  { n: 'Durmiente', re: /DURMIENTE/i, g: 0 },
  { n: 'Tensor Supernut', re: /TENSOR SUPERNUT|CUERPO TENSOR/i, g: .01 },
  { n: 'Rueda tensora', re: /RUEDA TENSORA DELANTERA/i, g: .2 },
  { n: 'Zapata de oruga', re: /^Mesh1[01]\d\|4100xpc-black-metal rust/, solo: true },
  { n: 'Freno de propulsión', re: /FRENO DE PROPULSION/i, solo: true },
  { n: 'Carbody y bastidor', re: /BASTIDOR DE ORUGA|CARBODY/i, g: .3 }
];

// colores coherentes por sistema (vista sólida)
const PAL = [
  [/GANCHO|CADENA|Pulley Hook|Pulley_Hook/i, 0xe0701f, .5, .3],
  [/DURMIENTE/i, 0x8a6a48, .85, 0],
  [/SISTEMA DE LEVANTE|SISTEMA CILINDRO|POLIN|CILINDRO HIDRAULICO|\|CILINDRO$/i, 0xb8bec6, .3, .8],
  [/BASTIDOR|CARBODY/i, 0x2a2c30, .6, .35],
  [/TRASM|TRANSMISION|PROPULS|MOTOR|FRENO|VENTILADOR|ACOPLAMIENTO|SOPORTE|CABINA ALTO/i, 0x34373c, .5, .45],
  [/RUEDA/i, 0x26282b, .55, .45],
  [/TORN|tornillo|PERNO|SUPERNUT|TENSOR|NIVEL|PASADOR|LAINAS|COLLARIN|BLOQUE|RETEN|TAPA|CAPSULA|BARRA/i, 0x9aa1aa, .35, .8],
  [/\|Mat\.001/, 0xe58b1c, .5, .2], [/\|Mat\.00[2-8]/, 0x4a4f57, .55, .35], [/\|col_mater/, 0xc9cdd2, .6, .1],
  [/yellow-paint|4100xpcblue/, 0xf2d20f, .45, .1], [/black-metal|cables/, 0x1e2023, .55, .35],
  [/grey-metal|interior|LCD|chairs/, 0x3c3f44, .6, .3], [/red/, 0xc8262b, .45, .2], [/mirror/, 0xb9c0c8, .2, .9]
];
const DEFAULT_COL = [0x1f2124, .55, .35];
const ACCENT = new THREE.Color(0xffb020);
const GLASS = /glass/;

const tc = document.createElement('canvas');
const STEPS_EL = $('steps');
STEPS_EL.innerHTML = STEPS.map((s, i) => `<button class="stp" data-i="${i}" aria-pressed="false"><b>${i + 1}</b><span>${s.t}</span></button>`).join('');
if (!(tc.getContext('webgl2') || tc.getContext('webgl'))) { progT('Este navegador no tiene el 3D (WebGL) activo. Prueba en Chrome, Edge o el navegador del Quest.'); throw new Error('sin WebGL'); }

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = !isMobile; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');
box.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 6000);
camera.position.set(26, 14, 28);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .495; controls.target.set(0, 4, 0);
const cad = capaCAD({ box, scene, camera, controls, mount: box.querySelector('.ov.tr'), lod: 'asb', fijo: true });   // capa técnica CAD, fija en As-Built (pedido de Jesús)
scene.add(new THREE.HemisphereLight(0xeaf1ff, 0xcbb799, .9));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.set(30, 40, 22); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 160 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .04;
scene.add(sun, sun.target);
for (const l of [sun]) l.layers.enableAll();
scene.children.forEach(o => o.isLight && o.layers.enableAll());

// fondo 360° de mina y suelo de tierra clara
const texL = new THREE.TextureLoader();
texL.load('env/mina.jpg', t => {
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; scene.background = t; bgTex = t;
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(t).texture; scene.environmentIntensity = .75; pm.dispose();
});
let bgTex = null;
const fade = document.createElement('canvas'); fade.width = fade.height = 256;
{ const c = fade.getContext('2d'), g = c.createRadialGradient(128, 128, 30, 128, 128, 128); g.addColorStop(0, '#fff'); g.addColorStop(.62, '#fff'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); }
const groundMat = new THREE.MeshStandardMaterial({ color: 0xe8dcc6, roughness: 1, metalness: 0, envMapIntensity: .3, transparent: true, alphaMap: new THREE.CanvasTexture(fade), depthWrite: false });
texL.load('env/tierra.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(36, 36); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; groundMat.map = t; groundMat.needsUpdate = true; });
const ground = new THREE.Mesh(new THREE.CircleGeometry(420, 96).rotateX(-Math.PI / 2), groundMat);
ground.receiveShadow = true; ground.position.y = -.02; ground.renderOrder = -1; scene.add(ground);
const stage = new THREE.Group(); scene.add(stage);

// ---------- modelo ----------
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
function toGLB(json, bin) {
  const js = new TextEncoder().encode(JSON.stringify(json)), jl = js.length + (4 - js.length % 4) % 4, bl = bin.length + (4 - bin.length % 4) % 4, total = 28 + jl + bl;
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); out.set(js, 20); out.fill(32, 20 + js.length, 20 + jl);
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004E4942, true); out.set(bin, 28 + jl);
  return out.buffer;
}
const clean = n => {
  let s = String(n || '').replace(/[_\s]+/g, ' ').replace(/\[[^\]]*\]?/g, '').replace(/\s*#?\d+$/, '').trim();
  const w = s.split(' '), h = w.length >> 1; if (w.length > 2 && w.slice(0, h).join(' ').toLowerCase() === w.slice(h).join(' ').toLowerCase().replace(/\s*\d+$/, '')) s = w.slice(0, h).join(' ');
  if (/^modelos? gen/i.test(s)) s = 'Zapatas'; else if (/^(box|object|cube|cylinder|line|tube|tire|mesh|plane|sphere|shape|surub|grilaj|grila)/i.test(s) || !s) s = 'Componente de la pala';
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
};
let M = null; // { wrap, meshes, mixer, T, focus }
let t = 0, playing = false, speed = 1, stepI = -1, view = 0, focusSet = new Set();
const GREY = new THREE.Color(0xe2e4e7);

function setupModel(gscene, clips, byNode = new Map()) {
  const wrap = new THREE.Group(); wrap.add(gscene);
  const meshes = [];
  gscene.traverse(o => {
    if (!o.isMesh) return;
    const om = Array.isArray(o.material) ? o.material[0] : o.material, mn = om?.name || '';
    let raw = '', p = o; while (p && p !== gscene) { if (p.name) raw = p.name + (raw ? '/' + raw : ''); p = p.parent; }
    const lab = (() => { let q = o; while (q && q !== gscene) { if (q.name && !/^Scene/.test(q.name)) return q.name; q = q.parent; } return ''; })();
    o.userData.raw = lab.replace(/_/g, ' ') + '|' + mn; o.userData.label = clean(lab);
    let [col, ro, me] = DEFAULT_COL;
    for (const [re, c, r2, m2] of PAL) if (re.test(o.userData.raw)) { col = c; ro = r2; me = m2; break; }
    const glass = GLASS.test(mn);
    o.material = new THREE.MeshStandardMaterial({ color: glass ? 0x9db8c8 : col, roughness: glass ? .1 : ro, metalness: glass ? .1 : me, transparent: glass, opacity: glass ? .4 : 1, side: THREE.DoubleSide });
    o.userData.base = o.material.color.clone();
    o.castShadow = o.receiveShadow = !glass;
    let q = o; while (q && q !== gscene && !byNode.has(q)) q = q.parent; if (q && byNode.has(q)) o.userData.iv = byNode.get(q);
    meshes.push(o);
  });
  let mixer = null, T = 0;
  if (clips?.length) { T = Math.max(...clips.map(c => c.duration)); mixer = new THREE.AnimationMixer(gscene); clips.forEach(c => { c.duration = T; mixer.clipAction(c).play(); }); mixer.setTime(0); }
  wrap.updateMatrixWorld(true);
  // suelo original del modelo fuera; centra sobre el piso
  const parts = [];
  for (const m of meshes) { const b = new THREE.Box3().setFromObject(m), s = b.getSize(new THREE.Vector3()); if (Math.max(s.x, s.y, s.z) > 100) { m.visible = false; m.userData.ground = true; } else parts.push([m, b]); }
  const cs = parts.map(p => p[1].getCenter(new THREE.Vector3())), med = new THREE.Vector3(...['x', 'y', 'z'].map(a => cs.map(c => c[a]).sort((p, q) => p - q)[cs.length >> 1]));
  const focus = new THREE.Box3(); parts.forEach((p, i) => { if (cs[i].distanceTo(med) < 25) focus.union(p[1]); });
  const c = focus.getCenter(new THREE.Vector3());
  gscene.position.set(-c.x, -focus.min.y, -c.z); wrap.updateMatrixWorld(true);
  focus.translate(new THREE.Vector3(-c.x, -focus.min.y, -c.z));
  return { wrap, meshes: meshes.filter(m => !m.userData.ground), mixer, T, focus, vis: [...byNode] };
}
async function loadModel() {
  prog.hidden = false; progT('Cargando modelo…');
  const r = await fetch('models/pala.gltf.json'), total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), chunks = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; progT(`Cargando modelo ${total ? Math.round(got / total * 100) + ' %' : (got / 1048576).toFixed(1) + ' MB'}`); }
  const j = JSON.parse(await new Blob(chunks).text()), uri = j.buffers[0].uri; delete j.buffers[0].uri;
  const bin = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), c => c.charCodeAt(0));
  progT('Preparando la escena…'); await new Promise(r => setTimeout(r, 20));
  const gl = await new Promise((res, rej) => loader.parse(toGLB(j, bin), '', res, rej));
  let vis = {}; try { vis = await (await fetch('models/vis.json')).json(); } catch (e) { }
  const byNode = new Map(); gl.parser.associations.forEach((v, o) => { if (v && v.nodes !== undefined && vis[v.nodes] && o.isObject3D) byNode.set(o, vis[v.nodes]); });
  M = setupModel(gl.scene, gl.animations, byNode); stage.add(M.wrap); prog.hidden = true;
  { // tags CAD: una pieza por nombre (la de mayor tamaño), con su dimensión mayor
    const porNombre = new Map();
    for (const m of M.meshes) { const n = m.userData.label; if (!n) continue; const s = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()), d = Math.max(s.x, s.y, s.z); if (!porNombre.has(n) || porNombre.get(n).d < d) porNombre.set(n, { obj: m, d }); }
    cad.setModel({ meshes: M.meshes, caja: M.focus, elementos: [...porNombre].map(([n, e]) => ({ obj: e.obj, nombre: n, valor: 'L ' + Math.round(e.d * 1000).toLocaleString('es-CL') })) });
  } if (!scaleEl.hidden) buildScale();
  $('marks').innerHTML = STEPS.map((s, k) => `<span class="mk" style="left:${(s.a / M.T * 100).toFixed(2)}%">${k + 1}</span>`).join('');
}

// ---------- tiempo ----------
const scrub = $('scrub'), playB = $('play'), tEl = $('time');
const fmt = x => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
const hiddenAt = (iv, x) => !!iv && iv.some(r => x >= r[0] && x < r[1]);
function applyVis(x) { for (const [o, iv] of M.vis) o.visible = !hiddenAt(iv, x); }
function setT(x) { if (!M) return; t = Math.max(0, Math.min(M.T, x)); M.mixer && M.mixer.setTime(t); applyVis(t); scrub.value = t / M.T * 1000; tEl.textContent = fmt(t); }
function setPlaying(p) { playing = p; playB.setAttribute('aria-pressed', p); playB.setAttribute('aria-label', p ? 'Pausa' : 'Reproducir'); playB.innerHTML = p ? '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>'; }
const stepAt = x => { let i = 0; while (i < STEPS.length - 1 && x >= STEPS[i + 1].a) i++; return i; };
const partsOf = re => re ? M.meshes.filter(m => re.test(m.userData.raw)) : M.meshes;

// ---------- foco por paso: cámara + resaltado ----------
let tween = null, intro = true, auto = false, fly = null;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), DEG = Math.PI / 180;
function camTo(b, az, el, dur = 1.6, dmin = 6) {
  const s = b.getSize(V()), c = b.getCenter(V()), r = Math.max(s.length() / 2, 2.2);
  const d = Math.max(dmin, r / Math.sin(camera.fov * Math.PI / 360) * (camera.aspect < 1 ? 1.5 : 1.08));
  const A = az * DEG, E = el * DEG;
  const to = c.clone().add(V(Math.sin(A) * Math.cos(E), Math.sin(E), Math.cos(A) * Math.cos(E)).multiplyScalar(d));
  to.y = Math.max(to.y, 1.2);
  tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: to, t1: c, k: 0, dur: reduce ? .01 : dur };
}
// toma de cámara por etapa: sigue a las piezas que se mueven junto a la pala (precalculada, sin saltos)
const SH = [];
function shotOf(i) {
  if (SH[i]) return SH[i];
  const s = STEPS[i], a = s.a, b = Math.min(s.b, M.T), ms = s.k ? partsOf(s.k) : [];
  const fc = M.focus.getCenter(V()), n = Math.max(3, Math.ceil(b - a) + 1), cs = [], rs = [];
  let last = null;
  for (let k = 0; k < n; k++) {
    const tt = a + (b - a) * k / (n - 1); let bx = null;
    if (ms.length) {
      M.mixer && M.mixer.setTime(tt);
      const items = [];
      for (const m of ms) {
        if (hiddenAt(m.userData.iv, tt)) continue;
        m.updateWorldMatrix(true, false); if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld), c = bb.getCenter(V());
        if (Math.hypot(c.x - fc.x, c.z - fc.z) < 26 && bb.getSize(V()).length() < 30) items.push([bb, c]);
      }
      if (items.length) {
        const med = V(...['x', 'y', 'z'].map(ax => items.map(it => it[1][ax]).sort((p, q) => p - q)[items.length >> 1]));
        bx = new THREE.Box3(); for (const [bb, c] of items) if (c.distanceTo(med) < 12) bx.union(bb);
        if (bx.isEmpty()) bx = null;
      }
    }
    if (!bx) bx = last ? last.clone() : M.focus.clone();
    last = bx; cs.push(bx.getCenter(V())); rs.push(Math.max(bx.getSize(V()).length() / 2, s.r || 3));
  }
  if (ms.length && M.mixer) { M.mixer.setTime(t); M.wrap.updateMatrixWorld(true); }
  const W = 3, win = (arr, k) => arr.slice(Math.max(0, k - W), k + W + 1);
  const cs2 = cs.map((_, k) => { const w = win(cs, k); return w.reduce((q, v) => q.add(v), V()).multiplyScalar(1 / w.length); });
  const rs2 = rs.map((_, k) => Math.max(...win(rs, k)));
  const mc = cs2.reduce((q, v) => q.add(v), V()).multiplyScalar(1 / cs2.length), out = new THREE.Vector2(mc.x - fc.x, mc.z - fc.z);
  const overview = !ms.length || s.ov || Math.max(...rs2) > 16;
  let az = s.cam[0], el = s.cam[1];
  if (!overview) { if (out.length() > 1.2) az = Math.atan2(out.x, out.y) / DEG + 28; el = mc.y < 4.5 ? 9 : 18; }
  return SH[i] = { a, b, cs: cs2, rs: rs2, az, el, overview, spin: overview ? 28 : 14 };
}
function shotPose(i, x, pos, tgt) {
  const S = shotOf(i), u = Math.min(1, Math.max(0, (x - S.a) / Math.max(.01, S.b - S.a))), f = u * (S.cs.length - 1), k = Math.min(S.cs.length - 2, Math.floor(f)), w = f - k;
  tgt.lerpVectors(S.cs[k], S.cs[k + 1], w); const r = S.rs[k] * (1 - w) + S.rs[k + 1] * w;
  const d = Math.max(S.overview ? 12 : 5, r / Math.sin(camera.fov * Math.PI / 360) * (camera.aspect < 1 ? 1.45 : .95)) * (1 + .12 * u);
  const A = (S.az + S.spin * u) * DEG, E = S.el * DEG;
  pos.copy(tgt).add(V(Math.sin(A) * Math.cos(E), Math.sin(E), Math.cos(A) * Math.cos(E)).multiplyScalar(d)); pos.y = Math.max(pos.y, 1);
  return r;
}
async function prepShots() { for (let i = 0; i < STEPS.length; i++) { if (!SH[i]) shotOf(i); await new Promise(r => setTimeout(r, 30)); } }
function focusStep(i, withFx = true) {
  if (!M) return;
  const s = STEPS[i], ms = (s.k ? partsOf(s.k) : []).filter(m => !hiddenAt(m.userData.iv, t));
  focusSet = new Set(ms);
  tween = null; auto = true; fly = { p0: camera.position.clone(), t0: controls.target.clone(), k: 0, dur: reduce ? .01 : 2.4 };
  applyLook();
  if (withFx && !reduce) { const P = V(), Q = V(), r = shotPose(i, t, P, Q); burst(ms.length ? ms : M.meshes, new THREE.Box3().setFromCenterAndSize(Q, V(r, r, r).multiplyScalar(1.4))); }
}
function applyLook() {
  if (!M) return;
  const dim = focusSet.size > 0;
  for (const m of M.meshes) {
    const on = focusSet.has(m), mat = m.material;
    if (!GLASS.test(m.userData.raw)) { mat.color.copy(m.userData.base); if (dim && !on) mat.color.lerp(GREY, .55); }
    const xr = (view === 1 || dim) && !on;
    if (m.userData.xr !== xr) { m.userData.xr = xr; if (!GLASS.test(m.userData.raw)) { mat.transparent = xr; mat.opacity = xr ? (view === 1 ? .1 : .3) : 1; mat.depthWrite = !xr; mat.needsUpdate = true; } }
    mat.visible = view !== 2;
    if (m.userData.pts) m.userData.pts.visible = view === 2;
    if (!on) mat.emissive.setRGB(0, 0, 0);
  }
}
function markStep(i, auto) {
  if (i === stepI) return; stepI = i; const s = STEPS[i];
  [...STEPS_EL.children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  STEPS_EL.children[i].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  $('stNum').textContent = `Paso ${i + 1} de ${STEPS.length}`; $('stTitle').textContent = s.t; $('stDesc').textContent = s.d;
  if (auto) focusStep(i);
}
async function goStep(i, play = true) {
  if (!M) return; intro = false; setT(STEPS[i].a); stepI = -1; markStep(i, false); focusStep(i); setPlaying(play);
}
STEPS_EL.addEventListener('click', e => { const b = e.target.closest('.stp'); if (b) { showTab(0); goStep(+b.dataset.i); } });
$('prev').onclick = () => goStep(Math.max(0, stepI - 1));
$('next').onclick = () => goStep(Math.min(STEPS.length - 1, stepI + 1));
playB.onclick = () => { if (!M) return; if (intro) return goStep(0, true); if (t >= M.T - .05) { setT(0); stepI = -1; } if (!playing && !auto && stepI >= 0) { auto = true; fly = { p0: camera.position.clone(), t0: controls.target.clone(), k: 0, dur: 1.6 }; } setPlaying(!playing); markStep(stepAt(t), true); };
scrub.oninput = () => { intro = false; setPlaying(false); setT(scrub.value / 1000 * M.T); markStep(stepAt(t), true); };
$('spd').onchange = e => speed = +e.target.value;
const setView = v => { view = v; document.querySelectorAll('#views button').forEach((b, k) => b.setAttribute('aria-pressed', k === v)); if (v === 2 && M && !M.pts) { prog.hidden = false; progT('Generando nube de puntos…'); setTimeout(() => { addPoints(); prog.hidden = true; applyLook(); }, 30); } else applyLook(); };
document.querySelectorAll('#views button').forEach((b, k) => b.onclick = () => setView(k));

// ---------- nube de puntos del modelo (vista Nube) ----------
const samplers = new Map();
function samplerOf(m) { if (!samplers.has(m)) { const s = new MeshSurfaceSampler(m).build(); const ws = new THREE.Vector3(); m.getWorldScale(ws); samplers.set(m, { s, a: s.distribution[s.distribution.length - 1] * Math.abs(ws.x * ws.y) }); } return samplers.get(m); }
function addPoints() {
  const total = isMobile ? 260000 : 800000, items = M.meshes.filter(m => !m.isInstancedMesh).map(m => [m, samplerOf(m)]);
  const A = items.reduce((a, [, p]) => a + p.a, 0) || 1, v = new THREE.Vector3(), n = new THREE.Vector3();
  for (const [m, p] of items) {
    const cnt = Math.max(20, Math.round(total * p.a / A)), pos = new Float32Array(cnt * 3), col = new Float32Array(cnt * 3), c = m.userData.base;
    for (let i = 0; i < cnt; i++) { p.s.sample(v, n); pos.set([v.x, v.y, v.z], i * 3); const l = .8 + .28 * Math.max(0, n.y) + (Math.random() - .5) * .14; col.set([Math.min(1, c.r * l), Math.min(1, c.g * l), Math.min(1, c.b * l)], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: .022, vertexColors: true })); pts.raycast = () => {}; m.add(pts); m.userData.pts = pts;
  }
  M.pts = true;
}

// ---------- efecto de nube de puntos en cada paso ----------
const BVS = `attribute vec3 aS; attribute float aD; uniform float uK; uniform float uPix; varying float vA;
void main(){ float k = clamp((uK - aD * .45) / .85, 0., 1.); float e = 1. - pow(1. - k, 3.);
 vec3 p = mix(aS, position, e); float sw = (1. - e) * 1.4; p.x += sin(aD * 40. + uK * 3.) * sw; p.z += cos(aD * 33. + uK * 3.) * sw;
 vA = smoothstep(0., .12, uK) * (1. - smoothstep(1.35, 1.9, uK));
 vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = (0.05 + .07 * (1. - e)) * uPix / -mv.z; }`;
const BFS = `uniform vec3 uC; varying float vA; void main(){ vec2 c = gl_PointCoord - .5; float d = dot(c, c); if (d > .25) discard; gl_FragColor = vec4(uC, vA * (1. - d * 3.)); }`;
let fx = null;
function burst(ms, b) {
  if (fx) { scene.remove(fx); fx.geometry.dispose(); }
  const N = isMobile ? 9000 : 26000, items = ms.slice(0, 400).map(m => [m, samplerOf(m)]), A = items.reduce((a, [, p]) => a + p.a, 0) || 1;
  const pos = new Float32Array(N * 3), st = new Float32Array(N * 3), dl = new Float32Array(N), v = new THREE.Vector3();
  const c = b.getCenter(new THREE.Vector3()), R = b.getSize(new THREE.Vector3()).length() * .8 + 3; let k = 0;
  M.wrap.updateMatrixWorld(true);
  for (const [m, p] of items) {
    const cnt = Math.round(N * p.a / A);
    for (let i = 0; i < cnt && k < N; i++, k++) {
      p.s.sample(v); v.applyMatrix4(m.matrixWorld); pos.set([v.x, v.y, v.z], k * 3);
      const d = new THREE.Vector3(Math.random() - .5, Math.random() * .8 - .1, Math.random() - .5).normalize().multiplyScalar(R * (.7 + Math.random() * .8));
      st.set([c.x + d.x, Math.max(.1, c.y + d.y), c.z + d.z], k * 3); dl[k] = Math.random();
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, k * 3), 3)); g.setAttribute('aS', new THREE.BufferAttribute(st.subarray(0, k * 3), 3)); g.setAttribute('aD', new THREE.BufferAttribute(dl.subarray(0, k), 1));
  fx = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: BVS, fragmentShader: BFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 }, uPix: { value: box.clientHeight * renderer.getPixelRatio() * .5 }, uC: { value: new THREE.Color(0x8fe3ff) } } }));
  fx.frustumCulled = false; scene.add(fx);
}

// ---------- tocar una pieza ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
renderer.domElement.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || !M || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(M.meshes.filter(m => m.material.visible), false)[0];
  if (!hit) { pick.hidden = true; return; }
  pick.textContent = hit.object.userData.label; pick.hidden = false; clearTimeout(pick._t); pick._t = setTimeout(() => pick.hidden = true, 3500);
});

// ---------- escala humana (2D) ----------
const tabs = document.querySelectorAll('#tabs button'), scaleEl = $('scale');
let scaleBuilt = false;
function showTab(k) {
  tabs.forEach((b, i) => b.setAttribute('aria-pressed', i === k)); scaleEl.hidden = k !== 1; box.classList.toggle('in2d', k === 1);
  if (k === 1) { setPlaying(false); if (!scaleBuilt && M) buildScale(); else if (!M) scaleEl.querySelector('.sgrid').textContent = 'Esperando el modelo…'; }
}
tabs.forEach((b, k) => b.onclick = () => showTab(k));
$('back3d').onclick = () => showTab(0);
const _ar = new WeakMap(), aristas = g => { if (!_ar.has(g)) _ar.set(g, new THREE.EdgesGeometry(g, 28)); return _ar.get(g); };
function person(ctx, x, yb, ppm) { // trabajador de 1,75 m con casco y chaleco (persona.js), en línea técnica
  const osc = document.documentElement.dataset.tema === 'oscuro';
  persona(ctx, x, yb, ppm, { relleno: osc ? '#2a2e34' : '#e4e7eb', linea: osc ? '#d5dbe2' : '#3a3f46' });
}
// grupo conexo: la pieza más grande y todo lo que la toca (cajas con holgura g), en cadena
function grupo(cands, g) {
  const bx = cands.map(m => new THREE.Box3().setFromObject(m)).map((b, i) => [cands[i], b]).filter(([, b]) => !b.isEmpty());
  if (!bx.length) return [];
  const vol = b => { const z = b.getSize(new THREE.Vector3()); return z.x * z.y * z.z + 1e-6 * z.length(); };
  let k = 0; bx.forEach((e, i) => { if (vol(e[1]) > vol(bx[k][1])) k = i; });
  const dentro = [bx[k]], resto = bx.filter((e, i) => i !== k);
  for (let i = 0; g !== null && i < dentro.length; i++) {
    const q = dentro[i][1].clone().expandByScalar(g);
    for (let j = resto.length - 1; j >= 0; j--) if (q.intersectsBox(resto[j][1])) dentro.push(...resto.splice(j, 1));
  }
  return dentro.map(e => e[0]);
}
function buildScale() {
  scaleBuilt = true; const grid = scaleEl.querySelector('.sgrid'); grid.innerHTML = '';
  const keepF = focusSet, keepV = view; focusSet = new Set(); view = 0; applyLook();
  const keepT = t, keepBg = scene.background, oc = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 1000);
  oc.layers.set(1); scene.traverse(o => { if (o.isLight) o.layers.enable(1); });
  const estudio = [new THREE.HemisphereLight(0xffffff, 0x9a9488, 1.4), new THREE.DirectionalLight(0xffffff, 1.6)]; // luz pareja para que las piezas oscuras se lean
  estudio.forEach(l => { l.layers.set(1); scene.add(l); }); oc.add(estudio[1]); estudio[1].position.set(.4, .6, 1); scene.add(oc); estudio[1].target.position.set(0, 0, -1); oc.add(estudio[1].target);
  const matTec = new THREE.MeshLambertMaterial({ color: 0xeef0f2, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, side: THREE.DoubleSide });
  const linTec = new THREE.LineBasicMaterial({ color: 0x3a3f46 });
  const W = renderer.domElement.width, H = renderer.domElement.height;
  ELEMS.forEach((el, i) => {
    setT(el.t ?? 0); M.wrap.updateMatrixWorld(true);
    let ms = grupo(partsOf(el.re).filter(m => !(el.ex && el.ex.test(m.userData.raw))), el.solo ? null : el.g ?? .2);
    const b = new THREE.Box3(); ms.forEach(m => b.union(new THREE.Box3().setFromObject(m)));
    const card = document.createElement('figure'); card.className = 'scard';
    if (b.isEmpty()) { card.innerHTML = `<figcaption><b>${i + 1}</b> ${esc(el.n)}<small>No se encontró en el modelo</small></figcaption>`; grid.append(card); return; }
    const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), side = s.x * s.y >= s.z * s.y; // mirar el lado más largo
    const wM = side ? s.x : s.z, hM = s.y, dir = side ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    ms.forEach(m => m.layers.enable(1));
    const mats = new Map(), lineas = [];
    ms.forEach(m => { mats.set(m, m.material); m.material = matTec; const e = new THREE.LineSegments(aristas(m.geometry), linTec); e.layers.set(1); m.add(e); lineas.push(e); });
    const ocultos = new Set(); ms.forEach(m => { for (let o = m; o; o = o.parent) if (!o.visible) { ocultos.add(o); o.visible = true; } });
    const asp = W / H, hh = Math.max(hM, wM / asp) * .55; oc.left = -hh * asp; oc.right = hh * asp; oc.top = hh; oc.bottom = -hh; oc.near = .1; oc.far = s.length() * 4 + 10;
    oc.position.copy(c).addScaledVector(dir, s.length() * 2 + 2); oc.lookAt(c); oc.updateProjectionMatrix();
    scene.background = null; renderer.setClearColor(0, 0); const sh = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(null); renderer.render(scene, oc); renderer.shadowMap.enabled = sh;
    // recorte: el objeto ocupa wM x hM en metros, centrado en el lienzo
    const pxPerM = H / (2 * hh), cw = Math.ceil(wM * pxPerM) + 4, ch = Math.ceil(hM * pxPerM) + 4;
    const snap = document.createElement('canvas'); snap.width = Math.max(2, cw); snap.height = Math.max(2, ch);
    snap.getContext('2d').drawImage(renderer.domElement, W / 2 - cw / 2, H / 2 - ch / 2, cw, ch, 0, 0, cw, ch);
    ms.forEach(m => { m.layers.disable(1); m.material = mats.get(m); }); lineas.forEach(e => e.removeFromParent()); ocultos.forEach(o => o.visible = false);
    // tarjeta 2D: lámina técnica (grilla de 1 m, piso, cotas)
    const cv = document.createElement('canvas'), CW = 640, CH = 420; cv.width = CW; cv.height = CH; const x = cv.getContext('2d');
    const totW = .9 + .6 + wM + .5, totH = Math.max(1.75, hM) * 1.22, ppm = Math.min((CH - 96) / totH, (CW - 110) / totW), yb = CH - 52;
    const osc = document.documentElement.dataset.tema === 'oscuro', tinta = osc ? '#d5dbe2' : '#3a3f46', suave = osc ? 'rgba(213,219,226,.08)' : 'rgba(58,63,70,.07)', acento = osc ? '#7fb2ff' : '#0071e3';
    x.fillStyle = osc ? '#1b1d21' : '#fbfaf8'; x.fillRect(0, 0, CW, CH);
    const paso = [1, 2, 5, 10].find(v => v * ppm >= 14) || 20, x0 = 44 + .3 * ppm;
    x.strokeStyle = suave; x.lineWidth = 1; x.beginPath();
    for (let gx = x0 % (paso * ppm); gx < CW; gx += paso * ppm) { x.moveTo(Math.round(gx) + .5, 0); x.lineTo(Math.round(gx) + .5, yb); }
    for (let gy = yb; gy > 0; gy -= paso * ppm) { x.moveTo(0, Math.round(gy) + .5); x.lineTo(CW, Math.round(gy) + .5); }
    x.stroke();
    x.strokeStyle = tinta; x.lineWidth = 1.5; x.beginPath(); x.moveTo(16, yb + .5); x.lineTo(CW - 16, yb + .5); x.stroke();
    x.lineWidth = 1; x.beginPath(); for (let hx = 20; hx < CW - 16; hx += 9) { x.moveTo(hx, yb + 8); x.lineTo(hx + 7, yb + 1); } x.globalAlpha = .35; x.stroke(); x.globalAlpha = 1;
    person(x, x0, yb, ppm);
    const ox = x0 + (.45 + .6) * ppm, ow = wM * ppm, oh = hM * ppm;
    x.drawImage(snap, ox, yb - oh, ow, oh);
    const nf = v => v.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    x.font = '500 13px ui-monospace,"SF Mono",Menlo,Consolas,monospace'; x.fillStyle = acento; x.strokeStyle = acento; x.lineWidth = 1;
    const tick = (px, py) => { x.moveTo(px - 4, py + 4); x.lineTo(px + 4, py - 4); };
    const cotaH = (a2, b2, y, t2) => { x.beginPath(); x.moveTo(a2 - 6, y); x.lineTo(b2 + 6, y); tick(a2, y); tick(b2, y); x.stroke(); x.textAlign = 'center'; x.fillText(t2, (a2 + b2) / 2, y + 16); };
    const cotaV = (xx, a2, b2, t2, izq) => { x.beginPath(); x.moveTo(xx, a2 + 6); x.lineTo(xx, b2 - 6); tick(xx, a2); tick(xx, b2); x.stroke(); x.save(); x.translate(xx + (izq ? -7 : 15), (a2 + b2) / 2); x.rotate(-Math.PI / 2); x.textAlign = 'center'; x.fillText(t2, 0, 0); x.restore(); };
    cotaH(ox, ox + ow, yb + 22, nf(wM) + ' m');
    cotaV(ox + ow + 14, yb, yb - oh, nf(hM) + ' m');
    cotaV(x0 - .34 * ppm - 8, yb, yb - 1.75 * ppm, '1,75 m', true);
    card.innerHTML = `<figcaption><b>${i + 1}</b> ${esc(el.n)}<small>${nf(wM)} × ${nf(hM)} m · ${(Math.max(wM, hM) / 1.75).toLocaleString('es-CL', { maximumFractionDigits: 1 })} veces una persona</small></figcaption>`;
    card.prepend(cv); grid.append(card);
  });
  focusSet = keepF; view = keepV; applyLook();
  estudio.forEach(l => l.removeFromParent()); oc.removeFromParent();
  oc.layers.set(0); scene.background = keepBg; renderer.setClearColor(0, 0); setT(keepT); M.wrap.updateMatrixWorld(true);
}

// ---------- VR ----------
$('vrb').onclick = async () => {
  if (!navigator.xr) return say('Este navegador no ofrece realidad virtual. Abre el enlace en el navegador de un visor como Meta Quest.');
  let ok = false; try { ok = await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) { }
  if (!ok) return say('No hay un visor VR disponible aquí, o el marco de la página bloquea WebXR. Ábrelo directamente en el navegador del visor.');
  try { await renderer.xr.setSession(await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] })); } catch (e) { say('El navegador no permitió abrir la sesión VR.'); }
};
renderer.xr.addEventListener('sessionstart', () => { stage.position.set(0, 0, -14); });
renderer.xr.addEventListener('sessionend', () => { stage.position.set(0, 0, 0); });
for (let k = 0; k < 2; k++) {
  const c = renderer.xr.getController(k);
  c.addEventListener('select', () => goStep((stepI + 1) % STEPS.length));
  c.addEventListener('squeeze', () => setView((view + 1) % 3));
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xffffff }));
  line.scale.z = 3; c.add(line); scene.add(c);
}

// ---------- bucle ----------
new ResizeObserver(() => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }).observe(box);
let vis = true; new IntersectionObserver(es => vis = es[0].isIntersecting).observe(box);
const _P = new THREE.Vector3(), _Q = new THREE.Vector3(), clock = new THREE.Clock(), ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .1);
  if (!vis && !renderer.xr.isPresenting) return;
  if (M) {
    if (playing) { setT(t + dt * speed); if (t >= M.T) setPlaying(false); markStep(stepAt(t), true); }
    const pulse = .5 + .5 * Math.sin(clock.elapsedTime * 3.2);
    for (const m of focusSet) m.material.emissive.copy(ACCENT).multiplyScalar(.18 + .3 * pulse);
  }
  if (M && auto && stepI >= 0) {
    shotPose(stepI, t, _P, _Q);
    if (fly) { fly.k = Math.min(1, fly.k + dt / fly.dur); const e = ease(fly.k); camera.position.lerpVectors(fly.p0, _P, e); controls.target.lerpVectors(fly.t0, _Q, e); if (fly.k >= 1) fly = null; }
    else { const q = 1 - Math.exp(-dt * 3); camera.position.lerp(_P, q); controls.target.lerp(_Q, q); }
  } else if (tween) {
    tween.k = Math.min(1, tween.k + dt / tween.dur); const e = ease(tween.k);
    camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e);
    if (tween.k >= 1) tween = null;
  }
  if (fx) { fx.material.uniforms.uK.value += dt; if (fx.material.uniforms.uK.value > 2) { scene.remove(fx); fx.geometry.dispose(); fx = null; } }
  controls.update(); renderer.render(scene, camera); cad.update();
});
controls.addEventListener('start', () => { tween = null; fly = null; auto = false; });
setPlaying(false);
loadModel().then(() => { setT(0); stepI = -1; markStep(0, false); focusSet = new Set(); applyLook(); camTo(M.focus, 90, 9, .01); prepShots(); }).catch(e => { progT('No se pudo cargar el modelo 3D.'); console.error(e); });
