'use client'
import { useRef } from 'react'

// Tarjeta con el render encima y el dibujo técnico debajo; el cursor abre un círculo difuminado.
export default function Revela({ render, tecnica, alt, texto, retraso }) {
  const ref = useRef(null)
  const mover = (e) => {
    const el = ref.current
    const r = el.getBoundingClientRect()
    el.style.setProperty('--x', `${e.clientX - r.left}px`)
    el.style.setProperty('--y', `${e.clientY - r.top}px`)
    el.classList.add('revela-on')
  }
  const salir = () => ref.current.classList.remove('revela-on')
  return (
    <figure className="anim revela" style={retraso ? { '--d': retraso } : undefined}>
      <div className="revela-marco" ref={ref} onPointerMove={mover} onPointerEnter={mover} onPointerLeave={salir} onPointerCancel={salir}>
        <img className="revela-tecnica" src={tecnica} alt={`${alt}, dibujo técnico`} loading="lazy" />
        <img className="revela-render" src={render} alt={alt} loading="lazy" />
      </div>
      <figcaption>{texto}</figcaption>
    </figure>
  )
}
