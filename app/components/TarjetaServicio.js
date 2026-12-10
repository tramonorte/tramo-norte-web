'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { DistortionWave } from 'distortion-waves'

// Tarjeta de servicio: al pulsarla, una onda de distorsión sube desde el enlace,
// destapa la imagen del servicio y luego abre su página.
export default function TarjetaServicio({ s, i }) {
  const router = useRouter()
  const enlace = useRef(null)
  const [ir, setIr] = useState(false)
  const fuera = useRef(null)

  // Al volver con el botón Atrás la tarjeta debe verse normal
  useEffect(() => {
    const volver = (e) => { if (e.persisted) setIr(false) }
    addEventListener('pageshow', volver)
    return () => { removeEventListener('pageshow', volver); clearTimeout(fuera.current) }
  }, [])

  const abrir = (e) => {
    // Ctrl/Cmd + clic o clic central: comportamiento normal del enlace
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    if (ir) return
    setIr(true)
    // Por si la onda no llega a terminar (sin WebGL, pestaña oculta…)
    fuera.current = setTimeout(() => router.push(s.href), 2200)
  }

  return (
    <DistortionWave
      className="servicios-tarjeta anim vidrio"
      style={{ '--d': `${i * 0.15}s` }}
      revealed={ir}
      source={enlace}
      palette="ocean"
      onFinish={(abierto) => {
        if (!abierto) return
        clearTimeout(fuera.current)
        router.push(s.href)
      }}
      revealedContent={
        <div className="servicios-destino" aria-hidden="true">
          <img src={s.imagen} alt="" />
          <span className="servicios-n">{s.n}</span>
          <strong>{s.nombre}</strong>
          <em>Abriendo…</em>
        </div>
      }
    >
      <div className="servicios-cara">
        <span className="servicios-n">{s.n}</span>
        <h3>{s.nombre}</h3>
        <ul>{s.items.map((t) => <li key={t}>{t}</li>)}</ul>
        {/* Toda la tarjeta lleva a la página del servicio (el enlace se estira con ::after) */}
        <Link ref={enlace} className="servicios-ir" href={s.href} onClick={abrir}>{s.ver} →</Link>
      </div>
    </DistortionWave>
  )
}
