// BIM-SIMU: recorrido libre en primera persona (a pie, camioneta, dron) por una faena minera
// con la pala P&H 4100XPC (../models/pala.gltf.json) y el pipe rack (../rack.js).
// Herramientas: identificar, medir, ocultar, aislar, rayos X, corte, hora del día, foto, compartir vista y guardar sesión.
// Cámara en primera o tercera persona (V), vista general con clic para viajar (T).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DISC } from '../rack.js';
import { trabajador, camioneta, dron, torreLuz } from './avatares.js';
import { texturizar, uvCaja } from './texturas.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cargarPersona } from './personaReal.js';
import { cargarDron } from './dronReal.js';
import { cargarCamioneta } from './camionetaReal.js';
import { crearPolvo } from './polvo.js';
import { crearDespiece } from './despiece.js';
import { crearPaisaje } from './paisaje.js';
import { crearEfectos } from './efectos.js';
import { crearRevision, DISC as DISC_REV } from './revision.js';
import { crearActivos } from './activos.js';
import { cargarModeloPropio, comprimir, descomprimir } from './propio.js';

const $ = id => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tactil = matchMedia('(pointer:coarse)').matches;
const chico = matchMedia('(max-width:760px)').matches;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = (x, d = 2) => x.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- distribución de la faena (metros) ----------
const PISO = 148;                 // radio útil del fondo del rajo
const MESETA = 84, PL = V(0, MESETA, -400); // pipe rack real (modelo Revit) en la meseta, al norte del rajo
const MODELO = { url: '../models/piperack02.glb', suelo: '../models/piperack02.suelo.json', rot: Math.PI / 2, margen: 48 };
const PALA_POS = V(-228, MESETA, -392), PALA_ROT = 1.9; // junto al extremo bajo del pipe rack, al mismo nivel de suelo
const INICIO = { pos: V(-262, MESETA, -352), yaw: -1.25, pitch: -.03 }; // en la explanada, mirando la pala y el pipe rack
const ALTURA = { pie: 1.7, auto: 2.3 };
const ASIENTO = V(-.42, 1.72, -.5); // ojo del conductor dentro de la camioneta
const NOMBRE_MODO = { pie: 'A pie', auto: 'Camioneta', dron: 'Dron' };

let toastT;
function aviso(t, ms = 3600) { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); if (ms) toastT = setTimeout(() => e.hidden = true, ms); }

export function iniciar({ usuario, guardar, obs, modelos, activos }) {
  const box = $('mundo');
  const gl = (() => { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); })();
  if (!gl) { aviso('Este navegador no tiene el 3D (WebGL) activo. Prueba con Chrome, Edge o Safari actualizados.', 0); return; }

  // ---------- escena ----------
  const renderer = new THREE.WebGLRenderer({ antialias: !tactil, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, tactil ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !tactil; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  box.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa08868); // bajo el horizonte de la foto 360° del paisaje (paisaje.js)
  scene.fog = new THREE.Fog(0xd6ccbb, 180, 900);
  let paisaje = null; // cielo, cordillera y vegetación (paisaje.js), se arma cuando existe el terreno
  const polvo = crearPolvo(scene); if (location.search.includes("depurar")) window.tnPolvo = polvo; // tierra que levantan el trabajador, la camioneta y el dron
  const camera = new THREE.PerspectiveCamera(chico ? 70 : 62, 1, .1, 3000);
  camera.rotation.order = 'YXZ';

  const cielo = new THREE.HemisphereLight(0xdfe8f2, 0x8a7a64, 1.1); scene.add(cielo);
  const sol = new THREE.DirectionalLight(0xfff1dc, 2.6); sol.castShadow = true;
  Object.assign(sol.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 300 });
  sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -.0005; sol.shadow.normalBias = .05;
  scene.add(sol, sol.target);
  const SOL_DIR = V(60, 110, 40);
  renderer.localClippingEnabled = true;

  const tex = new THREE.TextureLoader();
  // cielo abierto para la meseta (el fondo del rajo es una foto de bancos)
  const cieloTex = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 256; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#5f8fc4'); g.addColorStop(.42, '#a9c6e2'); g.addColorStop(.5, '#e4dccb'); g.addColorStop(1, '#c9b99c'); x.fillStyle = g; x.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const matTierra = (rx, ry, col = 0xe2d6c0) => {
    const m = new THREE.MeshStandardMaterial({ color: col, roughness: 1, metalness: 0, envMapIntensity: .25 });
    tex.load('../env/tierra-desierto.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; m.map = t; m.needsUpdate = true; });
    m.onBeforeCompile = sueloProcedural; m.customProgramCacheKey = () => 'suelo-proc';
    return m;
  };
  // suelo procedural: el grano se calcula según la posición en el mundo (sin cuadros que se repiten), mezclando dos escalas
  // del grano con ruido, manchas grandes de color y, a lo lejos, una versión suavizada para que desde el dron no se note la trama
  function sueloProcedural(sh) {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWp;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), u.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), u.x), u.y); }
      float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.3, 9.1); a *= .5; } return s; }`)
      .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
      #ifdef USE_MAP
      // grano sin repetición: cada zona usa otro desfase de la imagen y se funden con suavidad; se le quita la sombra grande de la foto
      vec3 grano(vec2 uv, vec2 w) {
        float l = vn(w * .045) * 8., f = fract(l), ia = floor(l), ib = ia + 1.;
        vec2 oa = sin(vec2(3., 7.) * ia), ob = sin(vec2(3., 7.) * ib), dx = dFdx(uv), dy = dFdy(uv);
        vec3 a = textureGrad(map, uv + oa, dx, dy).rgb / max(textureGrad(map, uv + oa, dx * 28., dy * 28.).rgb, vec3(.03));
        vec3 b = textureGrad(map, uv + ob, dx, dy).rgb / max(textureGrad(map, uv + ob, dx * 28., dy * 28.).rgb, vec3(.03));
        return mix(a, b, smoothstep(.2, .8, f - .1 * dot(a - b, vec3(1.))));
      }
      #endif`)
      .replace('#include <map_fragment>', `#ifdef USE_MAP
        vec2 q = vWp.xz; float d = length(vWp - cameraPosition);
        float n1 = fbm(q * .011), n2 = fbm(q * .045 + 7.), n3 = vn(q * .0022 + 3.);
        vec2 qr = mat2(.8, -.6, .6, .8) * q;
        vec3 media = texture2D(map, vec2(.5), 16.).rgb * vec3(1.1, 1., .86);
        vec3 rel = mix(grano(q / 6.7, q), grano(qr / 17.3, q + 53.), smoothstep(.3, .7, n2));
        rel = mix(rel, vec3(1.), smoothstep(60., 380., d));
        float k = .86 + .3 * n1;
        vec3 tinte = mix(vec3(1.07, .99, .9), vec3(.9, .89, .9), smoothstep(.3, .7, n3));
        diffuseColor.rgb *= media * rel * tinte * k;
      #endif`);
  }
  const suelos = []; // superficies que también se pueden medir
  const fondo = new THREE.Mesh(new THREE.CircleGeometry(PISO + 6, 96).rotateX(-Math.PI / 2), matTierra(46, 46));
  fondo.receiveShadow = true; fondo.userData.suelo = 'Fondo del rajo'; scene.add(fondo); suelos.push(fondo);
  // bancos del rajo: 7 bancos de 12 m de alto con bermas de 10 m
  const perfil = [new THREE.Vector2(PISO + 6, 0)]; { let r = PISO + 6, y = 0; for (let i = 0; i < 7; i++) { r += 6; y += 12; perfil.push(new THREE.Vector2(r, y)); r += 10; perfil.push(new THREE.Vector2(r, y)); } perfil.push(new THREE.Vector2(r + 2700, y)); } // la meseta llega hasta el horizonte
  const RT = perfil[perfil.length - 2].x + 2; // borde superior del rajo
  const geoBancos = new THREE.LatheGeometry(perfil, 180); { // textura proyectada en planta (sin rayas radiales en la meseta)
    const p = geoBancos.attributes.position, uv = geoBancos.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getY(i) * .5) / 14, (p.getZ(i) + p.getY(i) * .5) / 14); }
  const bancos = new THREE.Mesh(geoBancos, matTierra(1, 1, 0xd9cbb2));
  bancos.material.side = THREE.DoubleSide; bancos.receiveShadow = true; bancos.userData.suelo = 'Talud del rajo'; scene.add(bancos); suelos.push(bancos);
  // camino de acarreo con pretiles
  const camino = new THREE.Mesh(new THREE.PlaneGeometry(14, PISO * 2 + 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9a8d7a, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
  camino.position.set(4, .02, 0); camino.receiveShadow = true; camino.userData.suelo = 'Camino de acarreo'; scene.add(camino); suelos.push(camino);
  const matPretil = matTierra(1, 30, 0xc9b99f);
  for (const x of [-3.6, 11.6]) for (const [z0, z1] of [[-PISO, -30], [16, PISO]]) {
    const L = z1 - z0, g = new THREE.CylinderGeometry(.9, .9, L, 3, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
    const m = new THREE.Mesh(g, matPretil); m.scale.y = .8; m.position.set(x, .15, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; scene.add(m);
  }
  // acopios de material
  const acopios = [[-95, 70, 15, 8], [-110, 25, 11, 6], [95, 65, 13, 7], [-60, -100, 16, 9], [100, -85, 12, 6]];
  for (const [x, z, rr, h] of acopios) { const m = new THREE.Mesh(new THREE.ConeGeometry(rr, h, 28, 1), matTierra(4, 2, 0xb9a88f)); m.position.set(x, h / 2 - .05, z); m.castShadow = m.receiveShadow = true; m.userData.suelo = 'Acopio de material'; scene.add(m); suelos.push(m); }
  // personas como referencia de escala
  const persona = (x, z, ry, chaleco) => {
    const g = new THREE.Group(), mt = c => new THREE.MeshStandardMaterial({ color: c, roughness: .8 });
    const pierna = new THREE.CapsuleGeometry(.085, .72, 4, 8);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(pierna, mt(0x3b4652)); p.position.set(s * .11, .45, 0); g.add(p); }
    const tor = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .42, 4, 10), mt(chaleco)); tor.position.y = 1.18; tor.scale.z = .7; g.add(tor);
    for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.CapsuleGeometry(.06, .5, 4, 8), mt(chaleco)); b.position.set(s * .27, 1.12, 0); b.rotation.z = s * .08; g.add(b); }
    const cab = new THREE.Mesh(new THREE.SphereGeometry(.11, 14, 10), mt(0xc89b7b)); cab.position.y = 1.6; g.add(cab);
    const casco = new THREE.Mesh(new THREE.SphereGeometry(.135, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mt(0xf4f4f2)); casco.position.y = 1.63; g.add(casco);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; }); let y = Math.hypot(x, z) > 200 ? MESETA : 0; try { y = sueloEn(x, z); } catch (e) { } g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
  };

  // ---------- avatares y torres de iluminación ----------
  const FAENA = new Set(); // la faena de ejemplo: se oculta cuando el usuario recorre su propio modelo
  const yo = trabajador(), auto = camioneta(), dr = dron();
  scene.add(yo, auto, dr); if (location.search.includes("depurar")) window.tnAuto = auto;
  // el trabajador realista (modelo propio con rig) reemplaza al de figuras simples cuando termina de cargar
  Promise.resolve(window.TN_PERSONA || '../models/trabajador.glb').then(cargarPersona).then(p => {
    yo.children.forEach(c => { if (!c.userData.sombra) c.visible = false; }); yo.add(p); yo.userData.animar = p.userData.animar;
  }).catch(e => console.warn('Trabajador realista no disponible', e));
  // camioneta 4x4 realista (modelo propio): ruedas, vidrios, banderín, luces y puerta del conductor
  Promise.resolve(window.TN_CAMIONETA || '../models/camioneta4x4.glb').then(cargarCamioneta).then(c => {
    auto.children.forEach(o => { if (!o.userData.sombra) o.visible = false; }); auto.userData.luces?.forEach(l => l.intensity = 0);
    auto.add(c); auto.userData.real = c;
  }).catch(e => console.warn('Camioneta realista no disponible', e));
  // dron realista con hélices, luces y vuelo inclinado (reemplaza al simple cuando carga)
  Promise.resolve(window.TN_DRON || '../models/dron.glb').then(cargarDron).then(d => {
    dr.children.forEach(c => { if (!c.userData.sombra) c.visible = false; }); dr.scale.setScalar(1); dr.add(d); dr.userData.animar = d.userData.animar; dr.userData.real = true;
  }).catch(e => console.warn('Dron realista no disponible', e));
  const AUTO = { pos: V(-262, MESETA, -340), yaw: -1.25, vel: 0 }; // la camioneta queda estacionada donde la dejas
  const torres = [[-12, 20, 2.6], [60, 6, -2.2], [16, -60, 3.6], [-70, -40, .8]].map(([x, z, r]) => { const t = torreLuz(); t.position.set(x, 0, z); t.rotation.y = r; scene.add(t); return t; });
  let focos = false, focosAuto = true, baliza = true;
  // pipe rack real: se carga aparte (modelo Revit convertido); aquí solo su terreno y las torres de luz
  const planta = { equipos: [], huellas: [], col: [] };
  let pad = null; // terreno bajo el modelo: alturas del sitio real, con taludes hacia la meseta
  [[-200, -352], [-60, -352], [80, -352], [-120, -450], [40, -450], [190, -420]].forEach(([x, z], i) => { const t = torreLuz(); t.position.set(x, MESETA, z); t.rotation.y = i * 1.3 + 1; scene.add(t); torres.push(t); });

  // ---------- piezas (todo lo que se puede identificar, medir, ocultar y aislar) ----------
  const piezas = [];
  const conjuntos = {}; // pala / rack / planta y sus equipos: { caja, nombre, lejos }
  const equiposEti = [];
  // ---------- pipe rack real (modelo Revit → glTF comprimido) ----------
  const padLocal = (x, z) => { const dx = x - PL.x, dz = z - PL.z, c = Math.cos(MODELO.rot), s = Math.sin(MODELO.rot); return [dx * c - dz * s, dx * s + dz * c]; };
  function padH(x, z) { // altura del terreno del modelo sobre la meseta, o null fuera de él
    if (!pad) return null; const [lx, lz] = padLocal(x, z), g = pad.g;
    const ox = Math.max(g.x0 - lx, 0, lx - (g.x0 + (g.nx - 1) * g.cell)), oz = Math.max(g.z0 - lz, 0, lz - (g.z0 + (g.nz - 1) * g.cell)), fuera = Math.hypot(ox, oz);
    if (fuera >= MODELO.margen) return null;
    const fx = Math.min(g.nx - 1.001, Math.max(0, (lx - g.x0) / g.cell)), fz = Math.min(g.nz - 1.001, Math.max(0, (lz - g.z0) / g.cell)), ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, Y = (a, b) => g.y[b * g.nx + a];
    const h = (Y(ix, iz) * (1 - tx) + Y(ix + 1, iz) * tx) * (1 - tz) + (Y(ix, iz + 1) * (1 - tx) + Y(ix + 1, iz + 1) * tx) * tz + pad.off;
    const t = fuera / MODELO.margen; return h * (1 - t * t * (3 - 2 * t));
  }
  // marcos de soporte bajo tuberías y bandejas que en el modelo quedaban sin apoyo (calculados al convertir: suelo.json → apoyos)
  function agregarApoyos(raiz, lista) {
    let acero = null, horm = null;
    raiz.traverse(o => { if (!o.isMesh) return; const n = o.material.name || ''; if (!acero && /estructural/i.test(n)) acero = o.material; if (!horm && /hormig/i.test(n)) horm = o.material; });
    acero ||= new THREE.MeshStandardMaterial({ name: 'Acero estructural pintado', color: 0x1f2f4a, roughness: .55, metalness: .3 });
    horm ||= new THREE.MeshStandardMaterial({ name: 'Hormigón armado', color: 0xb9b4aa, roughness: .9 });
    const caja = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
    for (const a of lista) {
      const [cx, cz] = a.c, alto = a.top - a.suelo; if (alto < 1.2) continue;
      const ex = a.eje === 'x', L = a.ancho, ac = [], hc = [];
      ac.push(caja(ex ? L : .26, .26, ex ? .26 : L, cx, a.top - .13, cz)); // viga transversal
      const pies = L > 2.2 ? [-(L / 2 - .2), L / 2 - .2] : [0];
      for (const d of pies) {
        const px = cx + (ex ? d : 0), pz = cz + (ex ? 0 : d), y0 = a.suelo + .35, h = a.top - .26 - y0;
        ac.push(caja(.24, h, .24, px, y0 + h / 2, pz)); // columna
        ac.push(caja(.42, .04, .42, px, y0 + .02, pz)); // placa base
        hc.push(caja(.6, .75, .6, px, a.suelo - .05, pz)); // pedestal
        if (h > 4 && pies.length > 1 && d < 0) { // arriostramiento en cruz entre los dos pies
          const dx = ex ? L - .4 : 0, dz = ex ? 0 : L - .4, hh = Math.min(h - .6, 3.5), len = Math.hypot(dx + dz, hh), ang = Math.atan2(hh, dx + dz);
          for (const sg of [1, -1]) { const gb = new THREE.BoxGeometry(len, .1, .1); gb.rotateZ(sg * ang); if (!ex) gb.rotateY(-Math.PI / 2); gb.translate(cx, a.top - .3 - hh / 2, cz); ac.push(gb); }
        }
      }
      for (const [geos, mat, lab] of [[ac, acero, 'Marco de soporte'], [hc, horm, 'Pedestal de hormigón']]) {
        const m = new THREE.Mesh(mergeGeometries(geos), mat); m.name = lab + ' · apoyo agregado'; raiz.add(m);
      }
    }
  }
  let modeloListo = false, modeloWrap = null;
  async function cargarModelo() {
    try {
      const g = await (await fetch(MODELO.suelo)).json();
      pad = { g, off: 0 }; // alturas sobre la meseta: el extremo bajo queda a nivel y el terreno sube con la pendiente del modelo
      // malla del terreno (en coordenadas del modelo), con taludes hasta la meseta
      const cell = 4, m = 70, x0 = g.x0 - m, z0 = g.z0 - m, W = (g.nx - 1) * g.cell + 2 * m, L = (g.nz - 1) * g.cell + 2 * m, nx = Math.ceil(W / cell), nz = Math.ceil(L / cell);
      const geo = new THREE.PlaneGeometry(W, L, nx, nz).rotateX(-Math.PI / 2), pos = geo.attributes.position, c = Math.cos(MODELO.rot), s = Math.sin(MODELO.rot);
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i) + x0 + W / 2, lz = pos.getZ(i) + z0 + L / 2, wx = PL.x + lx * c + lz * s, wz = PL.z - lx * s + lz * c;
        pos.setXYZ(i, lx, (padH(wx, wz) ?? 0) + .04, lz);
      }
      geo.computeVertexNormals();
      const suelo = new THREE.Mesh(geo, matTierra(W / 12, L / 12, 0xd6c8ae)); suelo.material.polygonOffset = true; suelo.material.polygonOffsetFactor = -1;
      suelo.position.copy(PL); suelo.rotation.y = MODELO.rot; suelo.receiveShadow = true; suelo.userData.suelo = 'Terreno del pipe rack'; scene.add(suelo); FAENA.add(suelo); suelos.push(suelo);
      // modelo
      const prog = $('prog'); prog.hidden = false; prog.textContent = 'Cargando el pipe rack…';
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      const url = await (window.TN_GLB || MODELO.url);
      const gl = await new Promise((res, rej) => loader.load(url, res, e => { if (e.total) prog.textContent = `Cargando el pipe rack ${Math.round(e.loaded / e.total * 100)} %`; }, rej));
      const wrap = modeloWrap = new THREE.Group(); wrap.add(gl.scene); wrap.position.set(PL.x, MESETA + (g.base || 0), PL.z); wrap.rotation.y = MODELO.rot; scene.add(wrap); FAENA.add(wrap); wrap.updateMatrixWorld(true);
      const caja = new THREE.Box3(), b = new THREE.Box3();
      agregarApoyos(gl.scene, g.apoyos || []);
      gl.scene.traverse(o => {
        if (!o.isMesh) return;
        // cada pieza con su propio material (para resaltarla sola), compartido por tipo hasta que se toca
        const lab = (o.name || o.parent?.name || '').split(' · ')[0] || 'Pieza';
        o.material.side = THREE.DoubleSide; o.castShadow = o.receiveShadow = true;
        if (texturizar(o.material)) uvCaja(o); // textura según el material de Revit (acero, hormigón, galvanizado, grating…)
        o.userData = { grupo: 'modelo', label: lab, mat: o.material.name, base: o.material.color.clone() };
        o.material = o.material.clone();
        piezas.push(o); b.setFromObject(o); caja.union(b);
        // colisiones a la altura de una persona sobre el terreno real (sin los marcos ni tuberías largas)
        const sz = b.getSize(V()), gy = sueloEn((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2);
        if (b.max.y > gy + .35 && b.min.y < gy + 2.6 && Math.max(sz.x, sz.z) < 6 && Math.max(sz.x, sz.z) > .05) planta.col.push(b.min.x, b.min.z, b.max.x, b.max.z);
      });
      conjuntos.planta = { caja, nombre: 'Pipe rack · modelo Revit', lejos: 2000 };
      persona(PL.x - 150, PL.z + 72, 1, 0xff7a1a); persona(PL.x + 40, PL.z + 70, -1.4, 0xc8e62c); persona(PL.x - 200, PL.z + 66, 2.2, 0xff7a1a);
      modeloListo = true; prog.hidden = true; rehacerSolidos(); armarEtiquetas();
      if (rayosX) ponerRayos(true);
      if (corte.on) aplicarCorte();
      cargarPerforadora(); cargarConos(); cargarEquipos();
      if (!palaLista) cargarPala();
    } catch (e) { console.error(e); $('prog').textContent = 'No se pudo cargar el pipe rack. Recarga la página para reintentar.'; if (!palaLista) cargarPala(); }
  }
  // equipo de perforación sobre camión (modelo 3D propio), en la explanada junto a la pala
  async function cargarPerforadora() {
    try {
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      const url = await (window.TN_PERFO || '../models/perforadora.glb'); const gl = await new Promise((res, rej) => loader.load(url, res, undefined, rej));
      const o = gl.scene; o.scale.setScalar(13); o.rotation.y = .5; // ~13 m de largo
      const w = new THREE.Group(); w.add(o); scene.add(w); FAENA.add(w); w.updateMatrixWorld(true);
      const b0 = new THREE.Box3().setFromObject(w), x = -262, z = -448;
      w.position.set(x - (b0.min.x + b0.max.x) / 2, sueloEn(x, z) - b0.min.y, z - (b0.min.z + b0.max.z) / 2); w.updateMatrixWorld(true);
      o.traverse(m => { if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals();
        m.userData = { grupo: 'perfo', label: 'Equipo de perforación sobre camión', base: m.material.color.clone() }; m.material = m.material.clone(); piezas.push(m); });
      const caja = new THREE.Box3().setFromObject(w);
      conjuntos.perfo = { caja, nombre: 'Equipo de perforación' }; rehacerSolidos(); armarEtiquetas();
    } catch (e) { console.warn('Perforadora no disponible', e); }
  }
  // equipos de faena (modelos propios convertidos a .glb): cada uno con su lugar en la explanada
  const EQUIPOS = (location.search.includes('sineq') ? [] : [
    { id: 'cargador', nombre: 'Cargador frontal', puestos: [[-200, -366, 2.4]] },
    { id: 'motoniveladora', nombre: 'Motoniveladora', puestos: [[-196, -478, .3]] },
    { id: 'camion-cama-baja', nombre: 'Camión cama baja', puestos: [[-150, -330, Math.PI / 2]] },
    { id: 'correa', nombre: 'Correa transportadora', puestos: [[0, -478, 0]], lejos: 900 },
    { id: 'contenedor', nombre: 'Contenedores de faena', puestos: [[-300, -380, 0], [-300, -376.6, 0], [-292, -392, Math.PI / 2]] },
    { id: 'torre', nombre: 'Línea eléctrica', puestos: [-1, 0, 1, 2].map(i => [-60 + i * 81.3, -545, Math.PI / 2]), sinChoque: true, lejos: 1500 },
  ]);
  async function cargarEquipos() {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    await Promise.all(EQUIPOS.map(async q => {
      try {
        const url = await ((window.TN_EQ || {})[q.id] || `../models/equipos/${q.id}.glb`);
        const gl = await new Promise((res, rej) => loader.load(url, res, undefined, rej));
        const eq = { meshes: [] }, caja = new THREE.Box3();
        const copias = q.puestos.map((_, i) => i ? gl.scene.clone() : gl.scene); // clonar antes de marcar las piezas
        q.puestos.forEach(([x, z, rot], i) => {
          const o = copias[i]; o.rotation.y = rot;
          // los modelos vienen con la base en y=0 y centrados: se apoyan en el terreno del punto
          o.position.set(x, sueloEn(x, z), z); scene.add(o); FAENA.add(o); o.updateMatrixWorld(true);
          o.traverse(m => { if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; m.material = m.material.clone();
            m.userData = { grupo: 'equipo', label: q.nombre, base: m.material.color.clone(), eq, sinChoque: q.sinChoque, mat: m.material.name && !/^(base|\.|AM115|Material)/.test(m.material.name) ? m.material.name : '' };
            eq.meshes.push(m); piezas.push(m); });
          caja.expandByObject(o);
        });
        conjuntos['eq-' + q.id] = { caja, nombre: q.nombre, lejos: q.lejos || 450 };
      } catch (e) { console.warn('Equipo no disponible', q.id, e); }
    }));
    rehacerSolidos(); armarEtiquetas();
  }
  // conos de seguridad (modelo propio): perímetro de la perforadora y línea de tránsito junto al pipe rack
  async function cargarConos() {
    try {
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      const url = await (window.TN_CONO || '../models/cono.glb'); const gl = await new Promise((res, rej) => loader.load(url, res, undefined, rej));
      const pts = [];
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; pts.push([-262 + Math.cos(a) * 12, -448 + Math.sin(a) * 9]); }
      for (let x = -236; x <= -110; x += 6) pts.push([x, -352]);
      const k = .37, mallas = []; gl.scene.updateMatrixWorld(true); gl.scene.traverse(m => { if (m.isMesh) mallas.push(m); });
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      for (const m of mallas) {
        const im = new THREE.InstancedMesh(m.geometry, m.material, pts.length); im.castShadow = true; im.receiveShadow = true;
        pts.forEach(([x, z], i) => { q.setFromEuler(e.set(0, i * 1.7, 0)); M.compose(V(x, sueloEn(x, z) + .952 * k, z), q, V(k, k, k)).multiply(m.matrixWorld); im.setMatrixAt(i, M); });
        im.computeBoundingSphere(); im.userData = { grupo: 'cono', label: 'Cono de seguridad', base: m.material.color.clone() }; scene.add(im); FAENA.add(im);
      }
    } catch (e) { console.warn('Conos no disponibles', e); }
  }
  // pala: se carga aparte (16 MB)
  const PAL = [
    [/GANCHO|CADENA|Pulley Hook|Pulley_Hook/i, 0xe0701f, .5, .3], [/DURMIENTE/i, 0x8a6a48, .85, 0],
    [/SISTEMA DE LEVANTE|SISTEMA CILINDRO|POLIN|CILINDRO HIDRAULICO|\|CILINDRO$/i, 0xb8bec6, .3, .8], [/BASTIDOR|CARBODY/i, 0x2a2c30, .6, .35],
    [/TRASM|TRANSMISION|PROPULS|MOTOR|FRENO|VENTILADOR|ACOPLAMIENTO|SOPORTE|CABINA ALTO/i, 0x34373c, .5, .45], [/RUEDA/i, 0x26282b, .55, .45],
    [/TORN|tornillo|PERNO|SUPERNUT|TENSOR|NIVEL|PASADOR|LAINAS|COLLARIN|BLOQUE|RETEN|TAPA|CAPSULA|BARRA/i, 0x9aa1aa, .35, .8],
    [/\|Mat\.001/, 0xe58b1c, .5, .2], [/\|Mat\.00[2-8]/, 0x4a4f57, .55, .35], [/\|col_mater/, 0xc9cdd2, .6, .1],
    [/yellow-paint|4100xpcblue/, 0xf2d20f, .45, .1], [/black-metal|cables/, 0x1e2023, .55, .35],
    [/grey-metal|interior|LCD|chairs/, 0x3c3f44, .6, .3], [/red/, 0xc8262b, .45, .2], [/mirror/, 0xb9c0c8, .2, .9]
  ];
  const limpia = n => {
    let s = String(n || '').replace(/[_\s]+/g, ' ').replace(/\[[^\]]*\]?/g, '').replace(/\s*#?\d+$/, '').trim();
    const w = s.split(' '), h = w.length >> 1; if (w.length > 2 && w.slice(0, h).join(' ').toLowerCase() === w.slice(h).join(' ').toLowerCase().replace(/\s*\d+$/, '')) s = w.slice(0, h).join(' ');
    if (/^modelos? gen/i.test(s)) s = 'Zapatas'; else if (/^(box|object|cube|cylinder|line|tube|tire|mesh|plane|sphere|shape|surub|grilaj|grila)/i.test(s) || !s) s = 'Componente de la pala';
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  };
  function toGLB(json, bin) {
    const js = new TextEncoder().encode(JSON.stringify(json)), jl = js.length + (4 - js.length % 4) % 4, bl = bin.length + (4 - bin.length % 4) % 4, total = 28 + jl + bl;
    const out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); out.set(js, 20); out.fill(32, 20 + js.length, 20 + jl);
    dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004E4942, true); out.set(bin, 28 + jl);
    return out.buffer;
  }
  let palaLista = false, pendiente = null, palaWrap = null;
  async function cargarPala() {
    const prog = $('prog'); prog.hidden = false; prog.textContent = 'Cargando la pala…';
    try {
      const r = await fetch('../models/pala.gltf.json'), total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), trozos = []; let n = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; trozos.push(value); n += value.length; prog.textContent = `Cargando la pala ${total ? Math.round(n / total * 100) + ' %' : (n / 1048576).toFixed(1) + ' MB'}`; }
      const j = JSON.parse(await new Blob(trozos).text()), uri = j.buffers[0].uri; delete j.buffers[0].uri;
      const bin = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), c => c.charCodeAt(0));
      prog.textContent = 'Armando la pala…'; await new Promise(r => setTimeout(r, 20));
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      const g = await new Promise((res, rej) => loader.parse(toGLB(j, bin), '', res, rej));
      let vis = {}; try { vis = await (await fetch('../models/vis.json')).json(); } catch (e) { }
      const oculto0 = new Set(); g.parser.associations.forEach((v, o) => { if (v && v.nodes !== undefined && vis[v.nodes] && o.isObject3D && vis[v.nodes].some(iv => 0 >= iv[0] && 0 < iv[1])) oculto0.add(o); });
      const gs = g.scene;
      if (g.animations?.length) { const mx = new THREE.AnimationMixer(gs); g.animations.forEach(c => mx.clipAction(c).play()); mx.setTime(0); }
      oculto0.forEach(o => o.visible = false);
      const mallas = [];
      gs.traverse(o => {
        if (!o.isMesh) return;
        let q = o; while (q && q !== gs) { if (!q.visible) return; q = q.parent; }
        const om = Array.isArray(o.material) ? o.material[0] : o.material, mn = om?.name || '';
        const lab = (() => { let q = o; while (q && q !== gs) { if (q.name && !/^Scene/.test(q.name)) return q.name; q = q.parent; } return ''; })();
        const raw = lab.replace(/_/g, ' ') + '|' + mn;
        let [col, ro, me] = [0x1f2124, .55, .35]; for (const [re, c, r2, m2] of PAL) if (re.test(raw)) { col = c; ro = r2; me = m2; break; }
        const vidrio = /glass/.test(mn);
        o.material = new THREE.MeshStandardMaterial({ color: vidrio ? 0x9db8c8 : col, roughness: vidrio ? .1 : ro, metalness: vidrio ? .1 : me, transparent: vidrio, opacity: vidrio ? .4 : 1, side: THREE.DoubleSide });
        o.userData = { grupo: 'pala', label: limpia(lab), raw, base: o.material.color.clone(), vidrio };
        o.castShadow = o.receiveShadow = !vidrio; mallas.push(o);
      });
      const wrap = new THREE.Group(); wrap.add(gs); wrap.updateMatrixWorld(true);
      // fuera el suelo original del modelo; centra la pala sobre el piso
      const partes = [];
      for (const m of mallas) { const b = new THREE.Box3().setFromObject(m), s = b.getSize(V()); if (Math.max(s.x, s.y, s.z) > 100) m.visible = false; else partes.push([m, b]); }
      const cs = partes.map(p => p[1].getCenter(V())), med = V(...['x', 'y', 'z'].map(a => cs.map(c => c[a]).sort((p, q) => p - q)[cs.length >> 1]));
      const foco = new THREE.Box3(); partes.forEach((p, i) => { if (cs[i].distanceTo(med) < 25) foco.union(p[1]); });
      const c = foco.getCenter(V()); gs.position.set(-c.x, -foco.min.y, -c.z);
      wrap.position.copy(PALA_POS); wrap.rotation.y = PALA_ROT; scene.add(wrap); FAENA.add(wrap); wrap.updateMatrixWorld(true);
      // piezas sueltas lejos de la pala (aparejos de la maniobra: cadenas, gatas) quedan fuera del recorrido
      partes.forEach(([m], i) => { if (cs[i].distanceTo(med) < 25) piezas.push(m); else m.visible = false; });
      const caja = new THREE.Box3(); partes.forEach((p, i) => { if (cs[i].distanceTo(med) < 25) caja.expandByObject(p[0]); });
      conjuntos.pala = { caja, nombre: 'Pala P&H 4100XPC' }; palaWrap = wrap;
      if (location.search.includes('depurar')) window.tnPala = { wrap, piezas: piezas.filter(m => m.userData.grupo === 'pala'), renderer, scene, THREE };
      persona(caja.max.x + 2.5, caja.max.z + 1, 2.4, 0xff7a1a);
      palaLista = true; prog.hidden = true; rehacerSolidos(); armarEtiquetas();
      if (pendiente) { aplicarVis(pendiente); pendiente = null; }
      if (rayosX) ponerRayos(true);
      if (corte.on) aplicarCorte();
    } catch (e) { console.error(e); prog.textContent = 'No se pudo cargar la pala. Recarga la página para reintentar.'; }
  }

  // ---------- colisiones (cajas de las piezas a la altura de una persona) ----------
  let solidos = new Float32Array(0);
  function rehacerSolidos() {
    const arr = [], b = new THREE.Box3();
    for (const x of planta.col) arr.push(x);
    for (const m of piezas) {
      if (!m.visible || m.userData.vidrio || m.userData.sinChoque || m.userData.grupo === 'modelo') continue; b.setFromObject(m);
      const gy = sueloEn((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2);
      if (b.max.y < gy + .35 || b.min.y > gy + 2.6) continue;
      const s = b.getSize(V()); if (Math.min(s.x, s.z) < .03 && Math.max(s.x, s.z) < .3) continue;
      if (m.userData.grupo === 'propio' && Math.min(s.x, s.z) > 6) continue; // losas y terrenos del modelo propio no bloquean el paso
      arr.push(b.min.x, b.min.z, b.max.x, b.max.z);
    }
    solidos = new Float32Array(arr);
  }
  const choca = (x, z, rad) => { const s = solidos; for (let i = 0; i < s.length; i += 4) if (x > s[i] - rad && x < s[i + 2] + rad && z > s[i + 1] - rad && z < s[i + 3] + rad) return true; return false; };

  // ---------- jugador ----------
  const P = { pos: INICIO.pos.clone(), yaw: INICIO.yaw, pitch: INICIO.pitch, modo: 'pie', vel: 0, vy: 0, salto: 0, agachado: false, tercera: true, orb: 0 };
  let viaje = null; // transición suave al usar "Ir a"
  const teclas = new Set(), joy = { x: 0, y: 0 }, alt = { v: 0 };
  function ponerModo(m, silencio) {
    if (m === P.modo) return;
    const de = P.modo;
    if (de === 'auto') { // bajarse: la camioneta queda estacionada y apareces al lado del conductor
      AUTO.pos.copy(P.pos); AUTO.yaw = P.yaw; AUTO.vel = 0;
      const lado = V(-Math.cos(P.yaw), 0, Math.sin(P.yaw)).multiplyScalar(2.2); P.pos.add(lado); P.orb = 0;
    }
    if (m === 'auto') {
      const lejos = Math.hypot(AUTO.pos.x - P.pos.x, AUTO.pos.z - P.pos.z) > 12;
      if (lejos && de !== 'dron') { AUTO.pos.set(P.pos.x, 0, P.pos.z).add(V(Math.cos(P.yaw), 0, -Math.sin(P.yaw)).multiplyScalar(3)); aZona(AUTO.pos); AUTO.yaw = P.yaw; if (!silencio) aviso('La camioneta llegó a tu lado.', 1800); }
      if (de === 'dron') { AUTO.pos.set(P.pos.x, 0, P.pos.z); aZona(AUTO.pos); AUTO.yaw = P.yaw; }
      P.pos.copy(AUTO.pos); P.yaw = AUTO.yaw; P.orb = 0;
    }
    if (m === 'dron') P.pos.y = Math.max(P.pos.y, ALTURA[P.modo] || 1.7) + 6;
    else aZona(P.pos);
    P.modo = m; P.vel = 0; P.agachado = false; P.salto = 0; P.vy = 0;
    document.querySelectorAll('#modos button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
    $('alt').hidden = m !== 'dron';
    hud();
    if (!silencio) aviso({ pie: 'A pie: W A S D para caminar, Shift corre, Espacio salta y C te agacha.', auto: 'Camioneta: W acelera, S frena, A y D giran. F para bajarte.', dron: 'Dron: E sube y Q baja (▲ ▼ en pantalla).' }[m], 2800);
  }
  // F: a pie hay que acercarse a la camioneta; se abre la puerta del conductor al subir y al bajar
  const CERCA_AUTO = 5; let avisoAuto = false;
  function puertaAuto() { const c = auto.userData.real; if (!c) return; c.userData.abrirPuerta(true); setTimeout(() => c.userData.abrirPuerta(false), 1300); }
  function subirBajar() {
    if (P.modo === 'auto') { puertaAuto(); ponerModo('pie'); return; }
    if (P.modo === 'pie') {
      const d = Math.hypot(AUTO.pos.x - P.pos.x, AUTO.pos.z - P.pos.z);
      if (d > CERCA_AUTO) { aviso(`Acércate a la camioneta para subir (está a ${fmt(d, 0)} m) o usa el botón Camioneta`, 2400); return; }
      puertaAuto(); setTimeout(() => { if (P.modo === 'pie') ponerModo('auto'); }, 450); return;
    }
    ponerModo('auto');
  }
  $('modos').onclick = e => { const b = e.target.closest('button'); if (b) ponerModo(b.dataset.m); };

  const adelante = () => V(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)), derecha = () => V(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  function mover(dx, dz, rad) {
    const x = P.pos.x, z = P.pos.z, dentro = choca(x, z, rad);
    const z0 = zona(x, z) || 'rajo', ok = (a, b) => zona(a, b) === z0 && (dentro || !choca(a, b, rad));
    if (ok(x + dx, z + dz)) { P.pos.x += dx; P.pos.z += dz; return true; }
    if (ok(x + dx, z)) { P.pos.x += dx; return false; }
    if (ok(x, z + dz)) { P.pos.z += dz; return false; }
    return false;
  }
  const tecla = (...k) => k.some(x => teclas.has(x)) ? 1 : 0;
  function paso(dt) {
    if (viaje) {
      viaje.k = Math.min(1, viaje.k + dt / (reduce ? .01 : 1.3)); const e = viaje.k < .5 ? 4 * viaje.k ** 3 : 1 - (-2 * viaje.k + 2) ** 3 / 2;
      P.pos.lerpVectors(viaje.p0, viaje.p1, e); P.yaw = viaje.y0 + (viaje.y1 - viaje.y0) * e; P.pitch = viaje.t0 + (viaje.t1 - viaje.t0) * e;
      if (viaje.k >= 1) viaje = null; return;
    }
    if (destino) return; // en la vista general la cámara queda fija: se elige en el plano o tocando el terreno
    const f = tecla('KeyW', 'ArrowUp') - tecla('KeyS', 'ArrowDown') - joy.y, s = tecla('KeyD', 'ArrowRight') - tecla('KeyA', 'ArrowLeft') + joy.x;
    const rapido = teclas.has('ShiftLeft') || teclas.has('ShiftRight');
    if (P.modo === 'pie') {
      const v = adelante().multiplyScalar(f).add(derecha().multiplyScalar(s)); if (v.length() > 1) v.normalize();
      const sp = P.agachado ? 1.2 : rapido ? 5.2 : 2.4; mover(v.x * sp * dt, v.z * sp * dt, .35); P.vel = v.length() * sp; P.f = f; P.s = s;
      if (P.salto > 0 || P.vy > 0) { P.vy -= 9.8 * dt; P.salto = Math.max(0, P.salto + P.vy * dt); if (P.salto === 0) P.vy = 0; }
    } else if (P.modo === 'auto') {
      const max = rapido ? 22 : 13;
      if (teclas.has('Space')) P.vel -= Math.sign(P.vel) * Math.min(Math.abs(P.vel), 18 * dt); // freno de mano
      else if (f) P.vel += f * (f * P.vel < 0 ? 14 : 5) * dt; else P.vel -= Math.sign(P.vel) * Math.min(Math.abs(P.vel), 4 * dt);
      if (Math.abs(P.vel) > 1) P.orb *= Math.max(0, 1 - dt * 1.5);
      P.vel = Math.max(-5, Math.min(max, P.vel));
      P.yaw -= s * 1.1 * dt * Math.min(1, Math.abs(P.vel) / 4) * Math.sign(P.vel || 1);
      const a = adelante(); if (!mover(a.x * P.vel * dt, a.z * P.vel * dt, 1.3) && Math.abs(P.vel) > 2) { P.vel *= .3; }
    } else {
      const v = adelante().multiplyScalar(f).add(derecha().multiplyScalar(s)); if (v.length() > 1) v.normalize();
      const sp = rapido ? 32 : 12, up = tecla('KeyE', 'Space') - tecla('KeyQ', 'KeyC') + alt.v;
      P.pos.addScaledVector(v, sp * dt); P.pos.y = Math.max(.8, Math.min(260, P.pos.y + up * (rapido ? 16 : 7) * dt));
      const R = Math.hypot(P.pos.x, P.pos.z); if (R > 900) { P.pos.x *= 900 / R; P.pos.z *= 900 / R; }
      if (R > PISO) { const t = sueloEn(P.pos.x, P.pos.z); if (P.pos.y < t + 1) P.pos.y = t + 1; }
      P.vel = v.length() * sp;
    }
    if (P.modo !== 'dron') P.pos.y = sueloEn(P.pos.x, P.pos.z);
  }
  const zona = (x, z) => { const R = Math.hypot(x, z); return R < PISO ? 'rajo' : R > RT && R < 880 ? 'meseta' : null; };
  const sueloEn = (x, z) => { const R = Math.hypot(x, z); return R <= PISO ? 0 : R >= RT ? MESETA + (padH(x, z) ?? 0) : terrenoEn(R); };
  function aZona(p) { const R = Math.hypot(p.x, p.z); if (!zona(p.x, p.z)) { if (R >= 880) p.setY(0).setLength(870); else p.setY(0).setLength(R - PISO < RT - R ? PISO - 2 : RT + 3); } p.y = sueloEn(p.x, p.z); return p; }
  function terrenoEn(R) { let y = 0; for (let i = 1; i < perfil.length; i++) { const a = perfil[i - 1], b = perfil[i]; if (R >= a.x && R <= b.x) return b.x === a.x ? b.y : a.y + (b.y - a.y) * (R - a.x) / (b.x - a.x); if (R > b.x) y = b.y; } return y; }
  const dirCam = (yaw, pitch) => V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  let reloj0 = 0;
  function camara(dt) {
    reloj0 += dt;
    const enAuto = P.modo === 'auto', enDron = P.modo === 'dron', enPie = P.modo === 'pie';
    // avatares
    yo.visible = enPie && P.tercera; yo.position.set(P.pos.x, P.pos.y + P.salto, P.pos.z); yo.rotation.y = P.yaw; yo.userData.animar(dt, Math.abs(P.vel), P.agachado, P.f ?? 1, P.s ?? 0);
    if (enAuto) { auto.position.copy(P.pos); auto.rotation.y = P.yaw; }
    else { auto.position.copy(AUTO.pos); auto.rotation.y = AUTO.yaw; }
    const cr = auto.userData.real;
    if (cr) { cr.userData.primera(enAuto && !P.tercera); cr.userData.animar(dt, enAuto ? P.vel : 0, focos || (focosAuto && noche), baliza && enAuto, reloj0, auto.rotation.y, enAuto && teclas.has('Space')); }
    else { auto.userData.primera(enAuto && !P.tercera); auto.userData.animar(dt, enAuto ? P.vel : 0, focos || (focosAuto && noche), baliza && enAuto, reloj0); }
    if (enPie) { const dA = Math.hypot(AUTO.pos.x - P.pos.x, AUTO.pos.z - P.pos.z), cerca = dA < CERCA_AUTO; if (cerca && !avisoAuto) aviso('F para subir a la camioneta', 1800); avisoAuto = cerca; }
    dr.visible = enDron && P.tercera; if (enDron) { dr.position.set(P.pos.x, P.pos.y, P.pos.z); if (dr.userData.real) dr.rotation.set(0, P.yaw, 0); else dr.rotation.set(-Math.min(.3, P.vel * .015), P.yaw, 0, 'YXZ'); dr.userData.animar(dt, reloj0, P.pos, P.yaw); }
    // cámara
    const yaw = P.yaw + P.orb;
    if (!P.tercera) {
      if (enAuto) { const e = (auto.userData.real?.userData.asiento || ASIENTO).clone().applyAxisAngle(V(0, 1, 0), P.yaw); camera.position.copy(P.pos).add(e); }
      else camera.position.set(P.pos.x, P.pos.y + (enDron ? 0 : P.agachado ? 1.1 : ALTURA.pie) + P.salto, P.pos.z);
      camera.rotation.set(P.pitch, yaw, 0);
    } else {
      const alto = enAuto ? 2.2 : enDron ? .2 : P.agachado ? 1.05 : 1.55, dist = enAuto ? 9.5 : enDron ? 4.5 : 3.6;
      const pitch = Math.max(-1.35, Math.min(.45, P.pitch - (enAuto ? .12 : .08)));
      const obj = V(P.pos.x, P.pos.y + alto + (enPie ? P.salto : 0), P.pos.z);
      const pos = obj.clone().addScaledVector(dirCam(yaw, pitch), -dist);
      if (enPie) pos.add(V(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(.55)); // sobre el hombro
      pos.y = Math.max(pos.y, sueloEn(pos.x, pos.z) + .4);
      camera.position.copy(pos); camera.rotation.set(pitch, yaw, 0);
    }
    sol.position.copy(P.pos).add(solDir); sol.target.position.copy(P.pos);
    levantarPolvo(dt, enPie, enAuto, enDron, cr);
  }
  // ---------- tierra: pisadas, ruedas y el viento de las hélices ----------
  let pasoPolvo = 0, acuR = 0, acuD = 0; const _o = V(), _v = V();
  function levantarPolvo(dt, enPie, enAuto, enDron, cr) {
    if (viaje || destino) return;
    if (enPie && P.salto === 0 && Math.abs(P.vel) > .4) {
      pasoPolvo += Math.abs(P.vel) * dt; const largo = P.vel > 4 ? 1.1 : .75;
      if (pasoPolvo > largo) { pasoPolvo = 0; const a = adelante(); _o.set(P.pos.x - a.x * .15, P.pos.y + .03, P.pos.z - a.z * .15); _v.set(-a.x * .5, .25, -a.z * .5);
        polvo.emitir(_o, _v, P.vel > 4 ? 7 : 4, { tam: .28, crece: .7, vida: 1.4, alfa: P.vel > 4 ? .6 : .45, disp: .12, dv: .35 }); }
    }
    if (enAuto && Math.abs(P.vel) > 1 && cr?.userData.ruedas) {
      const v = Math.abs(P.vel), a = adelante(); acuR += v * dt * 2.4;
      const n = acuR | 0; acuR -= n;
      if (n) for (const r of cr.userData.ruedas) {
        r.eje.getWorldPosition(_o); _o.y = sueloEn(_o.x, _o.z) + .05; const atras = r.delantera ? .25 : 1, s = Math.sign(P.vel);
        _v.set(-a.x * v * .22 * s, .35 + v * .03, -a.z * v * .22 * s);
        polvo.emitir(_o, _v, Math.max(1, Math.round(n * atras)), { tam: .6 + v * .04, crece: 1.4 + v * .1, vida: 2.2 + v * .1, alfa: Math.min(.7, .3 + v * .03) * atras, disp: .3, dv: .5 + v * .04 });
      }
    }
    if (enDron) {
      const t = sueloEn(P.pos.x, P.pos.z), h = P.pos.y - t, k = Math.max(0, 1 - h / 7);
      if (k > 0) { acuD += dt * 90 * k; const n = acuD | 0; acuD -= n;
        for (let i = 0; i < n; i++) { const ang = Math.random() * 6.283, r = .4 + Math.random() * 1.2, sp = 2.5 + 5 * k;
          _o.set(P.pos.x + Math.cos(ang) * r, t + .05, P.pos.z + Math.sin(ang) * r); _v.set(Math.cos(ang) * sp, .2 + k * .4, Math.sin(ang) * sp);
          polvo.emitir(_o, _v, 1, { tam: .45 + .4 * k, crece: 1.6, vida: 1.4, alfa: .25 + .45 * k, disp: .05, dv: .3 }); } }
    }
  }

  // ---------- teclado, mirar y tocar ----------
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input,textarea,select')) return;
    if (!$('dAyuda').hidden || !$('dComp').hidden || !$('dPropio').hidden) { if (e.key === 'Escape') { $('dAyuda').hidden = true; $('dComp').hidden = true; $('dPropio').hidden = true; } return; }
    if (TA?.T.on) { if (e.key === 'Escape' || (e.code === 'KeyP' && !e.repeat)) TA.cerrar(); return; }
    if (FX?.E.foto) { if (e.key === 'Escape') modoFoto(false); return; }
    if (e.key === 'Escape' && destino) { salirDestino(true); return; }
    if (['Digit1', 'Digit2', 'Digit3'].includes(e.code)) ponerModo(['pie', 'auto', 'dron'][+e.code.slice(5) - 1]);
    if (!e.repeat) {
      if (e.code === 'KeyV') camaraToggle();
      if (e.code === 'KeyT') destino ? salirDestino(true) : vistaGeneral();
      if (e.code === 'KeyI') modoChoques(!CH.on);
      if (e.code === 'KeyP') abrirTaller();
      if (e.code === 'KeyR') modoRevision(!REV?.R.on);
      if (e.code === 'KeyG') modoActivos(!ACT?.A.on);
      if (e.code === 'KeyF') subirBajar();
      if (e.code === 'KeyL') { if (focosAuto) { focosAuto = false; focos = !noche; } else focos = !focos; aviso('Luces de la camioneta: ' + (focos ? 'encendidas' : 'apagadas'), 1500); hud(); }
      if (e.code === 'KeyB') { baliza = !baliza; aviso('Baliza: ' + (baliza ? 'encendida' : 'apagada'), 1500); hud(); }
      if (e.code === 'Space' && P.modo === 'pie' && P.salto === 0 && !P.agachado) { P.vy = 4.2; P.salto = .001; }
      if (e.code === 'KeyC' && P.modo === 'pie') { P.agachado = !P.agachado; hud(); }
    }
    if (/^(Key[WASDEQC]|Arrow|Space|Shift)/.test(e.code)) { teclas.add(e.code); if (/^Arrow|Space/.test(e.code)) e.preventDefault(); }
  });
  addEventListener('keyup', e => teclas.delete(e.code));
  addEventListener('blur', () => teclas.clear());
  let mira = null;
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', e => { if (mira || TA?.T.on || FX?.E.foto) return; mira = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (!mira || e.pointerId !== mira.id) return;
    const k = tactil ? .0058 : .0042; if (P.modo === 'auto') P.orb += (e.clientX - mira.x) * k; else P.yaw += (e.clientX - mira.x) * k; P.pitch += (e.clientY - mira.y) * k;
    P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch)); mira.x = e.clientX; mira.y = e.clientY; viaje = null;
  });
  const soltar = e => {
    if (!mira || e.pointerId !== mira.id) return;
    const clic = Math.hypot(e.clientX - mira.x0, e.clientY - mira.y0) < 7 && performance.now() - mira.t < 450; mira = null;
    if (clic && e.type === 'pointerup') accion(e.clientX, e.clientY);
  };
  cv.addEventListener('pointerup', soltar); cv.addEventListener('pointercancel', soltar);
  cv.addEventListener('wheel', e => { if (TA?.T.on) return; e.preventDefault(); const a = adelante(); const d = -Math.sign(e.deltaY) * (P.modo === 'dron' ? 4 : 1.2); if (P.modo === 'dron') P.pos.addScaledVector(a, d); else mover(a.x * d, a.z * d, .35); }, { passive: false });
  // joystick táctil
  { const j = $('joy'), bola = j.querySelector('i'); let id = null;
    const pos = e => { const r = j.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } joy.x = x; joy.y = y; bola.style.transform = `translate(${x * R * .62}px,${y * R * .62}px)`; };
    j.addEventListener('pointerdown', e => { id = e.pointerId; j.setPointerCapture(id); pos(e); viaje = null; });
    j.addEventListener('pointermove', e => { if (e.pointerId === id) pos(e); });
    const fin = e => { if (e.pointerId !== id) return; id = null; joy.x = joy.y = 0; bola.style.transform = ''; };
    j.addEventListener('pointerup', fin); j.addEventListener('pointercancel', fin);
    for (const [b, v] of [['bSube', 1], ['bBaja', -1]]) { const el = $(b); el.addEventListener('pointerdown', () => alt.v = v); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, () => alt.v = 0); }
  }

  // ---------- herramientas ----------
  let herr = 'nav', sel = [], rayosX = false;
  const ocultas = new Set(); let aislado = null; // ids de piezas
  const medidas = []; let puntoA = null;
  const grupoMed = new THREE.Group(); scene.add(grupoMed);
  const AMB = 0xffb020, matPunto = new THREE.MeshBasicMaterial({ color: AMB, depthTest: false }), geoPunto = new THREE.SphereGeometry(.12, 16, 12);
  document.querySelector('.herr').addEventListener('click', e => {
    const b = e.target.closest('[data-h]'); if (!b) return; herr = b.dataset.h; puntoA = null; limpiarPuntoA();
    document.querySelectorAll('[data-h]').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('simu').className = 'h-' + herr;
    aviso({ nav: 'Toca una pieza para ver su nombre y medidas.', medir: 'Toca dos puntos para medir la distancia entre ellos.', ocultar: 'Toca una pieza para ocultarla. "Mostrar todo" las recupera.', aislar: 'Toca una pieza para dejarla sola en la escena.' }[herr], 2600);
  });
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function tocar(x, y) {
    const r = cv.getBoundingClientRect(); ndc.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera);
    const lista = piezas.filter(m => m.visible && (rayosX ? true : !m.userData.vidrio)).concat(suelos);
    return ray.intersectObjects(lista, false).find(h => !corte.on || h.object.userData.suelo || h.point.y <= corte.base + corte.h) || null;
  }
  const conjuntoDe = m => m.userData.grupo === 'rack' ? m.userData.el.meshes : m.userData.eq ? m.userData.eq.meshes : [m];
  function marcar(ms) {
    for (const m of sel) m.material.emissive?.setHex(0);
    sel = ms || []; for (const m of sel) m.material.emissive?.setHex(0x6b4300);
  }
  function infoPieza(m) {
    const b = new THREE.Box3(); conjuntoDe(m).forEach(x => b.expandByObject(x)); const s = b.getSize(V()), d = camera.position.distanceTo(b.getCenter(V()));
    if (m.userData.grupo === 'propio') { const u = m.userData; mostrarInfo('Tu modelo' + (u.nivel ? ' · ' + u.nivel : ''), u.label, `${DISC_REV[u.disc] || ''} · ${fmt(Math.max(s.x, s.z))} × ${fmt(Math.min(s.x, s.z))} × ${fmt(s.y)} m (largo × ancho × alto)${u.guid ? ' · GUID ' + u.guid : ''} · a ${fmt(d, 0)} m de ti`); return; }
    const k = m.userData.grupo === 'rack' ? `Pipe rack · ${DISC[m.userData.disc]?.name || ''}` : m.userData.grupo === 'modelo' ? 'Pipe rack · modelo Revit' : m.userData.grupo === 'perfo' ? 'Equipo de perforación' : m.userData.grupo === 'equipo' ? 'Equipo de faena' : 'Pala P&H 4100XPC';
    mostrarInfo(k, m.userData.label || 'Pieza', `${m.userData.mat ? m.userData.mat + ' · ' : ''}${fmt(Math.max(s.x, s.z))} × ${fmt(Math.min(s.x, s.z))} × ${fmt(s.y)} m (largo × ancho × alto) · a ${fmt(d, 0)} m de ti${m.userData.grupo === 'pala' ? ' · Botón Despiece (P) para verla por partes' : ''}`);
  }
  function mostrarInfo(k, t, p) { $('infoK').textContent = k; $('infoT').textContent = t; $('infoP').textContent = p; $('info').hidden = false; }
  function accion(x, y) {
    const hit = tocar(x, y);
    if (destino) { if (hit) viajarA(hit.point); return; }
    if (REV?.R.on) { REV.tocar(hit); return; }
    if (ACT?.A.on) { ACT.tocar(hit); return; }
    if (herr === 'medir') { if (hit) punto(hit.point.clone()); return; }
    if (!hit) { marcar([]); $('info').hidden = true; return; }
    const m = hit.object;
    if (m.userData.suelo) { marcar([]); if (herr === 'nav') mostrarInfo('Terreno', m.userData.suelo, `Cota ${fmt(hit.point.y, 1)} m · a ${fmt(hit.distance, 0)} m de ti`); return; }
    if (herr === 'nav') { marcar(conjuntoDe(m)); infoPieza(m); }
    else if (herr === 'ocultar') { conjuntoDe(m).forEach(x => { x.visible = false; ocultas.add(piezas.indexOf(x)); }); marcar([]); rehacerSolidos(); mostrarInfo('Pieza oculta', m.userData.label || 'Pieza', `${ocultas.size} oculta(s). "Mostrar todo" las recupera.`); }
    else if (herr === 'aislar') { aislar(conjuntoDe(m).map(x => piezas.indexOf(x))); mostrarInfo('Pieza aislada', m.userData.label || 'Pieza', '"Mostrar todo" devuelve el resto del modelo.'); }
  }
  function aislar(ids) { aislado = new Set(ids); ocultas.clear(); piezas.forEach((m, i) => m.visible = aislado.has(i)); marcar([]); rehacerSolidos(); }
  function mostrarTodo() { aislado = null; ocultas.clear(); piezas.forEach(m => m.visible = true); marcar([]); rehacerSolidos(); }
  $('bTodo').onclick = () => { mostrarTodo(); $('info').hidden = true; aviso('Se muestran todas las piezas.', 1800); };
  function ponerRayos(on) {
    rayosX = on; $('bRayos').setAttribute('aria-pressed', on);
    for (const m of piezas) { const mt = m.material; if (m.userData.vidrio) continue; mt.transparent = on; mt.opacity = on ? .22 : 1; mt.depthWrite = !on; mt.needsUpdate = true; }
  }
  $('bRayos').onclick = () => { if (CH.on) modoChoques(false); ponerRayos(!rayosX); };
  // ---------- interferencias: choques entre piezas del modelo (calculados al convertir) ----------
  const CH = { on: false, lista: null, sel: -1, marcas: new THREE.Group(), guardado: new Map(), etis: [] };
  scene.add(CH.marcas);
  const fPen = x => x >= 1 ? fmt(x, 2) + ' m' : fmt(x * 1000, 0) + ' mm';
  const tipoPieza = n => (n || '').split(/ · |_·_/)[0].replace(/_/g, ' ');
  async function cargarChoques() {
    if (CH.lista) return CH.lista;
    const datos = await (await fetch('../models/piperack02.choques.json')).json();
    // ubica cada pieza por el centro de sus vértices (el mismo que usó el cálculo)
    const centros = [], v = V();
    for (const m of piezas) { if (m.userData.grupo !== 'modelo') continue; const p = m.geometry.attributes.position; if (!p) continue; const c = V(); const n = p.count, paso = Math.max(1, n / 4000 | 0); let k = 0;
      for (let i = 0; i < n; i += paso) { c.add(v.fromBufferAttribute(p, i)); k++; } c.multiplyScalar(1 / k).applyMatrix4(m.matrixWorld); centros.push([m, c]); }
    const buscar = (q) => { const w = V(...q).applyMatrix4(modeloWrap.matrixWorld); let mejor = null, md = .6; for (const [m, c] of centros) { const d = c.distanceTo(w); if (d < md) { md = d; mejor = m; } } return mejor; };
    CH.lista = datos.map((d, i) => ({ ...d, n: i + 1, ma: buscar(d.ca), mb: buscar(d.cb), punto: V(...d.p).applyMatrix4(modeloWrap.matrixWorld) })).filter(c => c.ma && c.mb);
    const esf = new THREE.SphereGeometry(1, 20, 14);
    for (const c of CH.lista) {
      const m = new THREE.Mesh(esf, new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: .35, depthWrite: false })); m.position.copy(c.punto); m.scale.setScalar(Math.max(.22, Math.min(.6, c.pen * .6 + .18))); m.renderOrder = 8; c.marca = m; CH.marcas.add(m);
      const el = document.createElement('div'); el.className = 'eti glass choque'; el.onclick = () => elegirChoque(c.n - 1, true); $('etis').appendChild(el); CH.etis.push({ el, c });
    }
    return CH.lista;
  }
  function fantasma(on) {
    for (const m of piezas) {
      if (m.userData.vidrio) continue; const mt = m.material;
      if (on) { if (!CH.guardado.has(m)) CH.guardado.set(m, { t: mt.transparent, o: mt.opacity, dw: mt.depthWrite, c: mt.color.getHex(), e: mt.emissive ? mt.emissive.getHex() : 0 }); mt.transparent = true; mt.opacity = .16; mt.depthWrite = false; mt.color.setHex(0xb8c7d6); if (mt.emissive) mt.emissive.setHex(0); }
      else { const g = CH.guardado.get(m); if (g) { mt.transparent = g.t; mt.opacity = g.o; mt.depthWrite = g.dw; mt.color.setHex(g.c); if (mt.emissive) mt.emissive.setHex(g.e); } }
      mt.needsUpdate = true;
    }
    if (!on) CH.guardado.clear();
  }
  // piezas con choque en rosado translúcido; el par elegido en rojo y naranjo, opacos (solo se tocan los materiales que cambian)
  function pintarChoques() {
    for (const m of CH.solidas || []) { const mt = m.material; mt.transparent = true; mt.opacity = .55; mt.depthWrite = false; mt.color.setHex(0xd9a0a0); if (mt.emissive) mt.emissive.setHex(0); }
    const c = CH.lista[CH.sel]; CH.solidas = c ? [c.ma, c.mb] : [];
    if (c) for (const [m, col] of [[c.ma, 0xff2020], [c.mb, 0xff8a1a]]) { const mt = m.material; mt.transparent = false; mt.opacity = 1; mt.depthWrite = true; mt.color.setHex(col); if (mt.emissive) mt.emissive.setHex(col === 0xff2020 ? 0x550000 : 0x402000); }
  }
  function rosadas() { for (const c of CH.lista) for (const m of [c.ma, c.mb]) { const mt = m.material; mt.opacity = .55; mt.color.setHex(0xd9a0a0); } }
  async function modoChoques(on) {
    if (on === CH.on) return;
    if (on && !modeloListo) { aviso('El modelo del pipe rack aún se está cargando.'); return; }
    if (on && rayosX) ponerRayos(false);
    if (on && destino) salirDestino(true);
    if (on && REV?.R.on) await modoRevision(false); if (on && ACT?.A.on) await modoActivos(false);
    CH.on = on; $('bChoques').setAttribute('aria-pressed', on); $('pChoques').hidden = !on; $('simu').classList.toggle('en-choques', on);
    if (!on) { CH.solidas = []; fantasma(false); CH.marcas.visible = false; CH.etis.forEach(e => e.el.style.display = 'none'); aviso('Saliste del visualizador de interferencias.', 1600); return; }
    try { await cargarChoques(); } catch (e) { console.error(e); aviso('No se pudieron cargar las interferencias.'); CH.on = false; $('pChoques').hidden = true; return; }
    CH.marcas.visible = true; fantasma(true); rosadas(); CH.solidas = [];
    $('chN').textContent = CH.lista.length;
    $('chLista').innerHTML = CH.lista.map((c, i) => `<li><button data-i="${i}"><span class="nro rojo">${c.n}</span>${esc(tipoPieza(c.a))} / ${esc(tipoPieza(c.b))}<small>${fPen(c.pen)}</small></button></li>`).join('');
    elegirChoque(CH.sel >= 0 ? CH.sel : 0, true);
    window.tnVisita?.('interferencias');
  }
  function elegirChoque(i, volar) {
    if (!CH.lista?.length) return; CH.sel = (i + CH.lista.length) % CH.lista.length; const c = CH.lista[CH.sel];
    pintarChoques();
    $('chInfo').innerHTML = `<div class="k">Interferencia ${c.n} de ${CH.lista.length}</div><b>${esc(tipoPieza(c.a))} vs ${esc(tipoPieza(c.b))}</b>
      <div class="num">Penetración ≈ <span class="rojo-t">${fPen(c.pen)}</span></div><div class="num">Secciones aprox. ${fmt(c.ra * 2000, 0)} / ${fmt(c.rb * 2000, 0)} mm · cota ${fmt(c.punto.y, 2)} m</div>
      <p>${c.pen > .1 ? 'Choque duro: las piezas se atraviesan. Hay que mover el trazado o el apoyo.' : 'Choque leve: revisar holguras y aislación.'}</p>`;
    [...$('chLista').querySelectorAll('button')].forEach(b => b.setAttribute('aria-current', +b.dataset.i === CH.sel));
    $('chLista').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
    if (volar) { // el dron se acerca al choque, mirándolo desde un costado y un poco arriba
      if (P.modo !== 'dron') ponerModo('dron', true); P.tercera = false;
      const dir = V(Math.sin(.7), 0, Math.cos(.7)), dist = Math.max(7, c.pen * 6 + 6), p1 = c.punto.clone().addScaledVector(dir, dist); p1.y += dist * .45;
      const to = c.punto.clone().sub(p1); const y1 = Math.atan2(-to.x, -to.z), t1 = Math.atan2(to.y, Math.hypot(to.x, to.z));
      let y0 = P.yaw; while (y1 - y0 > Math.PI) y0 += Math.PI * 2; while (y0 - y1 > Math.PI) y0 -= Math.PI * 2;
      viaje = { p0: P.pos.clone(), p1, y0, y1, t0: P.pitch, t1, k: 0 };
    }
  }
  $('bChoques').onclick = () => modoChoques(!CH.on);
  // ---------- despiece de la pala: la pala sola en un estudio, por conjuntos, con medidas y ficha ----------
  let TA = null;
  async function abrirTaller() {
    if (!palaLista) { aviso('La pala aún se está cargando. Prueba en unos segundos.'); return; }
    if (CH.on) await modoChoques(false); if (REV?.R.on) await modoRevision(false); if (ACT?.A.on) await modoActivos(false); if (destino) salirDestino(true); if (rayosX) ponerRayos(false);
    if (corte.on) $('bCorte').onclick();
    marcar([]); $('info').hidden = true; teclas.clear(); viaje = null;
    TA ||= crearDespiece({ renderer, box, wrap: palaWrap, piezas: piezas.filter(m => m.userData.grupo === 'pala'), alSalir: () => { $('bTaller').setAttribute('aria-pressed', false); reloj.getDelta(); } });
    if (location.search.includes('depurar')) window.tnTaller = TA;
    if (await TA.abrir()) { $('bTaller').setAttribute('aria-pressed', true); window.tnVisita?.('despiece-pala'); }
  }
  $('bTaller').onclick = () => TA?.T.on ? TA.cerrar() : abrirTaller();
  // ---------- revisión técnica: marcar elementos con errores, alertas o notas y sacar el informe (revision.js) ----------
  const obsLocal = (() => { const l = []; return { async listar() { return l; }, async guardar(o) { o = { ...o, id: o.id || 'o' + Date.now() }; const i = l.findIndex(x => x.id === o.id); if (i < 0) l.push(o); else l[i] = o; return o; }, async borrar(id) { const i = l.findIndex(x => x.id === id); if (i >= 0) l.splice(i, 1); } }; })();
  let REV = null;
  try {
    REV = crearRevision({ piezas, conjuntoDe, proyectar, sueloEn, camera, box, usuario, aviso, $, esc, fmt, obs: obs || obsLocal, wrapModelo: () => modeloWrap,
      zonaTerreno: p => zona(p.x, p.z) === 'rajo' ? 'Rajo · fondo' : zona(p.x, p.z) === 'meseta' ? 'Explanada' : 'Rajo · taludes',
      dibujar: () => { if (FX?.E.on) FX.render(); else renderer.render(scene, camera); }, irVista });
    if (location.search.includes('depurar')) window.tnRev = REV;
  } catch (e) { console.error(e); $('bRev').hidden = true; }
  function irVista(c) {
    if (destino) salirDestino(); if (P.modo !== 'dron') ponerModo('dron', true);
    P.tercera = false; $('bCam').setAttribute('aria-pressed', true);
    const y1 = c.y; let y0 = P.yaw; while (y1 - y0 > Math.PI) y0 += Math.PI * 2; while (y0 - y1 > Math.PI) y0 -= Math.PI * 2;
    viaje = { p0: P.pos.clone(), p1: V(...c.p), y0, y1, t0: P.pitch, t1: c.t, k: 0 };
  }
  async function modoRevision(on) {
    if (!REV) return;
    if (on) { if (CH.on) await modoChoques(false); if (ACT?.A.on) await ACT.poner(false); if (rayosX) ponerRayos(false); if (destino) salirDestino(true); $('info').hidden = true; }
    marcar([]); await REV.poner(on);
  }
  $('bRev').onclick = () => modoRevision(!REV?.R.on);
  // ---------- gestión de activos: ficha, documentos, mantenciones con semáforo, QR y exportar (activos.js) ----------
  const actLocal = (() => { const l = []; return { async listar() { return l; }, async guardar(a) { a = { ...a, id: a.id || 'a' + Date.now() }; const i = l.findIndex(x => x.clave === a.clave); if (i < 0) l.push(a); else l[i] = a; return a; }, async borrar(k) { const i = l.findIndex(x => x.clave === k); if (i >= 0) l.splice(i, 1); }, async subirDoc(f) { const r = 'm/' + f.name; docsLocal.set(r, URL.createObjectURL(f)); return r; }, async urlDoc(r) { return docsLocal.get(r); }, async borrarDoc(r) { docsLocal.delete(r); } }; })(), docsLocal = new Map();
  let ACT = null;
  try {
    ACT = crearActivos({ piezas, conjuntoDe, proyectar, camera, usuario, aviso, irVista, $, esc, fmt, api: activos || actLocal,
      ubicacionDe: (m, p) => REV?.zonaDe ? REV.zonaDe(p, m) : (zona(p.x, p.z) === 'meseta' ? 'Explanada' : 'Rajo') });
    if (location.search.includes('depurar')) { window.tnAct = ACT; window.tnPiezas = piezas; }
  } catch (e) { console.error(e); $('bAct').hidden = true; }
  async function modoActivos(on) {
    if (!ACT) return;
    if (on) { if (CH.on) await modoChoques(false); if (REV?.R.on) await REV.poner(false); if (rayosX) ponerRayos(false); if (destino) salirDestino(true); $('info').hidden = true; }
    marcar([]); await ACT.poner(on);
  }
  $('bAct').onclick = () => modoActivos(!ACT?.A.on);
  { const ma = location.hash.match(/activo=([^&]+)/); if (ma && ACT) setTimeout(() => ACT.abrirEnlace(decodeURIComponent(ma[1])), 1500); }
  // ---------- modelo propio: el usuario sube su IFC / FBX / GLB y lo recorre con todas las herramientas (propio.js) ----------
  const SITIO = V(330, MESETA, -380); // meseta libre al oriente de la explanada
  let PROPIO = null, faenaOculta = false;
  // con un modelo propio abierto se BORRA la faena de ejemplo (pala, pipe rack, equipos, torres): plataforma limpia,
  // libera memoria de video y solo trabaja el modelo del usuario. Para volver a la faena se recarga la página.
  const tirar = o => o.traverse(c => { c.geometry?.dispose?.(); for (const m of [].concat(c.material || [])) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose?.(); } });
  function borrarFaena() {
    faenaOculta = true; let hubo = false;
    for (const o of [...FAENA, ...torres]) {
      if (!o.parent) continue; hubo = true;
      const de = new Set(); o.traverse(c => de.add(c));
      for (let i = piezas.length - 1; i >= 0; i--) if (de.has(piezas[i])) piezas.splice(i, 1);
      for (let i = suelos.length - 1; i >= 0; i--) if (de.has(suelos[i])) suelos.splice(i, 1);
      o.parent.remove(o); tirar(o);
    }
    for (const k of Object.keys(conjuntos)) if (k !== 'propio') { delete conjuntos[k]; hubo = true; }
    if (hubo) { rehacerSolidos(); armarEtiquetas(); }
  }
  // lo que aún se estaba descargando también se borra apenas llega
  setInterval(() => { if (faenaOculta) borrarFaena(); }, 2000);
  function quitarPropio() {
    if (!PROPIO) return; if (REV?.R.on) modoRevision(false); if (ACT?.A.on) modoActivos(false);
    scene.remove(PROPIO.grupo);
    for (const m of PROPIO.piezas) { const i = piezas.indexOf(m); if (i >= 0) piezas.splice(i, 1); m.geometry.dispose(); m.material.dispose(); }
    delete conjuntos.propio; PROPIO = null; rehacerSolidos(); armarEtiquetas(); $('ppQuitar').hidden = true; $('ppFaena').hidden = !faenaOculta;
  }
  async function abrirPropio(file, guardarlo) {
    const est = $('ppEstado'), prog = $('prog'), av = t => { est.textContent = t; prog.hidden = false; prog.textContent = t; };
    try {
      const r = await cargarModeloPropio(file, { sitio: V(SITIO.x, sueloEn(SITIO.x, SITIO.z), SITIO.z), unidad: $('ppUnid').value, avance: av });
      quitarPropio(); marcar([]); if (rayosX) ponerRayos(false);
      PROPIO = r; scene.add(r.grupo); piezas.push(...r.piezas); borrarFaena();
      conjuntos.propio = { caja: new THREE.Box3().setFromObject(r.grupo), nombre: 'Tu modelo · ' + r.nombre.replace(/\.[^.]+$/, ''), lejos: 3000 };
      rehacerSolidos(); armarEtiquetas(); prog.hidden = true; $('ppQuitar').hidden = false; $('ppFaena').hidden = false;
      est.textContent = `Abierto: ${r.n} elementos · ${fmt(r.tam.x, 1)} × ${fmt(r.tam.z, 1)} × ${fmt(r.tam.y, 1)} m.`;
      $('dPropio').hidden = true; if (destino) salirDestino(); ponerModo('dron', true); irA('propio');
      aviso(`Tu modelo está en la meseta (${r.n} elementos). Usa las herramientas como en el resto de la faena; la revisión (R) lo ordena por nivel.`, 5000);
      window.tnVisita?.('modelo-propio');
      if (guardarlo && modelos) {
        try { av('Guardando en tu cuenta…'); await modelos.subir(await comprimir(file), file.name); prog.hidden = true; est.textContent += ' Guardado en tu cuenta.'; listarModelos(); }
        catch (e) { console.error(e); prog.hidden = true; aviso('Se abrió, pero no se pudo guardar en tu cuenta' + (/size|large|exceed/i.test(e.message || '') ? ': supera los 50 MB comprimido.' : '.')); }
      }
    } catch (e) { console.error(e); prog.hidden = true; est.textContent = 'No se pudo abrir: ' + (e.message || e); }
  }
  async function listarModelos() {
    const ul = $('ppLista'); if (!modelos) { ul.innerHTML = ''; return; }
    try {
      const l = await modelos.listar();
      ul.innerHTML = l.length ? '<li class="pptit">Guardados en tu cuenta</li>' + l.map(f => `<li><span>${esc(f.nombre)}<small>${f.bytes ? fmt(f.bytes / 1048576, 1) + ' MB · ' : ''}${new Date(f.fecha).toLocaleDateString('es-CL')}</small></span><button class="btn" data-abrir="${esc(f.ruta)}" data-n="${esc(f.nombre)}">Abrir</button><button class="btn sec" data-borrar="${esc(f.ruta)}" aria-label="Borrar ${esc(f.nombre)}">Borrar</button></li>`).join('') : '';
    } catch (e) { ul.innerHTML = ''; }
  }
  $('ppLista').onclick = async e => {
    const a = e.target.closest('[data-abrir]'), b = e.target.closest('[data-borrar]');
    if (a) { $('ppEstado').textContent = 'Descargando tu modelo…'; try { await abrirPropio(await descomprimir(await modelos.bajar(a.dataset.abrir), a.dataset.n), false); } catch (er) { $('ppEstado').textContent = 'No se pudo descargar el modelo.'; } }
    if (b && confirm('¿Borrar este modelo de tu cuenta?')) { try { await modelos.borrar(b.dataset.borrar); listarModelos(); } catch (er) { aviso('No se pudo borrar.'); } }
  };
  // subir un modelo propio es un servicio: la cuenta la habilita Tramo Norte (tabla bimsimu_habilitados)
  let habilitado = false;
  async function verHabilitado() {
    try { habilitado = !!(modelos && await modelos.habilitado()); } catch (e) { habilitado = false; }
    $('ppZona').hidden = $('ppUnidF').hidden = !habilitado; $('ppBloq').hidden = habilitado;
    const c = usuario?.email || '';
    $('ppMail').href = 'mailto:tramonorte.contacto@gmail.com?subject=' + encodeURIComponent('BIM-SIMU: quiero subir mi propio modelo') + '&body=' + encodeURIComponent(`Hola Tramo Norte:\n\nMe interesa cargar mi propio modelo en BIM-SIMU.\n\nCuenta BIM-SIMU: ${c}\nEmpresa: ${usuario?.meta?.empresa || ''}\nFormato (IFC / FBX / GLB) y tamaño aproximado: \nProyecto: \n\nGracias.`);
  }
  $('ppCod').onsubmit = async e => {
    e.preventDefault(); const c = $('ppCodigo').value.trim(), m = $('ppCodMsg'); if (!c || !modelos?.canjear) return;
    m.className = ''; m.textContent = 'Verificando…';
    try {
      const r = await modelos.canjear(c);
      if (!r?.ok) { m.className = 'mal'; m.textContent = r?.msg || 'Código no válido.'; return; }
      m.className = 'ok'; m.textContent = r.hasta ? `Listo. Acceso activo hasta el ${new Date(r.hasta + 'T12:00').toLocaleDateString('es-CL')}.` : 'Listo. Acceso activado.';
      window.tnVisita?.('codigo-acceso'); setTimeout(verHabilitado, 1200);
    } catch (er) { console.error(er); m.className = 'mal'; m.textContent = 'No se pudo verificar. Revisa tu conexión.'; }
  };
  $('bPropio').onclick = () => { $('dPropio').hidden = false; $('ppEstado').textContent = ''; verHabilitado(); listarModelos(); };
  $('ppCerrar').onclick = () => $('dPropio').hidden = true;
  $('ppFaena').onclick = () => { location.hash = ''; location.reload(); };
  $('ppQuitar').onclick = () => { quitarPropio(); aviso('Quitaste tu modelo de la escena. Sigue guardado en tu cuenta.', 2200); };
  $('ppArchivo').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f && habilitado) abrirPropio(f, true); };
  { const z = $('ppZona'); z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('sobre'); }); z.addEventListener('dragleave', () => z.classList.remove('sobre'));
    z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('sobre'); const f = e.dataTransfer.files[0]; if (f && habilitado) abrirPropio(f, true); }); }
  $('chLista').onclick = e => { const b = e.target.closest('button'); if (b) elegirChoque(+b.dataset.i, true); };
  $('chAnt').onclick = () => elegirChoque(CH.sel - 1, true); $('chSig').onclick = () => elegirChoque(CH.sel + 1, true); $('chX').onclick = () => modoChoques(false);
  function etiquetasChoques(t) {
    if (!CH.on || !CH.lista) return;
    for (const { el, c } of CH.etis) {
      const sel = c.n - 1 === CH.sel, d = camera.position.distanceTo(c.punto);
      if (!sel && d > 160) { el.style.display = 'none'; continue; }
      el.classList.toggle('sel', sel);
      proyectar(c.punto, el, sel ? `<span class="nro rojo">!</span>Interferencia ${c.n}<small>−${fPen(c.pen)}</small>` : `<span class="nro rojo">${c.n}</span>`);
      c.marca.material.opacity = sel ? .3 + .2 * Math.sin(t * 6) : .25;
    }
  }
  // medición
  let marcaA = null;
  function limpiarPuntoA() { if (marcaA) { grupoMed.remove(marcaA); marcaA = null; } }
  function punto(p) {
    if (!puntoA) { puntoA = p; marcaA = new THREE.Mesh(geoPunto, matPunto); marcaA.position.copy(p); marcaA.renderOrder = 10; grupoMed.add(marcaA); mostrarInfo('Medir', 'Primer punto marcado', 'Toca el segundo punto.'); return; }
    limpiarPuntoA(); nuevaMedida(puntoA, p); puntoA = null;
  }
  function nuevaMedida(a, b) {
    const g = new THREE.Group();
    const lin = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: AMB, depthTest: false })); lin.renderOrder = 10; g.add(lin);
    for (const p of [a, b]) { const s = new THREE.Mesh(geoPunto, matPunto); s.position.copy(p); s.renderOrder = 10; g.add(s); }
    grupoMed.add(g);
    const el = document.createElement('div'); el.className = 'med'; $('etis').appendChild(el);
    const d = a.distanceTo(b), hz = Math.hypot(b.x - a.x, b.z - a.z), dv = b.y - a.y; el.textContent = fmt(d) + ' m';
    medidas.push({ a, b, g, el, mid: a.clone().lerp(b, .5) });
    mostrarInfo('Medida ' + medidas.length, fmt(d) + ' m', `Horizontal ${fmt(hz)} m · desnivel ${dv >= 0 ? '+' : '−'}${fmt(Math.abs(dv))} m`);
  }
  function borrarMedidas() { for (const m of medidas) { grupoMed.remove(m.g); m.el.remove(); } medidas.length = 0; limpiarPuntoA(); puntoA = null; }
  $('bBorrar').onclick = () => { borrarMedidas(); $('info').hidden = true; };

  // ---------- etiquetas de los equipos ----------
  let etiquetas = [];
  function armarEtiquetas() {
    etiquetas.forEach(e => e.el.remove());
    etiquetas = Object.entries(conjuntos).filter(([k]) => !faenaOculta || k === 'propio').map(([k, c]) => { const el = document.createElement('div'); el.className = 'eti glass' + (c.alto ? ' chica' : ''); el.onclick = () => { if (destino) elegirPlano(k); }; $('etis').appendChild(el); const p = c.caja.getCenter(V()); p.y = c.caja.max.y + (c.alto || 2); return { el, p, c, k }; });
    try { if (destino) armarPlano(); } catch (e) { } // al arrancar la vista general aún no existe
  }
  armarEtiquetas();
  const tmp = V();
  function proyectar(p, el, extra) {
    tmp.copy(p).project(camera);
    if (tmp.z > 1 || tmp.x < -1.2 || tmp.x > 1.2 || tmp.y < -1.2 || tmp.y > 1.2) { el.style.display = 'none'; return; }
    const py = (1 - tmp.y) / 2 * box.clientHeight; if (py < 84) { el.style.display = 'none'; return; }
    el.style.display = ''; el.style.left = (tmp.x + 1) / 2 * box.clientWidth + 'px'; el.style.top = (1 - tmp.y) / 2 * box.clientHeight + 'px';
    if (extra) el.innerHTML = extra;
  }

  // ---------- ir a ----------
  function irA(q) {
    let p1, y1, t1; if (q !== 'propio' && faenaOculta) { aviso('La faena de ejemplo se quitó para trabajar solo con tu modelo. Para volver, usa "Volver a la faena de ejemplo" en Tu propio modelo.', 4000); return; }
    if (q === 'general') { ponerModo('dron', true); p1 = V(0, 85, 150); y1 = 0; t1 = -.5; }
    else if (q === 'planta') { p1 = V(-112, 0, PL.z + 12); p1.y = sueloEn(p1.x, p1.z) + (P.modo === 'dron' ? 30 : 0); y1 = -1.12; t1 = P.modo === 'dron' ? -.25 : .1; if (P.modo === 'auto') AUTO.pos.copy(p1); }
    else {
      const c = conjuntos[q]; if (!c) { aviso('La pala aún se está cargando.'); return; }
      const ctr = c.caja.getCenter(V()), s = c.caja.getSize(V()), dist = Math.max(s.x, s.z) * .75 + 10;
      const dir = V(0 - ctr.x, 0, 62 - ctr.z).normalize(); p1 = ctr.clone().addScaledVector(dir, dist); p1.y = sueloEn(p1.x, p1.z) + (P.modo === 'dron' ? Math.max(8, s.y * .7, q === 'propio' ? Math.max(s.x, s.z) * .3 : 0) : 0); if (P.modo === 'auto') AUTO.pos.copy(p1);
      if (P.modo !== 'dron') { while (choca(p1.x, p1.z, .6) && dist < 200) p1.addScaledVector(dir, 2); }
      const to = ctr.clone().sub(p1); y1 = Math.atan2(-to.x, -to.z); t1 = P.modo === 'dron' ? -.25 : .08;
    }
    let y0 = P.yaw; while (y1 - y0 > Math.PI) y0 += Math.PI * 2; while (y0 - y1 > Math.PI) y0 -= Math.PI * 2;
    viaje = { p0: P.pos.clone(), p1, y0, y1, t0: P.pitch, t1, k: 0 };
  }
  $('irA').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.ir === 'general') vistaGeneral(); else { if (destino) salirDestino(); irA(b.dataset.ir); } };

  // ---------- vista general (T): mira la faena desde arriba y toca un punto para viajar ----------
  let destino = null;
  function vistaGeneral() {
    if (destino) return;
    destino = { modo: P.modo === 'dron' ? 'pie' : P.modo, pos: P.pos.clone(), yaw: P.yaw, pitch: P.pitch, tercera: P.tercera };
    ponerModo('dron', true); P.tercera = false;
    // encuadra el rajo y todo el emplazamiento; el plano ocupa la derecha, así que la cámara se corre a ese lado
    const caja = new THREE.Box3(); for (const c of Object.values(conjuntos)) caja.union(c.caja); if (caja.isEmpty()) caja.set(V(-RT, 0, -RT), V(RT, MESETA, RT));
    caja.expandByVector(V(15, 0, 15));
    const ctr = caja.getCenter(V()), sz = caja.getSize(V()), T = -1.08, vf = THREE.MathUtils.degToRad(camera.fov) / 2, hf = Math.atan(Math.tan(vf) * camera.aspect);
    const W = box.clientWidth, ancho = W > 760 ? 1 - 480 / W : 1, corre = W > 760 ? 155 / (W / 2) : 0; // libre entre la barra de herramientas (80 px) y el plano (400 px)
    const dist = Math.max(sz.x / (2 * Math.tan(hf) * ancho), sz.z * .75 / Math.tan(vf));
    const p1 = ctr.clone().add(V(0, Math.sin(-T) * dist, Math.cos(-T) * dist)); p1.x += Math.tan(hf) * dist * corre;
    viaje = { p0: P.pos.clone(), p1, y0: P.yaw, y1: 0, t0: P.pitch, t1: T, k: 0 };
    $('simu').classList.add('en-destino'); $('destino').hidden = false; $('plano').hidden = false; armarPlano(); elegirPlano(planoSel || 'planta');
  }
  function salirDestino(volver) {
    if (!destino) return; const d = destino; destino = null;
    $('simu').classList.remove('en-destino'); $('destino').hidden = true; $('plano').hidden = true;
    if (volver) { ponerModo(d.modo, true); P.tercera = d.tercera; viaje = { p0: P.pos.clone(), p1: d.pos, y0: P.yaw, y1: d.yaw, t0: P.pitch, t1: d.pitch, k: 0 }; }
    return d;
  }
  function viajarA(pt) {
    const d = salirDestino(); const p = aZona(V(pt.x, 0, pt.z));
    for (let i = 0; i < 60 && choca(p.x, p.z, 1.4); i++) p.add(V(0, 0, 2)); // fuera de los equipos
    p.y = sueloEn(p.x, p.z);
    const desde = P.pos.clone();
    P.modo = 'dron'; ponerModo(d.modo, true); P.tercera = d.tercera; P.pos.copy(desde);
    if (P.modo === 'auto') { AUTO.pos.copy(p); }
    const to = (zona(p.x, p.z) === 'meseta' ? V(0, 0, PL.z - 200) : V(0, 0, 0)).sub(p); const y1 = Math.abs(to.x) + Math.abs(to.z) > 1 ? Math.atan2(-to.x, -to.z) : P.yaw;
    viaje = { p0: desde, p1: p, y0: P.yaw, y1, t0: P.pitch, t1: -.05, k: 0 };
    marcaDestino.position.set(p.x, .05, p.z); marcaDestino.visible = true; setTimeout(() => marcaDestino.visible = false, 1600);
  }
  const marcaDestino = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.5, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: .9, depthTest: false }));
  marcaDestino.visible = false; marcaDestino.renderOrder = 11; scene.add(marcaDestino);
  $('bDestinoX').onclick = () => salirDestino(true);

  // ---------- plano interactivo de la vista general ----------
  const INFO = {
    rajo: { t: 'Rajo abierto', tipo: 'Mina', d: 'Rajo de 7 bancos con camino de acarreo en rampa. Aquí trabaja la pala.' },
    planta: { t: 'Pipe rack', tipo: 'Estructura · modelo BIM de Revit', d: 'Rack de acero que lleva tuberías de proceso y bandejas eléctricas siguiendo la pendiente del terreno. Toca cualquier pieza para ver su categoría y material.' },
    pala: { tipo: 'Equipo de carguío', d: 'Pala de cable que carga el material tronado. Su maniobra se ve animada en el rajo.' },
    perfo: { tipo: 'Perforación', d: 'Perfora los tiros de tronadura en los bancos.' },
    'eq-cargador': { tipo: 'Equipo de carguío', d: 'Apoyo al carguío y limpieza de frentes de trabajo.' },
    'eq-motoniveladora': { tipo: 'Servicios mina', d: 'Mantiene los caminos y la explanada en buen estado.' },
    'eq-camion-cama-baja': { tipo: 'Transporte', d: 'Traslada equipos pesados entre frentes de trabajo.' },
    'eq-correa': { tipo: 'Transporte de mineral', d: 'Correa transportadora con polines que lleva el mineral hacia el proceso.' },
    'eq-contenedor': { tipo: 'Instalaciones de faena', d: 'Oficina, bodega y sala de cambio del frente de trabajo.' },
    'eq-torre': { tipo: 'Energía', d: 'Línea eléctrica de alta tensión que alimenta la faena (4 torres).' },
  };
  const COLOR_PLANO = { rajo: 'rgba(150,132,108,.35)', planta: '#4e6886', pala: '#1d1d1f', perfo: '#c0392b', 'eq-correa': '#7d8a96', 'eq-torre': '#9aa4ae', 'eq-contenedor': '#3e7cb1' };
  let planoItems = [], planoSel = null, planoHit = [];
  const pc = $('planoC'), px = pc.getContext('2d');
  function armarPlano() {
    const rajo = { caja: new THREE.Box3(V(-RT, 0, -RT), V(RT, 0, RT)), nombre: 'Rajo abierto' };
    planoItems = [{ k: 'rajo', c: rajo }, ...Object.entries(conjuntos).map(([k, c]) => ({ k, c }))];
    $('pLista').innerHTML = planoItems.map((it, i) => `<li><button data-k="${it.k}"><span class="nro" style="background:${COLOR_PLANO[it.k] && it.k !== 'rajo' ? COLOR_PLANO[it.k] : '#1d1d1f'}">${i + 1}</span>${esc(INFO[it.k]?.t || it.c.nombre)}<small>${esc(INFO[it.k]?.tipo || '')}</small></button></li>`).join('');
    dibujarPlano();
  }
  $('pLista').onclick = e => { const b = e.target.closest('button'); if (b) elegirPlano(b.dataset.k); };
  function elegirPlano(k) {
    const it = planoItems.find(i => i.k === k) || planoItems[1] || planoItems[0]; if (!it) return; planoSel = it.k;
    const inf = INFO[it.k] || {}, c = it.c.caja, s = c.getSize(V()), ctr = c.getCenter(V()), d = Math.hypot(ctr.x - (destino?.pos.x ?? P.pos.x), ctr.z - (destino?.pos.z ?? P.pos.z));
    const med = it.k === 'rajo' ? `Diámetro ${fmt(RT * 2, 0)} m · profundidad ${fmt(MESETA, 0)} m` : `${fmt(Math.max(s.x, s.z), 1)} × ${fmt(Math.min(s.x, s.z), 1)} × ${fmt(s.y, 1)} m (largo × ancho × alto)`;
    $('pInfo').innerHTML = `<div class="k">${esc(inf.tipo || 'Elemento')}</div><b>${esc(inf.t || it.c.nombre)}</b><p>${esc(inf.d || '')}</p><div class="num">${med}</div><div class="num">Cota ${fmt(c.min.y, 1)} m · a ${fmt(d, 0)} m de donde estabas</div>
      <div class="acc2"><button class="btn" id="pIr">Ir aquí</button>${it.k === 'rajo' ? '' : '<button class="btn sec" id="pDron">Ver con el dron</button>'}</div>`;
    $('pIr').onclick = () => { const p = it.k === 'rajo' ? V(20, 0, 60) : V(ctr.x, 0, c.max.z + 8); viajarA(p); };
    if ($('pDron')) $('pDron').onclick = () => { salirDestino(); ponerModo('dron', true); irA(it.k); };
    [...$('pLista').querySelectorAll('button')].forEach(b => b.setAttribute('aria-current', b.dataset.k === planoSel));
    $('pLista').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
    dibujarPlano();
  }
  function dibujarPlano() {
    if ($('plano').hidden || !planoItems.length || !pc.clientWidth) return;
    const W = pc.clientWidth, H = pc.clientHeight, dpr = Math.min(devicePixelRatio, 2); if (pc.width !== Math.round(W * dpr)) { pc.width = Math.round(W * dpr); pc.height = Math.round(H * dpr); }
    const b = new THREE.Box3(); planoItems.forEach(i => { if (i.k !== 'rajo') b.union(i.c.caja); }); if (b.isEmpty()) b.copy(planoItems[0].c.caja); b.expandByVector(V(30, 0, 30));
    const k = Math.min(W / (b.max.x - b.min.x), H / (b.max.z - b.min.z)), ox = (W - (b.max.x - b.min.x) * k) / 2, oz = (H - (b.max.z - b.min.z) * k) / 2;
    const X = x => ox + (x - b.min.x) * k, Z = z => oz + (z - b.min.z) * k;
    px.setTransform(dpr, 0, 0, dpr, 0, 0); px.clearRect(0, 0, W, H);
    // rajo con sus bancos, explanada y camino
    px.fillStyle = 'rgba(201,185,159,.55)'; px.beginPath(); px.arc(X(0), Z(0), RT * k, 0, 7); px.fill();
    px.strokeStyle = 'rgba(120,108,92,.35)'; px.lineWidth = 1; for (let i = 0; i <= 7; i++) { px.beginPath(); px.arc(X(0), Z(0), (PISO + (RT - PISO) * i / 7) * k, 0, 7); px.stroke(); }
    px.fillStyle = 'rgba(160,140,115,.6)'; for (const [x, z, r] of acopios) { px.beginPath(); px.arc(X(x), Z(z), r * k, 0, 7); px.fill(); }
    // escala gráfica de 100 m
    { const L = 50 * k; px.strokeStyle = '#1d1d1f'; px.lineWidth = 2; px.beginPath(); px.moveTo(10, H - 12); px.lineTo(10 + L, H - 12); px.stroke(); px.fillStyle = '#1d1d1f'; px.font = '600 10px Poppins, sans-serif'; px.fillText('50 m', 12, H - 17); }
    // terreno del pipe rack
    if (conjuntos.planta) { const c = conjuntos.planta.caja; px.fillStyle = 'rgba(214,200,174,.9)'; px.fillRect(X(c.min.x) - 8, Z(c.min.z) - 8, (c.max.x - c.min.x) * k + 16, (c.max.z - c.min.z) * k + 16); }
    px.fillText('N ↑', W - 28, 16);
    planoHit = [];
    planoItems.forEach((it, i) => {
      if (it.k === 'rajo') { const cx = Math.min(W - 12, Math.max(12, X(0))), cy = Math.min(H - 12, Math.max(12, Z(0))); planoHit.push({ k: it.k, x: cx, y: cy, w: 30, h: 30, n: i + 1 }); if (cy !== Z(0)) { px.fillStyle = '#6e6e73'; px.font = '600 10px Poppins, sans-serif'; px.textAlign = 'center'; px.fillText(cy < Z(0) ? 'Rajo ↓' : 'Rajo ↑', cx, cy < Z(0) ? cy - 12 : cy + 20); px.textAlign = 'start'; } return; }
      const c = it.c.caja, x0 = X(c.min.x), y0 = Z(c.min.z), w = Math.max(3, (c.max.x - c.min.x) * k), h = Math.max(3, (c.max.z - c.min.z) * k), sel = it.k === planoSel;
      px.fillStyle = sel ? '#ffb020' : COLOR_PLANO[it.k] || '#6e6e73'; px.globalAlpha = sel ? 1 : .85; px.fillRect(x0, y0, w, h); px.globalAlpha = 1;
      if (sel) { px.strokeStyle = '#1d1d1f'; px.lineWidth = 1.5; px.strokeRect(x0 - 2, y0 - 2, w + 4, h + 4); }
      planoHit.push({ k: it.k, x: x0 + w / 2, y: y0 + h / 2, w, h, n: i + 1 });
    });
    // números (encima de todo) y tu posición
    for (const p of planoHit) { const sel = p.k === planoSel; px.fillStyle = sel ? '#ffb020' : '#1d1d1f'; px.beginPath(); px.arc(p.x, p.y, 8, 0, 7); px.fill(); px.fillStyle = sel ? '#1d1d1f' : '#fff'; px.font = '700 9.5px Poppins, sans-serif'; px.textAlign = 'center'; px.textBaseline = 'middle'; px.fillText(p.n, p.x, p.y + .5); px.textAlign = 'start'; px.textBaseline = 'alphabetic'; }
    const yo = destino ? destino.pos : P.pos; px.save(); px.translate(X(yo.x), Z(yo.z)); px.rotate(-(destino ? destino.yaw : P.yaw));
    px.fillStyle = '#ffb020'; px.strokeStyle = '#1d1d1f'; px.lineWidth = 1.5; px.beginPath(); px.moveTo(0, -8); px.lineTo(6, 6); px.lineTo(0, 3); px.lineTo(-6, 6); px.closePath(); px.fill(); px.stroke(); px.restore();
  }
  pc.addEventListener('click', e => {
    const r = pc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let mejor = null, md = 1e9;
    for (const p of planoHit) { const dn = Math.hypot(p.x - x, p.y - y); const dentro = p.r ? dn < p.r : Math.abs(p.x - x) < p.w / 2 + 3 && Math.abs(p.y - y) < p.h / 2 + 3; const sc = dn < 11 ? dn - 100 : dentro ? (p.r ? p.r : Math.max(p.w, p.h)) : 1e9; if (sc < md) { md = sc; mejor = p; } }
    if (mejor) elegirPlano(mejor.k);
  });

  // ---------- cámara primera / tercera persona ----------
  function camaraToggle() { if (destino) return; P.tercera = !P.tercera; $('bCam').setAttribute('aria-pressed', !P.tercera); aviso(P.tercera ? 'Cámara en tercera persona.' : 'Cámara en primera persona.', 1500); }
  $('bCam').onclick = camaraToggle;

  // ---------- hora del día ----------
  let hora = 13, noche = false; const solDir = SOL_DIR.clone();
  const cFog = new THREE.Color(), DIA = new THREE.Color(0xd6ccbb), NOCHE = new THREE.Color(0x141b24);
  function ponerHora(h) {
    hora = h; const a = (h - 6) / 12 * Math.PI, el = Math.sin(a), k = Math.max(0, Math.min(1, el * 1.6 + .08));
    solDir.set(Math.cos(a) * 120, Math.max(8, el * 130), 40);
    sol.intensity = 2.6 * Math.max(0, Math.min(1, el * 2)); sol.color.setHSL(.09, .6 * (1 - k) + .25, .55 + .3 * k);
    cielo.intensity = .12 + .98 * k; scene.backgroundIntensity = .06 + .94 * k; scene.environmentIntensity = .08 + .62 * k;
    renderer.toneMappingExposure = .75 + .3 * k;
    if (paisaje) scene.environment = paisaje.actualizar(solDir, k);
    scene.fog.color.copy(cFog.copy(NOCHE).lerp(DIA, k)); if (paisaje) scene.fog.color.lerp(paisaje.uHaze.value, .5);
    noche = k < .35; torres.forEach(t => t.userData.encender(noche));
    const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    $('horaT').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; $('rHora').value = h;
    hud();
  }
  $('rHora').oninput = e => ponerHora(+e.target.value);
  $('bHora').onclick = () => { const o = $('pHora').hidden; $('pHora').hidden = !o; $('pCorte').hidden = true; $('bHora').setAttribute('aria-pressed', o); $('bCorte').setAttribute('aria-pressed', corte.on); };

  // ---------- corte horizontal ----------
  const corte = { on: false, h: 6, base: 0, plano: new THREE.Plane(V(0, -1, 0), 6) };
  function aplicarCorte() {
    corte.base = zona(P.pos.x, P.pos.z) === 'meseta' || P.pos.y > 60 ? MESETA : 0;
    corte.plano.constant = corte.base + corte.h; const pl = corte.on ? [corte.plano] : null;
    for (const m of piezas) { m.material.clippingPlanes = pl; m.material.clipShadows = true; m.material.needsUpdate = true; }
    $('corteT').textContent = fmt(corte.h, 1) + ' m';
  }
  $('rCorte').oninput = e => { corte.h = +e.target.value; aplicarCorte(); };
  $('bCorte').onclick = () => {
    corte.on = !corte.on; $('pCorte').hidden = !corte.on; $('pHora').hidden = true; $('bHora').setAttribute('aria-pressed', false);
    $('bCorte').setAttribute('aria-pressed', corte.on); aplicarCorte();
    if (corte.on) aviso('Corte activo: mueve la barra para cortar los equipos a esa altura.', 2600);
  };

  // ---------- foto y pantalla completa ----------
  const simuEl = $('simu');
  // modo foto: la cámara queda quieta y se suman cuadros con sombras suaves y oclusión hasta parecer un render
  function bajarFoto() {
    if (FX?.E.foto) FX.mostrarFoto(); else if (FX?.E.on) FX.render(); else renderer.render(scene, camera);
    const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `bim-simu-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`; a.click(); aviso('Foto guardada en tus descargas.', 2000);
  }
  function modoFoto(on) {
    if (on && !FX) { bajarFoto(); return; }
    if (on === !!FX.E.foto) return;
    if (on) { teclas.clear(); viaje = null; marcar([]); $('info').hidden = true; FX.empezarFoto(tactil ? 32 : 64); $('pFoto').hidden = false; simuEl.classList.add('en-foto'); window.tnVisita?.('modo-foto'); }
    else { FX.terminarFoto(); $('pFoto').hidden = true; simuEl.classList.remove('en-foto'); }
  }
  $('bFoto').onclick = () => modoFoto(true);
  $('foBajar').onclick = bajarFoto; $('foX').onclick = () => modoFoto(false);
  $('bPantalla').onclick = () => {
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    if (fs) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (simuEl.requestFullscreen || simuEl.webkitRequestFullscreen)?.call(simuEl);
  };
  addEventListener('fullscreenchange', () => $('bPantalla').setAttribute('aria-pressed', !!document.fullscreenElement));

  // ---------- panel de teclas según el modo ----------
  const K = t => `<kbd>${t}</kbd>`;
  function hud() {
    const h = $('hudK'); if (!h) return;
    h.innerHTML = {
      pie: `${K('W A S D')} caminar · ${K('Shift')} correr · ${K('Espacio')} saltar · ${K('C')} ${P.agachado ? 'levantarse' : 'agacharse'} · ${K('F')} subir a la camioneta · ${K('V')} cámara · ${K('T')} vista general`,
      auto: `${K('W S')} acelerar y frenar · ${K('A D')} girar · ${K('Espacio')} freno de mano · ${K('F')} bajarse · ${K('L')} luces ${focos || (focosAuto && noche) ? 'on' : 'off'}${focosAuto ? ' (auto)' : ''} · ${K('B')} baliza ${baliza ? 'on' : 'off'} · ${K('V')} cámara`,
      dron: `${K('W A S D')} volar · ${K('E')} subir · ${K('Q')} bajar · ${K('Shift')} rápido · ${K('V')} cámara · ${K('1')} aterrizar`
    }[P.modo];
  }
  $('hudX').onclick = () => { $('hudK').hidden = !$('hudK').hidden; $('hudX').setAttribute('aria-label', $('hudK').hidden ? 'Mostrar teclas' : 'Ocultar teclas'); $('hudX').textContent = $('hudK').hidden ? '?' : '×'; };


  // ---------- mapa ----------
  const mc = $('mapaC'), mx = mc.getContext('2d'); let mapaT = 0;
  let ESC = 170, MC = V();
  function vistaMapa() { if (zona(P.pos.x, P.pos.z) === 'meseta' || (P.modo === 'dron' && Math.hypot(P.pos.x, P.pos.z) > PISO + 40)) { ESC = 290; MC.set(0, 0, PL.z + 40); } else { ESC = 170; MC.set(0, 0, 0); } }
  function dibujarMapa() {
    vistaMapa();
    const W = mc.clientWidth, dpr = Math.min(devicePixelRatio, 2); if (mc.width !== W * dpr) { mc.width = mc.height = W * dpr; }
    const k = W / (ESC * 2), X = x => (x - MC.x + ESC) * k, Z = z => (z - MC.z + ESC) * k;
    mx.setTransform(dpr, 0, 0, dpr, 0, 0); mx.clearRect(0, 0, W, W);
    mx.fillStyle = 'rgba(201,185,159,.55)'; mx.beginPath(); mx.arc(X(0), Z(0), PISO * k, 0, 7); mx.fill();
    mx.strokeStyle = 'rgba(120,108,92,.5)'; mx.lineWidth = 1; mx.beginPath(); mx.arc(X(0), Z(0), RT * k, 0, 7); mx.stroke();
    mx.fillStyle = 'rgba(120,108,92,.45)'; mx.fillRect(X(-3), Z(-PISO), 14 * k, PISO * 2 * k);
    mx.fillStyle = 'rgba(160,140,115,.6)'; for (const [x, z, r] of acopios) { mx.beginPath(); mx.arc(X(x), Z(z), r * k, 0, 7); mx.fill(); }
    for (const [q, col] of [['planta', '#4e6886'], ['rack', '#c9a40f'], ['pala', '#1d1d1f']]) { const c = conjuntos[q]; if (!c) continue; mx.fillStyle = col; mx.fillRect(X(c.caja.min.x), Z(c.caja.min.z), (c.caja.max.x - c.caja.min.x) * k, (c.caja.max.z - c.caja.min.z) * k); }
    mx.save(); mx.translate(X(P.pos.x), Z(P.pos.z)); mx.rotate(-P.yaw);
    mx.fillStyle = 'rgba(255,176,32,.28)'; mx.beginPath(); mx.moveTo(0, 0); mx.arc(0, 0, 26, -Math.PI / 2 - .5, -Math.PI / 2 + .5); mx.fill();
    mx.fillStyle = '#ffb020'; mx.strokeStyle = '#1d1d1f'; mx.lineWidth = 1.5; mx.beginPath(); mx.moveTo(0, -7); mx.lineTo(5, 5); mx.lineTo(0, 2.5); mx.lineTo(-5, 5); mx.closePath(); mx.fill(); mx.stroke(); mx.restore();
  }
  $('mapa').addEventListener('click', e => {
    const r = mc.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * ESC * 2 - ESC + MC.x, z = (e.clientY - r.top) / r.height * ESC * 2 - ESC + MC.z;
    const p1 = aZona(V(x, 0, z)); if (P.modo === 'dron') p1.y = Math.max(P.pos.y, p1.y + 10);
    if (P.modo !== 'dron' && choca(p1.x, p1.z, .6)) { aviso('Ahí hay un equipo. Toca un punto libre o cambia a dron.'); return; }
    if (P.modo === 'auto') AUTO.pos.copy(p1);
    viaje = { p0: P.pos.clone(), p1, y0: P.yaw, y1: P.yaw, t0: P.pitch, t1: P.pitch, k: 0 };
  });

  // ---------- compartir y guardar ----------
  const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100;
  function estado() {
    const e = { m: P.modo, p: [r1(P.pos.x), r1(P.pos.y), r1(P.pos.z)], y: r2(P.yaw), t: r2(P.pitch) };
    if (aislado) e.i = [...aislado]; else if (ocultas.size) e.h = [...ocultas];
    if (rayosX) e.x = 1;
    if (hora !== 13) e.o = r2(hora);
    if (!P.tercera) e.c = 1;
    if (medidas.length) e.d = medidas.map(m => [m.a.x, m.a.y, m.a.z, m.b.x, m.b.y, m.b.z].map(r2));
    return e;
  }
  function aplicar(e) {
    try {
      if (e.m && NOMBRE_MODO[e.m]) ponerModo(e.m, true);
      if (e.p) P.pos.set(+e.p[0] || 0, +e.p[1] || 0, +e.p[2] || 0); if (isFinite(e.y)) P.yaw = +e.y; if (isFinite(e.t)) P.pitch = +e.t;
      borrarMedidas(); (e.d || []).slice(0, 50).forEach(d => nuevaMedida(V(+d[0], +d[1], +d[2]), V(+d[3], +d[4], +d[5])));
      ponerRayos(!!e.x);
      if (isFinite(e.o)) ponerHora(Math.max(0, Math.min(24, +e.o)));
      P.tercera = !e.c; $('bCam').setAttribute('aria-pressed', !!e.c);
      if ((e.i || e.h) && !palaLista) pendiente = { i: e.i, h: e.h };
      aplicarVis(e); $('info').hidden = true;
    } catch (err) { aviso('No se pudo abrir esa vista.'); }
  }
  function aplicarVis(e) {
    if (Array.isArray(e.i)) aislar(e.i.map(Number).filter(i => piezas[i]));
    else if (Array.isArray(e.h)) { mostrarTodo(); e.h.map(Number).forEach(i => { if (piezas[i]) { piezas[i].visible = false; ocultas.add(i); } }); rehacerSolidos(); }
  }
  const b64 = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const de64 = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
  $('bCompartir').onclick = () => {
    const url = location.origin + location.pathname + '#vista=' + b64(JSON.stringify(estado()));
    $('iEnlace').value = url; $('dComp').hidden = false; $('iEnlace').select();
  };
  $('bCopiar').onclick = async () => { try { await navigator.clipboard.writeText($('iEnlace').value); aviso('Enlace copiado.', 1800); } catch (e) { $('iEnlace').select(); aviso('Selecciona el enlace y cópialo.', 2400); } };
  $('bCerrarC').onclick = () => $('dComp').hidden = true;
  $('bGuardar').onclick = async () => {
    try { await guardar({ ...estado(), f: new Date().toISOString() }); usuario.datos = estado(); aviso('Sesión guardada. Podrás retomarla la próxima vez que entres.'); }
    catch (e) { aviso('No se pudo guardar la sesión. Revisa tu conexión.'); }
  };

  // ---------- ayuda y arranque ----------
  $('bAyuda').onclick = () => { $('dAyuda').hidden = false; $('bEmpezar').focus(); };
  $('bEmpezar').onclick = () => { $('dAyuda').hidden = true; try { localStorage.setItem('bimsimu-ayuda', '1'); } catch (e) { } };
  if (usuario.datos) { $('bRetomar').hidden = false; $('bRetomar').onclick = () => { aplicar(usuario.datos); $('dAyuda').hidden = true; aviso('Retomaste tu sesión guardada.'); }; }
  let vista = null; const mh = location.hash.match(/vista=([\w-]+)/); if (mh) { try { vista = JSON.parse(de64(mh[1])); } catch (e) { } }
  let vioAyuda = false; try { vioAyuda = !!localStorage.getItem('bimsimu-ayuda'); } catch (e) { }
  if (vista) { aplicar(vista); aviso('Abriste una vista compartida.'); }
  else if (!vioAyuda || usuario.datos) $('dAyuda').hidden = false;
  ponerModo(P.modo, true); rehacerSolidos();

  // ---------- calidad automática: mide los primeros segundos y baja la resolución si el equipo no da ----------
  let cal = { n: 0, t: 0, nivel: 0, listo: false };
  function calidad(dt) {
    if (cal.listo || !palaLista || document.hidden) return;
    cal.n++; cal.t += dt; if (cal.n < 120) return;
    const fps = cal.n / cal.t; cal.n = 0; cal.t = 0;
    if (fps < 28 && FX?.E.on) { FX.poner(false); aviso('Ajustamos los efectos a tu equipo para que el recorrido vaya fluido.', 2600); return; }
    if (fps < 28 && cal.nivel < 2) {
      cal.nivel++;
      if (cal.nivel === 1) renderer.setPixelRatio(1);
      if (cal.nivel === 2) { renderer.setPixelRatio(.8); renderer.shadowMap.enabled = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
      const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false);
      aviso('Ajustamos la calidad a tu equipo para que el recorrido vaya fluido.', 2600);
    } else cal.listo = true;
  }
  // cielo físico, cordillera y piedras/matorrales en la meseta (fuera de la explanada, el camino y los acopios)
  paisaje = crearPaisaje({ scene, renderer, sueloEn, MESETA, RT, PISO, libre: (x, z) => {
    if (x > -350 && x < 175 && z > -595 && z < -210) return false; // explanada, pipe rack y línea eléctrica
    if (Math.hypot(x, z) < PISO + 2 && x > -10 && x < 18) return false; // camino de acarreo
    return !acopios.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar + 3);
  } });
  paisaje.alCargar(() => ponerHora(hora));
  // efectos de cámara (brillo y color) en computadores; el modo foto funciona en todos
  let FX = null; try { FX = crearEfectos({ renderer, scene, camera, sol, box }); FX.poner(!tactil && !location.search.includes('sinfx')); FX.tam(box.clientWidth, box.clientHeight); } catch (e) { console.error(e); FX = null; }
  if (location.search.includes('depurar')) window.tnFX = FX;
  if (location.search.includes('depurar')) window.tnPaisaje = paisaje;
  ponerHora(13); hud();

  new ResizeObserver(() => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); TA?.tam(); FX?.tam(w, h); }).observe(box);
  const reloj = new THREE.Clock(); let chipT = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(reloj.getDelta(), .1);
    if (TA?.T.on) { TA.render(dt); return; } // despiece: solo la pala en el estudio
    if (FX?.E.foto) { // modo foto: cámara fija, se va afinando la imagen
      const F = FX.E.foto; if (F.n < F.total) { const k = FX.pasoFoto(); $('foBar').style.width = Math.round(k * 100) + '%'; $('foT').textContent = k < 1 ? `Calculando la luz… ${Math.round(k * 100)} %` : 'Listo: imagen terminada'; } else FX.mostrarFoto();
      return;
    }
    paso(dt); camara(dt);
    { const nr = destino || P.modo === 'dron' ? .6 : .1; if (camera.near !== nr) { camera.near = nr; camera.updateProjectionMatrix(); } } // más precisión de profundidad en vistas altas (terreno del rack sobre la meseta)
    polvo.actualizar(dt, camera, box.clientHeight, Math.max(.15, scene.backgroundIntensity));
    if (!location.search.includes("sinespejo")) auto.userData.real?.userData.espejos(renderer, scene, camera, dt);
    paisaje.seguir(camera);
    scene.background.copy(paisaje.ponerBruma(scene.fog.color, FX?.E.on ? null : renderer.toneMappingExposure)); // horizonte del cielo = bruma del terreno
    if (FX?.E.on) FX.render(); else renderer.render(scene, camera);
    for (const e of etiquetas) {
      if (CH.on) { e.el.style.display = 'none'; continue; }
      const d = camera.position.distanceTo(e.p);
      if (destino) { const n = planoItems.findIndex(i => i.k === e.k) + 1; e.el.classList.toggle('sel', planoSel === e.k); proyectar(e.p, e.el, `<span class="nro">${n}</span>${planoSel === e.k ? esc(INFO[e.k]?.t || e.c.nombre) : ''}`); continue; }
      e.el.classList.remove('sel');
      if (d > (e.c.lejos || 600) || (e.c.lejos === 2000 && d < 220)) { e.el.style.display = 'none'; continue; } proyectar(e.p, e.el, `${esc(e.c.nombre)}<small>${fmt(d, 0)} m</small>`); }
    { const lejos = !!destino; if (scene.fog.far !== (lejos ? 9000 : 900)) { scene.fog.near = lejos ? 3000 : 180; scene.fog.far = lejos ? 9000 : 900; } }
    for (const m of medidas) proyectar(m.mid, m.el);
    etiquetasChoques(reloj0); REV?.etiquetas(); ACT?.etiquetas();
    chipT += dt; if (chipT > .15) { chipT = 0; $('velM').textContent = destino ? 'Vista general' : NOMBRE_MODO[P.modo] + (P.modo === 'auto' ? ' 4×4' : ''); $('velV').textContent = destino ? 'Toca un punto' : P.modo === 'dron' ? `Alt. ${fmt(P.pos.y, 1)} m` : `${fmt(Math.abs(P.vel) * 3.6, 0)} km/h`; }
    calidad(dt);
    mapaT += dt; if (mapaT > .1) { mapaT = 0; if (destino) dibujarPlano(); else dibujarMapa(); }
  });
  cargarModelo();
}
