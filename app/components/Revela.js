'use client'
import { useEffect, useRef } from 'react'

// Tarjeta con el render a la vista. Bajo el cursor el dibujo técnico aparece
// como una nube de puntos en movimiento: densa al centro y dispersa hacia el borde.
const PASO = 5
const R = 210

export default function Revela({ render, tecnica, alt, texto, retraso }) {
  const marco = useRef(null)
  const lienzo = useRef(null)

  useEffect(() => {
    const el = marco.current
    const cv = lienzo.current
    const ctx = cv.getContext('2d')
    const tactil = window.matchMedia('(hover: none)').matches
    let w = 0, h = 0, dpr = 1, cols = 0, filas = 0
    let px = null
    let mx = 0, my = 0, sx = 0, sy = 0, fuerza = 0, objetivo = 0, raf = 0
    const img = new Image()
    img.src = tecnica

    const preparar = () => {
      const r = el.getBoundingClientRect()
      w = r.width; h = r.height
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      cv.width = w * dpr; cv.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (!img.complete || !img.naturalWidth) return
      cols = Math.ceil(w / PASO); filas = Math.ceil(h / PASO)
      const off = document.createElement('canvas')
      off.width = cols; off.height = filas
      const o = off.getContext('2d')
      // Igual que object-fit: cover
      const esc = Math.max(cols / img.naturalWidth, filas / img.naturalHeight)
      const iw = img.naturalWidth * esc, ih = img.naturalHeight * esc
      o.drawImage(img, (cols - iw) / 2, (filas - ih) / 2, iw, ih)
      px = o.getImageData(0, 0, cols, filas).data
    }

    const dibujar = (ahora) => {
      raf = 0
      const t = ahora / 1000
      fuerza += (objetivo - fuerza) * 0.09
      sx += (mx - sx) * 0.18; sy += (my - sy) * 0.18
      ctx.clearRect(0, 0, w, h)
      if (px && fuerza > 0.01) {
        const r = R * fuerza
        const sig2 = (r * 0.55) ** 2
        const c0 = Math.max(0, Math.floor((sx - r) / PASO)), c1 = Math.min(cols - 1, Math.ceil((sx + r) / PASO))
        const f0 = Math.max(0, Math.floor((sy - r) / PASO)), f1 = Math.min(filas - 1, Math.ceil((sy + r) / PASO))
        for (let f = f0; f <= f1; f++) {
          for (let c = c0; c <= c1; c++) {
            const x = c * PASO + PASO / 2, y = f * PASO + PASO / 2
            const dx = x - sx, dy = y - sy
            const d2 = dx * dx + dy * dy
            if (d2 > r * r) continue
            const k = Math.exp(-d2 / sig2)
            // Los puntos del borde se dispersan y vibran; los del centro quedan firmes
            const s = (1 - k)
            const jx = Math.sin(c * 1.7 + f * 0.9 + t * 2.4) * 7 * s
            const jy = Math.cos(f * 1.3 - c * 0.7 + t * 2.1) * 7 * s
            const azar = Math.abs((c * 73856093) ^ (f * 19349663)) % 100 / 100
            if (azar > k * 1.7 + 0.12) continue
            const i = (f * cols + c) * 4
            const tam = PASO * (0.45 + 0.75 * k)
            ctx.fillStyle = `rgba(${px[i]}, ${px[i + 1]}, ${px[i + 2]}, ${Math.min(1, 0.35 + k).toFixed(3)})`
            ctx.fillRect(x - tam / 2 + jx, y - tam / 2 + jy, tam, tam)
          }
        }
      }
      if (fuerza > 0.01 || objetivo > 0) raf = requestAnimationFrame(dibujar)
    }
    const pedir = () => { if (!raf) raf = requestAnimationFrame(dibujar) }

    const mover = (e) => {
      const r = el.getBoundingClientRect()
      mx = e.clientX - r.left; my = e.clientY - r.top
      if (objetivo === 0 && fuerza < 0.02) { sx = mx; sy = my }
      objetivo = 1
      pedir()
    }
    const salir = () => { objetivo = 0; pedir() }

    img.onload = preparar
    preparar()
    const ro = new ResizeObserver(preparar)
    ro.observe(el)
    el.addEventListener('pointermove', mover)
    el.addEventListener('pointerenter', mover)
    el.addEventListener('pointerleave', salir)
    el.addEventListener('pointercancel', salir)
    if (tactil) el.addEventListener('pointerup', salir)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      el.removeEventListener('pointermove', mover)
      el.removeEventListener('pointerenter', mover)
      el.removeEventListener('pointerleave', salir)
      el.removeEventListener('pointercancel', salir)
      el.removeEventListener('pointerup', salir)
    }
  }, [tecnica])

  return (
    <figure className="anim revela" style={retraso ? { '--d': retraso } : undefined}>
      <div className="revela-marco" ref={marco}>
        <img className="revela-render" src={render} alt={alt} loading="lazy" />
        <canvas className="revela-nube" ref={lienzo} aria-hidden="true" />
        <span className="revela-pista vidrio" aria-hidden="true">Pasa el cursor</span>
      </div>
      <figcaption>{texto}</figcaption>
    </figure>
  )
}
