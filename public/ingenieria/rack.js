// Pipe rack de proceso con sala de bombas, torre de escala y estanque.
// Modelo paramétrico referencial (metros) inspirado en la disposición de un proyecto escaneado: sin tags ni nombres de cliente.
// Cada elemento lleva datos BIM referenciales: disciplina, semanas de montaje (4D), cantidades y costo (5D) y datos de operación (7D).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const DISC = {
  civil: { name: 'Obras civiles', color: 0xb9b4aa },
  estructura: { name: 'Estructura', color: 0xf0c419 },
  canerias: { name: 'Cañerías', color: 0xc23c8e },
  mecanico: { name: 'Equipos', color: 0x2f5fd0 },
  electrico: { name: 'Eléctrico', color: 0x9a3b2b },
  estanque: { name: 'Estanque', color: 0x2747b8 }
};
export const PHASES = [
  { n: 'Fundaciones y obras civiles', d: 'civil' },
  { n: 'Estructura del pipe rack', d: 'estructura' },
  { n: 'Estanque', d: 'estanque' },
  { n: 'Equipos de bombeo', d: 'mecanico' },
  { n: 'Cañerías', d: 'canerias' },
  { n: 'Bandejas y eléctrico', d: 'electrico' }
];
export const WEEKS = 22;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const prep = g => { g = g.index ? g.toNonIndexed() : g; if (g.attributes.uv) g.deleteAttribute('uv'); if (g.attributes.uv1) g.deleteAttribute('uv1'); if (!g.attributes.normal) g.computeVertexNormals(); return g; };

export function buildRack() {
  const els = [];
  let cur = null;
  const el = (o) => { cur = Object.assign({ parts: new Map(), cost: 0, qty: 0 }, o); els.push(cur); return cur; };
  const add = (g, color, rough = .6, metal = .2, scan) => {
    const k = `${color}|${rough}|${metal}`;
    if (!cur.parts.has(k)) cur.parts.set(k, { color, rough, metal, scan: scan ?? color, geoms: [] });
    cur.parts.get(k).geoms.push(prep(g));
  };
  // ---------- primitivas ----------
  const box = (w, h, d, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
  const cyl = (r, h, x, y, z, seg = 24, axis = 'y', r2 = r) => { const g = new THREE.CylinderGeometry(r2, r, h, seg); if (axis === 'x') g.rotateZ(Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };
  const orient = (g, a, b, up = V(0, 1, 0)) => { // g: largo en Y desde 0; peralte en X
    const A = V(...a), B = V(...b), dir = B.clone().sub(A).normalize();
    let side = up.clone().sub(dir.clone().multiplyScalar(up.dot(dir))); if (side.lengthSq() < 1e-6) side = V(1, 0, 0).sub(dir.clone().multiplyScalar(dir.x)); side.normalize();
    const z = side.clone().cross(dir).normalize();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(side, dir, z)); g.translate(A.x, A.y, A.z); return g;
  };
  // perfil I (W) entre dos puntos
  const ibeam = (a, b, d = .36, bf = .25, up) => {
    const L = V(...a).distanceTo(V(...b)), tf = .025, tw = .016;
    const g = mergeGeometries([box(tw, L, d - 2 * tf, 0, L / 2, 0), box(bf, L, tf, 0, L / 2, (d - tf) / 2), box(bf, L, tf, 0, L / 2, -(d - tf) / 2)].map(prep));
    g.rotateY(Math.PI / 2);
    return orient(g, a, b, up);
  };
  const angle = (a, b, s = .1) => { const L = V(...a).distanceTo(V(...b)); return orient(mergeGeometries([box(s, L, .012, 0, L / 2, s / 2), box(.012, L, s, s / 2, L / 2, 0)].map(prep)), a, b); };
  const rod = (a, b, r, seg = 8) => { const L = V(...a).distanceTo(V(...b)); const g = new THREE.CylinderGeometry(r, r, L, seg); g.translate(0, L / 2, 0); return orient(g, a, b); };
  const pipe = (pts, r, seg = 14) => {
    const P = pts.map(p => V(...p)), path = new THREE.CurvePath(), rad = Math.max(r * 3, .5); let prev = P[0];
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1], b = P[i], c = P[i + 1], d1 = b.clone().sub(a), d2 = c.clone().sub(b);
      const k = Math.min(rad, d1.length() / 2.01, d2.length() / 2.01);
      const p1 = b.clone().sub(d1.normalize().multiplyScalar(k)), p2 = b.clone().add(d2.normalize().multiplyScalar(k));
      if (prev.distanceTo(p1) > 1e-3) path.add(new THREE.LineCurve3(prev, p1));
      path.add(new THREE.QuadraticBezierCurve3(p1, b, p2)); prev = p2;
    }
    path.add(new THREE.LineCurve3(prev, P[P.length - 1]));
    const L = path.getLength();
    return { g: new THREE.TubeGeometry(path, Math.max(8, Math.round(L * 2)), r, seg, false), L, path };
  };
  const flangesOn = (path, r, every = 6) => { const out = [], L = path.getLength(), n = Math.max(1, Math.floor(L / every)); for (let i = 0; i <= n; i++) { const u = i / n, p = path.getPointAt(u), t = path.getTangentAt(u); const g = new THREE.CylinderGeometry(r * 1.32, r * 1.32, .05, 18); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), t)); g.translate(p.x, p.y, p.z); out.push(g); } return out; };
  const handrail = (pts, h = 1.1, post = 1.8, color = 0xf0c419) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const A = V(...pts[i]), B = V(...pts[i + 1]), L = A.distanceTo(B), n = Math.max(1, Math.round(L / post));
      add(rod([A.x, A.y + h, A.z], [B.x, B.y + h, B.z], .025), color, .5, .3);
      add(rod([A.x, A.y + h * .5, A.z], [B.x, B.y + h * .5, B.z], .02), color, .5, .3);
      add(box(.01, .1, L, 0, 0, 0).applyMatrix4(new THREE.Matrix4().lookAt(A, B, V(0, 1, 0))).translate((A.x + B.x) / 2, A.y + .05, (A.z + B.z) / 2), color, .5, .3);
      for (let k = 0; k <= n; k++) { const p = A.clone().lerp(B, k / n); add(rod([p.x, p.y, p.z], [p.x, p.y + h, p.z], .022), color, .5, .3); }
    }
  };
  const valve = (x, y, z, r, axis = 'x') => {
    add(cyl(r * 1.45, r * 2.6, x, y, z, 20, axis), 0x3e4650, .5, .5);
    add(cyl(r * 1.7, .06, axis === 'x' ? x - r * 1.3 : x, y, axis === 'z' ? z - r * 1.3 : z, 20, axis), 0x3e4650, .5, .5);
    add(cyl(r * 1.7, .06, axis === 'x' ? x + r * 1.3 : x, y, axis === 'z' ? z + r * 1.3 : z, 20, axis), 0x3e4650, .5, .5);
    add(cyl(r * .9, r * 1.6, x, y + r * 1.9, z, 12), 0x3e4650, .5, .5);
    add(cyl(.03, r * 2.2, x, y + r * 3.4, z, 8), 0x9aa1aa, .3, .8);
    const w = new THREE.TorusGeometry(Math.max(.18, r * 1.2), .025, 8, 24).rotateX(Math.PI / 2).translate(x, y + r * 4.4, z); add(w, 0xc8262b, .5, .2);
  };

  // ---------- geometría del rack ----------
  // tramo A: a lo largo de X (z=0), de x=-54 a 0; tramo B: a lo largo de Z (x=0), de z=0 a 36
  const W = 6, H1 = 6, H2 = 8.6, HC = 9.4, BAY = 6;
  const bentsA = [], bentsB = [];
  for (let x = -54; x <= 0; x += BAY) bentsA.push(x);
  for (let z = BAY; z <= 36; z += BAY) bentsB.push(z);
  const STEEL = 0xf0c419, STEEL_SCAN = 0x8f949a;
  const bents = [...bentsA.map(x => ({ a: [x, -W / 2], b: [x, W / 2], run: 'A', s: x + 54 })), ...bentsB.map(z => ({ a: [-W / 2, z], b: [W / 2, z], run: 'B', s: 54 + z }))];
  const S_TOT = 54 + 36;
  // fundaciones
  bents.forEach((bt, i) => {
    el({ id: 'fund' + i, label: `Fundación eje ${i + 1}`, disc: 'civil', w0: 1 + bt.s / S_TOT * 4, w1: 2 + bt.s / S_TOT * 4, qty: 2 * 1.4, unit: 'm³', price: 680 });
    for (const [x, z] of [bt.a, bt.b]) { add(box(1.2, .9, 1.2, x, .15, z), 0xbdb7ab, .9, 0, 0x9c968c); add(box(.7, .35, .7, x, .78, z), 0xc9c4ba, .9, 0); }
  });
  // marcos (pórticos)
  bents.forEach((bt, i) => {
    const w0 = 4 + bt.s / S_TOT * 6;
    el({ id: 'eje' + i, label: `Pórtico eje ${i + 1}`, disc: 'estructura', w0, w1: w0 + 1.2, qty: 2 * HC * 72 + 2 * W * 52 + 6 * 18, unit: 'kg', price: 4.6 });
    const [ax, az] = bt.a, [bx, bz] = bt.b;
    const up = bt.run === 'A' ? V(1, 0, 0) : V(0, 0, 1);
    add(ibeam([ax, .95, az], [ax, HC, az], .36, .3, up), STEEL, .55, .25, STEEL_SCAN);
    add(ibeam([bx, .95, bz], [bx, HC, bz], .36, .3, up), STEEL, .55, .25, STEEL_SCAN);
    for (const h of [H1, H2]) add(ibeam([ax, h - .18, az], [bx, h - .18, bz], .36, .2), STEEL, .55, .25, STEEL_SCAN);
    // cartelas
    for (const h of [H1, H2]) for (const [p, q] of [[bt.a, bt.b], [bt.b, bt.a]]) { const dx = Math.sign(q[0] - p[0]) * 1.1, dz = Math.sign(q[1] - p[1]) * 1.1; add(angle([p[0], h - 1.4, p[1]], [p[0] + dx, h - .36, p[1] + dz], .09), STEEL, .55, .25, STEEL_SCAN); }
    add(box(.5, .02, .5, ax, .97, az), 0x6d7177, .6, .5); add(box(.5, .02, .5, bx, .97, bz), 0x6d7177, .6, .5);
  });
  // vigas longitudinales y arriostramientos por vano
  const bay = (p0, p1, k, run) => {
    const w0 = 5 + k / (bents.length) * 6;
    el({ id: 'vano' + k, label: `Vano ${k + 1} · vigas y arriostramiento`, disc: 'estructura', w0, w1: w0 + 1.5, qty: 4 * BAY * 38 + 2 * 8 * 12, unit: 'kg', price: 4.6 });
    for (const side of [0, 1]) {
      const A = side ? p0.b : p0.a, B = side ? p1.b : p1.a;
      for (const h of [H1, H2]) add(ibeam([A[0], h - .14, A[1]], [B[0], h - .14, B[1]], .28, .18), STEEL, .55, .25, STEEL_SCAN);
      add(ibeam([A[0], HC - .14, A[1]], [B[0], HC - .14, B[1]], .24, .16), STEEL, .55, .25, STEEL_SCAN);
      if (k % 3 === 1) { add(angle([A[0], 1.2, A[1]], [B[0], H1 - .4, B[1]], .12), STEEL, .55, .25, STEEL_SCAN); add(angle([B[0], 1.2, B[1]], [A[0], H1 - .4, A[1]], .12), STEEL, .55, .25, STEEL_SCAN); }
    }
    // arriostramiento horizontal nivel superior
    if (k % 2 === 0) add(angle([p0.a[0], H2 - .05, p0.a[1]], [p1.b[0], H2 - .05, p1.b[1]], .1), STEEL, .55, .25, STEEL_SCAN);
  };
  const seq = bents;
  for (let k = 0; k < seq.length - 1; k++) { if (seq[k].run !== seq[k + 1].run) continue; bay(seq[k], seq[k + 1], k, seq[k].run); }
  // nudo de esquina: une el último pórtico A (x=0) con el primero B (z=6)
  bay({ a: [-W / 2, W / 2], b: [W / 2, W / 2] }, { a: [-W / 2, BAY], b: [W / 2, BAY] }, bentsA.length - 1, 'B');

  // torre de escala junto al quiebre
  {
    el({ id: 'torre', label: 'Torre de escala de acceso', disc: 'estructura', w0: 8, w1: 10.5, qty: 6800, unit: 'kg', price: 5.2 });
    const x0 = 5, z0 = -9, s = 3.6, Ht = 12;
    for (const [dx, dz] of [[0, 0], [s, 0], [0, s], [s, s]]) { add(ibeam([x0 + dx, .9, z0 + dz], [x0 + dx, Ht + 1.1, z0 + dz], .26, .26), STEEL, .55, .25, STEEL_SCAN); }
    for (let h = 3; h <= Ht; h += 3) {
      for (const [a, b] of [[[0, 0], [s, 0]], [[s, 0], [s, s]], [[s, s], [0, s]], [[0, s], [0, 0]]]) add(ibeam([x0 + a[0], h, z0 + a[1]], [x0 + b[0], h, z0 + b[1]], .22, .14), STEEL, .55, .25, STEEL_SCAN);
      add(box(s, .05, s * .48, x0 + s / 2, h + .03, z0 + (h / 3 % 2 ? s * .76 : s * .24)), 0x7a7f86, .7, .4);
      // tramo de escala
      const a = h / 3 % 2 ? [x0 + .2, h - 3, z0 + s * .24] : [x0 + s - .2, h - 3, z0 + s * .76], b = h / 3 % 2 ? [x0 + s - .2, h, z0 + s * .24] : [x0 + .2, h, z0 + s * .76];
      for (const off of [-.45, .45]) add(angle([a[0], a[1], a[2] + off], [b[0], b[1], b[2] + off], .14), STEEL, .55, .25, STEEL_SCAN);
      for (let k = 1; k < 16; k++) { const u = k / 16; add(box(.24, .03, .9, a[0] + (b[0] - a[0]) * u, a[1] + 3 * u, a[2]), 0x7a7f86, .7, .4); }
      handrail([[a[0], a[1], a[2] - .5], [b[0], b[1], b[2] - .5]], 1, 1.6);
    }
    // diagonales de la torre
    for (const [p, q] of [[[0, 0], [s, 0]], [[0, s], [s, s]]]) for (let h = 0; h < Ht; h += 6) add(angle([x0 + p[0], h + 1, z0 + p[1]], [x0 + q[0], h + 6, z0 + q[1]], .1), STEEL, .55, .25, STEEL_SCAN);
    handrail([[x0, Ht, z0], [x0 + s, Ht, z0], [x0 + s, Ht, z0 + s], [x0, Ht, z0 + s], [x0, Ht, z0]], 1.1, 1.2);
    // pasarela hacia el rack
    add(box(1.2, .05, 6, x0 - .2, H2 + .55, -3.2), 0x7a7f86, .7, .4);
    handrail([[x0 - .8, H2 + .55, -6.2], [x0 - .8, H2 + .55, -.2]], 1, 1.5); handrail([[x0 + .4, H2 + .55, -6.2], [x0 + .4, H2 + .55, -.2]], 1, 1.5);
  }

  // ---------- estanque ----------
  const TX = 32, TZ = 32, TR = 9, TH = 11;
  {
    el({ id: 'tk-fund', label: 'Losa de fundación del estanque', disc: 'civil', w0: 2, w1: 5, qty: 140, unit: 'm³', price: 720 });
    add(cyl(TR + .9, .6, TX, .3, TZ, 64), 0xbdb7ab, .9, 0, 0x9c968c);
    el({ id: 'tk', label: 'Estanque de proceso', disc: 'estanque', w0: 6, w1: 13, qty: 1, unit: 'gl', price: 1180000, asset: { n: 'Estanque de proceso', crit: 'Alta', hrs: 26800, every: 8760, last: '2025-03', next: '2026-03', st: 'vencido', mtbf: '—', cap: '2.800 m³' } });
    const shell = new THREE.CylinderGeometry(TR, TR, TH, 72, 1, true).translate(TX, .6 + TH / 2, TZ);
    add(shell, 0x2a4fc4, .45, .25, 0x5d6f86);
    for (let h = 1.8; h < TH; h += 1.8) add(new THREE.TorusGeometry(TR + .01, .03, 6, 96).rotateX(Math.PI / 2).translate(TX, .6 + h, TZ), 0x2442a8, .5, .3, 0x56657a);
    add(new THREE.ConeGeometry(TR + .15, 1.4, 72, 1, true).translate(TX, .6 + TH + .7, TZ), 0xa9b1ba, .5, .5, 0x9aa3ad);
    // baranda superior y escalera helicoidal
    const ring = []; for (let k = 0; k <= 48; k++) { const a = k / 48 * Math.PI * 2; ring.push([TX + Math.cos(a) * (TR - .3), .6 + TH + .15, TZ + Math.sin(a) * (TR - .3)]); }
    handrail(ring.filter((_, k) => k % 3 === 0), 1.1, 3);
    const steps = 52, a0 = Math.PI * .95, a1 = a0 + Math.PI * .95, R0 = TR + .55;
    const rail = [];
    for (let k = 0; k < steps; k++) {
      const u = k / (steps - 1), a = a0 + (a1 - a0) * u, y = .6 + (TH) * u;
      const g = new THREE.BoxGeometry(.95, .04, .26); g.rotateY(-a); g.translate(TX + Math.cos(a) * R0, y, TZ + Math.sin(a) * R0); add(g, 0x8b9096, .7, .4);
      if (k % 3 === 0) rail.push([TX + Math.cos(a) * (R0 + .5), y, TZ + Math.sin(a) * (R0 + .5)]);
    }
    handrail(rail, 1, 5);
    add(cyl(.35, .7, TX - TR - .2, 1.4, TZ, 18, 'x'), 0x2442a8, .5, .3);
  }

  // ---------- sala de bombas ----------
  const PX0 = 7, PX1 = 20, PZ0 = 9, PZ1 = 25;
  {
    el({ id: 'losa-b', label: 'Losa de sala de bombas', disc: 'civil', w0: 3, w1: 6, qty: 62, unit: 'm³', price: 690 });
    add(box(PX1 - PX0, .35, PZ1 - PZ0, (PX0 + PX1) / 2, .17, (PZ0 + PZ1) / 2), 0xc4bfb5, .9, 0, 0xa49e94);
    // pretil con franjas de seguridad
    for (let x = PX0; x < PX1; x += .9) add(box(.9, .4, .25, x + .45, .5, PZ0 - .12), (Math.round((x - PX0) / .9) % 2) ? 0x1d1f22 : 0xf0c419, .7, 0);
    for (let x = PX0; x < PX1; x += .9) add(box(.9, .4, .25, x + .45, .5, PZ1 + .12), (Math.round((x - PX0) / .9) % 2) ? 0x1d1f22 : 0xf0c419, .7, 0);
    el({ id: 'baranda-b', label: 'Barandas sala de bombas', disc: 'estructura', w0: 12, w1: 13, qty: 900, unit: 'kg', price: 6.5 });
    handrail([[PX0 + .2, .35, PZ0 + .2], [PX1 - .2, .35, PZ0 + .2], [PX1 - .2, .35, PZ1 - .2], [PX0 + 3, .35, PZ1 - .2]], 1.1, 1.6);
  }
  const pumps = [];
  [11, 14.5, 18, 21.5].forEach((z, i) => {
    const st = ['ok', 'ok', 'proximo', 'ok'][i];
    el({ id: 'bomba' + i, label: `Bomba centrífuga ${i + 1}`, disc: 'mecanico', w0: 11 + i * .5, w1: 12.5 + i * .5, qty: 1, unit: 'un', price: 86000,
      asset: { n: `Bomba centrífuga ${i + 1}`, crit: i < 2 ? 'Alta' : 'Media', hrs: [18420, 17950, 21980, 9400][i], every: 4000, last: ['2026-09', '2026-10', '2026-05', '2026-11'][i], next: ['2027-01', '2027-02', '2026-12', '2027-03'][i], st, mtbf: ['6.200 h', '6.000 h', '5.400 h', '6.500 h'][i], cap: '420 m³/h · 250 kW' } });
    const x = 12;
    add(box(4.2, .25, 1.3, x, .48, z), 0x2b2e33, .6, .5);
    // motor
    add(cyl(.42, 1.6, x + 1.05, 1.15, z, 28, 'x'), 0x2f5fd0, .45, .35, 0x4d5d77);
    for (let k = 0; k < 7; k++) add(cyl(.45, .03, x + .35 + k * .22, 1.15, z, 28, 'x'), 0x2a55bd, .5, .3, 0x4d5d77);
    add(box(.35, .3, .3, x + 1.1, 1.65, z + .2), 0x2a55bd, .5, .3);
    add(box(.9, .1, .6, x + 1.05, .66, z), 0x2b2e33, .6, .5);
    // acople y protección
    add(box(.6, .5, .55, x - .05, 1.15, z), 0xf08c1e, .5, .2);
    // cuerpo de bomba (voluta)
    add(cyl(.55, .45, x - .8, 1.15, z, 28, 'x'), 0x47515b, .5, .55);
    add(new THREE.SphereGeometry(.38, 18, 12).scale(1, 1, 1).translate(x - .8, 1.15, z), 0x47515b, .5, .55);
    add(box(.5, .4, .6, x - .8, .75, z), 0x2b2e33, .6, .5);
    pumps.push({ x: x - .8, z });
  });
  // succión y descarga
  {
    el({ id: 'succion', label: 'Colector de succión HDPE', disc: 'canerias', w0: 13, w1: 15, qty: 0, unit: 'm', price: 520 });
    const p = pipe([[-1.4, H1 + .35, 9.5], [9.4, H1 + .35, 9.5], [9.4, 1.15, 9.5], [9.4, 1.15, 23.5]], .3); add(p.g, 0xc23c8e, .55, .05, 0x2a2b2e); cur.qty += p.L; flangesOn(p.path, .3, 5).forEach(g => add(g, 0x3e4650, .5, .5));
    pumps.forEach(pp => { const q = pipe([[9.4, 1.15, pp.z], [pp.x - .3, 1.15, pp.z]], .2); add(q.g, 0xc23c8e, .55, .05, 0x2a2b2e); cur.qty += q.L; });
    el({ id: 'descarga', label: 'Colector de descarga a estanque', disc: 'canerias', w0: 14, w1: 16.5, qty: 0, unit: 'm', price: 610 });
    pumps.forEach(pp => { const q = pipe([[pp.x, 1.5, pp.z], [pp.x, 2.9, pp.z], [16.6, 2.9, pp.z]], .16); add(q.g, 0x6f8f86, .45, .4, 0x5c6d68); cur.qty += q.L; });
    const h = pipe([[16.6, 2.9, 10.4], [16.6, 2.9, 26.5], [TX - TR - 1.5, 2.9, 26.5], [TX - TR - 1.5, 1.4, 26.5], [TX - TR - 1.5, 1.4, TZ], [TX - TR - .2, 1.4, TZ]], .26); add(h.g, 0x6f8f86, .45, .4, 0x5c6d68); cur.qty += h.L;
    flangesOn(h.path, .26, 6).forEach(g => add(g, 0x3e4650, .5, .5));
    // soportes de cañería
    for (let z = 12; z <= 25; z += 3.5) { add(ibeam([16.6, .35, z], [16.6, 2.6, z], .2, .15), STEEL, .55, .25, STEEL_SCAN); add(ibeam([16.1, 2.62, z], [17.1, 2.62, z], .16, .12), STEEL, .55, .25, STEEL_SCAN); }
  }
  pumps.forEach((pp, i) => {
    const st = ['ok', 'proximo', 'ok', 'vencido'][i];
    el({ id: 'valv' + i, label: `Válvula de descarga ${i + 1}`, disc: 'canerias', w0: 16, w1: 17, qty: 1, unit: 'un', price: 9400,
      asset: { n: `Válvula de descarga ${i + 1}`, crit: 'Media', hrs: 18000, every: 8760, last: ['2026-08', '2026-01', '2026-07', '2025-10'][i], next: ['2027-08', '2027-01', '2027-07', '2026-10'][i], st, mtbf: '—', cap: 'DN 300 · PN 16' } });
    valve(pp.x + 1.6 + .2, 2.9, pp.z, .16, 'x');
  });

  // ---------- cañerías del rack ----------
  // [offset transversal, nivel, radio, color BIM, color real, etiqueta, US$/m]
  const LINES = [
    [-2.1, H1, .42, 0xc23c8e, 0x26272a, 'Línea de relaves HDPE 36"', 980],
    [-1.0, H1, .42, 0xc23c8e, 0x26272a, 'Línea de relaves HDPE 36"', 980],
    [.25, H1, .3, 0x6f8f86, 0x5c6d68, 'Agua de proceso 24"', 640],
    [1.3, H1, .2, 0x8d939b, 0x7d838a, 'Agua recuperada 16"', 420],
    [2.2, H1, .14, 0x8d939b, 0x7d838a, 'Agua fresca 10"', 260],
    [-2.0, H2, .2, 0xd9dde2, 0xb9bec4, 'Línea aislada 14"', 560],
    [-1.1, H2, .12, 0xe0701f, 0x8a6a4a, 'Aire de planta 8"', 210],
    [-.4, H2, .09, 0xc8262b, 0x8f3a33, 'Red contra incendio 6"', 240]
  ];
  LINES.forEach(([o, h, r, col, scol, lab, price], i) => {
    const w0 = 13 + i * .55;
    el({ id: 'linea' + i, label: lab, disc: 'canerias', w0, w1: w0 + 3.2, qty: 0, unit: 'm', price });
    const y = h + r - .04;
    const p = pipe([[-54.5, y, o], [-o, y, o], [-o, y, 36.5]], r, r > .25 ? 22 : 14);
    add(p.g, col, col === 0xd9dde2 ? .35 : .5, col === 0xd9dde2 ? .75 : .2, scol); cur.qty += p.L;
    flangesOn(p.path, r, 12).forEach(g => add(g, 0x3e4650, .5, .5));
    // zapatas de apoyo en cada pórtico
    bents.forEach(bt => { const [x, z] = bt.run === 'A' ? [bt.a[0], o] : [-o, bt.a[1]]; add(box(r * 1.6, .12, r * 1.6, x, h + .02, z), 0x4a4f57, .6, .4); });
  });
  // bandejas portacables (nivel superior, costado)
  {
    el({ id: 'bandeja', label: 'Bandejas portaconductores', disc: 'electrico', w0: 16, w1: 20, qty: 0, unit: 'm', price: 190 });
    for (const [o, w] of [[1.7, .75], [2.55, .6]]) {
      const y = H2 + .12, path = [[-54.5, o], [-o, o], [-o, 36.5]];
      for (let s = 0; s < 2; s++) {
        const [a, b] = [path[s], path[s + 1]], A = [a[0], y, a[1]], B = [b[0], y, b[1]], L = V(...A).distanceTo(V(...B)); cur.qty += L;
        const dir = V(...B).sub(V(...A)).normalize(), side = V(-dir.z, 0, dir.x).multiplyScalar(w / 2);
        add(rod([A[0] + side.x, y, A[2] + side.z], [B[0] + side.x, y, B[2] + side.z], .035, 4), 0x9a3b2b, .6, .4, 0x7a4a3c);
        add(rod([A[0] - side.x, y, A[2] - side.z], [B[0] - side.x, y, B[2] - side.z], .035, 4), 0x9a3b2b, .6, .4, 0x7a4a3c);
        for (let k = 0; k < L; k += .45) { const p = V(...A).add(dir.clone().multiplyScalar(k)); add(rod([p.x - side.x, y - .03, p.z - side.z], [p.x + side.x, y - .03, p.z + side.z], .012, 4), 0x9a3b2b, .6, .4, 0x7a4a3c); }
      }
    }
    // cables visibles
    const c = pipe([[-54.5, H2 + .1, 1.6], [-1.6, H2 + .1, 1.6], [-1.6, H2 + .1, 36.5]], .07, 8); add(c.g, 0x1d1f22, .7, .1);
  }
  // sala eléctrica y postes de iluminación
  {
    el({ id: 'sala', label: 'Sala eléctrica', disc: 'electrico', w0: 9, w1: 14, qty: 1, unit: 'gl', price: 260000,
      asset: { n: 'Sala eléctrica (CCM)', crit: 'Alta', hrs: 26800, every: 4380, last: '2026-10', next: '2027-04', st: 'ok', mtbf: '—', cap: 'CCM 4 salidas · 1 MVA' } });
    const x = -24, z = 11;
    add(box(12, .3, 4.4, x, .15, z), 0xbdb7ab, .9, 0);
    add(box(11.6, 3.4, 4, x, 2, z), 0xd8dbdf, .6, .2, 0xb9bcc0);
    add(box(12, .2, 4.4, x, 3.8, z), 0x8f959d, .5, .5);
    for (const dx of [-3.8, 3.8]) add(box(1.4, 2.3, .05, x + dx, 1.45, z - 2.02), 0xb3302b, .5, .3);
    for (const dx of [-1, 1.6]) add(box(1.1, .8, .5, x + dx, 1.8, z - 2.25), 0x9ea4ab, .5, .5);
    for (let k = 0; k < 4; k++) add(box(.5, .6, .5, x - 4 + k * 2.6, 4.2, z + .5), 0xa9afb6, .5, .5);
    el({ id: 'luz', label: 'Iluminación exterior', disc: 'electrico', w0: 18, w1: 20, qty: 6, unit: 'un', price: 3800 });
    for (const [px, pz] of [[-40, -6], [-20, -6], [-6, 12], [-6, 30], [22, 6], [22, 20]]) { add(cyl(.09, 10, px, 5, pz, 10, 'y', .13), 0x9ea4ab, .5, .6); add(box(.9, .14, .4, px + .35, 10, pz), 0x5d636b, .5, .5); }
  }
  // barreras de seguridad a lo largo del camino
  {
    el({ id: 'barreras', label: 'Barreras de seguridad del camino', disc: 'civil', w0: 19, w1: 20, qty: 40, unit: 'un', price: 450 });
    for (let x = -52; x < 0; x += 2.2) for (let k = 0; k < 4; k++) add(box(.55, .8, .5, x + k * .55, .4, -7.5), k % 2 ? 0x1d1f22 : 0xf0c419, .7, 0, k % 2 ? 0x2b2b2b : 0xb5a35a);
  }

  // ---------- mallas ----------
  const group = new THREE.Group(), meshes = [];
  for (const e of els) {
    e.cost = Math.round(e.qty * e.price);
    e.meshes = [];
    for (const p of e.parts.values()) {
      const g = mergeGeometries(p.geoms); g.computeBoundingBox();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: p.color, roughness: p.rough, metalness: p.metal, side: THREE.DoubleSide }));
      m.castShadow = m.receiveShadow = true;
      m.userData = { el: e, color: new THREE.Color(p.color), scan: new THREE.Color(p.scan), disc: e.disc, label: e.label };
      group.add(m); meshes.push(m); e.meshes.push(m);
    }
    const b = new THREE.Box3(); e.meshes.forEach(m => b.union(m.geometry.boundingBox)); e.box = b;
    delete e.parts;
  }
  return { group, meshes, els };
}
