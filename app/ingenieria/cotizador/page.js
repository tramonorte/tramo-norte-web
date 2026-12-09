import Header from '../../components/Header'
import Footer from '../../components/Footer'
import Cotizador from '../../components/Cotizador'
import './cotizador.css'

export const metadata = { title: 'Cotizador BIM — Tramo Norte' }

export default function CotizadorBIM() {
  return (
    <main className="degradado cotizador">
      <Header />
      <Cotizador />
      <Footer />
    </main>
  )
}
