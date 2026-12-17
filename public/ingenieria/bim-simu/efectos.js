// Efectos de cámara y modo foto.
// En tiempo real (equipos potentes): brillo del sol (bloom suave) y corrección de color tipo cine con viñeta.
// Modo foto: con la cámara quieta se suman decenas de cuadros con sombras suaves (sol movido apenas en cada cuadro),
// oclusión ambiental (sombras en los rincones) y bordes sin serrucho, hasta quedar como un render.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

const GradoCine = {
  uniforms: { tDiffuse: { value: null }, contraste: { value: 1.06 }, saturacion: { value: 1.08 }, calido: { value: .025 }, vineta: { value: .32 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float contraste, saturacion, calido, vineta; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = (c - .5) * contraste + .5;                                  // contraste en torno al gris medio
      float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, saturacion);
      c += vec3(calido, calido * .35, -calido) * (1. - l);              // sombras levemente cálidas
      vec2 d = vUv - .5; c *= 1. - vineta * smoothstep(.25, .85, dot(d, d) * 2.2); // viñeta suave
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
    }`,
};
const Mezcla = {
  uniforms: { tNuevo: { value: null }, tAcum: { value: null }, peso: { value: 1 } },
  vertexShader: GradoCine.vertexShader,
  fragmentShader: 'uniform sampler2D tNuevo, tAcum; uniform float peso; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(tAcum, vUv), texture2D(tNuevo, vUv), peso); }',
};

export function crearEfectos({ renderer, scene, camera, sol, box }) {
  const E = { on: false, foto: null };
  const tam0 = new THREE.Vector2(); renderer.getSize(tam0);
  const rt = new THREE.WebGLRenderTarget(tam0.x, tam0.y, { type: THREE.HalfFloatType, samples: 4 });
  const comp = new EffectComposer(renderer, rt);
  const pRender = new RenderPass(scene, camera);
  const pAO = new GTAOPass(scene, camera, tam0.x, tam0.y); pAO.enabled = false;
  pAO.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.6, thickness: 1.2, scale: 1, samples: 16 });
  pAO.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 }); pAO.blendIntensity = .9;
  const pBrillo = new UnrealBloomPass(new THREE.Vector2(tam0.x / 2, tam0.y / 2), .22, .55, .92);
  const pGrado = new ShaderPass(GradoCine);
  comp.addPass(pRender); comp.addPass(pAO); comp.addPass(pBrillo); comp.addPass(new OutputPass()); comp.addPass(pGrado);

  // acumulación del modo foto
  const acum = [0, 1].map(() => new THREE.WebGLRenderTarget(tam0.x, tam0.y, { type: THREE.HalfFloatType }));
  const mezcla = new ShaderPass(Mezcla), copia = new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: GradoCine.vertexShader, fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }' });
  mezcla.needsSwap = false;

  function tam(w, h) {
    const pr = renderer.getPixelRatio(); comp.setPixelRatio(pr); comp.setSize(w, h);
    acum.forEach(a => a.setSize(w * pr, h * pr));
    if (E.foto) E.foto.n = 0;
  }
  function render() { comp.renderToScreen = true; pGrado.renderToScreen = true; comp.render(); }

  // ---------- modo foto ----------
  const solBase = new THREE.Vector3(), tgtBase = new THREE.Vector3();
  function empezarFoto(total = 64) {
    E.foto = { n: 0, total, mapa: sol.shadow.mapSize.x };
    pAO.enabled = true;
    sol.shadow.mapSize.set(4096, 4096); sol.shadow.map?.dispose(); sol.shadow.map = null;
    solBase.copy(sol.position); tgtBase.copy(sol.target.position);
  }
  function terminarFoto() {
    if (!E.foto) return;
    pAO.enabled = false; camera.clearViewOffset();
    sol.shadow.mapSize.set(E.foto.mapa, E.foto.mapa); sol.shadow.map?.dispose(); sol.shadow.map = null;
    sol.position.copy(solBase); E.foto = null;
  }
  // un cuadro más del modo foto; devuelve el avance (0 a 1)
  function pasoFoto() {
    const F = E.foto, w = acum[0].width, h = acum[0].height;
    // sombras suaves: el sol se mueve apenas dentro de su disco; bordes suaves: la cámara se corre menos de un pixel
    const r = .012 * solBase.distanceTo(tgtBase), a = F.n * 2.39996, k = Math.sqrt((F.n + .5) / F.total);
    sol.position.copy(solBase).add(new THREE.Vector3(Math.cos(a) * r * k, 0, Math.sin(a) * r * k));
    const jx = (((F.n * .7548776662) % 1) - .5), jy = (((F.n * .5698402910) % 1) - .5);
    camera.setViewOffset(w, h, jx, jy, w, h);
    comp.renderToScreen = false; pGrado.renderToScreen = false; comp.render();
    mezcla.uniforms.tNuevo.value = comp.readBuffer.texture; mezcla.uniforms.tAcum.value = acum[0].texture; mezcla.uniforms.peso.value = 1 / (F.n + 1);
    mezcla.render(renderer, acum[1], null);
    acum.reverse();
    copia.renderToScreen = true; copia.render(renderer, null, acum[0]);
    camera.clearViewOffset();
    F.n = Math.min(F.n + 1, F.total);
    return F.n / F.total;
  }
  // repinta el resultado acumulado (cuando ya terminó)
  function mostrarFoto() { copia.renderToScreen = true; copia.render(renderer, null, acum[0]); }
  return { E, tam, render, empezarFoto, terminarFoto, pasoFoto, mostrarFoto, poner: on => { E.on = on; } };
}
