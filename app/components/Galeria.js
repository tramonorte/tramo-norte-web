'use client'
import { useEffect, useState } from 'react'

// Galería de un proyecto: planos sobre fondo blanco, imágenes anchas a dos columnas, y visor al hacer clic.
export default function Galeria({ base, nombre, imagenes }) {
  const [abierta, setAbierta] = useState(-1)
  const n = imagenes.length

  useEffect(() => {
    if (abierta < 0) return
    const tecla = (e) => {
      if (e.key === 'Escape') setAbierta(-1)
      if (e.key === 'ArrowRight') setAbierta((a) => (a + 1) % n)
      if (e.key === 'ArrowLeft') setAbierta((a) => (a - 1 + n) % n)
    }
    window.addEventListener('keydown', tecla)
    document.documentElement.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', tecla); document.documentElement.style.overflow = '' }
  }, [abierta, n])

  return (
    <>
      <div className="proy-galeria">
        {imagenes.map(([f, w, h, tipo], i) => (
          <button
            key={f}
            type="button"
            className={'proy-foto anim' + (w / h >= 1.6 ? ' proy-ancha' : '') + (tipo === 'p' ? ' proy-plano' : '')}
            style={{ '--d': `${(i % 2) * 0.12}s` }}
            onClick={() => setAbierta(i)}
            aria-label={`Ampliar imagen ${i + 1} de ${nombre}`}
          >
            <img src={`${base}/${f}.webp`} width={w} height={h} alt={`${nombre}, imagen ${i + 1}`} loading="lazy" />
          </button>
        ))}
      </div>
      {abierta >= 0 && (
        <div className="visor" role="dialog" aria-modal="true" aria-label={nombre} onClick={() => setAbierta(-1)}>
          <img src={`${base}/${imagenes[abierta][0]}.webp`} alt={`${nombre}, imagen ${abierta + 1}`} onClick={(e) => e.stopPropagation()} />
          <button type="button" className="visor-btn visor-ant" aria-label="Anterior" onClick={(e) => { e.stopPropagation(); setAbierta((abierta - 1 + n) % n) }}>‹</button>
          <button type="button" className="visor-btn visor-sig" aria-label="Siguiente" onClick={(e) => { e.stopPropagation(); setAbierta((abierta + 1) % n) }}>›</button>
          <button type="button" className="visor-btn visor-cerrar" aria-label="Cerrar">×</button>
          <p className="visor-n">{abierta + 1} / {n}</p>
        </div>
      )}
    </>
  )
}
