'use client'

// Botón de modo claro / oscuro. El tema se guarda en el navegador.
export default function Tema() {
  const cambiar = () => {
    const raiz = document.documentElement
    const oscuro = raiz.dataset.tema !== 'oscuro'
    raiz.dataset.tema = oscuro ? 'oscuro' : 'claro'
    try { localStorage.setItem('tema', raiz.dataset.tema) } catch (e) {}
  }
  return (
    <button type="button" className="tema" onClick={cambiar} aria-label="Cambiar entre modo claro y oscuro" title="Modo claro / oscuro">
      <svg className="tema-sol" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      <svg className="tema-luna" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
    </button>
  )
}
