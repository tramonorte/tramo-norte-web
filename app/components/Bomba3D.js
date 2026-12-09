'use client'
import { useEffect, useRef, useState } from 'react'

// Visor 3D de la bomba: se reconstruye cada vez que cambian LOD, disciplinas o trabajo.
export default function Bomba3D({ lod, disc, trab }) {
  const caja = useRef(null)
  const motor = useRef(null)
  const [info, setInfo] = useState(null)

  useEffect(() => {
    let vivo = true
    let limpiar = () => {}
    ;(async () => {
      const THREE = await import('three')
      const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js')
      const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js')
      const { construir } = await import('./bomba-modelo')
      if (!vivo || !caja.current) return
      const el = caja.current
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
      r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
      r.toneMapping = THREE.ACESFilmicToneMapping
      r.toneMappingExposure = 1.05
      r.shadowMap.enabled = true
      r.shadowMap.type = THREE.PCFSoftShadowMap
      el.appendChild(r.domElement)
      const escena = new THREE.Scene()
      const pmrem = new THREE.PMREMGenerator(r)
      escena.environment = pmrem.fromScene(new RoomEnvironment(r), 0.04).texture
      const cam = new THREE.PerspectiveCamera(34, 1, 0.05, 100)
      cam.position.set(7.6, 5.0, 8.8)
      const ctl = new OrbitControls(cam, r.domElement)
      ctl.target.set(0, 1.35, 0)
      ctl.enableDamping = true
      ctl.enablePan = false
      ctl.minDistance = 3.5
      ctl.maxDistance = 16
      ctl.maxPolarAngle = Math.PI * 0.49
      ctl.autoRotate = true
      ctl.autoRotateSpeed = 0.6
      ctl.addEventListener('start', () => { ctl.autoRotate = false })
      const sol = new THREE.DirectionalLight(0xffffff, 1.6)
      sol.position.set(4, 8, 5)
      sol.shadow.mapSize.set(2048, 2048)
      Object.assign(sol.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 })
      escena.add(sol, new THREE.HemisphereLight(0xffffff, 0xd8cfc4, 0.5))

      const medir = () => {
        const w = el.clientWidth, h = el.clientHeight
        r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix()
      }
      const ro = new ResizeObserver(medir); ro.observe(el); medir()

      let actual = null
      motor.current = (opts) => {
        if (actual) {
          escena.remove(actual.raiz); if (actual.nube) escena.remove(actual.nube)
          actual.raiz.traverse((o) => { if (o.geometry) o.geometry.dispose() })
        }
        actual = construir({ ...opts })
        escena.add(actual.raiz); if (actual.nube) escena.add(actual.nube)
        const ren = opts.trab.includes('ren')
        sol.castShadow = ren
        r.toneMappingExposure = ren ? 1.15 : 1.0
        if (opts.trab.includes('app')) ctl.autoRotateSpeed = 1.4
        else ctl.autoRotateSpeed = 0.6
        let caras = 0
        actual.raiz.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; caras += (g.index ? g.index.count : g.attributes.position.count) / 3 } })
        setInfo({ elementos: actual.elementos, caras: Math.round(caras), choques: actual.choques.length, puntos: actual.nube ? actual.nube.geometry.attributes.position.count : 0 })
      }

      let raf, t0 = performance.now()
      const ciclo = (t) => {
        raf = requestAnimationFrame(ciclo)
        ctl.update()
        if (actual) actual.choques.forEach((s) => { const k = 1 + 0.25 * Math.sin((t - t0) / 260); s.scale.setScalar(k) })
        r.render(escena, cam)
      }
      raf = requestAnimationFrame(ciclo)
      limpiar = () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); r.dispose(); pmrem.dispose(); el.removeChild(r.domElement); motor.current = null }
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
      </div>
      {info && (
        <div className="cot-visor-datos">
          <span><b>{info.elementos.toLocaleString('es-CL')}</b> elementos</span>
          <span><b>{info.caras.toLocaleString('es-CL')}</b> caras</span>
          {info.puntos > 0 && <span><b>{info.puntos.toLocaleString('es-CL')}</b> puntos de escaneo</span>}
          {info.choques > 0 && <span className="cot-choque"><b>{info.choques}</b> {info.choques === 1 ? 'interferencia' : 'interferencias'}</span>}
        </div>
      )}
      <ul className="cot-leyenda">
        {[['arq', 'ARQ'], ['est', 'EST'], ['pip', 'PIP'], ['ele', 'ELE'], ['hva', 'HVAC']].map(([id, t]) => (
          <li key={id} className={disc.includes(id) ? 'si' : ''}><i className={'c-' + id} />{t}</li>
        ))}
      </ul>
    </div>
  )
}
