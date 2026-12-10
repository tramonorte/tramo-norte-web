// Modelos propios para la tercera persona de BIM-SIMU: trabajador, camioneta de faena y dron.
// Todo en metros, mirando hacia -Z (igual que la cámara con yaw 0).
import * as THREE from 'three';

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .6, metalness: .1, ...o });
const sombra = g => { g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return g; };

// ---------- trabajador con overol, casco y cintas reflectantes ----------
export function trabajador() {
  const g = new THREE.Group();
  const overol = mat(0x2f4a5e, { roughness: .85 }), cinta = mat(0xdfe3e6, { roughness: .3, emissive: 0x222222 }), piel = mat(0xc69476, { roughness: .8 });
  const naranjo = mat(0xf08a24, { roughness: .7 });
  const cadera = new THREE.Group(); cadera.position.y = .92; g.add(cadera);
  const piernas = [];
  for (const s of [-1, 1]) {
    const p = new THREE.Group(); p.position.x = s * .11; cadera.add(p);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(.08, .7, 4, 10), overol); m.position.y = -.44; p.add(m);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(.085, .085, .04, 12), cinta); c.position.y = -.62; p.add(c);
    const bota = new THREE.Mesh(new THREE.BoxGeometry(.13, .12, .28), mat(0x2a2522, { roughness: .9 })); bota.position.set(0, -.86, -.05); p.add(bota);
    piernas.push(p);
  }
  const torso = new THREE.Group(); torso.position.y = .92; g.add(torso);
  const pecho = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .4, 4, 12), overol); pecho.position.y = .32; pecho.scale.z = .72; torso.add(pecho);
  const chaleco = new THREE.Mesh(new THREE.CylinderGeometry(.215, .2, .36, 14, 1, true), naranjo); chaleco.position.y = .38; chaleco.scale.z = .74; torso.add(chaleco);
  for (const y of [.3, .44]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.218, .218, .035, 14, 1, true), cinta); c.position.y = y; c.scale.z = .75; torso.add(c); }
  const brazos = [];
  for (const s of [-1, 1]) {
    const b = new THREE.Group(); b.position.set(s * .27, .58, 0); torso.add(b);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(.065, .5, 4, 8), overol); m.position.y = -.28; b.add(m);
    const guante = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), mat(0xe8c14a)); guante.position.y = -.6; b.add(guante);
    brazos.push(b);
  }
  const cab = new THREE.Mesh(new THREE.SphereGeometry(.11, 16, 12), piel); cab.position.y = .82; torso.add(cab);
  const casco = new THREE.Mesh(new THREE.SphereGeometry(.135, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf6f6f3, { roughness: .35 })); casco.position.y = .85; torso.add(casco);
  const ala = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .015, 18), casco.material); ala.position.set(0, .855, -.02); torso.add(ala);
  sombra(g);
  let fase = 0;
  g.userData.animar = (dt, vel, agachado) => {
    fase += dt * Math.min(vel, 6) * 2.4;
    const a = vel > .1 ? Math.sin(fase) * Math.min(.7, vel * .16) : 0;
    piernas[0].rotation.x = a; piernas[1].rotation.x = -a; brazos[0].rotation.x = -a * .8; brazos[1].rotation.x = a * .8;
    const k = agachado ? .62 : 1; cadera.position.y = .92 * k; torso.position.y = .92 * k + (agachado ? -.02 : 0);
    torso.rotation.x = agachado ? -.35 : 0;
    piernas.forEach(p => p.scale.y = agachado ? .7 : 1);
  };
  return g;
}

// ---------- camioneta de faena 4x4 (blanca, con jaula, baliza y pértiga) ----------
export function camioneta() {
  const g = new THREE.Group();
  const blanco = mat(0xf2f3f1, { roughness: .35, metalness: .3 }), negro = mat(0x1d1f22, { roughness: .7 }), vidrio = mat(0x2a3640, { roughness: .08, metalness: .6, transparent: true, opacity: .72 });
  const cromo = mat(0xb8bec4, { roughness: .25, metalness: .8 }), naranjo = mat(0xf08a24, { roughness: .5 });
  const caja = (w, h, l, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); b.position.set(x, y, z); g.add(b); return b; };
  // chasis y carrocería (largo 5,3 m, ancho 1,86 m)
  const capot = caja(1.84, .5, 1.5, blanco, 0, 1.02, -1.85); capot.userData.frente = true;
  caja(1.86, .55, 5.2, blanco, 0, .72, 0);
  caja(1.78, .72, 2.1, blanco, 0, 1.6, -.25); // cabina
  caja(1.72, .56, .05, vidrio, 0, 1.62, -1.31).rotation.x = -.45; // parabrisas
  for (const s of [-1, 1]) caja(.04, .5, 1.9, vidrio, s * .9, 1.65, -.25);
  caja(1.72, .5, .05, vidrio, 0, 1.65, .81);
  // pick-up
  caja(1.86, .45, .06, blanco, 0, 1.18, 2.57); for (const s of [-1, 1]) caja(.06, .45, 1.75, blanco, s * .9, 1.18, 1.72);
  caja(1.74, .04, 1.75, negro, 0, .98, 1.72);
  // jaula antivuelco y pértiga con banderín
  for (const s of [-1, 1]) { caja(.06, .9, .06, negro, s * .8, 1.85, .95); caja(.06, .06, 1.6, negro, s * .8, 2.28, 1.72); caja(.06, .9, .06, negro, s * .8, 1.85, 2.5); }
  caja(1.66, .06, .06, negro, 0, 2.28, .95); caja(1.66, .06, .06, negro, 0, 2.28, 2.5);
  const pertiga = new THREE.Mesh(new THREE.CylinderGeometry(.015, .02, 4.2, 6), mat(0x2b2b2b)); pertiga.position.set(.75, 3.3, 2.5); g.add(pertiga);
  const banderin = new THREE.Mesh(new THREE.PlaneGeometry(.55, .38), mat(0xf26b1d, { side: THREE.DoubleSide, roughness: .8 })); banderin.position.set(.75, 5.15, 2.78); banderin.rotation.y = Math.PI / 2; g.add(banderin);
  // franja reflectante y parachoques
  for (const s of [-1, 1]) caja(.02, .08, 4.8, naranjo, s * .935, .82, 0);
  caja(1.9, .22, .2, cromo, 0, .62, -2.66); caja(1.9, .22, .2, negro, 0, .62, 2.66);
  // focos, pilotos y baliza
  const focoM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x000000 });
  for (const s of [-1, 1]) { const f = caja(.32, .14, .05, focoM, s * .66, 1.05, -2.61); f.userData.frente = true; caja(.16, .3, .05, mat(0xb3171d, { emissive: 0x3a0000 }), s * .82, 1.15, 2.61); }
  const balizaM = new THREE.MeshStandardMaterial({ color: 0xffa21a, emissive: 0x000000, transparent: true, opacity: .9 });
  const baliza = new THREE.Mesh(new THREE.CylinderGeometry(.09, .1, .16, 12), balizaM); baliza.position.set(0, 2.05, -.4); g.add(baliza);
  // ruedas
  const ruedas = [];
  const llanta = new THREE.CylinderGeometry(.39, .39, .3, 22).rotateZ(Math.PI / 2), aro = new THREE.CylinderGeometry(.22, .22, .32, 12).rotateZ(Math.PI / 2);
  for (const [x, z] of [[-.86, -1.6], [.86, -1.6], [-.86, 1.65], [.86, 1.65]]) {
    const r = new THREE.Group(); r.position.set(x, .39, z); g.add(r);
    r.add(new THREE.Mesh(llanta, negro)); r.add(new THREE.Mesh(aro, cromo)); ruedas.push(r);
  }
  // tablero (visible solo en primera persona)
  const tablero = new THREE.Group(); tablero.visible = false; g.add(tablero);
  const tb = new THREE.Mesh(new THREE.BoxGeometry(1.7, .1, .4), mat(0x5a5e64, { roughness: .9 })); tb.position.set(0, 1.3, -1.15); tablero.add(tb);
  const volante = new THREE.Mesh(new THREE.TorusGeometry(.19, .025, 8, 24), mat(0x16171a)); volante.position.set(-.42, 1.4, -.9); volante.rotation.x = -.6; volante.scale.setScalar(.9); tablero.add(volante);
  for (const s of [-1, 1]) { const pa = new THREE.Mesh(new THREE.BoxGeometry(.05, .55, .1), mat(0x2b2d31)); pa.position.set(s * .88, 1.7, -1.2); pa.rotation.x = -.45; tablero.add(pa); }
  const techo = new THREE.Mesh(new THREE.BoxGeometry(1.7, .05, 1.2), mat(0xd9d4c8, { roughness: .9 })); techo.position.set(0, 1.97, -.5); tablero.add(techo);
  // luces reales (se encienden con L o de noche)
  const luces = [];
  for (const s of [-1, 1]) {
    const l = new THREE.SpotLight(0xfff4dd, 0, 60, .45, .5, 1.2); l.position.set(s * .66, 1.05, -2.7); l.target.position.set(s * .8, 0, -22); g.add(l, l.target); luces.push(l);
  }
  const balizaL = new THREE.PointLight(0xffa21a, 0, 14, 1.6); balizaL.position.copy(baliza.position).y += .15; g.add(balizaL);
  sombra(g); tablero.traverse(o => { o.castShadow = false; });
  [baliza, ...g.children.filter(o => o.material === vidrio)].forEach(o => o.castShadow = false);
  const carroceria = g.children.filter(o => o !== tablero && !o.isLight && !(o.isObject3D && o.type === 'Object3D'));
  let giro = 0, tb0 = 0;
  g.userData = {
    animar(dt, vel, focos, balizaOn, t) {
      giro += vel * dt / .39; ruedas.forEach(r => r.rotation.x = -giro);
      focoM.emissive.setHex(focos ? 0xfff1c8 : 0); luces.forEach(l => l.intensity = focos ? 180 : 0);
      const on = balizaOn && (Math.sin(t * 9) > 0);
      balizaM.emissive.setHex(on ? 0xff8a00 : 0); balizaL.intensity = on ? 12 : 0;
      banderin.rotation.z = Math.sin(t * 4 + tb0) * .12 * Math.min(1, Math.abs(vel) / 4 + .2);
    },
    primera(on) { carroceria.forEach(o => o.visible = !on || o.userData.frente); tablero.visible = on; },
    luces
  };
  return g;
}

// ---------- dron de inspección ----------
export function dron() {
  const g = new THREE.Group();
  const cuerpoM = mat(0xe9ecef, { roughness: .35 }), oscuro = mat(0x24272b, { roughness: .6 });
  const c = new THREE.Mesh(new THREE.BoxGeometry(.34, .12, .42), cuerpoM); g.add(c);
  const tapa = new THREE.Mesh(new THREE.SphereGeometry(.17, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), cuerpoM); tapa.scale.set(1, .5, 1.2); tapa.position.y = .06; g.add(tapa);
  const cam = new THREE.Mesh(new THREE.SphereGeometry(.06, 12, 10), oscuro); cam.position.set(0, -.09, -.17); g.add(cam);
  const helices = [];
  for (const [x, z] of [[-.32, -.32], [.32, -.32], [-.32, .32], [.32, .32]]) {
    const brazo = new THREE.Mesh(new THREE.BoxGeometry(.04, .03, .5), oscuro); brazo.position.set(x / 2, 0, z / 2); brazo.rotation.y = Math.atan2(x, z); g.add(brazo);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .06, 10), oscuro); motor.position.set(x, .03, z); g.add(motor);
    const h = new THREE.Mesh(new THREE.BoxGeometry(.36, .005, .035), mat(0x3a3d42, { transparent: true, opacity: .75 })); h.position.set(x, .07, z); g.add(h); helices.push(h);
    for (const s of [-1, 1]) { const pata = new THREE.Mesh(new THREE.CylinderGeometry(.01, .01, .16, 5), oscuro); pata.position.set(x * .6, -.12, z * .6 + s * .01); g.add(pata); }
  }
  const led = new THREE.Mesh(new THREE.SphereGeometry(.02, 8, 6), new THREE.MeshBasicMaterial({ color: 0x3ddc84 })); led.position.set(.12, .02, .21); g.add(led);
  g.scale.setScalar(1.4); sombra(g);
  g.userData.animar = (dt, t) => { helices.forEach((h, i) => h.rotation.y += dt * (i % 2 ? 60 : -60)); g.position.y += Math.sin(t * 2.2) * .002; led.visible = Math.sin(t * 5) > -.2; };
  return g;
}

// ---------- torre de iluminación (se enciende de noche) ----------
export function torreLuz() {
  const g = new THREE.Group(), amarillo = mat(0xe8c21a, { roughness: .5 }), gris = mat(0x50555c);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, .9, 3.2), amarillo); base.position.y = .75; g.add(base);
  for (const z of [-1.1, 1.1]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, .2, 14).rotateZ(Math.PI / 2), mat(0x1d1f22)); r.position.set(0, .3, z); g.add(r); }
  const mastil = new THREE.Mesh(new THREE.CylinderGeometry(.07, .1, 9, 8), gris); mastil.position.y = 5.6; g.add(mastil);
  const barra = new THREE.Mesh(new THREE.BoxGeometry(1.6, .08, .08), gris); barra.position.y = 10; g.add(barra);
  const focoM = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, emissive: 0 });
  for (const x of [-.6, -.2, .2, .6]) { const f = new THREE.Mesh(new THREE.BoxGeometry(.32, .3, .12), focoM); f.position.set(x, 10.25, -.08); f.rotation.x = .35; g.add(f); }
  const luz = new THREE.SpotLight(0xfff0d6, 0, 70, .8, .6, 1.1); luz.position.set(0, 10.2, -.2); luz.target.position.set(0, 0, -16); g.add(luz, luz.target);
  sombra(g);
  g.userData.encender = on => { focoM.emissive.setHex(on ? 0xfff6e0 : 0); luz.intensity = on ? 900 : 0; };
  return g;
}
