import Header from './Header'
import PortadaFondo from './PortadaFondo'

// Portada: una imagen por servicio (arquitectura, BIM, academia) con un panel de vidrio encima.
export default function Hero() {
  return (
    <section className="hero">
      <PortadaFondo />
      <Header />
      <h1>Cada <b>Tramo</b> te acerca a tu <b>Norte.</b></h1>
      <div className="hero-panel">
        <p className="hero-panel-eyebrow">ARQUITECTURA · BIM &amp; INGENIERÍA · ACADEMIA</p>
        <p>Diseñamos, modelamos y coordinamos tu proyecto desde Antofagasta.</p>
        <div className="hero-panel-botones">
          <a className="boton" href="#contacto">Cotizar proyecto</a>
          <a className="boton" href="/portafolio">Ver portafolio</a>
        </div>
      </div>
    </section>
  )
}
