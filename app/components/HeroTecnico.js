'use client'
import { useEffect, useRef } from 'react'
import Header from './Header'

// Portada fija mientras se baja: el render se convierte en el modelo técnico con una línea de escaneo.
export default function HeroTecnico() {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    let raf = 0
    const medir = () => {
      raf = 0
      const r = el.getBoundingClientRect()
      const fijo = el.firstElementChild.offsetHeight
      const recorrido = Math.max(1, r.height - fijo)
      const p = Math.min(1, Math.max(0, -r.top / recorrido))
      el.style.setProperty('--p', p.toFixed(4))
      el.style.setProperty('--l', Math.min(1, p * 5, (1 - p) * 5).toFixed(3))
    }
    const pedir = () => { if (!raf) raf = requestAnimationFrame(medir) }
    medir()
    addEventListener('scroll', pedir, { passive: true })
    addEventListener('resize', pedir)
    return () => { removeEventListener('scroll', pedir); removeEventListener('resize', pedir); cancelAnimationFrame(raf) }
  }, [])
  return (
    <section className="hero" ref={ref}>
      <div className="hero-fijo">
        <img className="hero-render" src="/img/hero.webp" alt="Render de proyecto de Tramo Norte" />
        <img className="hero-tecnica" src="/img/hero-tecnico.webp" alt="Modelo BIM técnico del mismo proyecto" />
        <span className="hero-linea" aria-hidden="true" />
        <Header />
        <h1>Cada <b>Tramo</b> te acerca a tu <b>Norte.</b></h1>
        <p className="hero-etiqueta" aria-hidden="true"><span>Render</span><span>Modelo BIM · LOD 400</span></p>
      </div>
    </section>
  )
}
