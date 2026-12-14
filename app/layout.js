import './globals.css'
import Animar from './components/Animar'

export const metadata = {
  metadataBase: new URL('https://tramonorte.cl'),
  applicationName: 'Tramo Norte',
  title: 'Tramo Norte — Arquitectura y soluciones BIM',
  description: 'Estudio de Arquitectura y soluciones BIM con sede en Antofagasta, Chile. Cada Tramo te acerca a tu Norte.',
  openGraph: { siteName: 'Tramo Norte', type: 'website', locale: 'es_CL', url: '/', images: ['/img/hero.webp'] },
}

const DATOS = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': 'https://tramonorte.cl/#sitio', name: 'Tramo Norte', alternateName: 'Tramo Norte SpA', url: 'https://tramonorte.cl/' },
    {
      '@type': 'Organization', '@id': 'https://tramonorte.cl/#empresa', name: 'Tramo Norte SpA', url: 'https://tramonorte.cl/',
      logo: 'https://tramonorte.cl/logo.png', email: 'tramonorte.contacto@gmail.com', telephone: '+56921995196',
      address: { '@type': 'PostalAddress', streetAddress: 'Av. Argentina N 2214', addressLocality: 'Antofagasta', addressCountry: 'CL' },
    },
  ],
}

export default function RootLayout({ children }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "(function(){var r=document.documentElement;r.classList.add('js');var t;try{t=localStorage.getItem('tema')}catch(e){}if(!t)t=matchMedia('(prefers-color-scheme: dark)').matches?'oscuro':'claro';r.dataset.tema=t})()" }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(DATOS) }} />
        <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        {children}
        <Animar />
        <script src="/visita.js" defer />
      </body>
    </html>
  )
}
