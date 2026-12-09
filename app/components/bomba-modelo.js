// Modelo paramétrico de una bomba centrífuga con motor eléctrico sobre skid.
// El detalle crece con el LOD y cada disciplina aporta sus elementos.
// Las disciplinas no elegidas quedan como "fantasma" (vidrio tenue) para que se entienda el alcance.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const NIVEL = { '200': 0, '250': 1, '300': 2, '350': 3, asb: 4 }

// Colores por disciplina (modo modelación / coordinación)
const COLOR_DISC = {
  equipo: 0x3e4f62, motor: 0x5d6c7b, arq: 0xd8d2c8, est: 0x8d99a6, pip: 0xb89a7e, ele: 0xcbbd84, hva: 0xa3b7c8,
}
// Colores "reales" (renderizado)
const COLOR_REAL = {
  equipo: 0x24507e, motor: 0x6f7a84, arq: 0xbdb7ae, est: 0x5b6570, pip: 0x8f969c, ele: 0x9aa1a6, hva: 0xc7ccd0,
}

export function construir(opts) {
  const { lod = '300', disc = [], trab = [] } = opts
  const n = NIVEL[lod] ?? 2
  const render = trab.includes('ren')
  const coord = trab.includes('coo')
  const asb = n === 4
  const seg = [10, 18, 32, 48, 48][n]
  const raiz = new THREE.Group()
  const solidos = []

  const cache = {}
  const material = (clave, extra = {}) => {
    const activa = disc.includes(clave === 'equipo' || clave === 'motor' ? 'mec' : clave)
    const id = clave + (activa ? '1' : '0') + (extra.id || '')
    if (cache[id]) return cache[id]
    let m
    if (!activa) {
      m = new THREE.MeshStandardMaterial({ color: 0xb9c3cc, transparent: true, opacity: 0.13, roughness: 0.2, metalness: 0, depthWrite: false })
    } else if (n === 0) {
      m = new THREE.MeshStandardMaterial({ color: (render ? COLOR_REAL : COLOR_DISC)[clave], roughness: 0.85, flatShading: true, transparent: true, opacity: 0.92 })
    } else {
      const c = extra.color ?? (render ? COLOR_REAL : COLOR_DISC)[clave]
      const metal = ['equipo', 'motor', 'est', 'pip', 'ele', 'hva'].includes(clave)
      m = new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: extra.rough ?? (clave === 'arq' ? 0.92 : render ? 0.38 : 0.55),
        metalness: extra.metal ?? (metal ? (render ? 0.55 : 0.25) : 0),
        clearcoat: render && (clave === 'equipo' || clave === 'motor') ? 0.8 : 0,
        clearcoatRoughness: 0.25,
        flatShading: n === 1,
      })
      // Arquitectura en modo técnico: hormigón translúcido para leer la grilla y el equipo
      if (clave === 'arq' && !render) { m.transparent = true; m.opacity = 0.42; m.depthWrite = false }
    }
    m.userData.activa = activa
    cache[id] = m
    return m
  }
  const malla = (geo, clave, extra) => {
    const m = new THREE.Mesh(geo, material(clave, extra))
    m.castShadow = m.receiveShadow = render && m.material.userData.activa
    if (m.material.userData.activa) solidos.push(m)
    raiz.add(m)
    return m
  }
  const cil = (r1, r2, h, s = seg, abierto = false) => new THREE.CylinderGeometry(r1, r2, h, s, 1, abierto)
  // cilindro con eje X, centrado en (x,y,z)
  const cilX = (r, largo, x, y, z, clave, extra, r2) => {
    const m = malla(cil(r, r2 ?? r, largo), clave, extra)
    m.rotation.z = Math.PI / 2; m.position.set(x, y, z); return m
  }
  const cilY = (r, alto, x, y, z, clave, extra, r2) => {
    const m = malla(cil(r, r2 ?? r, alto), clave, extra)
    m.position.set(x, y, z); return m
  }
  const caja = (w, h, d, x, y, z, clave, extra) => {
    const m = malla(new THREE.BoxGeometry(w, h, d), clave, extra)
    m.position.set(x, y, z); return m
  }
  // Brida con pernos: eje 'x' o 'y'
  const brida = (r, x, y, z, eje, clave = 'pip') => {
    const g = cil(r * 1.75, r * 1.75, 0.045)
    const m = malla(g, clave)
    if (eje === 'x') m.rotation.z = Math.PI / 2
    m.position.set(x, y, z)
    if (n >= 3) {
      const pernos = []
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8
        const b = cil(0.014, 0.014, 0.1, 6)
        const u = Math.cos(a) * r * 1.45, v = Math.sin(a) * r * 1.45
        if (eje === 'x') { b.rotateZ(Math.PI / 2); b.translate(x, y + u, z + v) } else { b.translate(x + u, y, z + v) }
        pernos.push(b)
      }
      malla(mergeGeometries(pernos), clave, { id: 'perno', color: 0x55595e, metal: 0.8, rough: 0.35 })
    }
    return m
  }

  // ---------------- ARQ: losa, muro y canaleta ----------------
  const losa = caja(7, 0.16, 4.2, 0.1, -0.08, 0, 'arq')
  losa.receiveShadow = render
  if (n >= 1) caja(7, 3.4, 0.2, 0.1, 1.7, -2.1, 'arq')
  if (n >= 2) [-3.2, 0.1, 3.4].forEach((x) => caja(0.4, 3.4, 0.34, x, 1.7, -1.98, 'arq', { id: 'pil', color: render ? 0xb0aaa0 : 0xcfc8bd }))
  if (n >= 3) {
    // canaleta con rejilla
    caja(5.6, 0.02, 0.32, 0.1, 0.005, 1.55, 'arq', { id: 'can', color: 0x6c6f73, metal: 0.6 })
    for (let i = 0; i < 28; i++) caja(0.025, 0.03, 0.3, -2.6 + i * 0.2, 0.02, 1.55, 'arq', { id: 'rej', color: 0x8a8e92, metal: 0.7 })
  }

  // ---------------- EST: skid / bancada ----------------
  const H0 = 0.06 // altura del dado de grout
  if (n >= 2) caja(3.6, H0, 1.4, 0.35, H0 / 2, 0, 'arq', { id: 'grout', color: 0xa9a49b })
  const yTop = 0.34
  if (n === 0) {
    caja(3.4, yTop - H0, 1.2, 0.35, (yTop + H0) / 2, 0, 'est')
  } else {
    const alto = yTop - H0 - 0.02
    const perfil = new THREE.Shape()
    const b = 0.13, tf = n >= 2 ? 0.018 : 0.03, tw = n >= 2 ? 0.012 : 0.03
    perfil.moveTo(-b / 2, 0); perfil.lineTo(b / 2, 0); perfil.lineTo(b / 2, tf); perfil.lineTo(tw / 2, tf)
    perfil.lineTo(tw / 2, alto - tf); perfil.lineTo(b / 2, alto - tf); perfil.lineTo(b / 2, alto); perfil.lineTo(-b / 2, alto)
    perfil.lineTo(-b / 2, alto - tf); perfil.lineTo(-tw / 2, alto - tf); perfil.lineTo(-tw / 2, tf); perfil.lineTo(-b / 2, tf); perfil.closePath()
    const viga = (largo) => new THREE.ExtrudeGeometry(perfil, { depth: largo, bevelEnabled: false })
    ;[-0.52, 0.52].forEach((z) => {
      const g = viga(3.4); g.rotateY(Math.PI / 2); g.translate(-1.35, H0, z)
      malla(g, 'est')
    })
    const cruces = n >= 2 ? [-1.25, -0.4, 0.5, 1.35, 1.95] : [-1.25, 1.95]
    cruces.forEach((x) => { const g = viga(0.92); g.translate(x, H0, -0.46); malla(g, 'est') })
    caja(3.4, 0.022, 1.2, 0.35, yTop - 0.011, 0, 'est', { id: 'placa', rough: 0.6 })
    if (n >= 3) {
      // pernos de anclaje con tuerca hexagonal
      ;[-1.25, 0.35, 1.95].forEach((x) => [-0.52, 0.52].forEach((z) => {
        cilY(0.016, 0.16, x, H0 + 0.08, z + (z > 0 ? 0.09 : -0.09), 'est', { id: 'anc', color: 0x4c5056, metal: 0.8 })
        cilY(0.034, 0.03, x, H0 + 0.035, z + (z > 0 ? 0.09 : -0.09), 'est', { id: 'anc', color: 0x4c5056, metal: 0.8 }).geometry = cil(0.034, 0.034, 0.03, 6)
      }))
    }
  }

  // ---------------- Bomba centrífuga ----------------
  const yEje = yTop + 0.62
  const xV = -0.55 // centro de la voluta
  if (n === 0) {
    cilX(0.42, 0.34, xV, yEje, 0, 'equipo')
    cilX(0.13, 0.75, xV + 0.55, yEje, 0, 'equipo')
  } else {
    // Voluta: tubo en espiral que crece hasta la descarga
    const pts = []
    const vueltas = n >= 2 ? 64 : 20
    for (let i = 0; i <= vueltas; i++) {
      const t = i / vueltas, a = -Math.PI / 2 + t * Math.PI * 1.85
      const r = 0.27 + 0.1 * t
      pts.push(new THREE.Vector3(0, Math.sin(a) * r, Math.cos(a) * r))
    }
    const curva = new THREE.CatmullRomCurve3(pts)
    const tubo = new THREE.TubeGeometry(curva, vueltas * 2, 0.1, n >= 2 ? 24 : 8, false)
    // el tubo crece de radio: escalar posiciones según progreso
    const pos = tubo.attributes.position, centro = new THREE.Vector3(), p = new THREE.Vector3()
    const seccion = n >= 2 ? 25 : 9
    for (let i = 0; i < pos.count; i++) {
      const anillo = Math.floor(i / seccion), t = anillo / (vueltas * 2)
      curva.getPointAt(Math.min(1, t), centro)
      p.fromBufferAttribute(pos, i).sub(centro).multiplyScalar(0.55 + 0.75 * t).add(centro)
      pos.setXYZ(i, p.x, p.y, p.z)
    }
    tubo.computeVertexNormals()
    tubo.translate(xV, yEje, 0)
    malla(tubo, 'equipo')
    // discos laterales de la carcasa
    cilX(0.3, 0.2, xV, yEje, 0, 'equipo')
    cilX(0.33, 0.05, xV + 0.13, yEje, 0, 'equipo')
    // succión axial hacia -X, descarga hacia arriba
    cilX(0.13, 0.3, xV - 0.25, yEje, 0, 'equipo', undefined, 0.16)
    const yDesc = yEje + 0.46
    const desc = cilY(0.1, 0.28, xV, yEje + 0.32, 0.24, 'equipo', undefined, 0.12)
    desc.rotation.x = -0.12
    // marco de rodamientos
    cilX(0.14, 0.62, xV + 0.48, yEje, 0, 'equipo', undefined, 0.17)
    if (n >= 2) {
      for (let i = 0; i < 6; i++) { const r = caja(0.5, 0.03, 0.03, xV + 0.48, yEje, 0, 'equipo'); r.rotation.x = (i / 6) * Math.PI; r.position.y = yEje; r.scale.y = 1; r.geometry = new THREE.BoxGeometry(0.5, 0.36, 0.022) }
      cilX(0.19, 0.06, xV + 0.2, yEje, 0, 'equipo')
      // patas de la bomba
      caja(0.12, yEje - yTop - 0.1, 0.5, xV, (yEje + yTop - 0.1) / 2 - 0.05, 0, 'equipo')
      caja(0.1, yEje - yTop - 0.12, 0.34, xV + 0.62, (yEje + yTop) / 2 - 0.06, 0, 'equipo')
    }
    // eje
    cilX(0.035, 0.3, xV + 0.9, yEje, 0, 'motor', { id: 'eje', color: 0xb7bcc1, metal: 0.95, rough: 0.2 })
    if (n >= 3) {
      // drenaje y venteo
      cilY(0.02, 0.08, xV, yEje - 0.5, 0, 'equipo')
      cilY(0.02, 0.08, xV + 0.1, yEje + 0.36, -0.05, 'equipo')
    }
    // bridas de la bomba (piping)
    brida(0.16, xV - 0.42, yEje, 0, 'x')
    brida(0.12, xV, yDesc, 0.27, 'y')
  }

  // ---------------- Acople + guarda ----------------
  const xAc = 0.5
  cilX(0.11, 0.14, xAc, yEje, 0, 'motor', { id: 'acople', color: 0x2f3338, metal: 0.7 })
  if (n >= 2) {
    const g = new THREE.CylinderGeometry(0.19, 0.19, 0.42, seg, 1, true, 0, Math.PI)
    const m = malla(g, 'est', { id: 'guarda', color: 0xd2b04c, metal: 0.4, rough: 0.5 })
    m.material.side = THREE.DoubleSide
    m.rotation.z = Math.PI / 2; m.rotation.y = Math.PI / 2; m.position.set(xAc, yEje, 0)
    m.rotation.set(0, 0, Math.PI / 2)
  }

  // ---------------- Motor eléctrico ----------------
  const xM0 = 0.75, xM1 = 1.85, rM = 0.33
  if (n === 0) {
    cilX(rM, xM1 - xM0, (xM0 + xM1) / 2, yEje, 0, 'motor')
  } else {
    cilX(rM, xM1 - xM0, (xM0 + xM1) / 2, yEje, 0, 'motor')
    // escudos
    cilX(rM * 0.92, 0.08, xM0 - 0.02, yEje, 0, 'motor')
    if (n >= 2) {
      // aletas de refrigeración
      const aletas = []
      const na = n >= 3 ? 36 : 20
      for (let i = 0; i < na; i++) {
        const a = (i / na) * Math.PI * 2
        if (Math.sin(a) < -0.75) continue
        const g = new THREE.BoxGeometry(xM1 - xM0 - 0.1, 0.06, 0.012)
        g.translate(0, rM + 0.025, 0); g.rotateX(a); g.translate((xM0 + xM1) / 2, yEje, 0)
        aletas.push(g)
      }
      malla(mergeGeometries(aletas), 'motor')
      // cubierta del ventilador
      cilX(rM + 0.03, 0.26, xM1 + 0.12, yEje, 0, 'motor', undefined, rM + 0.06)
      if (n >= 3) for (let i = 1; i <= 4; i++) {
        const t = new THREE.Mesh(new THREE.TorusGeometry(i * 0.075, 0.008, 6, 40), material('motor', { id: 'rej', color: 0x2c3035, metal: 0.8 }))
        t.rotation.y = Math.PI / 2; t.position.set(xM1 + 0.26, yEje, 0); raiz.add(t)
      }
      // patas y orejas de izaje
      ;[xM0 + 0.15, xM1 - 0.15].forEach((x) => caja(0.16, yEje - yTop - rM + 0.1, 0.62, x, yTop + (yEje - yTop - rM + 0.1) / 2, 0, 'motor'))
      if (n >= 3) {
        const oreja = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 8, 20), material('motor'))
        oreja.position.set((xM0 + xM1) / 2 - 0.25, yEje + rM + 0.08, 0); raiz.add(oreja)
        // placa de características
        caja(0.18, 0.11, 0.005, (xM0 + xM1) / 2 + 0.1, yEje + 0.05, rM + 0.06, 'motor', { id: 'placa', color: 0xc9ccd0, metal: 0.9, rough: 0.2 })
      }
    } else {
      cilX(rM + 0.02, 0.2, xM1 + 0.1, yEje, 0, 'motor')
    }
  }

  // ---------------- ELE: caja de conexión, conduit y botonera ----------------
  caja(0.26, 0.2, 0.26, (xM0 + xM1) / 2 + 0.05, yEje + rM + 0.12, 0, 'ele')
  if (n >= 1) {
    cilY(0.04, 1.4, 2.9, 0.7, 1.15, 'ele', { id: 'poste', color: 0x6b7178 })
    caja(0.32, 0.42, 0.18, 2.9, 1.45, 1.15, 'ele')
  }
  if (n >= 2) {
    const ruta = new THREE.CatmullRomCurve3([
      new THREE.Vector3((xM0 + xM1) / 2 + 0.05, yEje + rM + 0.22, 0.1),
      new THREE.Vector3((xM0 + xM1) / 2 + 0.05, yEje + rM + 0.5, 0.35),
      new THREE.Vector3(2.4, yEje + rM + 0.5, 0.9),
      new THREE.Vector3(2.9, 1.7, 1.15),
    ], false, 'catmullrom', 0.2)
    malla(new THREE.TubeGeometry(ruta, 40, 0.022, 10, false), 'ele')
    if (n >= 3) {
      // pulsadores
      cilX(0.03, 0.04, 2.9, 1.52, 1.25, 'ele', { id: 'verde', color: 0x4f8a5b }).rotation.set(Math.PI / 2, 0, 0)
      cilX(0.03, 0.04, 2.9, 1.4, 1.25, 'ele', { id: 'rojo', color: 0xa8443d }).rotation.set(Math.PI / 2, 0, 0)
      // escalerilla portaconductores
      ;[-0.1, 0.1].forEach((dz) => caja(5.4, 0.06, 0.012, 0.1, 3.05, -1.4 + dz, 'ele', { id: 'band', color: 0x9aa0a6, metal: 0.8 }))
      for (let i = 0; i < 18; i++) caja(0.02, 0.012, 0.2, -2.5 + i * 0.3, 3.03, -1.4, 'ele', { id: 'band', color: 0x9aa0a6, metal: 0.8 })
    }
  }

  // ---------------- Piping: succión, descarga, válvulas ----------------
  const rS = 0.16, rD = 0.12
  const xSuc = xV - 0.44
  const yDesc = yEje + 0.48
  // succión horizontal hacia -X
  if (n >= 2) cilX(rS, 0.3, xSuc - 0.18, yEje, 0, 'pip', undefined, rS * 1.35) // reductor
  const xLargo = -3.2
  const ini = n >= 2 ? xSuc - 0.33 : xSuc
  cilX(rS * (n >= 2 ? 1.35 : 1), ini - xLargo, (ini + xLargo) / 2, yEje, 0, 'pip')
  const valvula = (x, y, z, r, eje, mano) => {
    if (n <= 1) { caja(r * 2.6, r * 2.6, r * 2.6, x, y, z, 'pip', { id: 'val', color: render ? 0x3f4a55 : 0x9c7f64 }); return }
    const cuerpo = new THREE.Mesh(new THREE.SphereGeometry(r * 1.45, seg, seg / 2), material('pip', { id: 'val', color: render ? 0x3f4a55 : 0x9c7f64 }))
    cuerpo.position.set(x, y, z); cuerpo.scale.set(eje === 'x' ? 1.2 : 1, eje === 'y' ? 1.2 : 1, 1); raiz.add(cuerpo); solidos.push(cuerpo)
    if (eje === 'x') { brida(r, x - r * 1.7, y, z, 'x'); brida(r, x + r * 1.7, y, z, 'x') } else { brida(r, x, y - r * 1.7, z, 'y'); brida(r, x, y + r * 1.7, z, 'y') }
    if (mano) {
      const b = cilY(r * 0.5, r * 3, x, y, z + r * 1.9, 'pip', { id: 'val', color: render ? 0x3f4a55 : 0x9c7f64 }); b.rotation.x = Math.PI / 2
      const vol = new THREE.Mesh(new THREE.TorusGeometry(r * 1.3, 0.016, 8, 32), material('pip', { id: 'volante', color: 0x2f5d8a }))
      vol.position.set(x, y, z + r * 3.5); raiz.add(vol)
      if (n >= 3) for (let i = 0; i < 3; i++) { const s = caja(r * 2.6, 0.012, 0.012, x, y, z + r * 3.5, 'pip', { id: 'volante', color: 0x2f5d8a }); s.rotation.z = (i / 3) * Math.PI }
    }
  }
  valvula(-2.2, yEje, 0, rS * 1.35, 'x', true)
  if (n >= 3) {
    // soporte de cañería
    cilY(0.05, yEje - 0.24, -2.75, (yEje - 0.24) / 2, 0, 'est')
    caja(0.5, 0.04, 0.3, -2.75, yEje - rS * 1.35 - 0.03, 0, 'est')
    caja(0.4, 0.02, 0.4, -2.75, 0.01, 0, 'est')
  }
  // descarga: sube, codo, horizontal hacia +X por sobre el motor
  const zD = 0.27
  const yCodo = 2.45
  cilY(rD, yCodo - yDesc - 0.3, xV, (yDesc + yCodo - 0.3) / 2 + (n >= 2 ? 0.02 : 0), zD, 'pip')
  if (n >= 1) {
    const codo = new THREE.TorusGeometry(0.3, rD, seg / 2, seg / 2, Math.PI / 2)
    const m = malla(codo, 'pip'); m.position.set(xV + 0.3, yCodo - 0.3, zD)
    m.rotation.z = Math.PI / 2
  }
  cilX(rD, 3.6, xV + 0.3 + 1.8, yCodo, zD, 'pip')
  if (n >= 2) valvula(xV, yDesc + 0.45, zD, rD, 'y', false) // retención
  if (n >= 2) valvula(xV + 1.2, yCodo, zD, rD, 'x', true)
  if (n >= 3) {
    // manómetro
    cilY(0.015, 0.18, xV + 0.55, yCodo + rD + 0.09, zD, 'pip')
    const dial = cilY(0.07, 0.03, xV + 0.55, yCodo + rD + 0.22, zD + 0.02, 'pip', { id: 'man', color: 0xe9e9e6, metal: 0.1 })
    dial.rotation.x = Math.PI / 2
    // colgadores
    ;[1.3, 2.6].forEach((x) => cilY(0.012, 3.4 - yCodo - rD, xV + x, (3.4 + yCodo + rD) / 2, zD, 'est'))
  }

  // ---------------- HVAC: ducto de extracción ----------------
  caja(5.6, 0.38, 0.6, 0.1, 3.2, -1.0, 'hva')
  if (n >= 1) caja(0.5, 0.22, 0.5, 1.2, 2.9, -1.0, 'hva') // rejilla / difusor
  if (n >= 2) for (let i = 0; i < 5; i++) caja(0.04, 0.44, 0.66, -2.4 + i * 1.25, 3.2, -1.0, 'hva', { id: 'junta', color: render ? 0xaab0b5 : 0x8ea2b4 })
  if (n >= 3) [-2.2, -0.1, 2.1].forEach((x) => [-0.72, -1.28].forEach((z) => cilY(0.01, 0.2, x, 3.49, z, 'hva')))

  // ---------------- Coordinación: interferencias detectadas ----------------
  const choques = []
  if (coord) {
    const pts = []
    if (disc.includes('pip') && disc.includes('ele')) pts.push([xV + 1.15, yCodo, zD])
    if (disc.includes('hva') && disc.includes('ele') && n >= 3) pts.push([1.2, 3.03, -1.2])
    if (disc.includes('pip') && disc.includes('est')) pts.push([-2.75, yEje - 0.2, 0])
    if (pts.length === 0) pts.push([xV + 0.3, yCodo - 0.1, zD])
    pts.forEach(([x, y, z]) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), new THREE.MeshBasicMaterial({ color: 0xe0443b, transparent: true, opacity: 0.6, depthWrite: false, depthTest: false }))
      s.position.set(x, y, z); s.renderOrder = 10; s.userData.choque = true; raiz.add(s); choques.push(s)
    })
  }

  // ---------------- As-Built: nube de puntos del escaneo ----------------
  let nube = null
  if (asb) nube = nubeDePuntos(solidos)

  const notas = anotaciones(n, disc)
  const elementos = raiz.children.length
  raiz.add(notas.grupo)
  return { raiz, nube, choques, elementos, n, etiquetas: notas.etiquetas, params: notas.params }
}

// ---------------- Capa técnica tipo CAD: grilla de ejes, cotas paramétricas y tags ----------------
function anotaciones(n, disc) {
  const grupo = new THREE.Group()
  const etiquetas = []
  const tinta = new THREE.LineBasicMaterial({ color: 0x4f6d8a, transparent: true, opacity: 0.85, depthTest: false })
  const fina = new THREE.LineBasicMaterial({ color: 0x4f6d8a, transparent: true, opacity: 0.35, depthTest: false })
  const linea = (pts, mat = tinta) => { const g = new THREE.BufferGeometry().setFromPoints(pts); const l = new THREE.LineSegments(g, mat); l.renderOrder = 5; grupo.add(l) }
  const V = (x, y, z) => new THREE.Vector3(x, y, z)
  // cota alineada: a→b desplazada por d, con líneas de referencia y marcas a 45°
  const cota = (a, b, d, nombre, valor) => {
    const a2 = a.clone().add(d), b2 = b.clone().add(d)
    const dir = b.clone().sub(a).normalize(), nd = d.clone().normalize()
    const t = dir.clone().add(nd).normalize().multiplyScalar(0.06)
    linea([a, a2.clone().addScaledVector(nd, 0.06), b, b2.clone().addScaledVector(nd, 0.06)], fina)
    linea([a2, b2, a2.clone().sub(t), a2.clone().add(t), b2.clone().sub(t), b2.clone().add(t)])
    etiquetas.push({ pos: a2.clone().add(b2).multiplyScalar(0.5).addScaledVector(nd, 0.12), nombre, valor, tipo: 'cota' })
  }
  const tag = (pos, nombre, valor, tipo = 'tag', ancla) => {
    if (ancla) linea([ancla, pos], fina)
    etiquetas.push({ pos, nombre, valor, tipo })
  }

  // Grilla de ejes estructurales (A, B, C / 1, 2) con línea de trazo
  const eje = new THREE.LineDashedMaterial({ color: 0x7c93a8, dashSize: 0.18, gapSize: 0.08, transparent: true, opacity: 0.55, depthTest: false })
  ;[-3, 0.1, 3.2].forEach((x, i) => {
    const g = new THREE.BufferGeometry().setFromPoints([V(x, -0.15, -2.4), V(x, -0.15, 2.7)]); const l = new THREE.Line(g, eje); l.computeLineDistances(); grupo.add(l)
    etiquetas.push({ pos: V(x, -0.15, 2.95), nombre: 'ABC'[i], tipo: 'eje' })
  })
  ;[-1.6, 1.6].forEach((z, i) => {
    const g = new THREE.BufferGeometry().setFromPoints([V(-3.9, -0.15, z), V(4.0, -0.15, z)]); const l = new THREE.Line(g, eje); l.computeLineDistances(); grupo.add(l)
    etiquetas.push({ pos: V(-4.25, -0.15, z), nombre: String(i + 1), tipo: 'eje' })
  })
  // triada de coordenadas
  const o = V(-3.6, 0.02, 2.4)
  const ejeC = (v, c, t) => { const g = new THREE.BufferGeometry().setFromPoints([o, o.clone().add(v)]); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: c, depthTest: false })); l.renderOrder = 6; grupo.add(l); etiquetas.push({ pos: o.clone().addScaledVector(v, 1.25), nombre: t, tipo: 'xyz' }) }
  ejeC(V(0.5, 0, 0), 0xc0504a, 'X'); ejeC(V(0, 0.5, 0), 0x5a9a62, 'Y'); ejeC(V(0, 0, -0.5), 0x4a74b0, 'Z')

  // Cotas generales (LOD 200 en adelante)
  cota(V(-1.35, 0.34, 0.6), V(2.05, 0.34, 0.6), V(0, 0, 0.55), 'L_skid', '3.400')
  cota(V(2.05, 0.34, -0.6), V(2.05, 0.34, 0.6), V(0.55, 0, 0), 'B_skid', '1.200')
  cota(V(-1.35, 0, 0.6), V(-1.35, 0.96, 0.6), V(-0.45, 0, 0), 'EL_eje', '+0.960')
  const params = [
    { n: 'Envolvente', v: 'sin parámetros' },
    { n: 'Familias', v: '6 tipos genéricos' },
    { n: 'Q', v: '120 m³/h' }, { n: 'H', v: '45 m' }, { n: 'P', v: '30 kW' }, { n: 'n', v: '1.480 rpm' },
  ]
  let lista = n === 0 ? params.slice(0, 1) : n === 1 ? params.slice(1, 2) : params.slice(2)
  if (n >= 1) {
    cota(V(0.75, 0.96 + 0.33, -0.2), V(2.11, 0.96 + 0.33, -0.2), V(0, 0.35, 0), 'L_motor', '1.360')
    tag(V(-0.55, 0.3, -0.9), 'Ø_voluta', '740', 'param', V(-0.55, 0.6, -0.3))
  }
  if (n >= 2) {
    if (disc.includes('pip') || true) {
      tag(V(-1.7, 1.45, 0.4), 'DN_succ', '150', 'param', V(-1.7, 0.96, 0))
      tag(V(-0.2, 1.9, 0.9), 'DN_desc', '100', 'param', V(-0.55, 1.7, 0.27))
      cota(V(-0.55, 0, 1.2), V(-0.55, 2.45, 1.2), V(-0.5, 0, 0), 'EL_TOP', '+2.450')
      tag(V(-2.2, 1.55, -0.2), 'HV-101', 'compuerta', 'tag', V(-2.2, 1.2, 0))
      tag(V(0.25, 1.85, 0.5), 'CV-101', 'retención', 'tag', V(-0.55, 1.88, 0.27))
    }
    tag(V(2.9, 2.05, 1.5), 'LCS-101', 'IP65', 'tag', V(2.9, 1.66, 1.15))
  }
  if (n >= 3) {
    tag(V(-1.45, 0.55, 0.85), 'Pernos', '8× M16 · 150#', 'param', V(-0.98, 0.96, 0.1))
    tag(V(0.35, -0.05, 1.05), 'Anclaje', '6× M20 L=160', 'param', V(0.35, 0.1, 0.61))
    tag(V(0.6, 2.95, 0.8), 'PI-101', '0–10 bar', 'tag', V(0.0, 2.8, 0.29))
    tag(V(2.7, 3.55, -0.5), 'Ducto', '600 × 380', 'param', V(2.4, 3.2, -0.7))
    tag(V(-2.75, 0.5, -0.6), 'Soporte', 'PS-03', 'tag', V(-2.75, 0.4, 0))
    lista = lista.concat([{ n: 'Brida', v: 'ASME B16.5' }])
  }
  if (n === 4) {
    tag(V(-0.9, 1.2, 0.75), 'Δ', '+12 mm', 'desv', V(-0.98, 0.96, 0.1))
    tag(V(1.5, 1.6, 0.9), 'Δ', '−7 mm', 'desv', V(1.3, 1.29, 0.3))
    tag(V(1.9, 2.75, 0.8), 'Δ', '+4 mm', 'desv', V(1.6, 2.45, 0.27))
    lista = [{ n: 'Escaneo', v: 'tolerancia ±5 mm' }].concat(lista)
  }
  return { grupo, etiquetas, params: lista }
}

// Muestrea puntos sobre las superficies, como un escaneo láser real
function nubeDePuntos(mallas) {
  const pos = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3()
  mallas.forEach((m) => {
    m.updateMatrixWorld(true)
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry
    const v = g.attributes.position
    const tris = v.count / 3
    const paso = Math.max(1, Math.floor(tris / 260))
    for (let t = 0; t < tris; t += paso) {
      a.fromBufferAttribute(v, t * 3).applyMatrix4(m.matrixWorld)
      b.fromBufferAttribute(v, t * 3 + 1).applyMatrix4(m.matrixWorld)
      c.fromBufferAttribute(v, t * 3 + 2).applyMatrix4(m.matrixWorld)
      const area = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2
      const k = Math.min(30, Math.ceil(area * 420))
      for (let i = 0; i < k; i++) {
        let r1 = Math.random(), r2 = Math.random()
        if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2 }
        p.copy(a).addScaledVector(b.clone().sub(a), r1).addScaledVector(c.clone().sub(a), r2)
        pos.push(p.x + (Math.random() - 0.5) * 0.008, p.y + (Math.random() - 0.5) * 0.008, p.z + (Math.random() - 0.5) * 0.008)
      }
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return new THREE.Points(g, new THREE.PointsMaterial({ color: 0x5fb3c9, size: 0.012, transparent: true, opacity: 0.75, depthWrite: false }))
}
