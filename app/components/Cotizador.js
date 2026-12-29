'use client'
import { useMemo, useRef, useState } from 'react'
import Bomba3D from './Bomba3D'

// Tarifas SUPUESTAS (CLP neto por m², modelación LOD 300, obra residencial).
// Reemplazar por los valores reales de Tramo Norte cuando estén.
const DISCIPLINAS = [
  { id: 'arq', nombre: 'Arquitectura', corto: 'ARQ', m2: 1800 },
  { id: 'est', nombre: 'Estructura', corto: 'EST', m2: 1500 },
  { id: 'mec', nombre: 'Mecánica', corto: 'MEC', m2: 1600 },
  { id: 'pip', nombre: 'Piping', corto: 'PIP', m2: 2400 },
  { id: 'ele', nombre: 'Eléctrico', corto: 'ELE', m2: 1200 },
  { id: 'hva', nombre: 'HVAC', corto: 'HVAC', m2: 1400 },
]
const OBRAS = [
  { id: 'res', nombre: 'Residencial particular', f: 1.0 },
  { id: 'inm', nombre: 'Inmobiliaria', f: 0.85, nota: 'plantas repetitivas' },
  { id: 'ene', nombre: 'Energía', f: 1.3 },
  { id: 'min', nombre: 'Minería', f: 1.45 },
  { id: 'via', nombre: 'Viales / viaductos', f: 1.2 },
]
const LODS = [
  { id: '200', nombre: 'LOD 200', f: 0.7, texto: 'Volúmenes y sistemas genéricos' },
  { id: '250', nombre: 'LOD 250', f: 0.85, texto: 'Geometría aproximada con tipos' },
  { id: '300', nombre: 'LOD 300', f: 1.0, texto: 'Geometría precisa para planos' },
  { id: '350', nombre: 'LOD 350', f: 1.25, texto: 'Conexiones e interfaces' },
  { id: 'asb', nombre: 'As-Built', f: 1.4, texto: 'Registro de lo construido' },
]
const TRABAJOS = [
  { id: 'mod', nombre: 'Modelación', texto: 'Modelo BIM por disciplina', pct: 0, fijo: 0 },
  { id: 'coo', nombre: 'Coordinación', texto: 'Federado, interferencias y reportes', pct: 0.3, fijo: 0 },
  { id: 'ren', nombre: 'Renderizado', texto: 'Imágenes y recorrido de alta calidad', pct: 0.12, fijo: 450000 },
  { id: 'app', nombre: 'App virtual', texto: 'Android, Windows, Unreal o Unity', pct: 0.2, fijo: 1800000 },
]
const PLAZOS = [
  { id: 'nor', nombre: 'Normal', texto: 'Según carga del equipo', f: 1 },
  { id: 'pri', nombre: 'Prioritario', texto: 'Equipo dedicado', f: 1.15 },
  { id: 'urg', nombre: 'Urgente', texto: 'Turnos extendidos', f: 1.3 },
]
const BASES = [
  { id: 'cad', nombre: 'Planos CAD / IFC', texto: 'Información completa', f: 1 },
  { id: 'pdf', nombre: 'Solo PDF', texto: 'Hay que redibujar', f: 1.12 },
  { id: 'esc', nombre: 'Sin planos', texto: 'Requiere levantamiento o escáner', f: 1.25 },
]
const MINIMO = 450000
// Superficie: deslizador logarítmico (precisión fina en obras chicas, alcance hasta 100.000 m²)
const M2_MIN = 20, M2_MAX = 100000
const pasoM2 = (v) => (v < 200 ? 5 : v < 1000 ? 10 : v < 5000 ? 50 : v < 20000 ? 100 : 500)
const redondear = (v) => { const p = pasoM2(v); return Math.min(M2_MAX, Math.max(M2_MIN, Math.round(v / p) * p)) }
const aDeslizador = (v) => Math.round((Math.log(Math.max(M2_MIN, Math.min(M2_MAX, v)) / M2_MIN) / Math.log(M2_MAX / M2_MIN)) * 1000)
const deDeslizador = (x) => redondear(M2_MIN * Math.pow(M2_MAX / M2_MIN, x / 1000))
const PRESETS = [120, 500, 1000, 2500, 5000, 10000]
// Textura de fondo: curvas de nivel suaves (se mueven lento detrás del vidrio)
const CURVAS = Array.from({ length: 26 }, (_, i) => {
  const y0 = i * 46
  let d = `M -200 ${y0}`
  for (let x = -200; x <= 2200; x += 60) {
    const y = y0 + Math.sin(x / 210 + i * 0.55) * 26 + Math.sin(x / 97 + i * 1.3) * 9 + Math.cos(x / 430 - i * 0.2) * 18
    d += ` L ${x} ${y.toFixed(1)}`
  }
  return d
})
const miles = (n) => Number(n).toLocaleString('es-CL')
const IVA = 0.19
const WHATSAPP = '56921995196'
const HOJA_URL = 'https://script.google.com/macros/s/AKfycbyDTqHrX3kKAbp9i2rvqpWCj8DR-t-w7jkdrEBkqjig8_EbDUwpIhySbIeuYjcMa7rV/exec'

const clp = (n) => '$' + (Math.round(n / 1000) * 1000).toLocaleString('es-CL')

function calcular({ obra, m2, disc, lod, trab, plazo, base }) {
  const area = Math.max(0, Number(m2) || 0)
  if (!area || disc.length === 0 || trab.length === 0) return null
  const o = OBRAS.find((x) => x.id === obra)
  const l = LODS.find((x) => x.id === lod)
  // Economía de escala: proyectos grandes pagan menos por m² (tope ±)
  const escala = Math.min(1.25, Math.max(0.6, Math.pow(area / 1000, -0.12)))
  const porM2 = DISCIPLINAS.filter((d) => disc.includes(d.id)).reduce((s, d) => s + d.m2, 0)
  const modelo = area * porM2 * o.f * l.f * escala
  let neto = trab.includes('mod') ? modelo : modelo * 0.35 // sin modelación, se asume modelo existente
  TRABAJOS.filter((t) => t.id !== 'mod' && trab.includes(t.id)).forEach((t) => { neto += modelo * t.pct + t.fijo })
  neto *= PLAZOS.find((x) => x.id === plazo).f * BASES.find((x) => x.id === base).f
  neto = Math.max(MINIMO, neto)
  const bajo = neto * 0.85, alto = neto * 1.15
  return { escala, bajo, alto, ivaB: bajo * IVA, ivaA: alto * IVA, totB: bajo * (1 + IVA), totA: alto * (1 + IVA), porM2: neto / area }
}

function Chip({ activo, onClick, children, sub }) {
  return (
    <button type="button" className={'cot-chip' + (activo ? ' activo' : '')} aria-pressed={activo} onClick={onClick}>
      <span>{children}</span>
      {sub && <small>{sub}</small>}
    </button>
  )
}

export default function Cotizador() {
  const [obra, setObra] = useState('res')
  const [m2, setM2] = useState('850')
  const [editM2, setEditM2] = useState(false)
  const [disc, setDisc] = useState(['arq', 'est', 'mec'])
  const [lod, setLod] = useState('300')
  const [trab, setTrab] = useState(['mod'])
  const [plazo, setPlazo] = useState('nor')
  const [base, setBase] = useState('cad')
  const [copiado, setCopiado] = useState(false)
  const [c, setC] = useState({ nombre: '', empresa: '', correo: '', telefono: '' })
  const [enviado, setEnviado] = useState(false)

  // Embudo del cotizador en el contador de visitas: "empezó" una sola vez y "solicitud" con lo elegido (sin datos personales)
  const empezo = useRef(false)
  const alUsar = () => {
    if (empezo.current) return
    empezo.current = true
    window.tnVisita?.('cotizador: empezó')
  }

  const alternar = (lista, fijar, id) => fijar(lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id])
  const r = useMemo(() => calcular({ obra, m2, disc, lod, trab, plazo, base }), [obra, m2, disc, lod, trab, plazo, base])
  const campo = (k) => (e) => setC({ ...c, [k]: e.target.value })

  const resumen = () => {
    const nom = (arr, ids) => arr.filter((x) => ids.includes(x.id)).map((x) => x.nombre).join(', ')
    return [
      'Hola Tramo Norte, quiero una cotización BIM.',
      `Nombre: ${c.nombre}`,
      c.empresa && `Empresa: ${c.empresa}`,
      c.correo && `Correo: ${c.correo}`,
      c.telefono && `Teléfono: ${c.telefono}`,
      `Tipo de obra: ${OBRAS.find((x) => x.id === obra).nombre}`,
      `Superficie: ${miles(m2)} m²`,
      `Disciplinas: ${nom(DISCIPLINAS, disc)}`,
      `Nivel de detalle: ${LODS.find((x) => x.id === lod).nombre}`,
      `Trabajo: ${nom(TRABAJOS, trab)}`,
      `Plazo: ${PLAZOS.find((x) => x.id === plazo).nombre}`,
      `Información base: ${BASES.find((x) => x.id === base).nombre}`,
      r && `Rango referencial: ${clp(r.totB)} a ${clp(r.totA)} (IVA incluido)`,
    ].filter(Boolean)
  }

  const copiar = () => {
    navigator.clipboard?.writeText(resumen().slice(1).join('\n')).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 2200) }).catch(() => {})
  }

  const enviar = (e) => {
    e.preventDefault()
    const lineas = resumen()
    const datos = new URLSearchParams({
      fecha: new Date().toLocaleString('es-CL'),
      nombre: c.nombre, correo: c.correo, email: c.correo, telefono: c.telefono,
      servicio: 'Cotizador BIM',
      mensaje: lineas.slice(1).join(' | '),
      origen: 'tramonorte.cl/ingenieria/cotizador',
    })
    fetch(HOJA_URL, { method: 'POST', mode: 'no-cors', body: datos, keepalive: true }).catch(() => {})
    window.tnVisita?.(`cotizador: solicitud · ${OBRAS.find((x) => x.id === obra).nombre} · ${miles(m2)} m² · ${LODS.find((x) => x.id === lod).nombre}`)
    setEnviado(true)
    window.open(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(lineas.join('\n'))}`, '_blank')
  }

  return (
    <section className="cot">
      <div className="cot-color" aria-hidden="true"><i /><i /><i /></div>
      <div className="cot-textura" aria-hidden="true">
        {[0, 1].map((k) => (
          <svg key={k} className={'cot-curvas cot-curvas-' + k} viewBox="0 0 2000 1200" preserveAspectRatio="none">
            {CURVAS.map((d, i) => <path key={i} d={d} />)}
          </svg>
        ))}
      </div>

      <header className="cot-cabeza">
        <p className="cot-eyebrow">INGENIERÍA · COTIZADOR BIM</p>
        <h1>Cotiza tu modelo BIM<br />en menos de un minuto</h1>
        <p className="cot-bajada">Elige el tipo de obra, la superficie, las disciplinas y el nivel de detalle. El modelo 3D cambia con cada opción y te mostramos al instante un rango referencial en pesos chilenos.</p>
      </header>

      <div className="cot-grilla">
        <div className="cot-pasos" onClickCapture={alUsar} onChangeCapture={alUsar}>
          <div className="burbuja cot-paso">
            <h2><b>1</b> Tipo de obra</h2>
            <div className="cot-chips">
              {OBRAS.map((o) => <Chip key={o.id} activo={obra === o.id} onClick={() => setObra(o.id)}>{o.nombre}</Chip>)}
            </div>
          </div>

          <div className="burbuja cot-paso">
            <h2><b>2</b> Superficie a modelar</h2>
            <div className="cot-m2">
              <button type="button" className="cot-mas" aria-label="Restar" onClick={() => setM2(String(redondear(Math.max(M2_MIN, (Number(m2) || 0) - pasoM2(Number(m2) || 0)))))}>−</button>
              <label className="cot-m2-campo">
                <input type="text" inputMode="numeric" value={editM2 ? m2 : miles(m2 || 0)}
                  onFocus={() => setEditM2(true)} onBlur={() => { setEditM2(false); if (Number(m2) > M2_MAX) setM2(String(M2_MAX)) }}
                  onChange={(e) => setM2(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-label="Superficie en metros cuadrados" />
                <span>m²</span>
              </label>
              <button type="button" className="cot-mas" aria-label="Sumar" onClick={() => setM2(String(redondear((Number(m2) || 0) + pasoM2(Number(m2) || 0))))}>+</button>
              <p className="cot-m2-eq">{Number(m2) > 0 ? <>Equivale a una planta de <b>{Math.round(Math.sqrt(Number(m2)))} × {Math.round(Math.sqrt(Number(m2)))} m</b><br />Ajuste por escala <b>{r ? (r.escala >= 1 ? '+' : '−') + Math.abs(Math.round((r.escala - 1) * 100)) + ' %' : '—'}</b></> : 'Ingresa la superficie'}</p>
            </div>
            <input className="cot-rango" type="range" min="0" max="1000" step="1" value={aDeslizador(Number(m2) || M2_MIN)} onChange={(e) => setM2(String(deDeslizador(Number(e.target.value))))} aria-label="Ajustar superficie"
              style={{ '--lleno': aDeslizador(Number(m2) || M2_MIN) / 10 + '%' }} />
            <div className="cot-escala" aria-hidden="true"><span>20</span><span>100</span><span>1.000</span><span>10.000</span><span>100.000 m²</span></div>
            <div className="cot-presets">
              {PRESETS.map((v) => <button type="button" key={v} className={Number(m2) === v ? 'activo' : ''} onClick={() => setM2(String(v))}>{miles(v)} m²</button>)}
            </div>
          </div>

          <div className="burbuja cot-paso">
            <h2><b>3</b> Disciplinas</h2>
            <div className="cot-chips">
              {DISCIPLINAS.map((d) => <Chip key={d.id} activo={disc.includes(d.id)} onClick={() => alternar(disc, setDisc, d.id)}>{d.nombre}</Chip>)}
            </div>
          </div>

          <div className="burbuja cot-paso">
            <h2><b>4</b> Nivel de detalle</h2>
            <div className="cot-chips cot-chips-lod">
              {LODS.map((l) => <Chip key={l.id} activo={lod === l.id} onClick={() => setLod(l.id)} sub={l.texto}>{l.nombre}</Chip>)}
            </div>
          </div>

          <div className="burbuja cot-paso">
            <h2><b>5</b> Trabajo requerido</h2>
            <div className="cot-chips cot-chips-trab">
              {TRABAJOS.map((t) => <Chip key={t.id} activo={trab.includes(t.id)} onClick={() => alternar(trab, setTrab, t.id)} sub={t.texto}>{t.nombre}</Chip>)}
            </div>
          </div>
          <div className="burbuja cot-paso">
            <h2><b>6</b> Plazo e información disponible</h2>
            <div className="cot-chips cot-chips-trab">
              {PLAZOS.map((x) => <Chip key={x.id} activo={plazo === x.id} onClick={() => setPlazo(x.id)} sub={x.texto}>{x.nombre}</Chip>)}
            </div>
            <div className="cot-chips cot-chips-trab cot-chips-sep">
              {BASES.map((x) => <Chip key={x.id} activo={base === x.id} onClick={() => setBase(x.id)} sub={x.texto}>{x.nombre}</Chip>)}
            </div>
          </div>

          <form className="burbuja cot-paso cot-contacto" onSubmit={enviar}>
            <h2><b>7</b> Recibe tu cotización formal</h2>
            <div className="cot-campos">
            <input required placeholder="Nombre" value={c.nombre} onChange={campo('nombre')} />
            <input placeholder="Empresa" value={c.empresa} onChange={campo('empresa')} />
            <input required type="email" placeholder="Correo" value={c.correo} onChange={campo('correo')} />
            <input type="tel" placeholder="Teléfono" value={c.telefono} onChange={campo('telefono')} />
            </div>
            <div className="cot-acciones">
            <button className="boton" type="submit" disabled={!r}>Solicitar revisión formal</button>
            <button type="button" className="cot-copiar" onClick={copiar}>{copiado ? 'Resumen copiado' : 'Copiar resumen'}</button>
            </div>
            {enviado && <p className="cot-ok">¡Gracias! Abrimos WhatsApp con tu resumen para enviarlo.</p>}
          </form>
        </div>

        <aside className="cot-lado">
          <Bomba3D lod={lod} disc={disc} trab={trab} />
          <div className="burbuja burbuja-grande cot-resultado" aria-live="polite">
            <p className="cot-eyebrow">RANGO ESTIMADO</p>
            {r ? (
              <>
                <p className="cot-total"><em>{clp(r.totB)}</em><span> a </span><em>{clp(r.totA)}</em></p>
                <p className="cot-total-pie">Total con IVA · CLP</p>
                <dl className="cot-tabla">
                  <div><dt>Valor neto</dt><dd>{clp(r.bajo)} – {clp(r.alto)}</dd></div>
                  <div><dt>IVA 19 %</dt><dd>{clp(r.ivaB)} – {clp(r.ivaA)}</dd></div>
                  <div><dt>Total estimado</dt><dd>{clp(r.totB)} – {clp(r.totA)}</dd></div>
                  <div><dt>Referencia neta por m²</dt><dd>{clp(r.porM2)}</dd></div>
                </dl>
              </>
            ) : (
              <p className="cot-vacio">Ingresa la superficie y elige al menos una disciplina y un trabajo.</p>
            )}
            <ul className="cot-ajustes">
              <li><b>Puede bajar</b> con plantas repetitivas o alcance parcial.</li>
              <li><b>Puede subir</b> con plazos urgentes, alta complejidad o poca información base.</li>
            </ul>
            <p className="cot-aviso">Valor exprés referencial para una primera conversación; no es una cotización formal. El presupuesto final depende de la documentación disponible, la complejidad técnica, los plazos y la repetitividad del proyecto.</p>
          </div>

        </aside>
      </div>
    </section>
  )
}
