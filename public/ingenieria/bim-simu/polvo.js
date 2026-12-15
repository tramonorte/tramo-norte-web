// Polvo levantado del suelo: un solo sistema de partículas (Points) con un grupo fijo que se recicla.
// emitir() suelta nubecillas; actualizar() las mueve, las agranda y las desvanece.
import * as THREE from 'three';

const N = 1400;

function textura() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  // grumos: la nube no es un círculo perfecto
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 18; i++) { const a = Math.random() * 7, r = 18 + Math.random() * 14; x.fillStyle = 'rgba(0,0,0,.18)'; x.beginPath(); x.arc(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 6 + Math.random() * 8, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function crearPolvo(scene) {
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), vida = new Float32Array(N), dur = new Float32Array(N);
  const tam = new Float32Array(N), crece = new Float32Array(N), alfa = new Float32Array(N), alfa0 = new Float32Array(N), giro = new Float32Array(N), col = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aTam', new THREE.BufferAttribute(tam, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlfa', new THREE.BufferAttribute(alfa, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aGiro', new THREE.BufferAttribute(giro, 1));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, toneMapped: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { mapa: { value: null }, escala: { value: 800 }, luz: { value: 1 } }]),
    vertexShader: `attribute float aTam; attribute float aAlfa; attribute float aGiro; attribute vec3 aCol; uniform float escala;
      varying float vA; varying float vG; varying vec3 vC;
      #include <fog_pars_vertex>
      void main(){ vec4 mvPosition = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = min(512., aTam * escala / max(.1, -mvPosition.z)); vA = aAlfa; vG = aGiro; vC = aCol;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D mapa; uniform float luz; varying float vA; varying float vG; varying vec3 vC;
      #include <fog_pars_fragment>
      void main(){ vec2 p = gl_PointCoord - .5; float c = cos(vG), s = sin(vG); p = mat2(c,-s,s,c) * p + .5;
        float a = texture2D(mapa, p).a * vA; if (a < .004) discard;
        gl_FragColor = vec4(vC * luz, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  mat.uniforms.mapa.value = textura(); // después de merge(): una copia clonada de la textura no se sube a la GPU
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
  let sig = 0, vivas = 0;
  const base = new THREE.Color(0xeee3cc), c = new THREE.Color();

  // o: posición; v: velocidad inicial; n: cuántas; op: { tam, crece, vida, alfa, disp (dispersión de posición), dv (dispersión de velocidad) }
  function emitir(o, v, n, op = {}) {
    const t0 = op.tam ?? .5, cr = op.crece ?? 1.2, vi = op.vida ?? 1.6, a0 = op.alfa ?? .35, d = op.disp ?? .2, dv = op.dv ?? .4;
    for (let k = 0; k < n; k++) {
      const i = sig; sig = (sig + 1) % N;
      pos[i * 3] = o.x + (Math.random() - .5) * d * 2; pos[i * 3 + 1] = o.y + Math.random() * d * .5; pos[i * 3 + 2] = o.z + (Math.random() - .5) * d * 2;
      vel[i * 3] = v.x + (Math.random() - .5) * dv * 2; vel[i * 3 + 1] = v.y + Math.random() * dv; vel[i * 3 + 2] = v.z + (Math.random() - .5) * dv * 2;
      dur[i] = vi * (.7 + Math.random() * .6); vida[i] = dur[i]; tam[i] = t0 * (.7 + Math.random() * .6); crece[i] = cr * (.7 + Math.random() * .6);
      alfa0[i] = a0 * (.6 + Math.random() * .4); alfa[i] = 0; giro[i] = Math.random() * 6.28;
      c.copy(op.color || base).offsetHSL(0, 0, (Math.random() - .5) * .08); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.attributes.aGiro.needsUpdate = geo.attributes.aCol.needsUpdate = true; vivas = N;
  }
  function actualizar(dt, camera, alto, luz = 1) {
    mat.uniforms.escala.value = alto / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); mat.uniforms.luz.value = luz;
    if (!vivas) return; let quedan = 0; const fr = Math.exp(-dt * 1.6);
    for (let i = 0; i < N; i++) {
      if (vida[i] <= 0) { if (alfa[i]) { alfa[i] = 0; } continue; }
      quedan++; vida[i] -= dt; const k = 1 - vida[i] / dur[i]; // 0 → 1
      vel[i * 3] *= fr; vel[i * 3 + 2] *= fr; vel[i * 3 + 1] = vel[i * 3 + 1] * fr + .25 * dt; // frena con el aire y sube apenas
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      tam[i] += crece[i] * dt; giro[i] += dt * .3;
      alfa[i] = vida[i] <= 0 ? 0 : alfa0[i] * Math.min(1, k * 8) * (1 - k) ** 1.4;
    }
    vivas = quedan;
    geo.attributes.position.needsUpdate = geo.attributes.aTam.needsUpdate = geo.attributes.aAlfa.needsUpdate = true;
  }
  return { emitir, actualizar, puntos: pts, estado: () => ({ sig, vivas, v0: vida[0], d0: dur[0], a0: alfa0[0] }) };
}
