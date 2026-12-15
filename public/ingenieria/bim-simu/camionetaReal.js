// Camioneta 4x4 de faena (modelo propio .glb) para el modo Camioneta.
// Ruedas que giran y doblan, vidrios con reflejo, banderín que flamea con el viento y la velocidad,
// focos, luces de freno y retroceso, intermitentes, baliza y puerta del conductor que se abre al subir.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const R_RUEDA = .445, EJE = 3.05; // radio de rueda y distancia entre ejes (m)

// atributos en Float32 simples (el .glb comprimido los trae cuantizados o entrelazados)
function plano(geo) {
  const g = new THREE.BufferGeometry(); if (geo.index) g.setIndex(Array.from(geo.index.array));
  const lee = ['getX', 'getY', 'getZ', 'getW'];
  for (const [n, a] of Object.entries(geo.attributes)) {
    const arr = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = a[lee[k]](i);
    g.setAttribute(n, new THREE.BufferAttribute(arr, a.itemSize));
  }
  return g;
}
// separa la malla de las 4 ruedas en 4 grupos con su eje al centro, para que cada una gire sola
function separarRuedas(grupo, raiz) {
  const mallas = []; grupo.traverse(o => { if (o.isMesh) mallas.push(o); });
  raiz.updateMatrixWorld(true);
  const inv = raiz.matrixWorld.clone().invert();
  // centro de cada rueda a partir del neumático
  const neu = mallas.find(m => /neumatico/i.test(m.material.name)) || mallas[0];
  const bb = new THREE.Box3().setFromObject(neu).applyMatrix4(inv), zm = (bb.min.z + bb.max.z) / 2;
  const cuad = [[1, 1], [-1, 1], [1, -1], [-1, -1]]; // (signo x, signo z): adelante = +z en el archivo
  const pts = cuad.map(() => []), v = new THREE.Vector3();
  const pos0 = neu.geometry.attributes.position, m0 = inv.clone().multiply(neu.matrixWorld);
  for (let i = 0; i < pos0.count; i++) { v.fromBufferAttribute(pos0, i).applyMatrix4(m0); pts[cuad.findIndex(([sx, sz]) => Math.sign(v.x || 1) === sx && Math.sign(v.z - zm || 1) === sz)].push(v.clone()); }
  const centros = pts.map(p => { const b = new THREE.Box3().setFromPoints(p); return b.getCenter(new THREE.Vector3()); });
  const ruedas = centros.map((c, k) => { const eje = new THREE.Group(); eje.position.copy(c); const giro = new THREE.Group(); eje.add(giro); raiz.add(eje); return { eje, giro, delantera: cuad[k][1] > 0 }; });
  for (const m of mallas) {
    const g0 = plano(m.geometry), g = g0.index ? g0.toNonIndexed() : g0;
    g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
    const p = g.attributes.position, n = p.count / 3, cual = new Int8Array(n);
    for (let t = 0; t < n; t++) { let x = 0, z = 0; for (let j = 0; j < 3; j++) { x += p.getX(t * 3 + j); z += p.getZ(t * 3 + j); } cual[t] = cuad.findIndex(([sx, sz]) => Math.sign(x || 1) === sx && Math.sign(z / 3 - zm || 1) === sz); }
    for (let k = 0; k < 4; k++) {
      const idx = []; for (let t = 0; t < n; t++) if (cual[t] === k) idx.push(t);
      if (!idx.length) continue;
      const sub = new THREE.BufferGeometry();
      for (const [nom, at] of Object.entries(g.attributes)) {
        const arr = new at.array.constructor(idx.length * 3 * at.itemSize);
        idx.forEach((t, i) => { for (let j = 0; j < 3 * at.itemSize; j++) arr[i * 3 * at.itemSize + j] = at.array[t * 3 * at.itemSize + j]; });
        sub.setAttribute(nom, new THREE.BufferAttribute(arr, at.itemSize, at.normalized));
      }
      sub.translate(-centros[k].x, -centros[k].y, -centros[k].z);
      const mm = new THREE.Mesh(sub, m.material); mm.castShadow = mm.receiveShadow = true; ruedas[k].giro.add(mm);
    }
  }
  grupo.removeFromParent();
  return ruedas;
}

export async function cargarCamioneta(url) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const gl = await new Promise((res, rej) => loader.load(url, res, undefined, rej));
  const raiz = gl.scene;
  const modelo = new THREE.Group(); modelo.rotation.y = Math.PI; modelo.add(raiz); // el archivo mira a +Z; el simulador avanza hacia -Z
  raiz.position.y = .05; // el neumático toca el suelo
  const cont = new THREE.Group(); cont.add(modelo);
  const por = n => raiz.getObjectByName(n);

  raiz.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const n = o.material.name || '';
    if (/Windshield|windscreen|Lightglass/i.test(n) && !/oka/i.test(n)) { // vidrios: reflejan el cielo y dejan ver el interior
      const luz = /Lightglass/i.test(n);
      o.material = new THREE.MeshPhysicalMaterial({ color: luz ? 0xffffff : 0x1d2a33, metalness: 0, roughness: .03, transparent: true, opacity: luz ? .25 : .42, envMapIntensity: 2.2, clearcoat: 1, clearcoatRoughness: .02, depthWrite: false, side: THREE.DoubleSide });
      o.castShadow = false;
    } else if (/mirror/i.test(n)) { o.material = o.material.clone(); o.material.metalness = 1; o.material.roughness = .02; o.material.envMapIntensity = 2; }
    else if (/Body_Mat/i.test(n)) { o.material = o.material.clone(); o.material.roughness = .32; o.material.metalness = .35; o.material.envMapIntensity = 1.3; }
  });

  // ruedas
  const rg = por('Wheels'); const ruedas = rg ? separarRuedas(rg, raiz) : [];

  // luces: cada malla emisiva con su propio material para encenderla sola
  const emis = {};
  for (const [k, n] of [['focos', 'EMIS_Mainlight002'], ['freno', 'EMIS_Brakelight002'], ['retro', 'EMIS_Reverselight002'], ['izq', 'EMIS_Leftindicatorlight002'], ['der', 'EMIS_Rightindicatorlight002'], ['neblina', 'EMIS_Foglight']]) {
    const o = por(n); if (!o) continue; const ms = []; o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.emissiveIntensity = 0; m.castShadow = false; ms.push(m); } }); emis[k] = ms;
  }
  const color = { focos: 0xfff3d6, neblina: 0xfff3d6, freno: 0xff1a10, retro: 0xffffff, izq: 0xff9a10, der: 0xff9a10 };
  const prender = (k, i) => (emis[k] || []).forEach(m => { m.material.emissive.setHex(color[k]); m.material.emissiveIntensity = i; });
  const focosL = [-1, 1].map(s => { const l = new THREE.SpotLight(0xfff4dd, 0, 70, .45, .5, 1.2); l.position.set(s * .66, 1.0, -2.7); l.target.position.set(s * .8, 0, -24); cont.add(l, l.target); return l; });
  const frenoL = new THREE.PointLight(0xff2010, 0, 7, 2); frenoL.position.set(0, 1.1, 2.75); cont.add(frenoL);
  const retroL = new THREE.PointLight(0xffffff, 0, 9, 2); retroL.position.set(0, .9, 2.8); cont.add(retroL);
  // baliza en la jaula (la del modelo) + luz giratoria
  const balizaM = []; const bz = por('antivuelco001'); if (bz) bz.traverse(m => { if (m.isMesh && /Material\.01[12]/.test(m.material.name)) { m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xff8a00); m.material.emissiveIntensity = 0; balizaM.push(m); } });
  const balizaL = new THREE.SpotLight(0xffa21a, 0, 30, .5, .4, 1.4); balizaL.position.set(-.37, 2.0, .98); const bt = new THREE.Object3D(); balizaL.target = bt; cont.add(balizaL, bt);

  // banderín: se deforma como tela desde la pértiga
  const bandera = []; const bd = por('antivuelco002');
  if (bd) bd.traverse(m => { if (m.isMesh && /banderapertiga/i.test(m.material.name)) {
    m.geometry = plano(m.geometry); const p = m.geometry.attributes.position; p.setUsage(THREE.DynamicDrawUsage);
    const b0 = new THREE.Box3().setFromBufferAttribute(p); const base = Float32Array.from(p.array);
    // eje más largo de la tela en el espacio de la malla = dirección en que cuelga desde el asta
    const s = b0.getSize(new THREE.Vector3()), ejes = [s.x, s.y, s.z], larg = ejes.indexOf(Math.max(...ejes)), esp = ejes.indexOf(Math.min(...ejes));
    // el asta queda del lado de la tela más cercano a la pértiga
    const pert = []; bd.traverse(q => { if (q.isMesh && /perti2/.test(q.material.name)) pert.push(q); });
    let asta = b0.min.getComponent(larg); if (pert[0]) { const pb = new THREE.Box3().setFromBufferAttribute(plano(pert[0].geometry).attributes.position); const c = pb.getCenter(new THREE.Vector3()).getComponent(larg); if (Math.abs(c - b0.max.getComponent(larg)) < Math.abs(c - b0.min.getComponent(larg))) asta = b0.max.getComponent(larg); }
    m.material = m.material.clone(); m.material.side = THREE.DoubleSide; m.frustumCulled = false;
    bandera.push({ m, p, base, larg, esp, asta, L: s.getComponent(larg) || 1 });
  } });

  // puerta del conductor (bisagra adelante)
  const puerta = por('EXT_DoorFL_Locator002'); let abrir = 0, abrirObj = 0;

  // tablero en primera persona: se ocultan las partes que tapan la vista desde el asiento
  const tapan = []; for (const n of ['antivuelco002', 'REJA', 'Plane']) { const o = por(n); if (o) tapan.push(o); }

  // volante: gira en torno a su columna (eje Z del localizador, inclinado hacia el conductor)
  const volante = por('INT_Steeringwheel001') || por('INT_Steeringwheel.001'); const volQ0 = volante ? volante.quaternion.clone() : null, volP0 = volante ? volante.position.clone() : null;
  const ejeVol = new THREE.Vector3(0, 0, 1), pivVol = new THREE.Vector3(0, -.005, 0), qv = new THREE.Quaternion();

  // espejos: reflejan lo que hay alrededor con una cámara cúbica que sigue a la camioneta (se actualiza solo cuando se ve de cerca)
  const espejoM = []; raiz.traverse(o => { if (o.isMesh && /mirror/i.test(o.material.name)) { o.material.color.setHex(0xffffff); espejoM.push(o.material); } });
  let cubo = null, cuboT = 0;
  function espejos(renderer, scene, camara, dt) {
    if (!espejoM.length) return;
    const d = camara.position.distanceTo(cont.getWorldPosition(_w)); if (d > 45) return;
    cuboT -= dt; if (cuboT > 0) return; cuboT = d < 8 ? .05 : .2;
    if (!cubo) { const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); rt.texture.colorSpace = THREE.SRGBColorSpace; cubo = new THREE.CubeCamera(.4, 900, rt); scene.add(cubo); espejoM.forEach(m => { m.envMap = rt.texture; m.envMapIntensity = 1; m.metalness = 1; m.roughness = 0; m.needsUpdate = true; }); }
    cubo.position.copy(_w).add(_u.set(0, 1.35, 0)); const vis = cont.visible; cont.visible = false; cubo.update(renderer, scene); cont.visible = vis;
  }
  const _w = new THREE.Vector3(), _u = new THREE.Vector3();

  let giro = 0, velAnt = 0, yawAnt = null, dir = 0, frenoT = 0, dentro = false;
  cont.userData = {
    asiento: new THREE.Vector3(-.4, 1.42, -.05),
    animar(dt, vel, focos, balizaOn, t, yaw, frenando) {
      dt = Math.min(dt, .1);
      // dirección: ángulo de las ruedas delanteras según la curva que describe el vehículo
      let w = 0; if (yaw != null) { if (yawAnt == null) yawAnt = yaw; let d = yaw - yawAnt; d = Math.atan2(Math.sin(d), Math.cos(d)); yawAnt = yaw; w = d / Math.max(dt, 1e-3); }
      const dObj = Math.abs(vel) > .3 ? THREE.MathUtils.clamp(Math.atan(EJE * w / vel), -.55, .55) : dir;
      dir += (dObj - dir) * Math.min(1, dt * 6);
      giro += vel * dt / R_RUEDA;
      for (const r of ruedas) { r.giro.rotation.x = giro; if (r.delantera) r.eje.rotation.y = dir; }
      if (volante) { const ang = dir * 4.2; qv.setFromAxisAngle(ejeVol, ang); volante.quaternion.copy(qv).multiply(volQ0); volante.position.copy(volP0).sub(pivVol).applyQuaternion(qv).add(pivVol); }
      // freno: al apretar Espacio o al bajar la velocidad más de lo que la deja rodar sola
      const decel = (Math.abs(velAnt) - Math.abs(vel)) / Math.max(dt, 1e-3); velAnt = vel;
      frenoT = (frenando || decel > 5.5 || (Math.abs(vel) < .2 && balizaOn)) ? .35 : Math.max(0, frenoT - dt);
      const frena = frenoT > 0;
      prender('focos', focos ? 4 : 0); prender('neblina', focos ? 2.5 : 0); focosL.forEach(l => l.intensity = focos ? 200 : 0);
      prender('freno', frena ? 5 : focos ? 1.2 : 0); frenoL.intensity = frena ? 3 : 0;
      prender('retro', vel < -.1 ? 4 : 0); retroL.intensity = vel < -.1 ? 4 : 0;
      const parpadeo = Math.sin(t * 9.4) > 0;
      prender('izq', dir > .12 && parpadeo ? 4 : 0); prender('der', dir < -.12 && parpadeo ? 4 : 0);
      // baliza giratoria
      const bOn = !!balizaOn; balizaM.forEach(m => m.material.emissiveIntensity = bOn ? 1.6 + Math.sin(t * 14) * .8 : 0);
      balizaL.intensity = bOn && !dentro ? 60 : 0; // desde el asiento no ilumina la cabina (el techo la taparía) bt.position.set(balizaL.position.x + Math.cos(t * 7) * 5, 1.2, balizaL.position.z + Math.sin(t * 7) * 5);
      // banderín: flamea más con la velocidad
      const fuerza = .25 + Math.min(1, Math.abs(vel) / 12) * .75, frec = 6 + Math.abs(vel) * .6;
      for (const b of bandera) {
        const a = b.p.array;
        for (let i = 0; i < b.p.count; i++) {
          const d = Math.abs(base(b, i, b.larg) - b.asta) / b.L; // 0 en el asta, 1 en la punta
          a[i * 3 + b.esp] = base(b, i, b.esp) + Math.sin(t * frec - d * 7) * d * .09 * fuerza * b.L * 4;
        }
        b.p.needsUpdate = true; b.m.geometry.computeVertexNormals();
      }
      // puerta
      abrir += (abrirObj - abrir) * Math.min(1, dt * 5); if (puerta) puerta.rotation.y = -abrir * 1.05;
    },
    abrirPuerta(on) { abrirObj = on ? 1 : 0; },
    primera(on) { dentro = on; tapan.forEach(o => o.visible = !on); },
    espejos, ruedas,
    luces: focosL
  };
  function base(b, i, eje) { return b.base[i * 3 + eje]; }
  cont.userData.animar(0, 0, false, false, 0);
  return cont;
}
