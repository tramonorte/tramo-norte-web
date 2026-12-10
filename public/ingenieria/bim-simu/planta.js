// Planta de procesos de BIM-SIMU, en la meseta al norte del rajo: chancador primario, correas con torres
// de transferencia, canchas de acopio con apiladores, galpones, espesadores, estanques, silos, sala
// eléctrica y piscinas. Modelos propios, en metros. Cada equipo se fusiona por material para que el
// navegador lo dibuje con pocas llamadas, y guarda cajas de colisión por pieza a la altura de una persona.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = {
  azul: 0x2f6aa8, azulOsc: 0x24466e, acero: 0x3d5f86, gris: 0xb9bcc0, techo: 0x9aa3ab, hormigon: 0xc4bdb0, amarillo: 0xf0c020,
  negro: 0x202225, blanco: 0xeef0ee, agua: 0x1d3c52, espesador: 0x5d7d74, mineral: 0x9b8c7a, tierra: 0xb3a48a, camino: 0x8a7f70
};
const M = {}; // materiales base; cada equipo los clona para poder resaltarlo solo
const mb = (k, o = {}) => M[k] || (M[k] = new THREE.MeshStandardMaterial({ color: C[k], roughness: .7, metalness: .15, ...o }));

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const caja = (w, h, l) => new THREE.BoxGeometry(w, h, l);

export function buildPlanta() {
  const grupo = new THREE.Group(), equipos = [], huellas = [], suelos = [];
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(1, 1, 1), bb = new THREE.Box3();

  function equipo(nombre, color = '#6b7c8f') {
    const cubos = new Map(), col = [];
    const eq = {
      nombre, meshes: [], col,
      // geo en coordenadas locales; pos/rot/esc la ubican en la planta
      add(geo, mat, pos = v(0, 0, 0), rot = null, esc = null, choque = true) {
        tmpQ.identity(); if (rot) tmpQ.setFromEuler(rot instanceof THREE.Euler ? rot : new THREE.Euler(...rot, 'YXZ'));
        tmpM.compose(pos, tmpQ, esc || tmpS); const g = geo.clone().applyMatrix4(tmpM);
        if (!cubos.has(mat)) cubos.set(mat, []); cubos.get(mat).push(g);
        if (choque) { g.computeBoundingBox(); bb.copy(g.boundingBox); if (bb.min.y < 2.4 && bb.max.y > .3) { const s = bb.getSize(v()); if (Math.max(s.x, s.z) > .25) col.push(bb.min.x, bb.min.z, bb.max.x, bb.max.z); } }
        return g;
      },
      fin(huella) {
        for (const [mat, geos] of cubos) {
          const g = mergeGeometries(geos.map(x => x.index ? x.toNonIndexed() : x), false); geos.forEach(x => x.dispose());
          const m = new THREE.Mesh(g, mat.clone()); m.castShadow = m.receiveShadow = !mat.transparent;
          m.userData = { grupo: 'planta', label: nombre, eq, base: m.material.color.clone() }; grupo.add(m); eq.meshes.push(m);
        }
        eq.caja = new THREE.Box3(); eq.meshes.forEach(m => { m.geometry.computeBoundingBox(); eq.caja.union(m.geometry.boundingBox); });
        if (huella !== false) huellas.push({ caja: eq.caja, color });
        equipos.push(eq); return eq;
      }
    };
    return eq;
  }

  // ---------- plataforma, caminos internos ----------
  {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(560, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: C.tierra, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
    pad.position.set(0, .03, -180); pad.receiveShadow = true; pad.userData.suelo = 'Plataforma de la planta'; grupo.add(pad); suelos.push(pad);
    const mc = new THREE.MeshStandardMaterial({ color: C.camino, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3 });
    for (const [x, z, w, l] of [[0, -20, 520, 12], [0, -215, 520, 10], [40, -180, 10, 320], [-210, -180, 10, 300], [150, -130, 10, 200], [0, 20, 12, 40]]) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), mc); c.position.set(x, .05, z); c.receiveShadow = true; c.userData.suelo = 'Camino interior'; grupo.add(c); suelos.push(c);
    }
  }

  // ---------- piezas de construcción ----------
  // marco reticulado entre dos puntos (para correas): cordones, diagonales y piso
  function correa(nombre, a, b, opts = {}) {
    const eq = equipo(nombre, '#c9a40f'), d = b.clone().sub(a), L = d.length(), yaw = Math.atan2(-d.x, -d.z), pitch = Math.asin(d.y / L);
    const rot = new THREE.Euler(pitch, yaw, 0, 'YXZ'), q = new THREE.Quaternion().setFromEuler(rot);
    const at = (s, ox, oy) => a.clone().addScaledVector(d, s / L).add(v(ox, oy, 0).applyQuaternion(q));
    const ancho = 3.2, alto = 2.4;
    eq.add(caja(ancho, .25, L), mb('gris'), at(L / 2, 0, 0), rot, null, false);                         // piso
    eq.add(caja(1.2, .12, L), mb('negro'), at(L / 2, 0, .2), rot, null, false);                       // correa
    for (const s of [-1, 1]) {
      eq.add(caja(.2, .2, L), mb('acero'), at(L / 2, s * ancho / 2, 0), rot, null, false);               // cordón inferior
      eq.add(caja(.2, .2, L), mb('acero'), at(L / 2, s * ancho / 2, alto), rot, null, false);            // cordón superior
      eq.add(caja(.06, .06, L), mb('amarillo'), at(L / 2, s * (ancho / 2 - .2), 1.1), rot, null, false); // baranda
      const n = Math.max(2, Math.round(L / 4));
      for (let i = 0; i <= n; i++) {
        const s0 = i * L / n; eq.add(caja(.14, alto, .14), mb('acero'), at(s0, s * ancho / 2, alto / 2), rot, null, false);
        if (i < n) { const dl = Math.hypot(L / n, alto); eq.add(caja(.1, dl, .1), mb('acero'), at(s0 + L / n / 2, s * ancho / 2, alto / 2), new THREE.Euler(pitch + (i % 2 ? 1 : -1) * Math.atan2(L / n, alto), yaw, 0, 'YXZ'), null, false); }
      }
    }
    if (opts.techo !== false) eq.add(caja(ancho + .6, .08, L), mb('techo', { metalness: .5, roughness: .4 }), at(L / 2, 0, alto + .15), rot, null, false);
    // caballetes cada 18 m
    const paso = 18;
    for (let s = paso / 2; s < L; s += paso) {
      const p = at(s, 0, 0), h = p.y; if (h < 1.5) continue;
      for (const sx of [-1, 1]) eq.add(caja(.45, h, .45), mb('azulOsc'), v(p.x + Math.cos(yaw) * sx * 1.8, h / 2, p.z - Math.sin(yaw) * sx * 1.8), [0, yaw, 0]);
      eq.add(caja(4, .35, .35), mb('azulOsc'), v(p.x, h - .2, p.z), [0, yaw, 0], null, false);
      if (h > 6) eq.add(caja(4, .25, .25), mb('azulOsc'), v(p.x, h / 2, p.z), [0, yaw, 0], null, false);
      eq.add(caja(2, .5, 2), mb('hormigon'), v(p.x, .25, p.z), [0, yaw, 0]);
    }
    return eq.fin();
  }
  function torre(nombre, x, z, h, w = 9) {
    const eq = equipo(nombre, '#2f6aa8');
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) eq.add(caja(.5, h - 8, .5), mb('azulOsc'), v(x + sx * w / 2, (h - 8) / 2, z + sz * w / 2));
    for (let y = 4; y < h - 8; y += 6) for (const [dx, dz, ww, ll] of [[0, -w / 2, w, .3], [0, w / 2, w, .3], [-w / 2, 0, .3, w], [w / 2, 0, .3, w]]) eq.add(caja(ww, .3, ll), mb('azulOsc'), v(x + dx, y, z + dz), null, null, false);
    eq.add(caja(w + .6, 8, w + .6), mb('azul'), v(x, h - 4, z), null, null, false);
    eq.add(caja(w + 1.2, .4, w + 1.2), mb('techo'), v(x, h + .2, z), null, null, false);
    for (let y = 2; y < h - 8; y += 3.2) eq.add(caja(1.1, .15, 3), mb('amarillo'), v(x + w / 2 + .8, y, z - 1 + ((y / 3.2) % 2) * 2), [(y / 3.2) % 2 ? .5 : -.5, 0, 0], null, false); // escalera
    eq.add(caja(w + 3, .6, w + 3), mb('hormigon'), v(x, .3, z));
    return eq.fin();
  }
  function galpon(nombre, x, z, w, l, h, rotY = 0) {
    const eq = equipo(nombre, '#2f6aa8'), r = [0, rotY, 0], P = (dx, y, dz) => v(x + dx * Math.cos(rotY) + dz * Math.sin(rotY), y, z - dx * Math.sin(rotY) + dz * Math.cos(rotY));
    eq.add(caja(w, h, l), mb('azul'), P(0, h / 2, 0), r);
    eq.add(caja(w + .1, 1.4, l + .1), mb('gris'), P(0, .7, 0), r, null, false);                       // zócalo
    for (let i = -l / 2 + 6; i < l / 2; i += 6) for (const s of [-1, 1]) eq.add(caja(.3, h, .3), mb('azulOsc'), P(s * (w / 2 + .15), h / 2, i), r, null, false);
    const pend = .26, med = w / 2 / Math.cos(pend);
    for (const s of [-1, 1]) eq.add(caja(med + .8, .35, l + 1.2), mb('techo', { metalness: .55, roughness: .38 }), P(s * w / 4, h + Math.tan(pend) * w / 4, 0), [0, rotY, s * -pend]);
    for (const s of [-1, 1]) { const tri = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, Math.tan(pend) * w / 2)]); eq.add(new THREE.ShapeGeometry(tri), mb('azul', { side: THREE.DoubleSide }), P(0, h, s * l / 2), r, null, false); }
    eq.add(caja(Math.min(10, w * .35), Math.min(9, h * .6), .3), mb('negro'), P(0, Math.min(9, h * .6) / 2, l / 2 + .1), r, null, false); // portón
    for (let i = -w / 2 + 4; i < w / 2 - 3; i += 5) eq.add(caja(2.8, 1.2, .2), mb('blanco', { emissive: 0x111111 }), P(i, h - 2.2, -l / 2 - .05), r, null, false);
    return eq.fin();
  }
  function acopio(nombre, x, z, w, l, h) {
    const eq = equipo(nombre, '#9b8c7a'), g = new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    eq.add(g, mb('mineral', { roughness: 1, metalness: 0 }), v(x, 0, z), null, v(w / 2, h, l / 2));
    return eq.fin();
  }
  function apilador(nombre, x, z, giro) {
    const eq = equipo(nombre, '#f0c020');
    eq.add(caja(9, 3.2, 12), mb('amarillo'), v(x, 2.4, z));                                            // carro sobre rieles
    for (const s of [-1, 1]) for (const t of [-1, 1]) eq.add(caja(1.2, 1.4, 1.6), mb('negro'), v(x + s * 3.6, .7, z + t * 4.5));
    eq.add(new THREE.CylinderGeometry(2.4, 2.8, 4, 16), mb('amarillo'), v(x, 5.6, z), null, null, false); // tornamesa
    eq.add(caja(3.6, 4, 4.4), mb('blanco'), v(x + 2.6, 9, z + 2), null, null, false);                   // cabina
    const L = 38, ang = .16, dir = v(Math.sin(giro), 0, Math.cos(giro));
    const centro = v(x, 9.5, z).addScaledVector(dir, L / 2).setY(9.5 + Math.sin(ang) * L / 2);
    const rot = new THREE.Euler(-ang, giro + Math.PI, 0, 'YXZ');
    eq.add(caja(2.6, 2.6, L), mb('amarillo'), centro, rot, null, false);                                // pluma
    eq.add(caja(1.2, .2, L), mb('negro'), centro.clone().add(v(0, 1.4, 0)), rot, null, false);
    const atras = v(x, 9, z).addScaledVector(dir, -14);
    eq.add(caja(2, 2, 16), mb('amarillo'), v(x, 9.5, z).addScaledVector(dir, -7), [0, giro, 0], null, false);
    eq.add(caja(5, 5, 4), mb('hormigon'), atras, [0, giro, 0], null, false);                            // contrapeso
    eq.add(new THREE.CylinderGeometry(.35, .5, 14, 8), mb('amarillo'), v(x, 16, z), null, null, false);   // mástil
    for (const s of [-1, 1]) {
      const pa = v(x, 23, z), pb = s > 0 ? centro.clone().addScaledVector(dir, L / 2 - 2).setY(9.5 + Math.sin(ang) * (L - 2) + 1) : atras.clone().setY(11);
      const d = pb.clone().sub(pa), ll = d.length(); eq.add(caja(.12, .12, ll), mb('negro'), pa.clone().addScaledVector(d, .5), new THREE.Euler(Math.asin(d.y / ll), Math.atan2(-d.x, -d.z), 0, 'YXZ'), null, false);
    }
    // rueda de capachos en la punta
    const punta = v(x, 9.5, z).addScaledVector(dir, L).setY(9.5 + Math.sin(ang) * L);
    eq.add(new THREE.TorusGeometry(4.2, .35, 8, 32), mb('amarillo'), punta, [0, giro + Math.PI / 2, 0], null, false);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; eq.add(caja(1.6, 1.4, 1.2), mb('acero'), punta.clone().addScaledVector(dir, Math.cos(a) * 4.6).add(v(0, Math.sin(a) * 4.6, 0)), new THREE.Euler(-a, giro, 0, 'YXZ'), null, false); }
    return eq.fin();
  }
  function rieles(x, z0, z1) {
    const eq = equipo('Rieles del apilador', '#555'), L = Math.abs(z1 - z0);
    for (const s of [-1, 1]) { eq.add(caja(.3, .4, L), mb('acero'), v(x + s * 3.6, .2, (z0 + z1) / 2), null, null, false); }
    for (let z = Math.min(z0, z1); z < Math.max(z0, z1); z += 1.5) eq.add(caja(8.4, .2, .5), mb('hormigon'), v(x, .1, z), null, null, false);
    return eq.fin(false);
  }
  function espesador(nombre, x, z, r) {
    const eq = equipo(nombre, '#5d7d74');
    eq.add(new THREE.CylinderGeometry(r, r, 4.5, 48, 1, true), mb('hormigon', { side: THREE.DoubleSide }), v(x, 2.25, z));
    eq.add(new THREE.CircleGeometry(r - .2, 48).rotateX(-Math.PI / 2), mb('espesador', { roughness: .15, metalness: .2 }), v(x, 3.9, z), null, null, false);
    eq.add(new THREE.CylinderGeometry(1.4, 1.4, 7, 16), mb('gris'), v(x, 3.5, z), null, null, false);
    eq.add(caja(2.2, 1.4, r), mb('acero'), v(x, 5.6, z + r / 2), null, null, false);                  // puente
    eq.add(caja(2.4, .1, r), mb('amarillo'), v(x, 6.5, z + r / 2), null, null, false);
    eq.add(caja(4, 2.2, 4), mb('azul'), v(x, 8.2, z), null, null, false);                              // accionamiento
    return eq.fin();
  }
  function estanque(nombre, x, z, r, h, color = 'blanco') {
    const eq = equipo(nombre, '#8fa3b5');
    eq.add(new THREE.CylinderGeometry(r, r, h, 32), mb(color, { metalness: .4, roughness: .35 }), v(x, h / 2, z));
    eq.add(new THREE.ConeGeometry(r + .2, 1.6, 32), mb('gris', { metalness: .4 }), v(x, h + .8, z), null, null, false);
    for (let y = 2.5; y < h; y += 2.8) eq.add(new THREE.TorusGeometry(r + .05, .05, 4, 32).rotateX(Math.PI / 2), mb('gris'), v(x, y, z), null, null, false);
    eq.add(new THREE.CylinderGeometry(r + 1, r + 1, .5, 32), mb('hormigon'), v(x, .25, z));
    return eq.fin();
  }
  function silo(nombre, x, z) {
    const eq = equipo(nombre, '#b9bcc0');
    eq.add(new THREE.CylinderGeometry(3, 3, 12, 24), mb('gris', { metalness: .6, roughness: .3 }), v(x, 15, z), null, null, false);
    eq.add(new THREE.ConeGeometry(3, 4, 24).rotateX(Math.PI), mb('gris', { metalness: .6, roughness: .3 }), v(x, 7, z), null, null, false);
    eq.add(new THREE.ConeGeometry(3.1, 1.4, 24), mb('gris'), v(x, 21.7, z), null, null, false);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) eq.add(caja(.35, 9, .35), mb('azulOsc'), v(x + sx * 2.2, 4.5, z + sz * 2.2));
    return eq.fin();
  }
  function piscina(nombre, x, z, w, l) {
    const eq = equipo(nombre, '#1d3c52');
    eq.add(caja(w, .3, l), mb('negro', { roughness: .4 }), v(x, -.1, z), null, null, false);
    eq.add(new THREE.PlaneGeometry(w - 3, l - 3).rotateX(-Math.PI / 2), mb('agua', { roughness: .05, metalness: .5 }), v(x, .25, z), null, null, false);
    for (const [dx, dz, ww, ll] of [[0, -l / 2, w + 3, 3], [0, l / 2, w + 3, 3], [-w / 2, 0, 3, l], [w / 2, 0, 3, l]]) eq.add(caja(ww, 1.6, ll), mb('tierra', { roughness: 1, metalness: 0 }), v(x + dx, .8, z + dz));
    for (let i = -w / 2; i <= w / 2; i += 3) for (const s of [-1, 1]) eq.add(caja(.08, 1.1, .08), mb('gris'), v(x + i, 2.15, z + s * (l / 2 + 1.2)), null, null, false); // cerco
    for (const s of [-1, 1]) eq.add(caja(w, .05, .05), mb('gris'), v(x, 2.6, z + s * (l / 2 + 1.2)), null, null, false);
    return eq.fin();
  }
  function salaElectrica(nombre, x, z, w = 18, l = 7) {
    const eq = equipo(nombre, '#eef0ee');
    eq.add(caja(w, 3.6, l), mb('blanco'), v(x, 3.6, z), null, null, false);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) eq.add(caja(.4, 1.8, .4), mb('acero'), v(x + sx * (w / 2 - .5), .9, z + sz * (l / 2 - .5)));
    for (let i = -w / 2 + 2; i < w / 2; i += 4) eq.add(caja(1.6, .9, 1.2), mb('gris'), v(x + i, 5.85, z), null, null, false);
    eq.add(caja(1.2, .15, 3), mb('amarillo'), v(x + w / 2 + .8, 1, z), [-.55, 0, 0], null, false);
    return eq.fin();
  }
  function canieria(nombre, pts, r = .35, h = 2.2) {
    const eq = equipo(nombre, '#7a8b99');
    for (let i = 1; i < pts.length; i++) {
      const a = v(pts[i - 1][0], h, pts[i - 1][1]), b = v(pts[i][0], h, pts[i][1]), d = b.clone().sub(a), L = d.length(), yaw = Math.atan2(-d.x, -d.z);
      for (const s of [-1, 1]) eq.add(new THREE.CylinderGeometry(r, r, L, 12).rotateX(Math.PI / 2), mb(s > 0 ? 'gris' : 'negro', { metalness: .5, roughness: .35 }), a.clone().addScaledVector(d, .5).add(v(Math.cos(yaw) * s * .5, 0, -Math.sin(yaw) * s * .5)), [0, yaw, 0], null, false);
      for (let t = 0; t < L; t += 8) { const p = a.clone().addScaledVector(d, t / L); eq.add(caja(.25, h, .25), mb('acero'), v(p.x, h / 2 - .2, p.z)); eq.add(caja(1.8, .2, .3), mb('acero'), v(p.x, h - .45, p.z), [0, yaw, 0], null, false); }
    }
    return eq.fin(false);
  }

  // ---------- distribución (x al este, z hacia el norte negativo; el rajo queda al sur, +z) ----------
  galpon('Chancador primario', -60, -55, 26, 30, 24);
  torre('Torre de transferencia TT-01', -135, -30, 22);
  correa('Correa CV-01 · chancador a acopio', v(-60, 17, -72), v(-130, 22, -32));
  rieles(-135, -40, -200);
  correa('Correa CV-02 · apilamiento', v(-131, 3.5, -40), v(-131, 3.5, -200), { techo: false });
  acopio('Acopio de mineral grueso Norte', -175, -120, 46, 150, 17);
  acopio('Acopio de mineral grueso Sur', -95, -120, 44, 140, 15);
  apilador('Apilador ST-01', -135, -85, -Math.PI / 2);
  apilador('Apilador recuperador SR-02', -135, -160, Math.PI / 2);
  torre('Torre de transferencia TT-02', -135, -228, 20);
  correa('Correa CV-03 · alimentación a molienda', v(-130, 15, -232), v(-10, 26, -258));
  torre('Torre de transferencia TT-03', -2, -262, 30);
  correa('Correa CV-04 · a molienda', v(4, 26, -262), v(62, 20, -262));
  galpon('Planta de molienda', 100, -262, 74, 44, 24);
  galpon('Planta de flotación', 100, -180, 64, 36, 15);
  galpon('Taller de mantención', 200, -70, 52, 32, 13, Math.PI / 2);
  galpon('Bodega de repuestos', 205, -140, 40, 24, 9, Math.PI / 2);
  espesador('Espesador de concentrado', 205, -235, 15);
  espesador('Espesador de relaves', 210, -300, 19);
  for (const [i, x] of [[1, 20], [2, 36], [3, 52]]) estanque(`Estanque de agua ${i}`, x, -330, 6.5, 12);
  estanque('Estanque de agua contra incendio', 75, -335, 8, 10, 'azul');
  for (const [i, x] of [[1, -30], [2, -20], [3, -10], [4, 0]]) silo(`Silo de cal ${i}`, x, -312);
  salaElectrica('Sala eléctrica SE-01', 40, -120);
  salaElectrica('Sala eléctrica SE-02', 140, -225, 14, 6);
  galpon('Oficinas y comedor', 60, -55, 30, 14, 5);
  piscina('Piscina de agua de proceso', -175, -300, 80, 56);
  piscina('Piscina de emergencia', -90, -305, 62, 48);
  canieria('Cañería de relaves', [[210, -320], [210, -345], [-55, -345], [-55, -330]]);
  canieria('Cañería de agua recuperada', [[-130, -275], [-130, -262], [-40, -262], [-40, -300], [20, -300], [20, -322]], .25, 1.8);

  const torres = [[-30, -150], [160, -110], [40, -300], [-140, -250], [120, -35]];
  return { grupo, equipos, huellas, suelos, torres };
}
