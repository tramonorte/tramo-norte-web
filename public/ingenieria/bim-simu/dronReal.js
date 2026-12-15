// Dron de inspección realista (modelo propio .glb) para el modo Dron.
// El modelo trae los motores sin hélices: las hélices, las luces y el vuelo se agregan aquí.
// Vuelo: se inclina hacia donde avanza (cabecea al acelerar o frenar, alabea al ir de lado y en
// los giros), las hélices aceleran al subir o al ir rápido y flota con un leve vaivén al quedarse quieto.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const ESC = .5; // el archivo mide 1,9 m de punta a punta: queda en ~0,95 m
// centro de cada motor en el archivo (x, alto de la tapa, z) y sentido de giro
const MOTORES = [[-.84, .082, .627, 1], [.841, .082, .627, -1], [-.652, .081, -.633, -1], [.643, .081, -.636, 1]];
const R_HELICE = .5;

function brillo(color) { // mancha luminosa para que las luces se vean de lejos y de noche
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  return s;
}

function helice(sentido) {
  const g = new THREE.Group();
  const aspa = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: .45, metalness: .1, transparent: true });
  // pala con forma: ancha cerca del eje, punta redondeada y leve torsión
  const forma = new THREE.Shape(); forma.moveTo(0, -.025); forma.quadraticCurveTo(.18, -.05, R_HELICE - .03, -.022);
  forma.quadraticCurveTo(R_HELICE + .005, 0, R_HELICE - .03, .02); forma.quadraticCurveTo(.2, .03, 0, .025); forma.closePath();
  const geo = new THREE.ShapeGeometry(forma, 8); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, -z * .35 * sentido * (1 - x / R_HELICE)); }
  geo.computeVertexNormals();
  for (const a of [0, Math.PI]) { const m = new THREE.Mesh(geo, aspa); m.rotation.y = a; m.castShadow = true; g.add(m); }
  aspa.side = THREE.DoubleSide;
  const cubo = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, .04, 16), new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: .5 })); g.add(cubo);
  // disco de movimiento: a alta velocidad las palas se ven como un disco translúcido
  const disco = new THREE.Mesh(new THREE.RingGeometry(.05, R_HELICE, 48), new THREE.MeshBasicMaterial({ color: 0x3b3e44, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  disco.rotation.x = -Math.PI / 2; g.add(disco);
  return { g, aspa, disco, sentido, ang: Math.random() * 6 };
}

export async function cargarDron(url) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const gl = await new Promise((res, rej) => loader.load(url, res, undefined, rej));
  const modelo = new THREE.Group(); modelo.rotation.y = Math.PI; modelo.scale.setScalar(ESC); // el archivo mira a +Z; el simulador avanza hacia -Z
  gl.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  modelo.add(gl.scene);
  const helices = MOTORES.map(([x, y, z, s]) => { const h = helice(s); h.g.position.set(x, y + .02, z); modelo.add(h.g); return h; });

  // luces de navegación: roja a la izquierda y verde a la derecha (adelante), blanca destellante atrás
  const luces = [];
  const poner = (x, y, z, color, tam) => { const s = brillo(color); s.position.set(x, y, z); s.scale.setScalar(tam); modelo.add(s); luces.push(s); return s; };
  const roja = poner(-.84, -.06, .627, 'rgba(255,40,30,.9)', .28), verde = poner(.841, -.06, .627, 'rgba(40,255,90,.9)', .28);
  const estroboL = poner(-.652, -.06, -.633, 'rgba(255,255,255,.9)', .5), estroboR = poner(.643, -.06, -.633, 'rgba(255,255,255,.9)', .5);
  const estado = poner(0, .2, -.75, 'rgba(255,190,40,.9)', .16); // luz de estado en la cola
  const destello = new THREE.PointLight(0xffffff, 0, 14, 2); destello.position.set(0, -.1, -.65); modelo.add(destello);

  const incl = new THREE.Group(); incl.add(modelo); // cabeceo y alabeo
  const cont = new THREE.Group(); cont.add(incl);

  const prev = new THREE.Vector3(), vel = new THREE.Vector3(), vAnt = new THREE.Vector3(), acc = new THREE.Vector3();
  let primero = true, yawAnt = 0, pitch = 0, roll = 0, rpm = 1, giro = 0;
  cont.userData.animar = (dt, t, pos, yaw) => {
    dt = Math.min(dt, .1);
    if (pos) {
      if (primero) { prev.copy(pos); yawAnt = yaw; primero = false; }
      const v = pos.clone().sub(prev).divideScalar(Math.max(dt, 1e-3)); prev.copy(pos);
      if (v.length() > 80) v.set(0, 0, 0); // saltos de cámara (ir a la pala, vista general)
      vel.lerp(v, Math.min(1, dt * 6)); acc.lerp(vel.clone().sub(vAnt).divideScalar(Math.max(dt, 1e-3)), Math.min(1, dt * 4)); vAnt.copy(vel);
      let dy = yaw - yawAnt; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yawAnt = yaw; giro += (dy / Math.max(dt, 1e-3) - giro) * Math.min(1, dt * 5);
    }
    const fx = -Math.sin(yaw || 0), fz = -Math.cos(yaw || 0), rx = Math.cos(yaw || 0), rz = -Math.sin(yaw || 0);
    const vf = vel.x * fx + vel.z * fz, vs = vel.x * rx + vel.z * rz, af = acc.x * fx + acc.z * fz, as = acc.x * rx + acc.z * rz;
    const lim = .38;
    const pObj = THREE.MathUtils.clamp(-(vf * .018 + af * .035), -lim, lim);
    const rObj = THREE.MathUtils.clamp(-(vs * .018 + as * .035) - giro * Math.min(1, Math.abs(vf) / 8) * .12, -lim, lim);
    pitch += (pObj - pitch) * Math.min(1, dt * 5); roll += (rObj - roll) * Math.min(1, dt * 5);
    // vaivén de vuelo estacionario
    const quieto = Math.max(0, 1 - vel.length() / 3);
    incl.rotation.set(pitch + Math.sin(t * 1.7) * .012 * quieto, 0, roll + Math.sin(t * 1.3 + 1) * .015 * quieto, 'YXZ');
    incl.position.y = Math.sin(t * 2.1) * .04 * quieto;
    // hélices: más vueltas al subir, al ir rápido o al inclinarse
    const rObjH = 1 + Math.hypot(vel.x, vel.z) / 14 + Math.max(0, vel.y) / 4 + Math.abs(pitch) + Math.abs(roll);
    rpm += (rObjH - rpm) * Math.min(1, dt * 3);
    const op = THREE.MathUtils.clamp(.18 + rpm * .07, 0, .42);
    for (const h of helices) {
      h.ang += dt * rpm * 47 * h.sentido; h.g.rotation.y = h.ang; // ~450 rpm visibles; el disco da la sensación de velocidad real
      h.disco.material.opacity = op; h.aspa.opacity = .35;
    }
    // luces: navegación fija, estrobo doble destello cada 1,2 s, estado parpadeando
    const c = t % 1.2, flash = c < .06 || (c > .16 && c < .22);
    estroboL.visible = estroboR.visible = flash; destello.intensity = flash ? 6 : 0;
    estado.visible = Math.sin(t * 6) > 0; roja.visible = verde.visible = true;
  };
  cont.userData.animar(0, 0);
  return cont;
}
