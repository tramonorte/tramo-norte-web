'use client'
import { useEffect, useRef, useState } from 'react'
import { LEYENDA_MATERIALES } from './bomba-modelo'

// Visor 3D de la bomba: se reconstruye cada vez que cambian LOD, disciplinas o trabajo.
export default function Bomba3D({ lod, disc, trab }) {
  const caja = useRef(null)
  const motor = useRef(null)
  const lectura = useRef(null)
  const [info, setInfo] = useState(null)

  useEffect(() => {
    let vivo = true
    let limpiar = () => {}
    ;(async () => {
      const THREE = await import('three')
      const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js')
      const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js')
      const { CSS2DRenderer, CSS2DObject } = await import('three/examples/jsm/renderers/CSS2DRenderer.js')
      const { EffectComposer } = await import('three/examples/jsm/postprocessing/EffectComposer.js')
      const { RenderPass } = await import('three/examples/jsm/postprocessing/RenderPass.js')
      const { GTAOPass } = await import('three/examples/jsm/postprocessing/GTAOPass.js')
      const { OutputPass } = await import('three/examples/jsm/postprocessing/OutputPass.js')
      const { HorizontalBlurShader } = await import('three/examples/jsm/shaders/HorizontalBlurShader.js')
      const { VerticalBlurShader } = await import('three/examples/jsm/shaders/VerticalBlurShader.js')
      const { construir } = await import('./bomba-modelo')
      if (!vivo || !caja.current) return
      const el = caja.current
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
      r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
      r.toneMapping = THREE.ACESFilmicToneMapping
      r.toneMappingExposure = 1.0
      el.appendChild(r.domElement)
      const r2 = new CSS2DRenderer()
      r2.domElement.className = 'cot-visor-notas'
      el.appendChild(r2.domElement)
      const escena = new THREE.Scene()
      const pmrem = new THREE.PMREMGenerator(r)
      escena.environment = pmrem.fromScene(new RoomEnvironment(r), 0.035).texture
      // fondo de estudio: blanco en modo claro, grafito en modo oscuro
      // valores sobre 1 porque el mapeo de tonos ACES oscurece el fondo; así sale casi blanco
      const FONDO = { claro: new THREE.Color(2.45, 2.5, 2.56), oscuro: new THREE.Color(0.05, 0.065, 0.085) }
      const tema = () => (document.documentElement.dataset.tema === 'oscuro' ? 'oscuro' : 'claro')
      escena.background = FONDO[tema()].clone()
      const cam = new THREE.PerspectiveCamera(34, 1, 0.05, 100)
      cam.position.set(5.6, 3.5, 6.4)
      const ctl = new OrbitControls(cam, r2.domElement)
      ctl.target.set(0.15, 1.05, 0)
      ctl.enableDamping = true
      ctl.enablePan = false
      ctl.minDistance = 2.5
      ctl.maxDistance = 16
      ctl.maxPolarAngle = Math.PI * 0.49
      ctl.autoRotate = true
      ctl.autoRotateSpeed = 0.6
      ctl.addEventListener('start', () => { ctl.autoRotate = false })
      // luz de estudio difusa (sin sombras proyectadas fuertes)
      const sol = new THREE.DirectionalLight(0xffffff, 1.1)
      sol.position.set(4, 8, 5)
      const relleno = new THREE.DirectionalLight(0xeef3ff, 0.45)
      relleno.position.set(-6, 3, -4)
      escena.add(sol, relleno, new THREE.HemisphereLight(0xffffff, 0xd9dde2, 0.55))
      ;[sol, relleno].forEach((l) => l.layers.enableAll())

      // sombras de contacto suaves: profundidad vista desde el piso, desenfocada
      const SW = 9, SH = 6, SALTO = 1.4
      const sombra = new THREE.Group(); sombra.position.y = 0.003; escena.add(sombra)
      const rt = new THREE.WebGLRenderTarget(512, 512), rtB = new THREE.WebGLRenderTarget(512, 512)
      rt.texture.generateMipmaps = rtB.texture.generateMipmaps = false
      const geoS = new THREE.PlaneGeometry(SW, SH).rotateX(Math.PI / 2)
      const planoS = new THREE.Mesh(geoS, new THREE.MeshBasicMaterial({ map: rt.texture, opacity: 0.6, transparent: true, depthWrite: false }))
      planoS.renderOrder = 1; planoS.scale.y = -1; sombra.add(planoS)
      const blurS = new THREE.Mesh(geoS); blurS.visible = false; sombra.add(blurS)
      const camS = new THREE.OrthographicCamera(-SW / 2, SW / 2, SH / 2, -SH / 2, 0, SALTO); camS.rotation.x = Math.PI / 2; camS.layers.set(2); sombra.add(camS)
      const prof = new THREE.MeshDepthMaterial(); prof.userData.k = { value: 1.4 }
      prof.onBeforeCompile = (sh) => { sh.uniforms.k = prof.userData.k; sh.fragmentShader = 'uniform float k;\n' + sh.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * k );') }
      prof.depthTest = prof.depthWrite = false
      const hB = new THREE.ShaderMaterial(HorizontalBlurShader), vB = new THREE.ShaderMaterial(VerticalBlurShader); hB.depthTest = vB.depthTest = false
      const desenfocar = (a) => {
        blurS.visible = true
        blurS.material = hB; hB.uniforms.tDiffuse.value = rt.texture; hB.uniforms.h.value = a / 256; r.setRenderTarget(rtB); r.render(blurS, camS)
        blurS.material = vB; vB.uniforms.tDiffuse.value = rtB.texture; vB.uniforms.v.value = a / 256; r.setRenderTarget(rt); r.render(blurS, camS)
        blurS.visible = false
      }
      const hacerSombra = () => {
        const bg = escena.background; escena.background = null; escena.overrideMaterial = prof
        const ca = r.getClearAlpha(); r.setClearAlpha(0); r.setRenderTarget(rt); r.clear(); r.render(escena, camS)
        escena.overrideMaterial = null; desenfocar(3.2); desenfocar(1.2)
        r.setRenderTarget(null); r.setClearAlpha(ca); escena.background = bg
      }
      // piso técnico: grilla fina y gruesa que se desvanece
      const grilla = (tam, div, op) => { const g = new THREE.GridHelper(tam, div, 0x6f8aa3, 0x6f8aa3); g.material.transparent = true; g.material.opacity = op; g.material.depthWrite = false; g.position.y = -0.17; return g }
      escena.add(grilla(18, 90, 0.07), grilla(18, 18, 0.16))

      // oclusión ambiental (GTAO) para leer uniones y encuentros
      const comp = new EffectComposer(r)
      comp.addPass(new RenderPass(escena, cam))
      const ao = new GTAOPass(escena, cam, 800, 600)
      ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1, scale: 1.1, samples: 12 })
      ao.blendIntensity = 0.85
      comp.addPass(ao)
      comp.addPass(new OutputPass())

      const medir = () => {
        const w = el.clientWidth, h = el.clientHeight
        r.setSize(w, h, false); r2.setSize(w, h); comp.setPixelRatio(r.getPixelRatio()); comp.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix()
      }
      const ro = new ResizeObserver(medir); ro.observe(el); medir()

      let actual = null
      motor.current = (opts) => {
        if (actual) {
          actual.raiz.traverse((o) => { if (o.isCSS2DObject && o.element.parentNode) o.element.parentNode.removeChild(o.element) })
          escena.remove(actual.raiz); if (actual.nube) escena.remove(actual.nube)
          actual.raiz.traverse((o) => { if (o.geometry) o.geometry.dispose() })
        }
        actual = construir({ ...opts })
        actual.etiquetas.forEach((e) => {
          const d = document.createElement('div')
          d.className = 'nota nota-' + e.tipo
          if (e.valor) { const a = document.createElement('i'); a.textContent = e.nombre; const b = document.createElement('b'); b.textContent = e.valor; d.append(a, b) }
          else d.textContent = e.nombre
          d.dataset.fija = e.tipo === 'eje' || e.tipo === 'xyz' ? '1' : ''
          d.dataset.prio = e.tipo === 'desv' ? 0 : 1
          const o = new CSS2DObject(d); o.position.copy(e.pos); actual.raiz.add(o)
        })
        escena.add(actual.raiz); if (actual.nube) escena.add(actual.nube)
        hacerSombra()
        if (opts.trab.includes('app')) ctl.autoRotateSpeed = 1.4
        else ctl.autoRotateSpeed = 0.6
        let caras = 0
        actual.raiz.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; caras += (g.index ? g.index.count : g.attributes.position.count) / 3 } })
        setInfo({ params: actual.params, elementos: actual.elementos, caras: Math.round(caras), choques: actual.choques.length, puntos: actual.nube ? actual.nube.geometry.attributes.position.count : 0 })
      }

      // Oculta etiquetas que se montan entre sí o sobre los textos del visor (prioridad: desviaciones y orden de LOD)
      let cuadro = 0
      const evitarChoques = () => {
        const bloque = [...el.parentNode.querySelectorAll('.cot-visor-cabeza, .cot-leyenda, .cot-visor-datos, .cot-lectura, .cot-materiales')].map((x) => x.getBoundingClientRect())
        const notas = [...r2.domElement.querySelectorAll('.nota')].filter((x) => !x.dataset.fija)
        notas.sort((a, b) => a.dataset.prio - b.dataset.prio)
        const ok = []
        const choca = (a, b) => a.left < b.right + 4 && a.right + 4 > b.left && a.top < b.bottom + 3 && a.bottom + 3 > b.top
        notas.forEach((x) => {
          const rc = x.getBoundingClientRect()
          const libre = !bloque.some((b) => choca(rc, b)) && !ok.some((b) => choca(rc, b))
          x.style.opacity = libre ? 1 : 0
          if (libre) ok.push(rc)
        })
      }
      let raf, t0 = performance.now()
      const ciclo = (t) => {
        raf = requestAnimationFrame(ciclo)
        ctl.update()
        if (actual) actual.choques.forEach((s) => { const k = 1 + 0.25 * Math.sin((t - t0) / 260); s.scale.setScalar(k) })
        const tm = FONDO[tema()]; if (!escena.background.equals(tm)) escena.background.copy(tm)
        comp.render(); r2.render(escena, cam)
        if (++cuadro % 12 === 0) evitarChoques()
        if (lectura.current && (t | 0) % 4 === 0) {
          const v = cam.position.clone().sub(ctl.target)
          const az = (Math.atan2(v.x, v.z) * 180 / Math.PI + 360) % 360, el2 = Math.asin(v.y / v.length()) * 180 / Math.PI
          lectura.current.textContent = `AZ ${az.toFixed(1)}°  EL ${el2.toFixed(1)}°  D ${v.length().toFixed(2)} m`
        }
      }
      raf = requestAnimationFrame(ciclo)
      limpiar = () => { cancelAnimationFrame(raf); el.removeChild(r2.domElement); ro.disconnect(); ctl.dispose(); comp.dispose && comp.dispose(); rt.dispose(); rtB.dispose(); r.dispose(); pmrem.dispose(); el.removeChild(r.domElement); motor.current = null }
      motor.current({ lod, disc, trab })
    })()
    return () => { vivo = false; limpiar() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { if (motor.current) motor.current({ lod, disc, trab }) }, [lod, disc, trab])

  const nombreLod = { '200': 'LOD 200', '250': 'LOD 250', '300': 'LOD 300', '350': 'LOD 350', asb: 'As-Built' }[lod]
  return (
    <div className="burbuja burbuja-grande cot-visor">
      <div className="cot-visor-lienzo" ref={caja} />
      <div className="cot-visor-cabeza">
        <span className="cot-eyebrow">MODELO DE REFERENCIA</span>
        <strong>Bomba centrífuga · {nombreLod}</strong>
        {info && <ul className="cot-params">{info.params.map((p) => <li key={p.n}><i>{p.n}</i>{p.v}</li>)}</ul>}
      </div>
      <span className="cot-lectura" ref={lectura} />
      {lod !== '200' && <ul className="cot-materiales">{LEYENDA_MATERIALES.map((m) => <li key={m.k}><i style={{ background: m.c }} />{m.t}</li>)}</ul>}
      {info && (
        <div className="cot-visor-datos">
          <span><b>{info.elementos.toLocaleString('es-CL')}</b> elementos</span>
          <span><b>{info.caras.toLocaleString('es-CL')}</b> caras</span>
          {info.puntos > 0 && <span><b>{info.puntos.toLocaleString('es-CL')}</b> puntos de escaneo</span>}
          {info.choques > 0 && <span className="cot-choque"><b>{info.choques}</b> {info.choques === 1 ? 'interferencia' : 'interferencias'}</span>}
        </div>
      )}
      <ul className="cot-leyenda">
        {[['arq', 'ARQ'], ['est', 'EST'], ['mec', 'MEC'], ['pip', 'PIP'], ['ele', 'ELE'], ['hva', 'HVAC']].map(([id, t]) => (
          <li key={id} className={disc.includes(id) ? 'si' : ''}><i className={'c-' + id} />{t}</li>
        ))}
      </ul>
    </div>
  )
}
