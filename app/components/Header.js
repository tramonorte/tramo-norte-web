'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Logo from './Logo'
import Tema from './Tema'

const LINKS = [
  ['PORTAFOLIO', '/portafolio'],
  ['QUIENES SOMOS', '/#quienes-somos'],
  ['SERVICIOS', '/#servicios'],
  ['INGENIERIA', '/ingenieria'],
  ['ACADEMIA', '/academia'],
]

// Submenú que aparece al pasar el cursor sobre INGENIERIA (BIM-SIMU y TN4D son páginas estáticas en public/ingenieria/bim-simu y public/ingenieria/tn4d; el cotizador es app/ingenieria/cotizador)
const SUB = [
  ['BIM-SIMU', '/ingenieria/bim-simu'],
  ['PLUGIN TN4D', '/ingenieria/tn4d'],
  ['COTIZADOR BIM', '/ingenieria/cotizador'],
]

export default function Header() {
  const [abierto, setAbierto] = useState(false)
  const [bajo, setBajo] = useState(false)
  const cerrar = () => setAbierto(false)
  // En las páginas de Ingeniería el presupuesto va al Cotizador BIM; en el resto, al formulario general
  const presupuesto = (usePathname() || '').startsWith('/ingenieria') ? '/ingenieria/cotizador' : '/#contacto'
  useEffect(() => {
    const alBajar = () => setBajo(window.scrollY > 24)
    alBajar()
    window.addEventListener('scroll', alBajar, { passive: true })
    return () => window.removeEventListener('scroll', alBajar)
  }, [])
  return (
    <header className={'cab' + (abierto ? ' cab-abierta' : '') + (bajo ? ' cab-bajo' : '')}>
      <Link href="/" className="cab-marca" onClick={cerrar}>
        <Logo className="cab-logo" />
        <span>Tramo Norte</span>
      </Link>
      <nav className="cab-nav">
        {LINKS.map(([t, h]) => (
          <Link key={t} href={h} onClick={cerrar}>{t}</Link>
        ))}
        <div className="cab-sub">
          <div className="cab-sub-caja">
            {SUB.map(([t, h]) => (
              <a key={t} href={h} onClick={cerrar}>{t}</a>
            ))}
          </div>
        </div>
      </nav>
      <Tema />
      <Link href={presupuesto} className="cab-cta" onClick={cerrar}>PRESUPUESTO GRATIS</Link>
      <button
        type="button"
        className="cab-menu"
        aria-label={abierto ? 'Cerrar menú' : 'Abrir menú'}
        aria-expanded={abierto}
        onClick={() => setAbierto(!abierto)}
      >
        <span /><span /><span />
      </button>
    </header>
  )
}
