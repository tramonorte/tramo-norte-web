// Visor del pipe rack: nube → BIM, 4D (programa), 5D (costos) y 7D (operación y mantenimiento).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { buildRack, DISC } from './rack.js';

const isMobile = matchMedia('(max-width:700px)').matches;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasGL = (() => { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); })();
export const STATE = { ok: { n: 'Al día', c: 0x2fa860 }, proximo: { n: 'Mantención próxima', c: 0xf0a020 }, vencido: { n: 'Mantención vencida', c: 0xd8402f } };

const VS = `
attribute vec3 aScan; attribute vec3 aCls; attribute vec3 aRand; attribute float aSeed; attribute float aTerr;
uniform float uP; uniform float uTime; uniform float uSize; uniform float uPix; uniform float uH;
varying vec3 vCol; varying float vA;
void main(){
  float settle = smoothstep(0.0, 0.42, uP);
  float noise = step(aSeed, 0.06) * (1.0 - aTerr);
  vec3 p = position + aRand * (0.35 + noise * 6.0) * (1.0 - settle);
  p += aRand * 0.02 * sin(uTime * 1.6 + aSeed * 60.0);
  float cls = smoothstep(0.2, 0.5, uP) * (1.0 - aTerr);
  float build = smoothstep(0.55, 1.0, uP);
  vCol = mix(aScan, aCls, cls);
  float cut = 1.0 - smoothstep(uH - 0.7, uH, position.y);
  vA = mix((1.0 - cut * build) * (1.0 - noise * settle), 0.9 - 0.55 * build, aTerr);
  vCol += vec3(0.4, 0.75, 0.95) * (1.0 - aTerr) * build * (1.0 - smoothstep(0.0, 0.7, abs(position.y - uH)));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * uPix / -mv.z;
}`;
const FS = `varying vec3 vCol; varying float vA;
void main(){ vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25 || vA < 0.02) discard; gl_FragColor = vec4(vCol, vA); }`;

export class RackView {
  constructor(box, { onPick } = {}) {
    this.box = box; this.onPick = onPick; this.mode = 'nube'; this.p = 0; this.week = 22; this.sel = null; this.disc = null;
    if (!hasGL) { box.querySelector('.vload')?.replaceChildren('Este navegador no tiene el 3D (WebGL) activo.'); return; }
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = !isMobile; r.shadowMap.type = THREE.PCFSoftShadowMap; r.localClippingEnabled = true; box.prepend(r.domElement);
    const scene = this.scene = new THREE.Scene();
    new THREE.TextureLoader().load('env/mina.jpg', t => { t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromEquirectangular(t).texture; scene.environmentIntensity = .75; pm.dispose(); });
    const cam = this.camera = new THREE.PerspectiveCamera(34, 1, .3, 1200);
    cam.position.set(-66, 60, 96);
    const ctl = this.controls = new OrbitControls(cam, r.domElement);
    ctl.enableDamping = true; ctl.target.set(6, 2, 10); ctl.maxPolarAngle = Math.PI * .48; ctl.minDistance = 6; ctl.maxDistance = 220;
    ctl.autoRotate = !reduce; ctl.autoRotateSpeed = .35;
    ctl.addEventListener('start', () => { ctl.autoRotate = false; this.tw = null; });
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd6c8b2, 1.05));
    const sun = this.sun = new THREE.DirectionalLight(0xfff2e0, 2.7); sun.position.set(-30, 60, 40); sun.target.position.set(-6, 0, 14); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 60, bottom: -60, near: 1, far: 200 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .04;
    scene.add(sun, sun.target);
    // suelo de tierra clara con borde difuso
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(128, 128, 40, 128, 128, 128); gr.addColorStop(0, '#fff'); gr.addColorStop(.7, '#fff'); gr.addColorStop(1, '#000'); cx.fillStyle = gr; cx.fillRect(0, 0, 256, 256);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(95, 72).rotateX(-Math.PI / 2).translate(-6, -.02, 14), new THREE.MeshStandardMaterial({ color: 0xe7dccb, roughness: 1, transparent: true, alphaMap: new THREE.CanvasTexture(cv), depthWrite: false }));
    this.ground.receiveShadow = true; scene.add(this.ground);
    const { group, meshes, els } = buildRack(); this.meshes = meshes; this.els = els; scene.add(group);
    for (const m of meshes) { m.userData.mat = m.material; }
    this.initCloud();
    // selección
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
    r.domElement.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
    r.domElement.addEventListener('pointerup', e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || (this.mode === 'nube' && this.p < .95)) return;
      const b = r.domElement.getBoundingClientRect(); ndc.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1); ray.setFromCamera(ndc, cam);
      const hit = ray.intersectObjects(meshes.filter(m => m.visible && m.material.opacity > .2), false)[0];
      this.select(hit ? hit.object.userData.el : null);
      this.onPick && this.onPick(this.sel);
    });
    new ResizeObserver(() => { const w = box.clientWidth, h = box.clientHeight; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); this.pts.material.uniforms.uPix.value = h * r.getPixelRatio() * .5; }).observe(box);
    this.visible = false; new IntersectionObserver(es => { this.visible = es[0].isIntersecting; if (this.visible && this.onShow) this.onShow(); }, { threshold: .15 }).observe(box);
    box.querySelector('.vload')?.remove();
    const clock = new THREE.Clock(), ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    this.setP(0); this.apply();
    r.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), .1); if (!this.visible) return;
      if (this.anim) { const k = this.anim; if (k.what === 'p') { this.setP(Math.min(1, this.p + dt / k.sec)); if (this.p >= 1) this.stop(); } else { this.setWeek(Math.min(22, this.week + dt * 22 / k.sec)); if (this.week >= 22) this.stop(); } k.tick && k.tick(); }
      this.pts.material.uniforms.uTime.value += dt;
      const pulse = .5 + .5 * Math.sin(clock.elapsedTime * 3.4);
      for (const m of this.hot || []) m.material.emissive.setHex(this.mode === '7d' ? 0xffffff : 0xffb020).multiplyScalar((this.mode === '7d' ? .05 : .15) + (this.mode === '7d' ? .15 : .3) * pulse);
      if (this.tw) { const t = this.tw; t.k = Math.min(1, t.k + dt / 1.4); const e = ease(t.k); cam.position.lerpVectors(t.p0, t.p1, e); ctl.target.lerpVectors(t.t0, t.t1, e); if (t.k >= 1) this.tw = null; }
      ctl.update(); r.render(scene, cam); this.onRender && this.onRender();
    });
  }
  initCloud() {
    const N = isMobile ? 150000 : 360000, NT = isMobile ? 60000 : 140000, NC = isMobile ? 8000 : 20000;
    const items = this.meshes.map(m => { const s = new MeshSurfaceSampler(m).build(); return { m, s, a: Math.sqrt(s.distribution[s.distribution.length - 1]) * 8 + s.distribution[s.distribution.length - 1] }; });
    const A = items.reduce((x, i) => x + i.a, 0), tot = N + NT + NC;
    const pos = new Float32Array(tot * 3), scan = new Float32Array(tot * 3), cls = new Float32Array(tot * 3), rnd = new Float32Array(tot * 3), seed = new Float32Array(tot), terr = new Float32Array(tot);
    const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(); let k = 0;
    const R = () => new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).multiplyScalar(Math.random());
    for (const it of items) {
      const sc = it.m.userData.scan, dc = new THREE.Color(DISC[it.m.userData.disc].color), cnt = Math.round(N * it.a / A);
      for (let i = 0; i < cnt && k < N; i++, k++) {
        it.s.sample(v, n); pos.set([v.x, v.y, v.z], k * 3);
        const sh = .72 + .38 * Math.max(0, n.y) + .08 * n.x + (Math.random() - .5) * .16;
        scan.set([sc.r * sh, sc.g * sh, sc.b * sh].map(x => Math.min(1, Math.max(0, x))), k * 3);
        const s2 = .85 + .25 * Math.max(0, n.y); cls.set([dc.r * s2, dc.g * s2, dc.b * s2].map(x => Math.min(1, x)), k * 3);
        rnd.set(R().toArray(), k * 3); seed[k] = Math.random();
      }
    }
    // terreno escaneado: plataforma, huellas de camino y talud
    for (let i = 0; i < NT; i++, k++) {
      const x = -66 + Math.random() * 118, z = -22 + Math.random() * 74;
      const d = Math.max(0, x - 46) + Math.max(0, -60 - x) + Math.max(0, z - 46) + Math.max(0, -18 - z);
      const y = Math.min(7, d * .9) + .08 * Math.sin(x * .9) * Math.cos(z * .6) + (Math.random() - .5) * .04;
      pos.set([x, y, z], k * 3);
      const road = Math.abs(z + 11) < 3.2 && x < 2 ? 1 : 0, track = road && (Math.abs(z + 12) < .3 || Math.abs(z + 10) < .3) ? 1 : 0;
      const g = .8 + Math.random() * .14 - y * .015 - track * .12; c.setRGB(.83 * g, .73 * g, .6 * g - road * .03);
      scan.set([c.r, c.g, c.b], k * 3); cls.set([c.r, c.g, c.b], k * 3); rnd.set(R().multiplyScalar(.25).toArray(), k * 3); seed[k] = Math.random(); terr[k] = 1;
    }
    // ruido del escaneo: vehículos, contenedores y elementos menores que no se modelan
    const clutter = [[-36, 1, -14, 4.5, 2, 2, [.85, .85, .82]], [-30, 1, -14, 4.5, 2, 2, [.75, .2, .15]], [-12, 1.3, 30, 6, 2.6, 2.4, [.55, .6, .65]], [26, .8, 2, 3, 1.6, 2, [.9, .9, .9]], [40, .6, 6, 2, 1.2, 1.2, [.25, .45, .3]]];
    for (let i = 0; i < NC; i++, k++) {
      const [x, y, z, w, h, d, col] = clutter[i % clutter.length], fx = Math.random(), face = Math.floor(Math.random() * 3);
      const p = [x + (Math.random() - .5) * w, y + (Math.random() - .5) * h, z + (Math.random() - .5) * d]; if (face === 0) p[1] = y + h / 2; else if (face === 1) p[0] = x + (fx < .5 ? -w / 2 : w / 2); else p[2] = z + (fx < .5 ? -d / 2 : d / 2);
      pos.set(p, k * 3); const g = .8 + Math.random() * .3; scan.set(col.map(q => q * g), k * 3); cls.set([.62, .64, .67], k * 3); rnd.set(R().toArray(), k * 3); seed[k] = .02; terr[k] = 0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, k * 3), 3)); g.setAttribute('aScan', new THREE.BufferAttribute(scan.subarray(0, k * 3), 3));
    g.setAttribute('aCls', new THREE.BufferAttribute(cls.subarray(0, k * 3), 3)); g.setAttribute('aRand', new THREE.BufferAttribute(rnd.subarray(0, k * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed.subarray(0, k), 1)); g.setAttribute('aTerr', new THREE.BufferAttribute(terr.subarray(0, k), 1));
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: true, uniforms: { uP: { value: 0 }, uTime: { value: 0 }, uSize: { value: isMobile ? .13 : .1 }, uPix: { value: 400 }, uH: { value: 0 } } }));
    this.pts.frustumCulled = false; this.scene.add(this.pts);
    this.plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    for (const m of this.meshes) { m.material.clippingPlanes = [this.plane]; m.material.clipShadows = true; }
    this.scanRing = new THREE.Mesh(new THREE.PlaneGeometry(120, 80).rotateX(-Math.PI / 2).translate(-8, 0, 14), new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: .06, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    this.scene.add(this.scanRing);
  }
  setP(p) {
    this.p = p; const u = this.pts.material.uniforms, b = THREE.MathUtils.smoothstep(p, .55, 1), h = -1 + b * 15;
    u.uP.value = p; u.uH.value = h; this.plane.constant = this.mode === 'nube' ? h : 1e4;
    this.pts.visible = this.mode === 'nube' && p < .999;
    for (const m of this.meshes) m.material.visible = this.mode !== 'nube' || b > .001;
    this.scanRing.visible = this.mode === 'nube' && b > .001 && b < .999; this.scanRing.position.y = h;
    this.ground.material.opacity = this.mode === 'nube' ? b : 1;
  }
  setWeek(w) { this.week = w; if (this.mode === '4d') this.apply(); }
  setMode(m) { this.mode = m; this.stop(); this.sel = null; this.disc = null; if (m !== 'nube') this.setP(1); else this.setP(this.p); this.apply(); }
  setDisc(d) { this.disc = this.disc === d ? null : d; this.apply(); }
  select(e, fly = false) {
    this.sel = e; this.apply();
    if (e && fly) { const c = e.box.getCenter(new THREE.Vector3()), s = Math.max(6, e.box.getSize(new THREE.Vector3()).length() * 1.7); const dir = this.camera.position.clone().sub(this.controls.target).normalize(); dir.y = Math.max(dir.y, .45); dir.normalize(); this.controls.autoRotate = false; this.tw = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: c.clone().add(dir.multiplyScalar(s)), t1: c, k: 0 }; }
  }
  home() { this.controls.autoRotate = false; this.tw = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: new THREE.Vector3(-66, 60, 96), t1: new THREE.Vector3(6, 2, 10), k: 0 }; }
  play(sec, tick) { if (this.mode === 'nube') { if (this.p >= 1) this.setP(0); this.anim = { what: 'p', sec, tick }; } else if (this.mode === '4d') { if (this.week >= 22) this.setWeek(0); this.anim = { what: 'w', sec, tick }; } }
  stop() { const t = this.anim?.tick; this.anim = null; t && t(true); }
  apply() {
    const mode = this.mode, w = this.week, hot = [];
    for (const m of this.meshes) {
      const e = m.userData.el, mat = m.material; let col = m.userData.color, op = 1, vis = true, em = 0;
      if (mode === '4d') {
        if (w < e.w0) { op = .07; col = new THREE.Color(0xc9ced4); }
        else if (w < e.w1) { hot.push(m); op = .55 + .45 * (w - e.w0) / (e.w1 - e.w0); }
      } else if (mode === '5d') {
        if (this.disc && e.disc !== this.disc) { op = .1; col = new THREE.Color(0xc9ced4); }
      } else if (mode === '7d') {
        if (e.asset) col = new THREE.Color(STATE[e.asset.st].c); else { col = new THREE.Color(0xdfe2e6); op = e.disc === 'civil' ? 1 : .55; }
      }
      if (this.sel) { if (e === this.sel) hot.push(m); else if (mode !== '4d') op = Math.min(op, .22); }
      mat.color.copy(col); const tr = op < .999; if (mat.transparent !== tr) { mat.transparent = tr; mat.needsUpdate = true; } mat.opacity = op; mat.depthWrite = !tr || op > .5; m.visible = vis;
      m.castShadow = op > .5; mat.emissive.setRGB(em, em, em);
    }
    this.hot = hot;
  }
}
export { DISC };
