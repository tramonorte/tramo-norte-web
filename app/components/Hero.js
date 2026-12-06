import Header from './Header'

// Portada: render del CEU con un panel de vidrio encima.
export default function Hero() {
  return (
    <section className="hero">
      <div className="hero-marco">
        <img className="hero-render" src="/img/hero.webp" alt="Render de Tramo Norte" fetchPriority="high" />
        <span className="hero-velo" aria-hidden="true" />
      </div>
      <Header />
      <h1>Cada <b>Tramo</b> te acerca a tu <b>Norte.</b></h1>
      <div className="hero-panel vidrio">
        <p className="hero-panel-eyebrow">ARQUITECTURA · BIM · VISUALIZACIÓN</p>
        <p>Diseñamos, modelamos y coordinamos tu proyecto desde Antofagasta.</p>
        <div className="hero-panel-botones">
          <a className="boton" href="#contacto">Cotizar proyecto</a>
          <a className="boton boton-vidrio" href="/portafolio">Ver portafolio</a>
        </div>
      </div>
    </section>
  )
}
