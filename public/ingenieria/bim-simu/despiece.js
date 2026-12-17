// Despiece interactivo de la pala: la pala sola en un estudio, separada por conjuntos (orugas, bastidor,
// sala de máquinas, cabina, mástil, pluma, brazo y balde), con giro libre, medidas y datos de catálogo.
// Las mallas del modelo vienen fusionadas (una malla puede llevar pluma, brazo y balde juntos), así que al
// abrir por primera vez se separan en piezas conexas y cada pieza se asigna a un conjunto según su posición.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const fmt = (x, d = 1) => x.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Ficha de catálogo del fabricante (valores publicados para el modelo 4100XPC)
export const FICHA = [
  ['Carga nominal por pasada', '99,8 – 108,9 t'],
  ['Capacidad del balde (SAE a ras)', '52,8 – 61,2 m³'],
  ['Capacidad del balde (SAE 2:1)', '58,3 – 67,6 m³'],
  ['Peso de trabajo con balde', '≈ 1.532 t'],
  ['Producción', '7.834 – 10.444 t/h'],
  ['Camión recomendado', '218 – 363 t'],
  ['Carga suspendida nominal', '195 t'],
  ['Altura de corte', '16,8 m'],
  ['Radio de corte', '23,9 m'],
  ['Altura de descarga (puerta abierta)', '9,5 m'],
  ['Radio a nivel de piso', '16,0 m'],
  ['Radio de giro de cola', '9,8 m'],
  ['Altura de ojos del operador', '10,1 m'],
  ['Altura sobre el mástil', '14,7 m'],
  ['Ancho total · largo total', '14,4 m · 15,0 m'],
  ['Alimentación', '7,2 o 13,8 kV, trifásica'],
  ['Transformador mínimo', '3.750 kVA'],
];

// conjuntos: clave, nombre, color para "colorear por conjunto", separación al despiezar (m) y datos
export const CONJ = [
  { k: 'tren', n: 'Tren inferior: orugas y carbody', c: 0x3f6fd8, off: [0, 0, 0],
    d: 'Dos orugas con zapatas, ruedas motrices y tensoras, polines y bastidores, unidas por el carbody. Traslada la pala y reparte su peso sobre el piso.',
    datos: [['Transmisión de propulsión', 'motor eléctrico + reductora por oruga'], ['Mantención típica', 'cambio de transmisión, rueda tensora y polines']] },
  { k: 'bastidor', n: 'Bastidor giratorio y contrapeso', c: 0x2f9e5b, off: [0, 4.5, -1],
    d: 'Plataforma que gira sobre el carbody con la corona y los motores de giro. Lleva el contrapeso trasero que equilibra la carga del balde.',
    datos: [['Radio de giro de cola', '9,8 m']] },
  { k: 'sala', n: 'Sala de máquinas', c: 0xe0b21b, off: [0, 9, -3.5],
    d: 'Encierra los tambores y motores de levante, la transmisión de empuje, los gabinetes eléctricos y los compresores. Recibe la alimentación en media tensión.',
    datos: [['Diámetro del tambor de levante', '68 in (1,73 m)'], ['Alimentación', '7,2 o 13,8 kV'], ['Transformador mínimo', '3.750 kVA']] },
  { k: 'cabina', n: 'Cabina del operador', c: 0x19b5c9, off: [-7, 9.5, 3],
    d: 'Cabina presurizada en el frente izquierdo, con visión directa del balde y del camión. Asiento, mandos y pantallas de control.',
    datos: [['Altura de ojos del operador', '10,1 m']] },
  { k: 'mastil', n: 'Mástil (A-frame) y cables de suspensión', c: 0x8b5cf6, off: [0, 16, -5],
    d: 'Estructura en A sobre la sala de máquinas. Desde su cabeza bajan los cables de suspensión que sostienen la pluma.',
    datos: [['Altura sobre el mástil', '14,7 m']] },
  { k: 'pluma', n: 'Pluma', c: 0xe2552b, off: [0, 9, 9],
    d: 'Viga principal inclinada con las poleas de punta por donde pasan los cables de levante. Lleva el mecanismo de empuje del brazo.',
    datos: [['Altura de corte', '16,8 m'], ['Radio de corte', '23,9 m']] },
  { k: 'brazo', n: 'Brazo de empuje (mango del balde)', c: 0xc0326b, off: [0, 7, 16],
    d: 'Mango que se desliza en la montura (saddle) de la pluma y empuja el balde contra el banco al excavar.',
    datos: [['Radio a nivel de piso', '16,0 m']] },
  { k: 'balde', n: 'Balde (dipper)', c: 0x7a4a2a, off: [0, 3, 23],
    d: 'Balde con dientes y puerta de fondo que se abre para descargar sobre el camión.',
    datos: [['Capacidad SAE a ras', '52,8 – 61,2 m³'], ['Carga nominal', '99,8 – 108,9 t'], ['Altura de descarga', '9,5 m'], ['Camión recomendado', '218 – 363 t']] },
];
const IDX = Object.fromEntries(CONJ.map((c, i) => [c.k, i]));

// rectas de la pluma y del brazo en el plano lateral (z, y) del modelo, en metros
const PLUMA = [[-2.6, 7.6], [11.8, 21.2]], BRAZO = [[-1.5, 12.2], [12.5, 13.8]];
function dSeg(z, y, [a, b]) {
  const dz = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((z - a[0]) * dz + (y - a[1]) * dy) / (dz * dz + dy * dy)));
  return Math.hypot(z - a[0] - t * dz, y - a[1] - t * dy);
}
const MANIOBRA = /GANCHO|CADENA|Pulley|CANCAMOS|DURMIENTE|SISTEMA DE LEVANTE|SISTEMA CILINDRO/i;
// conjunto de una pieza según su centro c y su tamaño s (coordenadas de la pala: frente +z, izquierda -x)
export function clasificar(raw, c, s) {
  if (MANIOBRA.test(raw) || (c.y < 1.3 && c.z > 8) || c.y > 24) return -1; // aparejos de la maniobra y losas: no son de la pala
  if (/cables/.test(raw) && c.y > 11) return IDX.mastil;
  if (c.x < -3.3 && c.y > 8.3 && c.y < 13.6 && c.z > -9.5 && c.z < .5) return IDX.cabina;
  if (c.y < 4.6) return IDX.tren;
  if (c.z > -1.2 || (c.y > 9 && dSeg(c.z, c.y, PLUMA) < 1.6)) {
    const dp = dSeg(c.z, c.y, PLUMA), db = dSeg(c.z, c.y, BRAZO);
    if (c.z > 9.3 && c.y < 19.3 && dp > 1.3) return IDX.balde;
    if (c.y < 6.5 && c.z < 2) return IDX.bastidor;
    return dp <= db ? IDX.pluma : IDX.brazo;
  }
  if (c.y > 14.2) return IDX.mastil;
  if (c.y < 6.4) return IDX.bastidor;
  return IDX.sala;
}

// piezas conexas de una geometría (por índice y por posición soldada), con su caja en coordenadas m
function componentes(geo, M) {
  const pos = geo.attributes.position, n = pos.count, idx = geo.index;
  const P = new Float32Array(n * 3), v = V();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(M); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
  const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
  const raiz = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const une = (a, b) => { a = raiz(a); b = raiz(b); if (a !== b) par[a] = b; };
  const soldar = new Map();
  for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] * 500) + ',' + Math.round(P[i * 3 + 1] * 500) + ',' + Math.round(P[i * 3 + 2] * 500); const j = soldar.get(k); if (j === undefined) soldar.set(k, i); else une(i, j); }
  const nt = idx ? idx.count / 3 : n / 3, vi = t => idx ? [idx.getX(t * 3), idx.getX(t * 3 + 1), idx.getX(t * 3 + 2)] : [t * 3, t * 3 + 1, t * 3 + 2];
  for (let t = 0; t < nt; t++) { const [a, b, c] = vi(t); une(a, b); une(b, c); }
  const cajas = new Map();
  for (let i = 0; i < n; i++) { const r = raiz(i); let b = cajas.get(r); if (!b) cajas.set(r, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); for (let a = 0; a < 3; a++) { const x = P[i * 3 + a]; if (x < b[a]) b[a] = x; if (x > b[a + 3]) b[a + 3] = x; } }
  return { raiz, cajas, nt, vi };
}

// nombre legible de una pieza sin nombre propio, según su material
function tipoPieza(label, mat) {
  if (label && !/^(Mesh|Cube|Cylinder|Box|Tube|surub|tire|light|Object|Modelos gen|Componente|Pieza)/i.test(label) && !/^4100xpc/i.test(label)) {
    if (/torn.?trasm.?prop/i.test(label)) return 'Perno de la transmisión de propulsión';
    let t = label.replace(/_/g, ' ').replace(/\s*\[.*$/, '').replace(/\d+\s.*$/, '').replace(/\s+\d+$/, '').trim().toLowerCase();
    for (const [a, b] of [['trasmision', 'transmisión'], ['transmision', 'transmisión'], ['propulsion', 'propulsión'], ['hidraulico', 'hidráulico'], ['polin', 'polín'], ['collarin', 'collarín'], ['retencion', 'retención'], ['capsula', 'cápsula'], ['reten ', 'retén '], ['rued ', 'rueda '], ['tens ', 'tensora '], ['del$', 'delantera'], [' tr$', ' trasera'], ['izq$', 'izquierdo']]) t = t.replace(new RegExp(a), b);
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  const m = mat || '';
  if (/glass|headlight/.test(m)) return 'Vidrio / foco';
  if (/chairs/.test(m)) return 'Asiento del operador';
  if (/LCD/.test(m)) return 'Pantalla de control';
  if (/cables/.test(m)) return 'Cable de acero';
  if (/yellow/.test(m)) return 'Panel de carrocería pintado';
  if (/rust/.test(m)) return 'Estructura de acero (zona de desgaste)';
  if (/red/.test(m)) return 'Componente señalizado';
  if (/grey|interior/.test(m)) return 'Componente metálico';
  if (/mirror/.test(m)) return 'Espejo';
  if (/DURMIENTE/.test(m)) return 'Durmiente';
  return 'Estructura de acero';
}
const suave = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export function crearDespiece({ renderer, box, wrap, piezas, alSalir }) {
  const T = { on: false, listo: false, sepObj: 0, sel: -1, pz: null, colores: false, solo: false, giro: false };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, .3, 900);
  const ctl = new OrbitControls(camera, renderer.domElement); ctl.enabled = false; ctl.enableDamping = true; ctl.dampingFactor = .08;
  ctl.minDistance = 3; ctl.maxDistance = 220; ctl.maxPolarAngle = Math.PI * .495; ctl.autoRotateSpeed = .6;
  const grupos = CONJ.map(c => { const g = new THREE.Group(); g.name = c.k; g.userData = { s: 0, int: 0, intObj: 0, det: false, espera: 0 }; scene.add(g); return g; });
  const info = CONJ.map(() => ({ caja: new THREE.Box3(), n: 0, c: V() }));
  let cota = null, halo = null;

  function estudio() {
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(renderer), .04).texture; pm.dispose();
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256; const x = cv.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#d9e1e9'); gr.addColorStop(.62, '#f4f3ef'); gr.addColorStop(1, '#e7e2d8'); x.fillStyle = gr; x.fillRect(0, 0, 4, 256);
    const fondo = new THREE.CanvasTexture(cv); fondo.colorSpace = THREE.SRGBColorSpace; scene.background = fondo;
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b2a4, .9));
    const sol = new THREE.DirectionalLight(0xffffff, 2.2); sol.position.set(-30, 50, 35); sol.castShadow = true;
    Object.assign(sol.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 }); sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -.0004; sol.shadow.normalBias = .04;
    scene.add(sol, sol.target);
    const sombra = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .22 })); sombra.receiveShadow = true; scene.add(sombra);
    const grilla = new THREE.GridHelper(200, 100, 0xb3b9c0, 0xd3d6da); grilla.position.y = .01; grilla.material.transparent = true; grilla.material.opacity = .55; scene.add(grilla);
    cota = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xff8a1a, depthTest: false, transparent: true })); cota.renderOrder = 20; cota.visible = false; scene.add(cota);
    halo = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffa21a, depthTest: false, transparent: true, opacity: .9 })); halo.renderOrder = 21; halo.visible = false; scene.add(halo);
  }

  // material propio de cada pieza del estudio: transparente desde el inicio para atenuar sin recompilar
  function matPropio(m0) {
    const m = m0.clone(); m.transparent = true; m.opacity = 1; m.depthWrite = true; m.clippingPlanes = null; m.emissive?.setHex(0);
    m.userData = { col: m.color.clone(), op: m0.transparent ? m0.opacity : 1 }; return m;
  }
  function nuevaMalla(g, mat, M, k, datos) {
    const q = new THREE.Mesh(g, mat); q.matrixAutoUpdate = false; q.matrix.copy(M);
    q.castShadow = mat.userData.op > .9; q.userData = { conj: k, M: M.clone(), dir: V(), ...datos };
    grupos[k].add(q); return q;
  }
  function cajaIndices(g, ind, M) {
    const bb = new THREE.Box3(), pos = g.attributes.position, v = V();
    if (ind) for (let i = 0; i < ind.length; i += 3) bb.expandByPoint(v.fromBufferAttribute(pos, ind[i]));
    else { g.computeBoundingBox(); bb.copy(g.boundingBox); }
    g.boundingBox = bb.clone(); g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere());
    return bb.applyMatrix4(M);
  }
  function subGeo(geo, ind) {
    const g = new THREE.BufferGeometry(); for (const [a, at] of Object.entries(geo.attributes)) g.setAttribute(a, at);
    g.setIndex(geo.attributes.position.count > 65535 ? new THREE.Uint32BufferAttribute(ind, 1) : new THREE.Uint16BufferAttribute(ind, 1)); return g;
  }

  // separa el modelo en conjuntos (una sola vez)
  function armar() {
    estudio();
    wrap.updateMatrixWorld(true);
    const inv = wrap.matrixWorld.clone().invert(), c = V(), s = V();
    for (const m of piezas) {
      const M = inv.clone().multiply(m.matrixWorld), geo = m.geometry; if (!geo.attributes.position) continue;
      geo.computeBoundingBox(); const bb = geo.boundingBox.clone().applyMatrix4(M); bb.getCenter(c); bb.getSize(s);
      const raw = m.userData.raw || '';
      let porClase;
      if (Math.max(s.x, s.y, s.z) < 3 || MANIOBRA.test(raw)) porClase = new Map([[clasificar(raw, c, s), null]]);
      else {
        const { raiz, cajas, nt, vi } = componentes(geo, M), clase = new Map();
        for (const [r, b] of cajas) clase.set(r, clasificar(raw, c.set((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), s.set(b[3] - b[0], b[4] - b[1], b[5] - b[2])));
        const tri = new Map();
        for (let t = 0; t < nt; t++) { const v3 = vi(t), k = clase.get(raiz(v3[0])); let l = tri.get(k); if (!l) tri.set(k, l = []); l.push(v3[0], v3[1], v3[2]); }
        porClase = tri.size === 1 ? new Map([[tri.keys().next().value, null]]) : tri;
      }
      for (const [k, ind] of porClase) {
        if (k < 0) continue;
        const g = ind ? subGeo(geo, ind) : geo, caja = cajaIndices(g, ind, M);
        nuevaMalla(g, matPropio(m.material), M, k, { label: m.userData.label, raw, caja });
        info[k].n++; info[k].caja.union(caja);
      }
    }
    info.forEach(f => f.caja.getCenter(f.c));
    T.listo = true;
  }

  // más detalle: cada malla del conjunto se divide en sus piezas sueltas (placas, pasadores, poleas…)
  function detallar(k) {
    const gr = grupos[k]; if (gr.userData.det) return; gr.userData.det = true;
    const viejas = [...gr.children], c = V(), s = V();
    let n = 0;
    for (const q of viejas) {
      const { M, raw, label } = q.userData, geo = q.geometry, sz = q.userData.caja.getSize(s);
      if (sz.length() < 1.2 || geo.attributes.position.count < 40) { n++; continue; }
      const { raiz, cajas, nt, vi } = componentes(geo, M);
      // componentes de este conjunto (la malla puede ser una parte de otra mayor)
      const usados = new Set(), idx = geo.index; if (idx) for (let i = 0; i < idx.count; i++) usados.add(raiz(idx.getX(i)));
      const comps = [...cajas].filter(([r]) => !idx || usados.has(r)).map(([r, b]) => ({ r, b, c: V((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), d: Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) }));
      const grandes = comps.filter(x => x.d >= .7).sort((a, b) => b.d - a.d).slice(0, 40);
      if (grandes.length < 2) { n++; continue; }
      const dueno = new Map(); // las piezas chicas (pernos, golillas) viajan con la grande más cercana
      for (const x of comps) { let best = grandes[0], bd = 1e9; for (const gq of grandes) { const d = gq.c.distanceToSquared(x.c); if (d < bd) { bd = d; best = gq; } } dueno.set(x.r, best.r); }
      const tri = new Map();
      for (let t = 0; t < nt; t++) { const v3 = vi(t), r0 = raiz(v3[0]); if (!dueno.has(r0)) continue; const o = dueno.get(r0); let l = tri.get(o); if (!l) tri.set(o, l = []); l.push(v3[0], v3[1], v3[2]); }
      if (tri.size < 2) { n++; continue; }
      gr.remove(q);
      for (const [, ind] of tri) { const g = subGeo(geo, ind), caja = cajaIndices(g, ind, M); const mm = matPropio(q.material); mm.userData = { ...q.material.userData }; mm.color.copy(mm.userData.col); nuevaMalla(g, mm, M, k, { label, raw, caja }); n++; }
      q.material.dispose();
    }
    gr.children.forEach(q => q.userData.caja.getCenter(q.userData.dir).sub(info[k].c));
    info[k].n = gr.children.length;
    if (T.colores) pintar();
  }

  // ---------- apariencia: atenuar, resaltar, colorear ----------
  function pintar() {
    for (let k = 0; k < grupos.length; k++) {
      const vis = !T.solo || T.sel < 0 || k === T.sel; grupos[k].visible = vis;
      for (const q of grupos[k].children) {
        const m = q.material, propio = q === T.pz;
        let op = 1, em = 0;
        if (T.sel >= 0 && k !== T.sel) op = T.pz ? .04 : .13;
        else if (T.pz && !propio) op = .2;
        if (propio) em = 0x6b4300; else if (T.sel === k && !T.pz) em = 0x2a1a00;
        m.opacity = op * m.userData.op; m.depthWrite = op > .9; q.castShadow = op > .9 && m.userData.op > .9;
        m.emissive?.setHex(em);
        if (T.colores) m.color.setHex(CONJ[k].c); else m.color.copy(m.userData.col);
      }
    }
  }

  // ---------- panel ----------
  const $ = id => document.getElementById(id);
  const lista = $('taLista'), panel = $('taInfo'), eti = $('taEti');
  const hex = c => '#' + c.toString(16).padStart(6, '0');
  const etis = CONJ.map((c, i) => { const e = document.createElement('button'); e.className = 'eti taeti'; e.type = 'button'; e.onclick = () => elegir(i, true); eti.append(e); return e; });
  const etiPz = document.createElement('span'); etiPz.className = 'eti taeti tapz'; eti.append(etiPz);
  const etiCota = [0, 1, 2].map(() => { const e = document.createElement('span'); e.className = 'eti tacota'; eti.append(e); return e; });
  function armarLista() {
    lista.innerHTML = CONJ.map((c, i) => `<li><button data-i="${i}"><span class="nro" style="background:${hex(c.c)}">${i + 1}</span>${esc(c.n)}<small>${info[i].n} pzas.</small></button></li>`).join('');
  }
  lista.onclick = e => { const b = e.target.closest('button'); if (b) elegir(+b.dataset.i === T.sel && !T.pz ? -1 : +b.dataset.i, true); };
  const dims = b => { const s = b.getSize(V()); return `${fmt(s.z)} × ${fmt(s.x)} × ${fmt(s.y)} m`; };
  function mostrarPanel() {
    if (T.sel < 0) {
      const s = new THREE.Box3(); info.forEach(f => s.union(f.caja));
      panel.innerHTML = `<div class="k">Ficha técnica · pala de cable eléctrica</div><b>Pala 4100XPC</b><p>Toca un conjunto en el modelo o en la lista. Dentro de un conjunto, toca una pieza para verla en detalle.</p>
        <dl class="tadl"><dt>Modelo 3D (largo × ancho × alto)</dt><dd>${dims(s)}</dd>${FICHA.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
    } else if (T.pz) {
      const q = T.pz, c = CONJ[T.sel], hermanos = grupos[T.sel].children, i = hermanos.indexOf(q);
      const nombre = tipoPieza(q.userData.label, q.userData.raw.split('|')[1]);
      panel.innerHTML = `<div class="k">${esc(c.n.split(':')[0])} · pieza ${i + 1} de ${hermanos.length}</div><b>${esc(nombre)}</b>
        <dl class="tadl"><dt>Medidas (largo × ancho × alto)</dt><dd>${dims(q.userData.caja)}</dd><dt>Altura sobre el piso (armada)</dt><dd>${fmt(q.userData.caja.min.y)} m</dd></dl>
        <div class="acc2"><button class="btn sec" id="taAnt">← Anterior</button><button class="btn sec" id="taSig">Siguiente →</button><button class="btn sec" id="taVolver">Volver al conjunto</button></div>`;
      const paso = d => { const h = grupos[T.sel].children; T.pz = h[(h.indexOf(T.pz) + d + h.length) % h.length]; pintar(); mostrarPanel(); encuadrar(); };
      $('taAnt').onclick = () => paso(-1); $('taSig').onclick = () => paso(1);
      $('taVolver').onclick = () => { T.pz = null; pintar(); mostrarPanel(); encuadrar(); };
    } else {
      const c = CONJ[T.sel];
      panel.innerHTML = `<div class="k">Conjunto ${T.sel + 1} de ${CONJ.length}</div><b>${esc(c.n)}</b><p>${esc(c.d)}</p>
        <dl class="tadl"><dt>Medidas (largo × ancho × alto)</dt><dd>${dims(info[T.sel].caja)}</dd><dt>Piezas en el modelo</dt><dd>${info[T.sel].n}</dd>${c.datos.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
        <p class="tanota">Toca una pieza del conjunto para verla sola.</p>
        <div class="acc2"><button class="btn sec" id="taSolo" aria-pressed="${T.solo}">${T.solo ? 'Ver todos' : 'Ver solo este'}</button><button class="btn sec" id="taVolver">Volver a la ficha</button></div>`;
      $('taSolo').onclick = () => { T.solo = !T.solo; pintar(); mostrarPanel(); };
      $('taVolver').onclick = () => elegir(-1, true);
    }
    lista.querySelectorAll('button').forEach(b => b.setAttribute('aria-current', +b.dataset.i === T.sel));
    armarListaN();
  }
  function armarListaN() { lista.querySelectorAll('button').forEach(b => { const sm = b.querySelector('small'); if (sm) sm.textContent = info[+b.dataset.i].n + ' pzas.'; }); }
  async function elegir(i, volar) {
    T.pz = null;
    if (i >= 0 && !grupos[i].userData.det) { $('prog').hidden = false; $('prog').textContent = 'Separando las piezas…'; await new Promise(r => setTimeout(r, 30)); try { detallar(i); } catch (e) { console.error(e); } $('prog').hidden = true; }
    T.sel = i; if (i < 0) T.solo = false;
    grupos.forEach((g, k) => { g.userData.intObj = k === i ? 1 : 0; });
    pintar(); mostrarPanel();
    if (volar) encuadrar();
  }
  function elegirPieza(q) { T.pz = q; pintar(); mostrarPanel(); encuadrar(); }
  // caja de un conjunto o pieza con sus desplazamientos finales
  function cajaFinal(k, q) {
    const g = grupos[k], off = V(...CONJ[k].off).multiplyScalar(suave(T.sepObj)), ie = g.userData.intObj * .55;
    if (q) return q.userData.caja.clone().translate(off.clone().addScaledVector(q.userData.dir, ie));
    const b = new THREE.Box3(); for (const x of g.children) b.union(x.userData.caja.clone().translate(V().addScaledVector(x.userData.dir, ie))); return b.isEmpty() ? b : b.translate(off);
  }
  let vuelo = null;
  function encuadrar() {
    let b;
    if (T.pz) b = cajaFinal(T.sel, T.pz);
    else if (T.sel >= 0) b = cajaFinal(T.sel);
    else { b = new THREE.Box3(); grupos.forEach((g, j) => { if (g.visible) b.union(cajaFinal(j)); }); }
    const c = b.getCenter(V()), r = Math.max(T.pz ? 2.5 : 4, b.getSize(V()).length() / 2 * (T.pz ? 1.35 : 1));
    const dir = camera.position.clone().sub(ctl.target).normalize(), d = r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * (box.clientWidth > 760 ? .85 : 1.2);
    vuelo = { t0: ctl.target.clone(), t1: c, p0: camera.position.clone(), p1: c.clone().addScaledVector(dir, d), k: 0 };
  }
  function lineasCaja(obj, b) {
    const a = b.min, z = b.max;
    obj.geometry.setAttribute('position', new THREE.Float32BufferAttribute([a.x, a.y, z.z, z.x, a.y, z.z, z.x, a.y, a.z, z.x, a.y, z.z, a.x, a.y, z.z, a.x, z.y, z.z], 3)); obj.visible = true;
  }
  function halos(b) { // esquinas de la caja de la pieza elegida
    const a = b.min, z = b.max, s = b.getSize(V()).multiplyScalar(.22), p = [];
    for (const x of [a.x, z.x]) for (const y of [a.y, z.y]) for (const w of [a.z, z.z]) { const sx = x === a.x ? 1 : -1, sy = y === a.y ? 1 : -1, sz = w === a.z ? 1 : -1; p.push(x, y, w, x + sx * s.x, y, w, x, y, w, x, y + sy * s.y, w, x, y, w, x, y, w + sz * s.z); }
    halo.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); halo.visible = true;
  }

  // ---------- entrada ----------
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let toque = null;
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', e => { if (T.on) { toque = { x: e.clientX, y: e.clientY, t: performance.now() }; ctl.autoRotate = false; } });
  cv.addEventListener('pointerup', e => {
    if (!T.on || !toque) return; const d = Math.hypot(e.clientX - toque.x, e.clientY - toque.y), t = performance.now() - toque.t; toque = null;
    ctl.autoRotate = T.giro;
    if (d > 6 || t > 500) return;
    const r = cv.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ptr, camera);
    // lo atenuado no se puede tocar, salvo dentro del conjunto elegido
    const hit = ray.intersectObjects(grupos.filter(g => g.visible), true).find(h => h.object.material.opacity > .2 || h.object.userData.conj === T.sel);
    if (!hit) { T.pz ? (T.pz = null, pintar(), mostrarPanel(), encuadrar()) : elegir(-1, false); return; }
    const q = hit.object, k = q.userData.conj;
    if (k !== T.sel) elegir(k, true); else if (q === T.pz) { T.pz = null; pintar(); mostrarPanel(); encuadrar(); } else elegirPieza(q);
  });
  $('taSep').oninput = e => { T.sepObj = +e.target.value; escalonar(); };
  $('taArmar').onclick = () => { T.sepObj = T.sepObj > .5 ? 0 : 1; $('taSep').value = T.sepObj; escalonar(); encuadrarLuego(2600); };
  $('taGiro').onclick = () => { T.giro = !T.giro; ctl.autoRotate = T.giro; $('taGiro').setAttribute('aria-pressed', T.giro); };
  $('taColor').onclick = () => { T.colores = !T.colores; $('taColor').setAttribute('aria-pressed', T.colores); pintar(); };
  $('taX').onclick = () => cerrar();
  let encT = null; function encuadrarLuego(ms = 60) { clearTimeout(encT); encT = setTimeout(encuadrar, ms); }
  // las piezas salen una tras otra, de abajo hacia arriba y hacia el balde
  function escalonar() { const sube = T.sepObj > grupos[0].userData.s; grupos.forEach((g, i) => g.userData.espera = (sube ? i : CONJ.length - 1 - i) * .16); }

  // ---------- abrir / cerrar ----------
  async function abrir() {
    if (T.on) return;
    $('prog').hidden = false; $('prog').textContent = 'Preparando el despiece…'; await new Promise(r => setTimeout(r, 30));
    if (!T.listo) { try { armar(); } catch (e) { console.error(e); $('prog').hidden = true; return false; } }
    $('prog').hidden = true;
    T.on = true; ctl.enabled = true; $('pTaller').hidden = false; eti.hidden = false; document.getElementById('simu').classList.add('en-taller');
    T.sepObj = 0; $('taSep').value = 0; T.sel = -1; T.pz = null; T.solo = false;
    grupos.forEach(g => { g.userData.s = 0; g.userData.int = g.userData.intObj = 0; g.userData.espera = 0; });
    pintar(); armarLista(); mostrarPanel(); tam();
    const b = cajaFinal(0); grupos.forEach((g, j) => b.union(cajaFinal(j))); const c = b.getCenter(V());
    ctl.target.copy(c); camera.position.copy(c).add(V(-34, 14, 30)); camera.lookAt(c); encuadrar(); vuelo.k = .999;
    // separa sola, despacio, para que se entienda la función
    setTimeout(() => { if (T.on && T.sepObj === 0) { T.sepObj = .7; $('taSep').value = .7; escalonar(); encuadrarLuego(2400); } }, 900);
    return true;
  }
  function cerrar() {
    if (!T.on) return;
    T.on = false; ctl.enabled = false; ctl.autoRotate = false; T.giro = false; $('taGiro').setAttribute('aria-pressed', false);
    $('pTaller').hidden = true; eti.hidden = true; document.getElementById('simu').classList.remove('en-taller');
    alSalir?.();
  }
  function tam() { const w = box.clientWidth, h = box.clientHeight; camera.aspect = w / h; camera.updateProjectionMatrix(); }
  const proyectar = (p, el, html) => {
    const v = p.clone().project(camera); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) { el.style.display = 'none'; return; }
    el.style.display = ''; if (html !== undefined && el._h !== html) { el.innerHTML = html; el._h = html; }
    el.style.transform = `translate(${(v.x + 1) / 2 * box.clientWidth}px,${(1 - v.y) / 2 * box.clientHeight}px) translate(-50%,-50%)`;
  };
  const _t = new THREE.Matrix4();
  function render(dt) {
    if (vuelo) { vuelo.k = Math.min(1, vuelo.k + dt / 1.4); const e = suave(vuelo.k); ctl.target.lerpVectors(vuelo.t0, vuelo.t1, e); camera.position.lerpVectors(vuelo.p0, vuelo.p1, e); if (vuelo.k >= 1) vuelo = null; }
    grupos.forEach((g, i) => {
      const u = g.userData; let mov = false;
      if (u.espera > 0) u.espera -= dt; else if (u.s !== T.sepObj) { const d = T.sepObj - u.s, v = dt * .42; u.s = Math.abs(d) <= v ? T.sepObj : u.s + Math.sign(d) * v; mov = true; }
      if (mov || !u.ok) { g.position.set(...CONJ[i].off).multiplyScalar(suave(u.s)); g.updateMatrixWorld(true); u.ok = true; }
      if (u.int !== u.intObj) { // separación interna de las piezas del conjunto elegido, lenta
        const d = u.intObj - u.int, v = dt * .5; u.int = Math.abs(d) <= v ? u.intObj : u.int + Math.sign(d) * v;
        const e = suave(u.int) * .55;
        for (const q of g.children) { q.matrix.copy(q.userData.M).premultiply(_t.makeTranslation(q.userData.dir.x * e, q.userData.dir.y * e, q.userData.dir.z * e)); }
        g.updateMatrixWorld(true);
      }
    });
    $('taArmar').textContent = T.sepObj > .5 ? 'Armar' : 'Separar';
    ctl.update(dt);
    renderer.render(scene, camera);
    grupos.forEach((g, i) => {
      if (!g.visible || (T.pz && i === T.sel)) { etis[i].style.display = 'none'; return; }
      const b = info[i].caja, p = V((b.min.x + b.max.x) / 2, b.max.y + .8, (b.min.z + b.max.z) / 2).add(g.position);
      proyectar(p, etis[i], `<span class="nro" style="background:${hex(CONJ[i].c)}">${i + 1}</span>${T.sel === i ? esc(CONJ[i].n.split(':')[0].split(' (')[0]) : ''}`); etis[i].classList.toggle('sel', T.sel === i); etis[i].classList.toggle('tenue', T.sel >= 0 && T.sel !== i);
    });
    let b = null;
    if (T.pz) { const u = grupos[T.sel].userData, e = suave(u.int) * .55; b = T.pz.userData.caja.clone().translate(V().addScaledVector(T.pz.userData.dir, e).add(grupos[T.sel].position)); halos(b); cota.visible = false;
      proyectar(V((b.min.x + b.max.x) / 2, b.max.y + .3, (b.min.z + b.max.z) / 2), etiPz, esc(tipoPieza(T.pz.userData.label, T.pz.userData.raw.split('|')[1]))); }
    else { halo.visible = false; etiPz.style.display = 'none'; if (T.sel >= 0) { const u = grupos[T.sel].userData; b = info[T.sel].caja.clone(); const e = suave(u.int) * .55; if (e) { b.makeEmpty(); for (const x of grupos[T.sel].children) b.union(x.userData.caja.clone().translate(V().addScaledVector(x.userData.dir, e))); } b.translate(grupos[T.sel].position); lineasCaja(cota, b); } else cota.visible = false; }
    if (b) { const a = b.min, z = b.max, s = b.getSize(V()); [[V((a.x + z.x) / 2, a.y, z.z), s.x], [V(z.x, a.y, (a.z + z.z) / 2), s.z], [V(a.x, (a.y + z.y) / 2, z.z), s.y]].forEach(([p, m], j) => proyectar(p, etiCota[j], fmt(m) + ' m')); }
    else etiCota.forEach(e => e.style.display = 'none');
  }
  return { T, abrir, cerrar, render, tam, camera, scene, ctl, elegir, elegirPieza, grupos };
}
