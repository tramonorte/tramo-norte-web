import './globals.css'
import Animar from './components/Animar'
import NubePuntos from './components/NubePuntos'

export const metadata = {
  title: 'Tramo Norte — Arquitectura y soluciones BIM',
  description: 'Estudio de Arquitectura y soluciones BIM con sede en Antofagasta, Chile. Cada Tramo te acerca a tu Norte.',
}

export default function RootLayout({ children }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "(function(){var r=document.documentElement;r.classList.add('js');var t;try{t=localStorage.getItem('tema')}catch(e){}if(!t)t=matchMedia('(prefers-color-scheme: dark)').matches?'oscuro':'claro';r.dataset.tema=t})()" }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <NubePuntos />
        {children}
        <Animar />
      </body>
    </html>
  )
}
