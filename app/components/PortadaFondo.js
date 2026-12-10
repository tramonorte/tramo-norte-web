'use client'
import { useEffect, useState } from 'react'

// Fondo rotativo de la portada: una imagen por servicio, con fundido.
const DIAPOS = [
  { src: '/img/hero.webp', alt: 'Render de arquitectura de Tramo Norte', nombre: 'Arquitectura', href: '/portafolio' },
  { src: '/img/proyectos/simulacion-minera/01.webp', alt: 'Simulación de faena minera con modelo BIM', nombre: 'BIM & Ingeniería', href: '/ingenieria' },
  { src: '/img/portada/academia.webp', alt: 'Modelos BIM en línea de los cursos de Academia', nombre: 'Academia', href: '/academia' },
]
const ESPERA = 6500

export default function PortadaFondo() {
  const [i, setI] = useState(0)

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setTimeout(() => setI((n) => (n + 1) % DIAPOS.length), ESPERA)
    return () => clearTimeout(t)
  }, [i])

  return (
    <>
      <div className="hero-marco">
        {DIAPOS.map((d, n) => (
          <img
            key={d.src}
            className={'hero-render' + (n === i ? ' activa' : '')}
            src={d.src}
            alt={n === i ? d.alt : ''}
            aria-hidden={n === i ? undefined : 'true'}
            fetchPriority={n === 0 ? 'high' : 'low'}
            loading={n === 0 ? 'eager' : 'lazy'}
          />
        ))}
        <span className="hero-velo" aria-hidden="true" />
      </div>
      <div className="hero-diapos">
        {DIAPOS.map((d, n) => (
          <button
            key={d.src}
            type="button"
            className={n === i ? 'activa' : ''}
            aria-pressed={n === i}
            onClick={() => setI(n)}
            style={{ '--espera': ESPERA + 'ms' }}
          >
            <i aria-hidden="true"><b key={i} /></i>
            {d.nombre}
          </button>
        ))}
      </div>
    </>
  )
}
