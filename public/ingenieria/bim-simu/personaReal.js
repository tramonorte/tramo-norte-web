// Trabajador minero (modelo con rig Mixamo y animación de caminar) para el modo A pie.
// La caminata viene en el archivo (clip "Walking", en el sitio): su velocidad sigue la del jugador.
// Detenido queda de pie con la pose neutra del propio clip. Agacharse se suma girando caderas,
// rodillas y tobillos sobre la animación, en ejes del modelo.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const X = new THREE.Vector3(1, 0, 0);
const ALTO = 1.78; // estatura en metros
const AGACHE = .85, PIERNA = .86; // ángulo del muslo agachado y largo de muslo + pierna (m)
const PASO_CLIP = 1.35; // metros que avanza el clip en un segundo a velocidad normal

export async function cargarPersona(url) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const g = await new Promise((res, rej) => loader.load(url, res, undefined, rej));
  const raiz = g.scene;
  raiz.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  raiz.scale.setScalar(ALTO / 1.9); // el archivo mide 1,90 m
  const modelo = new THREE.Group(); modelo.rotation.y = Math.PI; // el modelo mira a +Z; el jugador avanza hacia -Z
  modelo.add(raiz);
  const cont = new THREE.Group(); cont.add(modelo);

  const clip = g.animations[0];
  // sin desplazamiento horizontal de la cadera (la posición la pone el simulador)
  clip.tracks = clip.tracks.filter(t => !/UpLeg\.position$/.test(t.name));
  const mixer = new THREE.AnimationMixer(raiz);
  const andar = mixer.clipAction(clip); andar.play();
  // de pie: piernas y cadera en la pose de reposo del modelo (rectas y juntas); brazos y torso
  // con el promedio de los dos instantes en que los brazos pasan junto al cuerpo
  const parte = clip.clone(); parte.tracks = parte.tracks.filter(t => !/(Hips|UpLeg|Leg|Foot|ToeBase)\./.test(t.name));
  const quietos = [.02, .51].map((t, i) => { const a = mixer.clipAction(i ? parte.clone() : parte); a.play(); a.timeScale = 0; a.time = t; return a; });

  const hueso = n => raiz.getObjectByName('mixamorig' + n);
  const piernas = [['LeftUpLeg', -1], ['LeftLeg', 2], ['LeftFoot', -1], ['RightUpLeg', -1], ['RightLeg', 2], ['RightFoot', -1]]
    .map(([n, k]) => [hueso(n), k]).filter(([b]) => b).map(([b, k]) => [b, k, b.quaternion.clone()]);
  const qr = new THREE.Quaternion(), qp = new THREE.Quaternion(), qm = new THREE.Quaternion(), qg = new THREE.Quaternion();
  // gira un hueso alrededor de un eje del modelo, sobre la pose que dejó la animación
  function girar(b, ang) {
    b.parent.updateWorldMatrix(true, false);
    b.parent.getWorldQuaternion(qp); raiz.getWorldQuaternion(qm);
    qp.premultiply(qm.invert()); // padre relativo a la raíz del modelo
    qg.setFromAxisAngle(X, ang);
    b.quaternion.premultiply(qp.clone().invert().multiply(qg).multiply(qp));
  }

  let peso = 0, ag = 0;
  cont.userData.animar = (dt, vel, agachado) => {
    const anda = vel > .15 ? 1 : 0;
    peso += (anda - peso) * Math.min(1, dt * 7);
    ag += ((agachado ? 1 : 0) - ag) * Math.min(1, dt * 8);
    andar.setEffectiveWeight(peso); quietos.forEach(a => a.setEffectiveWeight((1 - peso) / 2));
    andar.timeScale = Math.min(2.6, Math.max(.6, vel / PASO_CLIP));
    for (const [b, , q0] of piernas) b.quaternion.copy(q0); // sin caminar el mezclador no las reescribe: partir del reposo
    mixer.update(dt);
    if (ag > .01) for (const [b, k] of piernas) girar(b, ag * k * AGACHE);
    raiz.position.y = -ag * PIERNA * (1 - Math.cos(AGACHE)); // la cadera baja lo que se doblan las piernas
  };
  cont.userData.animar(0, 0, false);
  return cont;
}
