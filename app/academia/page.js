import Link from 'next/link'
import Header from '../components/Header'
import Footer from '../components/Footer'
import Construyendo from '../components/Construyendo'

export const metadata = { title: 'Academia — Tramo Norte' }

const CURSOS = [
  { img: 1, nombre: 'Revit Básico', texto: 'Modela una vivienda completa: muros, losas, escaleras, vistas y láminas listas para imprimir.', avance: 72 },
  { img: 2, nombre: 'Revit + Cubicación', texto: 'Saca las cantidades de obra directamente del modelo con tablas de planificación y gráficos.', avance: 54 },
  { img: 3, nombre: 'BIM Avanzado + Coordinación', texto: 'Coordina estructura y especialidades, detecta interferencias y gestiona el modelo federado.', avance: 38 },
]

const CINTA = 'EN CONSTRUCCIÓN · ACADEMIA TRAMO NORTE · PRÓXIMAMENTE · CURSOS BIM · '

function Cinta({ clase }) {
  return (
    <div className={'cinta ' + clase} aria-hidden="true">
      <div className="cinta-pista">
        {Array.from({ length: 6 }, (_, i) => <span key={i}>{CINTA}</span>)}
      </div>
    </div>
  )
}

export default function Academia() {
  return (
    <main className="academia">
      <section className="aca-hero">
        <Header />
        <div className="aca-texto">
          <p className="aca-eyebrow">ACADEMIA TRAMO NORTE</p>
          <h1>Estamos<br />construyendo<span className="aca-cursor" aria-hidden="true" /></h1>
          <p className="aca-bajada">Muy pronto abriremos nuestros cursos de Revit y BIM, pensados para estudiantes, profesionales y equipos de empresa.</p>
          <div className="aca-obra" role="progressbar" aria-valuenow={60} aria-valuemin={0} aria-valuemax={100} aria-label="Avance de la academia">
            <div className="aca-obra-barra"><i /></div>
            <span>Avance de obra</span>
          </div>
        </div>
        <Construyendo />
      </section>

      <div className="cintas">
        <Cinta clase="cinta-a" />
        <Cinta clase="cinta-b" />
      </div>

      <section className="aca-cursos">
        <h2 className="aca-pildora anim">CURSOS REVIT TRAMO NORTE</h2>
        <div className="aca-fila">
          {CURSOS.map((c, i) => (
            <article key={c.img} className="anim aca-curso vidrio" style={{ '--d': `${i * 0.15}s` }}>
              <div className="aca-tarjeta">
                <img className="solo-claro" src={`/img/academia-linea-${c.img}.webp`} alt={`Capacitación BIM: ${c.nombre}`} loading="lazy" />
                <img className="solo-oscuro" src={`/img/academia-linea-oscuro-${c.img}.webp`} alt="" loading="lazy" />
                <span className="aca-sello">Próximamente</span>
              </div>
              <h3>{c.nombre}</h3>
              <p>{c.texto}</p>
              <div className="aca-curso-avance" style={{ '--a': `${c.avance}%` }}>
                <i />
                <span>En preparación</span>
              </div>
            </article>
          ))}
        </div>
        <Link className="boton" href="/#contacto">Quiero que me avisen</Link>
      </section>
      <Footer />
    </main>
  )
}
