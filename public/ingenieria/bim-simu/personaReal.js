// Trabajador minero de Tramo Norte (modelo con rig Mixamo y varias animaciones) para el modo A pie.
// Clips del archivo: Walking, Running, Walk_Backward, CrouchLookAroundBow y Texting_Walk.
// - Camina o corre según la velocidad (se mezclan), y retrocede con S con su propia animación.
// - Al moverse de lado gira el cuerpo hacia donde va.
// - Detenido: de pie con piernas rectas; si se queda quieto un rato mira el celular (solo torso y brazos).
// - Agachado y quieto: animación de agacharse mirando alrededor. Agachado y caminando: dobla las piernas sobre la caminata.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const X = new THREE.Vector3(1, 0, 0);
const ALTO = 1.78; // estatura en metros
const AGACHE = .85, PIERNA = .86; // ángulo del muslo agachado y largo de muslo + pierna (m)
const PASO_ANDAR = 1.35, PASO_CORRER = 4.2, PASO_ATRAS = 1.1; // m/s que representa cada clip a velocidad normal
const PIERNAS = /(Hips|UpLeg|Leg|Foot|ToeBase)\./;

export async function cargarPersona(url) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const g = await new Promise((res, rej) => loader.load(url, res, undefined, rej));
  const raiz = g.scene;
  raiz.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  raiz.scale.setScalar(ALTO / 1.9); // el archivo mide 1,90 m
  const modelo = new THREE.Group(); modelo.rotation.y = Math.PI; // el modelo mira a +Z; el jugador avanza hacia -Z
  modelo.add(raiz);
  const cont = new THREE.Group(); cont.add(modelo);

  // sin desplazamiento horizontal de la cadera (la posición la pone el simulador): x y z fijos al primer cuadro
  const clip = n => {
    const c = g.animations.find(a => a.name === n) || g.animations.find(a => a.name.toLowerCase().includes(n.toLowerCase()));
    if (!c) return null;
    for (const t of c.tracks) if (/Hips\.position$/.test(t.name)) { const v = t.values; for (let i = 3; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; } }
    return c;
  };
  const mixer = new THREE.AnimationMixer(raiz);
  const accion = (c, fija) => { if (!c) return null; const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); if (fija != null) { a.timeScale = 0; a.time = fija; } return a; };
  const cAndar = clip('Walking'), cCorrer = clip('Running'), cAtras = clip('Walk_Backward'), cAgacha = clip('CrouchLookAroundBow'), cTexto = clip('Texting_Walk');
  const andar = accion(cAndar), correr = accion(cCorrer), atras = accion(cAtras), agacha = accion(cAgacha);
  // torso del clip del celular, sin piernas
  const texto = cTexto && (() => { const c = cTexto.clone(); c.tracks = c.tracks.filter(t => !PIERNAS.test(t.name)); return accion(c); })();
  // de pie: piernas y cadera en la pose de reposo del modelo; brazos y torso con el promedio de los dos
  // instantes de la caminata en que los brazos pasan junto al cuerpo
  const parte = cAndar.clone(); parte.tracks = parte.tracks.filter(t => !PIERNAS.test(t.name));
  // busca en la caminata el instante con las manos más abajo (brazos junto al cuerpo) y su opuesto medio ciclo después
  const manos = ['LeftHand', 'RightHand'].map(n => raiz.getObjectByName('mixamorig' + n)).filter(Boolean);
  const prueba = mixer.clipAction(parte); prueba.play(); prueba.timeScale = 0; prueba.setEffectiveWeight(1);
  let mejor = 0, bajo = Infinity; const _v = new THREE.Vector3();
  for (let t = 0; t < cAndar.duration; t += cAndar.duration / 40) {
    prueba.time = t; mixer.update(0); raiz.updateMatrixWorld(true);
    const y = Math.max(...manos.map(m => m.getWorldPosition(_v).y)); if (y < bajo) { bajo = y; mejor = t; }
  }
  prueba.stop(); mixer.uncacheAction(parte);
  const quietos = [mejor, (mejor + cAndar.duration / 2) % cAndar.duration].map((t, i) => accion(i ? parte.clone() : parte, t));

  const hueso = n => raiz.getObjectByName('mixamorig' + n);
  const reposo = []; raiz.traverse(o => { if (o.isBone) reposo.push([o, o.quaternion.clone(), o.position.clone()]); });
  const piernas = [['LeftUpLeg', -1], ['LeftLeg', 2], ['LeftFoot', -1], ['RightUpLeg', -1], ['RightLeg', 2], ['RightFoot', -1]]
    .map(([n, k]) => [hueso(n), k]).filter(([b]) => b);
  const qp = new THREE.Quaternion(), qm = new THREE.Quaternion(), qg = new THREE.Quaternion();
  // gira un hueso alrededor de un eje del modelo, sobre la pose que dejó la animación
  function girar(b, ang) {
    b.parent.updateWorldMatrix(true, false);
    b.parent.getWorldQuaternion(qp); raiz.getWorldQuaternion(qm);
    qp.premultiply(qm.invert()); // padre relativo a la raíz del modelo
    qg.setFromAxisAngle(X, ang);
    b.quaternion.premultiply(qp.clone().invert().multiply(qg).multiply(qp));
  }

  const W = { andar: 0, correr: 0, atras: 0, agacha: 0, texto: 0, quieto: 1 };
  let ag = 0, quietoT = 0, giro = 0;
  const acercar = (k, obj, dt, r = 7) => { W[k] += (obj - W[k]) * Math.min(1, dt * r); };
  // f, s: intención de avance y de lado (-1..1) para elegir clip y girar el cuerpo
  cont.userData.animar = (dt, vel, agachado, f = 1, s = 0) => {
    const mueve = vel > .15, haciaAtras = mueve && f < -.2;
    quietoT = mueve || agachado ? 0 : quietoT + dt;
    const ir = mueve && !haciaAtras, corre = ir && vel > 3.4 && !agachado;
    const agQuieto = agachado && !mueve && agacha;
    acercar('andar', ir && !corre ? 1 : 0, dt); acercar('correr', corre ? 1 : 0, dt);
    acercar('atras', haciaAtras ? 1 : 0, dt); acercar('agacha', agQuieto ? 1 : 0, dt, 5);
    acercar('texto', quietoT > 5 && texto ? 1 : 0, dt, 2.5);
    W.quieto = Math.max(0, 1 - W.andar - W.correr - W.atras - W.agacha);
    andar.setEffectiveWeight(W.andar); correr?.setEffectiveWeight(W.correr); atras?.setEffectiveWeight(W.atras); agacha?.setEffectiveWeight(W.agacha);
    const t = W.texto * W.quieto; texto?.setEffectiveWeight(t); quietos.forEach(a => a.setEffectiveWeight((W.quieto - t) / 2));
    andar.timeScale = Math.min(2.4, Math.max(.6, vel / PASO_ANDAR));
    if (correr) correr.timeScale = Math.min(1.6, Math.max(.7, vel / PASO_CORRER));
    if (atras) atras.timeScale = Math.min(2, Math.max(.6, vel / PASO_ATRAS));
    if (!agQuieto && agacha && W.agacha < .01) agacha.time = 0; // vuelve a empezar al agacharse otra vez
    // parte de la pose de reposo: lo que los clips no escriben (piernas quieto) no queda con la pose anterior
    for (const [b, q, p] of reposo) { b.quaternion.copy(q); b.position.copy(p); }
    mixer.update(dt);
    // agachado caminando: dobla caderas, rodillas y tobillos sobre la caminata
    ag += ((agachado && !agQuieto ? 1 : 0) - ag) * Math.min(1, dt * 8);
    if (ag > .01) for (const [b, k] of piernas) girar(b, ag * k * AGACHE);
    raiz.position.y = -ag * PIERNA * (1 - Math.cos(AGACHE)); // la cadera baja lo que se doblan las piernas
    // de lado: el cuerpo gira hacia donde va (retrocediendo, mira hacia adelante y se inclina al lado)
    let obj = 0;
    if (mueve && (Math.abs(s) > .05 || f < 0)) obj = haciaAtras ? Math.atan2(s, -f) : -Math.atan2(s, Math.max(f, 0) || .0001);
    obj = Math.max(-1.7, Math.min(1.7, obj));
    giro += (obj - giro) * Math.min(1, dt * 9); modelo.rotation.y = Math.PI + giro;
  };
  cont.userData.animar(0, 0, false);
  return cont;
}
