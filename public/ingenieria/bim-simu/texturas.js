// Texturas procedurales para el modelo Revit (sin archivos de imagen): se generan en un canvas
// y se aplican con UV proyectadas en caja, en metros. El color de cada material sigue saliendo
// del modelo; la textura solo aporta el detalle (gris claro que se multiplica por ese color).
import * as THREE from 'three';

const N = 512;
function lienzo(fn) { const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); fn(x); return c; }
function semilla(s) { return () => (s = (s * 16807) % 2147483647) / 2147483647; }

// ruido de valor con octavas, repetible en los bordes
function ruido(rnd, oct = 5, base = 4) {
  const out = new Float32Array(N * N);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const g = base << o, v = new Float32Array(g * g); for (let i = 0; i < v.length; i++) v[i] = rnd();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = x / N * g, fy = y / N * g, ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = v[iy * g + ix], b = v[iy * g + (ix + 1) % g], c = v[((iy + 1) % g) * g + ix], d = v[((iy + 1) % g) * g + (ix + 1) % g];
      out[y * N + x] += amp * ((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy);
    }
    tot += amp; amp *= .5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function pintar(x, f) { const im = x.createImageData(N, N); for (let i = 0; i < N * N; i++) { const [r, g, b, a = 255] = f(i, i % N, (i / N) | 0); im.data.set([r, g, b, a], i * 4); } x.putImageData(im, 0, 0); }
const gris = v => { v = Math.max(0, Math.min(255, v)); return [v, v, v]; };

// pintura industrial: leve moteado, rayas finas y algún desgaste
function pintura(sem) {
  const rnd = semilla(sem), n = ruido(rnd, 5, 4), m = ruido(rnd, 3, 16);
  const col = lienzo(x => {
    pintar(x, i => gris(228 + (n[i] - .5) * 52 + (m[i] - .5) * 18));
    x.globalAlpha = .08; x.strokeStyle = '#fff'; x.lineWidth = 1;
    for (let k = 0; k < 60; k++) { const a = rnd() * 6.28, l = 6 + rnd() * 40, px = rnd() * N, py = rnd() * N; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
    x.globalAlpha = .1; x.fillStyle = '#5a4a3a'; for (let k = 0; k < 14; k++) { x.beginPath(); x.ellipse(rnd() * N, rnd() * N, 2 + rnd() * 8, 1 + rnd() * 4, rnd() * 3, 0, 7); x.fill(); }
  });
  const rug = lienzo(x => pintar(x, i => gris(150 + (n[i] - .5) * 70 + (m[i] - .5) * 40)));
  return { col, rug };
}
// hormigón: manchas grandes, grano y poros
function hormigon(sem) {
  const rnd = semilla(sem), n = ruido(rnd, 6, 3), g = ruido(rnd, 2, 64);
  const col = lienzo(x => {
    pintar(x, i => gris(214 + (n[i] - .5) * 60 + (g[i] - .5) * 26));
    x.fillStyle = 'rgba(70,64,58,.45)'; for (let k = 0; k < 380; k++) { x.beginPath(); x.arc(rnd() * N, rnd() * N, .6 + rnd() * 1.8, 0, 7); x.fill(); }
    x.strokeStyle = 'rgba(90,84,76,.18)'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, N / 2); x.lineTo(N, N / 2); x.stroke(); // junta del moldaje
  });
  return { col, rug: col, bump: col };
}
// galvanizado: flores de zinc (celdas) de brillo variable
function galvanizado(sem) {
  const rnd = semilla(sem), P = []; for (let k = 0; k < 70; k++) P.push([rnd() * N, rnd() * N, rnd()]);
  const n = ruido(rnd, 3, 8), cel = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let best = 1e9, v = 0; for (const [px, py, b] of P) { let dx = Math.abs(x - px), dy = Math.abs(y - py); dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy); const d = dx * dx + dy * dy; if (d < best) { best = d; v = b; } }
    cel[y * N + x] = v;
  }
  const col = lienzo(x => pintar(x, i => gris(212 + (cel[i] - .5) * 46 + (n[i] - .5) * 18)));
  const rug = lienzo(x => pintar(x, i => gris(105 + (cel[i] - .5) * 90)));
  return { col, rug };
}
// aluminio: cepillado en una dirección
function aluminio(sem) {
  const rnd = semilla(sem), fila = new Float32Array(N); for (let y = 0; y < N; y++) fila[y] = rnd();
  const n = ruido(rnd, 3, 4);
  const col = lienzo(x => pintar(x, (i, px, py) => gris(220 + (fila[py] - .5) * 22 + (n[i] - .5) * 16)));
  return { col, rug: col };
}
// grating: pletinas portantes cada 30 mm y barras cruzadas cada 100 mm (tile de 0,48 m)
function grating() {
  const col = lienzo(x => { x.fillStyle = '#e2e5e8'; x.fillRect(0, 0, N, N); x.fillStyle = 'rgba(0,0,0,.12)'; for (let k = 0; k < N; k += 32) x.fillRect(k, 0, 3, N); });
  const alfa = lienzo(x => {
    x.fillStyle = '#000'; x.fillRect(0, 0, N, N); x.fillStyle = '#fff';
    for (let k = 0; k < N; k += 32) x.fillRect(k, 0, 7, N); // pletinas
    for (let k = 0; k < N; k += 106) x.fillRect(0, k, N, 6); // barras cruzadas
  });
  return { col, alfa };
}

const tex = (c, srgb, rep) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / rep, 1 / rep); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };

// material del modelo (por nombre) → texturas y tamaño del tile en metros
const RECETAS = {
  'Acero estructural pintado': () => [pintura(11), 1.6],
  'Acero al carbono pintado': () => [pintura(23), 1.2],
  'Acero pintado amarillo de seguridad': () => [pintura(37), .9],
  'Acero galvanizado': () => [galvanizado(5), .7],
  'Grating galvanizado': () => [grating(), .48],
  'Aluminio': () => [aluminio(7), .8],
  'Hormigón armado': () => [hormigon(19), 2.2],
};
const cache = {};
export function texturizar(mat) {
  const r = RECETAS[mat.name]; if (!r) return false;
  if (!cache[mat.name]) {
    const [t, rep] = r();
    cache[mat.name] = { map: tex(t.col, true, rep), rug: t.rug && tex(t.rug, false, rep), bump: t.bump && tex(t.bump, false, rep), alfa: t.alfa && tex(t.alfa, false, rep) };
  }
  const c = cache[mat.name];
  mat.map = c.map; if (c.rug) mat.roughnessMap = c.rug;
  if (c.bump) { mat.bumpMap = c.bump; mat.bumpScale = 1.2; }
  if (c.alfa) { mat.alphaMap = c.alfa; mat.alphaTest = .5; }
  mat.needsUpdate = true; return true;
}

// UV proyectadas en caja (en metros) según la cara: así cualquier pieza de Revit sin UV recibe textura
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
export function uvCaja(mesh) {
  const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal; if (!pos || !nor || g.attributes.uv) return;
  mesh.updateMatrixWorld(true); _nm.getNormalMatrix(mesh.matrixWorld);
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    _p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); _n.fromBufferAttribute(nor, i).applyMatrix3(_nm);
    const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
    if (ay >= ax && ay >= az) { uv[i * 2] = _p.x; uv[i * 2 + 1] = _p.z; }
    else if (ax >= az) { uv[i * 2] = _p.z; uv[i * 2 + 1] = _p.y; }
    else { uv[i * 2] = _p.x; uv[i * 2 + 1] = _p.y; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
