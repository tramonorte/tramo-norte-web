// cadcapa.js - Capa técnica tipo CAD para los visores 3D de Ingeniería (pala y pipe rack).
// Misma lógica que el Cotizador BIM y TN4D: grilla y ejes A·B·C / 1·2·3, triada XYZ, cotas paramétricas
// y selector de LOD. LOD 200 = cajas envolventes; 300 = geometría; 350 = + aristas y tags; As-Built = + nube y desviaciones.
import * as THREE from 'three';

const LODS = [['200', 'LOD 200'], ['300', 'LOD 300'], ['350', 'LOD 350'], ['asb', 'As-Built']];
const NIV = { '200': 0, '300': 1, '350': 2, asb: 3 };
const mm = v => Math.round(v * 1000).toLocaleString('es-CL');
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

export function capaCAD({ box, scene, camera, controls, mount, lod = '300', maxTags = 36, fijo = false }) {
  const C = { lod, notas: [], meshes: [], els: [], grupo: null, nube: null, cuadro: 0 };
  box.classList.add('cad-fondo');
  const capa = document.createElement('div'); capa.className = 'cad-notas'; box.appendChild(capa);
  const ui = document.createElement('div'); ui.className = 'cad-ui';
  ui.innerHTML = `<div class="seg glass cad-lodsel"${fijo ? ' hidden' : ''} role="group" aria-label="Nivel de detalle">${LODS.map(([k, t]) => `<button data-lod="${k}" aria-pressed="${k === C.lod}">${t}</button>`).join('')}</div><div class="cad-params"></div>`;
  (mount || box).appendChild(ui);
  const params = ui.querySelector('.cad-params');
  ui.addEventListener('click', e => {
    const b = e.target.closest('button[data-lod]'); if (!b) return;
    C.lod = b.dataset.lod; ui.querySelectorAll('button[data-lod]').forEach(x => x.setAttribute('aria-pressed', x === b)); aplicar();
  });

  const tinta = new THREE.LineBasicMaterial({ color: 0x4f6d8a, transparent: true, opacity: .9, depthTest: false });
  const fina = new THREE.LineBasicMaterial({ color: 0x4f6d8a, transparent: true, opacity: .4, depthTest: false });
  const linea = (pts, m, g) => { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), m); l.renderOrder = 5; l.raycast = () => {}; g.add(l); return l; };
  function nota(pos, nombre, valor, tipo, prio, lodMin, obj) {
    const el = document.createElement('div'); el.className = 'cad-n cad-' + tipo;
    if (valor != null) { const a = document.createElement('i'); a.textContent = nombre; const b = document.createElement('b'); b.textContent = valor; el.append(a, b); }
    else el.textContent = nombre;
    capa.appendChild(el);
    C.notas.push({ pos, obj, el, prio, lodMin: lodMin ?? 0, asb: tipo === 'desv', fija: tipo === 'eje' || tipo === 'xyz' });
  }
  function cota(a, b, d, nombre, valor, k) {
    const a2 = a.clone().add(d), b2 = b.clone().add(d), dir = b.clone().sub(a).normalize(), nd = d.clone().normalize(), tk = dir.clone().add(nd).normalize().multiplyScalar(k * .5);
    linea([a, a2.clone().addScaledVector(nd, k * .5), b, b2.clone().addScaledVector(nd, k * .5)], fina, C.grupo);
    linea([a2, b2, a2.clone().sub(tk), a2.clone().add(tk), b2.clone().sub(tk), b2.clone().add(tk)], tinta, C.grupo);
    nota(a2.clone().add(b2).multiplyScalar(.5).addScaledVector(nd, k * .9), nombre, valor, 'cota', 1);
  }

  // meshes: mallas del modelo; elementos: [{ obj, nombre, valor }] para los tags de LOD 350; caja: Box3 de encuadre (opcional)
  function setModel({ meshes, elementos = [], caja }) {
    if (C.grupo) scene.remove(C.grupo);
    C.notas.forEach(n => n.el.remove()); C.notas = [];
    C.meshes = meshes; C.grupo = new THREE.Group(); scene.add(C.grupo);
    meshes.forEach(m => { m.userData.geoOrig = m.userData.geoOrig || m.geometry; });
    if (!caja) { caja = new THREE.Box3(); meshes.forEach(m => caja.expandByObject(m)); }
    const t = caja.getSize(new THREE.Vector3()), min = caja.min, max = caja.max, k = t.length() / 60, c = caja.getCenter(new THREE.Vector3());
    C.k = k;
    const lado = Math.max(t.x, t.z) * 2.2, paso = Math.pow(10, Math.floor(Math.log10(lado / 20)));
    const grilla = (div, op) => { const g = new THREE.GridHelper(lado, Math.max(2, div), 0x6f8aa3, 0x6f8aa3); g.material.transparent = true; g.material.opacity = op; g.material.depthWrite = false; g.position.set(c.x, min.y + k * .02, c.z); g.raycast = () => {}; return g; };
    C.grupo.add(grilla(Math.round(lado / paso), .14), grilla(Math.round(lado / paso / 5), .3));
    const eje = new THREE.LineDashedMaterial({ color: 0x7c93a8, dashSize: k * 1.2, gapSize: k * .6, transparent: true, opacity: .6, depthTest: false });
    const y0 = min.y + k * .03, m = k * 4;
    [0, .5, 1].forEach((f, i) => {
      const x = min.x + t.x * f, l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, y0, min.z - m), new THREE.Vector3(x, y0, max.z + m)]), eje);
      l.computeLineDistances(); l.raycast = () => {}; C.grupo.add(l); nota(new THREE.Vector3(x, y0, max.z + m * 1.4), 'ABC'[i], null, 'eje', 0);
      const z = min.z + t.z * f, l2 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(min.x - m, y0, z), new THREE.Vector3(max.x + m, y0, z)]), eje);
      l2.computeLineDistances(); l2.raycast = () => {}; C.grupo.add(l2); nota(new THREE.Vector3(min.x - m * 1.4, y0, z), String(i + 1), null, 'eje', 0);
    });
    const o = new THREE.Vector3(min.x - m * .8, y0, max.z + m * .8), lt = k * 3;
    [[new THREE.Vector3(lt, 0, 0), 0xc0504a, 'X'], [new THREE.Vector3(0, lt, 0), 0x5a9a62, 'Y'], [new THREE.Vector3(0, 0, -lt), 0x4a74b0, 'Z']].forEach(([v, col, n]) => {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([o, o.clone().add(v)]), new THREE.LineBasicMaterial({ color: col, depthTest: false })); l.renderOrder = 6; l.raycast = () => {}; C.grupo.add(l);
      nota(o.clone().addScaledVector(v, 1.3), n, null, 'xyz', 0);
    });
    cota(new THREE.Vector3(min.x, min.y, max.z), new THREE.Vector3(max.x, min.y, max.z), new THREE.Vector3(0, 0, m * .7), 'L_total', mm(t.x), k);
    cota(new THREE.Vector3(max.x, min.y, min.z), new THREE.Vector3(max.x, min.y, max.z), new THREE.Vector3(m * .7, 0, 0), 'B_total', mm(t.z), k);
    cota(new THREE.Vector3(min.x, min.y, max.z), new THREE.Vector3(min.x, max.y, max.z), new THREE.Vector3(-m * .5, 0, 0), 'H_total', mm(t.y), k);
    // tags por elemento (LOD 350) y desviaciones (As-Built): anclados al objeto para seguir la animación
    const tamano = e => { const b = new THREE.Box3().setFromObject(e.obj); return b.isEmpty() ? 0 : b.getSize(new THREE.Vector3()).length(); };
    C.els = elementos.map(e => ({ ...e, t: tamano(e) })).filter(e => e.t > 0).sort((a, b) => b.t - a.t).slice(0, maxTags);
    C.els.forEach((e, i) => {
      e.obj.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(e.obj), top = b.getCenter(new THREE.Vector3()); top.y = b.max.y + k * 1.2;
      nota(e.obj.worldToLocal(top.clone()), e.nombre, e.valor, 'param', 5 + i, 2, e.obj);
    });
    [...C.els].sort((a, b) => hash(a.nombre) - hash(b.nombre)).slice(0, 4).forEach(e => {
      const b = new THREE.Box3().setFromObject(e.obj), p = b.getCenter(new THREE.Vector3()); p.y = b.max.y + k * 2.4; p.x -= k;
      const d = (hash(e.nombre) % 23) - 11 || 6;
      nota(e.obj.worldToLocal(p), 'Δ', `${d > 0 ? '+' : '−'}${Math.abs(d)} mm`, 'desv', 2, 3, e.obj);
    });
    if (C.nube) { scene.remove(C.nube); C.nube = null; }
    aplicar();
  }

  function aplicar() {
    const n = NIV[C.lod];
    for (const m of C.meshes) {
      if (n === 0 && !m.userData.geoCaja) m.userData.geoCaja = cajaDe(m.userData.geoOrig);
      m.geometry = n === 0 ? m.userData.geoCaja : m.userData.geoOrig;
      // las cajas se encierran unas a otras: sin sombra propia en LOD 200 para que no se vean negras
      if (m.userData.cs === undefined) { m.userData.cs = m.castShadow; m.userData.rs = m.receiveShadow; }
      m.castShadow = n === 0 ? false : m.userData.cs; m.receiveShadow = n === 0 ? false : m.userData.rs;
      if (n >= 2 && !m.userData.aristas) {
        const a = new THREE.LineSegments(new THREE.EdgesGeometry(m.userData.geoOrig, 30), new THREE.LineBasicMaterial({ color: 0x2b3a48, transparent: true, opacity: .5 }));
        a.raycast = () => {}; m.add(a); m.userData.aristas = a;
      }
      if (m.userData.aristas) m.userData.aristas.visible = n >= 2;
    }
    if (n === 3 && !C.nube) { C.nube = nubeDePuntos(); scene.add(C.nube); }
    if (C.nube) C.nube.visible = n === 3;
    params.dataset.base = [['Geometría', 'cajas envolventes'], ['Geometría', 'del modelo'], ['Aristas', `+ ${C.els.length} tags`], ['Escaneo', `${(C.nube ? C.nube.geometry.attributes.position.count : 0).toLocaleString('es-CL')} pts · ±10 mm`]][n].join('|');
  }
  function cajaDe(g) {
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox, s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    const q = new THREE.BoxGeometry(Math.max(s.x, 1e-3), Math.max(s.y, 1e-3), Math.max(s.z, 1e-3)); q.translate(c.x, c.y, c.z); return q;
  }
  function nubeDePuntos() {
    const pos = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
    let area = 0; const tris = [];
    for (const m of C.meshes) {
      if (!m.visible) continue; m.updateMatrixWorld(true);
      const g0 = m.userData.geoOrig, g = g0.index ? g0.toNonIndexed() : g0, v = g.attributes.position;
      for (let t = 0; t < v.count / 3; t++) {
        a.fromBufferAttribute(v, t * 3).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(v, t * 3 + 1).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(v, t * 3 + 2).applyMatrix4(m.matrixWorld);
        const s = ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2; if (s <= 0) continue;
        area += s; tris.push([a.clone(), b.clone(), c.clone(), s]);
      }
    }
    const total = 90000;
    for (const [p, q, r, s] of tris) {
      const k = Math.round(s / area * total);
      for (let i = 0; i < k; i++) {
        let r1 = Math.random(), r2 = Math.random(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
        pos.push(p.x + (q.x - p.x) * r1 + (r.x - p.x) * r2, p.y + (q.y - p.y) * r1 + (r.y - p.y) * r2, p.z + (q.z - p.z) * r1 + (r.z - p.z) * r2);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x5fb3c9, size: C.k * .1, transparent: true, opacity: .8, depthWrite: false }));
    pts.raycast = () => {}; return pts;
  }

  // cada cuadro: ubicar etiquetas; cada 8 cuadros, evitar choques entre ellas y con los paneles del visor
  const P = new THREE.Vector3();
  function update() {
    if (!C.grupo) return;
    const w = box.clientWidth, h = box.clientHeight, n = NIV[C.lod], revisar = ++C.cuadro % 8 === 0;
    const base = box.getBoundingClientRect();
    const bloqueos = revisar ? [...box.querySelectorAll('.ov, .cad-ui')].filter(x => x.offsetParent && !x.contains(capa)).map(x => x.getBoundingClientRect()).filter(r => r.width && r.height && r.width < base.width * .9) : null;
    const ok = [];
    for (const nt of C.notas) {
      const visible = n >= nt.lodMin && (!nt.asb || n === 3) && (!nt.obj || (nt.obj.visible && nt.obj.material?.visible !== false));
      if (!visible) { nt.el.style.display = 'none'; continue; }
      if (nt.obj) P.copy(nt.pos).applyMatrix4(nt.obj.matrixWorld); else P.copy(nt.pos);
      P.project(camera);
      if (P.z > 1 || P.z < -1) { nt.el.style.display = 'none'; continue; }
      nt.el.style.display = '';
      const x = (P.x + 1) / 2 * w, y = (1 - P.y) / 2 * h;
      nt.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
      if (!revisar || nt.fija) continue;
      const ew = nt.el.offsetWidth, eh = nt.el.offsetHeight, r = { l: x - ew / 2 + base.left, r: x + ew / 2 + base.left, t: y - eh / 2 + base.top, b: y + eh / 2 + base.top };
      const toca = q => r.l < q.right + 4 && r.r + 4 > q.left && r.t < q.bottom + 3 && r.b + 3 > q.top;
      const libre = x > ew / 2 && x < w - ew / 2 && y > eh / 2 && y < h - eh / 2 && !bloqueos.some(toca) && !ok.some(q => r.l < q.r + 4 && r.r + 4 > q.l && r.t < q.b + 3 && r.b + 3 > q.t);
      nt.el.style.opacity = libre ? 1 : 0; if (libre) ok.push(r);
    }
    if (revisar) C.notas.sort((a, b) => a.prio - b.prio);
    if (revisar && controls) {
      const d = camera.position.clone().sub(controls.target), L = d.length();
      const [a, b] = (params.dataset.base || '|').split('|');
      params.innerHTML = '';
      [[a, b], ['AZ', ((Math.atan2(d.x, d.z) * 180 / Math.PI + 360) % 360).toFixed(1) + '°'], ['EL', (Math.asin(d.y / L) * 180 / Math.PI).toFixed(1) + '°']].forEach(([i, v]) => {
        const s = document.createElement('span'), it = document.createElement('i'); it.textContent = i; s.append(it, document.createTextNode(v)); params.appendChild(s);
      });
    }
  }
  return { setModel, update, aplicar, get lod() { return C.lod; } };
}
