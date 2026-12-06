'use client'
import { useEffect, useRef } from 'react'

// Nube de puntos que sigue al cursor por toda la página.
// Los puntos forman una grilla fija; cerca del cursor aparecen, se agitan y se apartan.
export default function NubePuntos() {
  const ref = useRef(null)
  useEffect(() => {
    const cv = ref.current
    const ctx = cv.getContext('2d')
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const PASO = 14
    const R = 220
    let w = 0, h = 0, dpr = 1
    let mx = -9999, my = -9999, sx = -9999, sy = -9999, vx = 0, vy = 0
    let fuerza = 0, objetivo = 0, raf = 0, ultimo = 0
    let color = '154, 107, 71'

    const medir = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = window.innerWidth; h = window.innerHeight
      cv.width = w * dpr; cv.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const c = getComputedStyle(document.documentElement).getPropertyValue('--nube').trim()
      if (c) color = c
    }
    const mover = (e) => {
      mx = e.clientX; my = e.clientY
      if (sx < -9000) { sx = mx; sy = my }
      const t = e.target
      objetivo = t && t.closest && t.closest('.revela-marco, input, textarea, .cab') ? 0 : 1
      ultimo = performance.now()
      if (!raf) raf = requestAnimationFrame(dibujar)
    }
    const salir = () => { objetivo = 0; if (!raf) raf = requestAnimationFrame(dibujar) }

    const ruido = (x, y, t) => Math.sin(x * 0.045 + t * 1.3) * Math.cos(y * 0.05 - t * 1.1)

    function dibujar(ahora) {
      raf = 0
      const t = ahora / 1000
      if (ahora - ultimo > 1400) objetivo = 0
      fuerza += (objetivo - fuerza) * 0.08
      const nx = sx + (mx - sx) * 0.16, ny = sy + (my - sy) * 0.16
      vx = vx * 0.85 + (nx - sx) * 0.15; vy = vy * 0.85 + (ny - sy) * 0.15
      sx = nx; sy = ny
      ctx.clearRect(0, 0, w, h)
      if (fuerza > 0.01) {
        const r = R * (0.75 + 0.25 * fuerza)
        const x0 = Math.floor((sx - r) / PASO) * PASO, x1 = sx + r
        const y0 = Math.floor((sy - r) / PASO) * PASO, y1 = sy + r
        const sig2 = (r * 0.5) ** 2
        for (let gy = y0; gy <= y1; gy += PASO) {
          for (let gx = x0; gx <= x1; gx += PASO) {
            const dx = gx - sx, dy = gy - sy
            const d2 = dx * dx + dy * dy
            if (d2 > r * r) continue
            const k = Math.exp(-d2 / sig2)
            const n = ruido(gx, gy, t)
            const d = Math.sqrt(d2) || 1
            const empuje = (1 - k) * 18 * fuerza
            const px = gx + (dx / d) * empuje - vx * k * 2.2 + n * 5 * (1 - k)
            const py = gy + (dy / d) * empuje - vy * k * 2.2 + ruido(gy, gx, t) * 5 * (1 - k)
            const a = Math.min(1, k * fuerza * (0.85 + 0.3 * n))
            if (a < 0.02) continue
            const s = 1.6 + k * 3.8
            ctx.fillStyle = `rgba(${color}, ${a.toFixed(3)})`
            ctx.fillRect(px - s / 2, py - s / 2, s, s)
            // Núcleo claro para que el punto se vea también sobre fotos oscuras
            ctx.fillStyle = `rgba(255, 244, 232, ${(a * 0.75).toFixed(3)})`
            ctx.fillRect(px - s / 4, py - s / 4, s / 2, s / 2)
          }
        }
      }
      if (fuerza > 0.01 || objetivo > 0) raf = requestAnimationFrame(dibujar)
    }

    medir()
    if (quieto || window.matchMedia('(hover: none)').matches) return
    const obs = new MutationObserver(medir)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] })
    window.addEventListener('resize', medir)
    window.addEventListener('pointermove', mover, { passive: true })
    document.addEventListener('pointerleave', salir)
    window.addEventListener('blur', salir)
    return () => {
      cancelAnimationFrame(raf); obs.disconnect()
      window.removeEventListener('resize', medir)
      window.removeEventListener('pointermove', mover)
      document.removeEventListener('pointerleave', salir)
      window.removeEventListener('blur', salir)
    }
  }, [])
  return <canvas ref={ref} className="nube" aria-hidden="true" />
}
