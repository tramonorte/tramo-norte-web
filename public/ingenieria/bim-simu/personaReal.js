// Trabajador realista (modelo propio con rig, convertido desde Blender) para el modo A pie.
// El archivo no trae animaciones: la caminata, los brazos y el agacharse se hacen por código
// girando los huesos DEF del rig en ejes del mundo (medidos en la pose de reposo).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);

export async function cargarPersona(url) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const g = await new Promise((res, rej) => loader.load(url, res, undefined, rej));
  const raiz = g.scene; raiz.rotation.y = Math.PI; // el modelo mira a +Z; el jugador avanza hacia -Z
  raiz.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material) o.material.side = THREE.FrontSide; } });
  const cont = new THREE.Group(); cont.add(raiz); cont.updateMatrixWorld(true);

  // reposo de cada hueso que se anima
  const huesos = {};
  const tomar = n => {
    const b = raiz.getObjectByName(n); if (!b) return null;
    const pw = new THREE.Quaternion(); (b.parent || raiz).getWorldQuaternion(pw);
    const rq = new THREE.Quaternion(); raiz.getWorldQuaternion(rq); pw.premultiply(rq.invert()); // relativo a la raíz del modelo
    return huesos[n] = { b, q0: b.quaternion.clone(), pw, pwi: pw.clone().invert() };
  };
  ['DEF-thighL', 'DEF-thighR', 'DEF-shinL', 'DEF-shinR', 'DEF-footL', 'DEF-footR', 'DEF-upper_armL', 'DEF-upper_armR', 'DEF-forearmL', 'DEF-forearmR',
    'DEF-shoulderL', 'DEF-shoulderR'].forEach(tomar);
  const tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion();
  // gira un hueso alrededor de varios ejes (en el espacio del modelo en reposo)
  function poner(n, ...giros) {
    const h = huesos[n]; if (!h) return;
    tq.identity(); for (const [eje, ang] of giros) { tq2.setFromAxisAngle(eje, ang); tq.premultiply(tq2); }
    h.b.quaternion.copy(h.pwi).multiply(tq).multiply(h.pw).multiply(h.q0);
  }

  let fase = 0, ag = 0;
  cont.userData.animar = (dt, vel, agachado) => {
    fase += dt * Math.min(vel, 7) * 1.9;
    ag += ((agachado ? 1 : 0) - ag) * Math.min(1, dt * 8);
    const k = vel > .1 ? Math.min(1, vel / 3) : 0, s = Math.sin(fase), c = Math.cos(fase);
    const paso = .38 * k, rodilla = .75 * k;
    // piernas: adelante = giro negativo en X (el modelo mira a +Z)
    poner('DEF-thighL', [X, -s * paso - ag * 1.25]); poner('DEF-thighR', [X, s * paso - ag * 1.25]);
    poner('DEF-shinL', [X, Math.max(0, c) * rodilla + .05 + ag * 2.2]); poner('DEF-shinR', [X, Math.max(0, -c) * rodilla + .05 + ag * 2.2]);
    poner('DEF-footL', [X, -ag * .95]); poner('DEF-footR', [X, -ag * .95]);
    // brazos: bajar desde la pose T y balancear al revés que las piernas
    const br = .32 * k;
    poner('DEF-upper_armL', [Z, -1.82], [Y, -1.1], [X, s * br - .08 - ag * .7]); poner('DEF-upper_armR', [Z, 1.82], [Y, 1.1], [X, -s * br - .08 - ag * .7]);
    const codo = -.62 + .16 * k + ag * .5; poner('DEF-forearmL', [Y, -codo]); poner('DEF-forearmR', [Y, codo]); // bisagra del codo (vertical en la pose T)
    poner('DEF-shoulderL', [Z, -.22]); poner('DEF-shoulderR', [Z, .22]); // hombros relajados
    raiz.position.y = -ag * .5 - Math.abs(c) * .025 * k; // bajar el cuerpo al agacharse y leve rebote al caminar
  };
  cont.userData.animar(0, 0, false);
  return cont;
}
