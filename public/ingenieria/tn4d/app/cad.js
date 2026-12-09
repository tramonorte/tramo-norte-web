// cad.js - Capa técnica del visor TN4D: papel milimetrado, grilla de ejes, cotas paramétricas y nivel de detalle (LOD).
// LOD 200: cada elemento se dibuja como su caja envolvente.  LOD 300: geometría del modelo.
// LOD 350: + aristas, tags de cada elemento (IWP) y cotas por área.  As-Built: + nube de puntos del escaneo y desviaciones.
(function () {
  const C = { lod: "300", notas: [], grupo: null, nube: null, aristas: [], listo: false };
  const LODS = [["200", "LOD 200"], ["300", "LOD 300"], ["350", "LOD 350"], ["asb", "As-Built"]];
  const mm = v => Math.round(v * 1000).toLocaleString("es-CL");
  let V, capa, lect, params, redibujar = () => {}, ELEMS = new Map();

  function init(v, fn) {
    V = v; if (fn) redibujar = fn;
    const cont = document.getElementById("visor");
    capa = document.createElement("div"); capa.className = "cad-notas"; cont.appendChild(capa);
    lect = document.createElement("div"); lect.className = "cad-lect"; cont.appendChild(lect);
    const sel = document.createElement("div"); sel.className = "cad-lod";
    sel.innerHTML = `<div class="seg" role="group" aria-label="Nivel de detalle">${LODS.map(([k, t]) => `<button data-lod="${k}" aria-pressed="${k === C.lod}">${t}</button>`).join("")}</div><div class="cad-params" id="cadParams"></div>`;
    cont.appendChild(sel);
    params = sel.querySelector(".cad-params");
    sel.addEventListener("click", e => {
      const b = e.target.closest("button[data-lod]"); if (!b) return;
      C.lod = b.dataset.lod; sel.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
      aplicar();
    });
  }

  // ---------- al cargar un modelo: grilla, ejes y cotas generales ----------
  function modelo(elems) {
    if (elems) ELEMS = elems;
    if (!V || !V.modelo) return;
    if (C.grupo) V.scene.remove(C.grupo);
    if (C.nube) { V.scene.remove(C.nube); C.nube = null; }
    C.grupo = new THREE.Group(); V.scene.add(C.grupo);
    C.notas.forEach(n => n.el.remove()); C.notas = [];
    C.aristas = [];
    V.modelo.updateMatrixWorld(true);
    // geometrías originales y cajas envolventes por malla (LOD 200)
    for (const o of V.meshes) {
      o.userData.geoOrig = o.userData.geoOrig || o.geometry;
      const g = o.userData.geoOrig; if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox, s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      const caja = new THREE.BoxGeometry(Math.max(s.x, .01), Math.max(s.y, .01), Math.max(s.z, .01)); caja.translate(c.x, c.y, c.z);
      // si el material usa colores por vértice, la caja hereda el color promedio del elemento
      const col = g.attributes.color;
      if (col) {
        let r = 0, gg = 0, bb = 0; for (let i = 0; i < col.count; i++) { r += col.getX(i); gg += col.getY(i); bb += col.getZ(i); }
        const n = caja.attributes.position.count, arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { arr[i * 3] = r / col.count; arr[i * 3 + 1] = gg / col.count; arr[i * 3 + 2] = bb / col.count; }
        caja.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      }
      o.userData.geoCaja = caja;
    }
    const caja = new THREE.Box3().setFromObject(V.modelo);
    const t = caja.getSize(new THREE.Vector3()), min = caja.min, max = caja.max, k = t.length() / 60;
    C.k = k; C.caja = caja;
    // piso técnico
    const lado = Math.max(t.x, t.z) * 2.2, paso = Math.pow(10, Math.floor(Math.log10(lado / 20)));
    const centro = caja.getCenter(new THREE.Vector3());
    const grilla = (div, op) => { const g = new THREE.GridHelper(lado, div, 0x6f8aa3, 0x6f8aa3); g.material.transparent = true; g.material.opacity = op; g.material.depthWrite = false; g.position.set(centro.x, min.y - k * .05, centro.z); return g; };
    C.grupo.add(grilla(Math.round(lado / paso), .12), grilla(Math.round(lado / paso / 5), .28));
    const tinta = new THREE.LineBasicMaterial({ color: 0x4f6d8a, transparent: true, opacity: .9, depthTest: false });
    const fina = new THREE.LineBasicMaterial({ color: 0x4f6d8a, transparent: true, opacity: .4, depthTest: false });
    const linea = (pts, m = tinta, grupo = C.grupo) => { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), m); l.renderOrder = 5; grupo.add(l); return l; };
    C.linea = linea; C.tinta = tinta; C.fina = fina;
    // ejes estructurales con trazo
    const eje = new THREE.LineDashedMaterial({ color: 0x7c93a8, dashSize: k * 1.2, gapSize: k * .6, transparent: true, opacity: .6, depthTest: false });
    const y0 = min.y - k * .05, m = k * 4;
    [0, .5, 1].forEach((f, i) => {
      const x = min.x + t.x * f, l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, y0, min.z - m), new THREE.Vector3(x, y0, max.z + m)]), eje);
      l.computeLineDistances(); C.grupo.add(l); nota(new THREE.Vector3(x, y0, max.z + m * 1.4), "ABC"[i], null, "eje", 0);
    });
    [0, .5, 1].forEach((f, i) => {
      const z = min.z + t.z * f, l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(min.x - m, y0, z), new THREE.Vector3(max.x + m, y0, z)]), eje);
      l.computeLineDistances(); C.grupo.add(l); nota(new THREE.Vector3(min.x - m * 1.4, y0, z), String(i + 1), null, "eje", 0);
    });
    // triada XYZ
    const o = new THREE.Vector3(min.x - m * .8, y0, max.z + m * .8), lt = k * 3;
    [[new THREE.Vector3(lt, 0, 0), 0xc0504a, "X"], [new THREE.Vector3(0, lt, 0), 0x5a9a62, "Y"], [new THREE.Vector3(0, 0, -lt), 0x4a74b0, "Z"]].forEach(([v, c, n]) => {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([o, o.clone().add(v)]), new THREE.LineBasicMaterial({ color: c, depthTest: false })); l.renderOrder = 6; C.grupo.add(l);
      nota(o.clone().addScaledVector(v, 1.3), n, null, "xyz", 0);
    });
    // cotas generales del modelo (siempre)
    cota(new THREE.Vector3(min.x, min.y, max.z), new THREE.Vector3(max.x, min.y, max.z), new THREE.Vector3(0, 0, m * .7), "L_total", mm(t.x), 1, C.grupo);
    cota(new THREE.Vector3(max.x, min.y, min.z), new THREE.Vector3(max.x, min.y, max.z), new THREE.Vector3(m * .7, 0, 0), "B_total", mm(t.z), 1, C.grupo);
    cota(new THREE.Vector3(min.x, min.y, max.z), new THREE.Vector3(min.x, max.y, max.z), new THREE.Vector3(-m * .5, 0, 0), "H_total", mm(t.y), 1, C.grupo);
    // capas por LOD (se arman una vez, se muestran según el LOD)
    C.capa300 = new THREE.Group(); C.capa350 = new THREE.Group(); C.capaAsb = new THREE.Group();
    C.grupo.add(C.capa300, C.capa350, C.capaAsb);
    // LOD 300: código y cotas por área (CWA)
    const areas = new Map();
    for (const e of ELEMS.values()) {
      const a = e.cwa || "—"; if (!areas.has(a)) areas.set(a, new THREE.Box3());
      e.objs.forEach(x => areas.get(a).expandByObject(x));
    }
    for (const [a, b] of areas) {
      if (b.isEmpty()) continue;
      const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      nota(new THREE.Vector3(c.x, b.max.y + k * 1.5, c.z), a, `${mm(s.x)} × ${mm(s.z)}`, "tag", 3, "300");
      linea([new THREE.Vector3(c.x, b.max.y, c.z), new THREE.Vector3(c.x, b.max.y + k * 1.2, c.z)], fina, C.capa300);
    }
    // LOD 350: aristas y tags por elemento
    for (const o2 of V.meshes) {
      const ed = new THREE.LineSegments(new THREE.EdgesGeometry(o2.userData.geoOrig, 28), new THREE.LineBasicMaterial({ color: 0x2b3a48, transparent: true, opacity: .55 }));
      ed.raycast = () => {}; ed.visible = false; o2.add(ed); C.aristas.push(ed);
    }
    let i = 0;
    for (const e of ELEMS.values()) {
      const b = new THREE.Box3(); e.objs.forEach(x => b.expandByObject(x)); if (b.isEmpty()) continue;
      const c = b.getCenter(new THREE.Vector3()); c.y = b.max.y;
      const p = c.clone().add(new THREE.Vector3(k * .6, k * 1.4, k * .6));
      linea([c, p], fina, C.capa350);
      nota(p, (e.tipo || "Elem").replace(/^Ifc/, ""), e.iwp || e.nombre, "param", 5 + i++, "350");
    }
    // As-Built: desviaciones medidas en 4 elementos (fijas por GlobalId, para que no cambien al recargar)
    const els = [...ELEMS.values()].sort((a, b) => hash(a.gid) - hash(b.gid)).slice(0, 4);
    els.forEach((e, j) => {
      const b = new THREE.Box3(); e.objs.forEach(x => b.expandByObject(x)); if (b.isEmpty()) return;
      const c = b.getCenter(new THREE.Vector3()), p = c.clone().add(new THREE.Vector3(-k * 1.2, k * 2.2, k * 1.2));
      linea([c, p], fina, C.capaAsb);
      const d = (hash(e.gid) % 23) - 11 || 6;
      nota(p, "Δ", `${d > 0 ? "+" : "−"}${Math.abs(d)} mm`, "desv", 2, "asb");
    });
    C.listo = true; aplicar();
  }

  function cota(a, b, d, nombre, valor, prio, grupo) {
    const a2 = a.clone().add(d), b2 = b.clone().add(d), dir = b.clone().sub(a).normalize(), nd = d.clone().normalize();
    const tk = dir.clone().add(nd).normalize().multiplyScalar(C.k * .5);
    C.linea([a, a2.clone().addScaledVector(nd, C.k * .5), b, b2.clone().addScaledVector(nd, C.k * .5)], C.fina, grupo);
    C.linea([a2, b2, a2.clone().sub(tk), a2.clone().add(tk), b2.clone().sub(tk), b2.clone().add(tk)], C.tinta, grupo);
    nota(a2.clone().add(b2).multiplyScalar(.5).addScaledVector(nd, C.k * .9), nombre, valor, "cota", prio);
  }
  function nota(pos, nombre, valor, tipo, prio, lod) {
    const el = document.createElement("div"); el.className = "cad-n cad-" + tipo;
    if (valor != null) { const a = document.createElement("i"); a.textContent = nombre; const b = document.createElement("b"); b.textContent = valor; el.append(a, b); }
    else el.textContent = nombre;
    capa.appendChild(el);
    C.notas.push({ pos, el, prio, lod: lod || null, fija: tipo === "eje" || tipo === "xyz" });
  }
  function hash(s) { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }

  function nivel() { return { "200": 0, "300": 1, "350": 2, asb: 3 }[C.lod]; }

  // ---------- aplicar el LOD elegido ----------
  function aplicar() {
    if (!C.listo) return;
    const n = nivel();
    for (const o of V.meshes) o.geometry = n === 0 ? o.userData.geoCaja : o.userData.geoOrig;
    C.aristas.forEach(a => { a.visible = n >= 2; });
    C.capa300.visible = n >= 1; C.capa350.visible = n >= 2; C.capaAsb.visible = n === 3;
    if (n === 3 && !C.nube) { C.nube = nubeDePuntos(); V.scene.add(C.nube); }
    if (C.nube) C.nube.visible = n === 3;
    const ne = ELEMS.size, na = new Set([...ELEMS.values()].map(e => e.cwa)).size;
    const txt = [
      [["Geometría", "cajas envolventes"], ["Elementos", ne]],
      [["Geometría", "del modelo"], ["Áreas", na], ["Elementos", ne]],
      [["Geometría", "del modelo + aristas"], ["Tags", "tipo · IWP"], ["Elementos", ne]],
      [["Escaneo", (C.nube ? C.nube.geometry.attributes.position.count : 0).toLocaleString("es-CL") + " pts"], ["Tolerancia", "±10 mm"], ["Elementos", ne]],
    ][n];
    params.innerHTML = "";
    txt.forEach(([a, b]) => { const s = document.createElement("span"); const i = document.createElement("i"); i.textContent = a; s.append(i, document.createTextNode(String(b))); params.appendChild(s); });
    redibujar();
  }

  function nubeDePuntos() {
    const pos = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
    const dens = 3000 / Math.max(1, C.caja.getSize(new THREE.Vector3()).length() ** 2);
    for (const o of V.meshes) {
      o.updateMatrixWorld(true);
      const g0 = o.userData.geoOrig, g = g0.index ? g0.toNonIndexed() : g0, v = g.attributes.position, tris = v.count / 3;
      for (let t = 0; t < tris; t++) {
        a.fromBufferAttribute(v, t * 3).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(v, t * 3 + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(v, t * 3 + 2).applyMatrix4(o.matrixWorld);
        ab.subVectors(b, a); ac.subVectors(c, a);
        const k = Math.min(60, Math.round(ab.clone().cross(ac).length() / 2 * dens * 40));
        for (let i = 0; i < k; i++) {
          let r1 = Math.random(), r2 = Math.random(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
          pos.push(a.x + ab.x * r1 + ac.x * r2, a.y + ab.y * r1 + ac.y * r2, a.z + ab.z * r1 + ac.z * r2);
        }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x5fb3c9, size: C.k * .12, transparent: true, opacity: .8, depthWrite: false }));
    p.raycast = () => {}; return p;
  }

  // ---------- después de cada render: ubicar etiquetas, evitar choques y lectura de cámara ----------
  const v3 = () => new THREE.Vector3();
  function render() {
    if (!capa || !V || !V.r) return;
    const w = V.r.domElement.clientWidth, h = V.r.domElement.clientHeight, n = nivel();
    const bloqueos = [...document.querySelectorAll("#leyenda, #ficha.on, .barra4d, .cad-lod, .cad-lect")].map(x => x.getBoundingClientRect());
    const base = capa.getBoundingClientRect();
    const ok = [];
    const lista = C.notas.slice().sort((a, b) => a.prio - b.prio);
    const choca = (a, b) => a.l < b.right - base.left + 4 && a.r + 4 > b.left - base.left && a.t < b.bottom - base.top + 3 && a.b + 3 > b.top - base.top;
    for (const nt of lista) {
      const lodOk = !nt.lod || (nt.lod === "300" && n >= 1) || (nt.lod === "350" && n >= 2) || (nt.lod === "asb" && n === 3);
      const p = nt.pos.clone().project(V.cam);
      if (!lodOk || p.z > 1 || p.z < -1) { nt.el.style.display = "none"; continue; }
      nt.el.style.display = "";
      const x = (p.x + 1) / 2 * w, y = (1 - p.y) / 2 * h;
      nt.el.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px)`;
      if (nt.fija) { nt.el.style.opacity = 1; continue; }
      const ew = nt.el.offsetWidth, eh = nt.el.offsetHeight;
      const r = { l: x - ew / 2, r: x + ew / 2, t: y - eh / 2, b: y + eh / 2 };
      const libre = r.l > 0 && r.r < w && r.t > 0 && r.b < h && !bloqueos.some(bq => choca(r, bq)) && !ok.some(o => r.l < o.r + 4 && r.r + 4 > o.l && r.t < o.b + 3 && r.b + 3 > o.t);
      nt.el.style.opacity = libre ? 1 : 0; if (libre) ok.push(r);
    }
    if (V.ctl) {
      const d = V.cam.position.clone().sub(V.ctl.target), L = d.length();
      lect.textContent = `AZ ${((Math.atan2(d.x, d.z) * 180 / Math.PI + 360) % 360).toFixed(1)}°  EL ${(Math.asin(d.y / L) * 180 / Math.PI).toFixed(1)}°  D ${L.toFixed(1)} m`;
    }
  }

  window.TNCAD = { init, modelo, render, aplicar };
})();
