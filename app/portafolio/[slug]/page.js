import Link from 'next/link'
import { notFound } from 'next/navigation'
import Header from '../../components/Header'
import Footer from '../../components/Footer'
import Galeria from '../../components/Galeria'
import { PROYECTOS } from '../proyectos'

export const dynamicParams = false
export function generateStaticParams() {
  return PROYECTOS.map((p) => ({ slug: p.slug }))
}
export function generateMetadata({ params }) {
  const p = PROYECTOS.find((x) => x.slug === params.slug)
  return { title: p ? `${p.nombre} — Tramo Norte` : 'Proyecto — Tramo Norte' }
}

export default function Proyecto({ params }) {
  const i = PROYECTOS.findIndex((x) => x.slug === params.slug)
  if (i < 0) notFound()
  const p = PROYECTOS[i]
  const sig = PROYECTOS[(i + 1) % PROYECTOS.length]
  const base = `/img/proyectos/${p.slug}`
  return (
    <main className="degradado proy">
      <Header />
      <section className="proy-hero">
        <img src={`${base}/${p.portada}.webp`} alt={p.nombre} fetchPriority="high" />
        <h1>{p.sigla && <small>{p.sigla}</small>}{p.nombre}<span>{p.lugar}</span></h1>
      </section>
      <section className="proy-intro">
        <div className="anim">
          <p className="proy-etiqueta">PROYECTO</p>
          <h2>{p.nombre}</h2>
          <p className="proy-lugar">{p.lugar}</p>
        </div>
        <div className="proy-texto anim vidrio" style={{ '--d': '0.15s' }}>
          {p.texto.map((t, j) => <p key={j}>{t}</p>)}
        </div>
      </section>
      {p.antesVideo && (
        <section className="proy-galeria-zona">
          <Galeria base={base} nombre={p.nombre} imagenes={p.antesVideo} />
        </section>
      )}
      {p.video && (
        <section className="proy-video anim">
          <video src={`${base}/${p.video}.mp4`} poster={`${base}/${p.video}.webp`} controls playsInline preload="none" />
        </section>
      )}
      <section className="proy-galeria-zona">
        <Galeria base={base} nombre={p.nombre} imagenes={p.imagenes} />
      </section>
      <section className="proy-nav">
        <Link className="boton" href="/portafolio">Volver al portafolio</Link>
        <Link className="proy-sig anim" href={`/portafolio/${sig.slug}`}>
          <span>Siguiente proyecto</span>
          <b>{sig.nombre}</b>
        </Link>
      </section>
      <Footer />
    </main>
  )
}
