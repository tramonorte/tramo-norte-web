// Edificio isométrico que se dibuja solo, en bucle, con una grúa trabajando.
const S = 26
const C = Math.cos(Math.PI / 6) * S
const Sn = Math.sin(Math.PI / 6) * S
const OX = 250
const OY = 210
const p = (x, y, z) => [OX + (x - y) * C, OY + (x + y) * Sn - z * S]
const linea = (pts) => 'M' + pts.map((q) => p(...q).map((n) => n.toFixed(1)).join(' ')).join('L')
const cerrado = (pts) => linea(pts) + 'Z'

const W = 7
const D = 5
const H = 3
const PISOS = 3
const COLS = [[0, 0], [3.5, 0], [W, 0], [0, D], [W, D], [3.5, D], [0, 2.5], [W, 2.5]]

const piezas = []
// Trazado en el terreno
piezas.push({ d: cerrado([[-1, -1, 0], [W + 1, -1, 0], [W + 1, D + 1, 0], [-1, D + 1, 0]]), c: 'cons-grilla', t: 0 })
piezas.push({ d: linea([[-1.6, 2.5, 0], [W + 1.6, 2.5, 0]]) + linea([[3.5, -1.6, 0], [3.5, D + 1.6, 0]]), c: 'cons-eje', t: 0.3 })
piezas.push({ d: cerrado([[0, 0, 0], [W, 0, 0], [W, D, 0], [0, D, 0]]), c: 'cons-linea', t: 0.6 })
for (let n = 0; n < PISOS; n++) {
  const z0 = n * H
  const z1 = z0 + H
  const t = 1.2 + n * 1.6
  COLS.forEach(([x, y], i) => piezas.push({ d: linea([[x, y, z0], [x, y, z1]]), c: 'cons-columna', t: t + i * 0.06 }))
  piezas.push({ d: cerrado([[0, 0, z1], [W, 0, z1], [W, D, z1], [0, D, z1]]), c: 'cons-losa', t: t + 0.7 })
  piezas.push({ d: cerrado([[0, 0, z1 - 0.35], [W, 0, z1 - 0.35], [W, D, z1 - 0.35], [0, D, z1 - 0.35]]), c: 'cons-linea fina', t: t + 0.9 })
  if (n < PISOS - 1) {
    // vidrio en las dos fachadas visibles
    piezas.push({ d: cerrado([[0.4, D, z0 + 0.4], [3.1, D, z0 + 0.4], [3.1, D, z1 - 0.6], [0.4, D, z1 - 0.6]]), c: 'cons-vidrio', t: t + 1.1 })
    piezas.push({ d: cerrado([[W, 0.4, z0 + 0.4], [W, 2.1, z0 + 0.4], [W, 2.1, z1 - 0.6], [W, 0.4, z1 - 0.6]]), c: 'cons-vidrio', t: t + 1.2 })
  }
}
// Escalera en la esquina
const esc = []
for (let k = 0; k <= 10; k++) esc.push([W - 1.6 + (k % 2 ? 0 : 0), D - 0.3 - k * 0.22, (k * H * 2) / 10])
piezas.push({ d: linea([[W - 0.4, 0.3, 0], [W - 0.4, 1.9, H], [W - 0.4, 0.3, H * 2]]), c: 'cons-linea fina', t: 5.4 })

export default function Construyendo() {
  const mastil = p(W + 2.2, -1.4, 0)
  const tope = p(W + 2.2, -1.4, PISOS * H + 3.4)
  return (
    <svg className="cons" viewBox="0 0 520 470" role="img" aria-label="Edificio en construcción dibujándose">
      <g className="cons-grua">
        <path className="cons-mastil" d={`M${mastil[0]} ${mastil[1]}V${tope[1]}`} />
        <path className="cons-mastil fina" d={`M${mastil[0] - 5} ${mastil[1]}V${tope[1]}M${mastil[0] + 5} ${mastil[1]}V${tope[1]}`} />
        <g className="cons-pluma" style={{ transformOrigin: `${tope[0]}px ${tope[1]}px` }}>
          <path className="cons-mastil" d={`M${tope[0] + 46} ${tope[1]}H${tope[0] - 250}`} />
          <path className="cons-mastil fina" d={`M${tope[0]} ${tope[1] - 22}L${tope[0] - 250} ${tope[1]}M${tope[0]} ${tope[1] - 22}L${tope[0] + 46} ${tope[1]}`} />
          <rect className="cons-contrapeso" x={tope[0] + 30} y={tope[1]} width="18" height="10" />
          <g className="cons-carro">
            <path className="cons-cable" d={`M${tope[0] - 150} ${tope[1]}v70`} />
            <rect className="cons-carga" x={tope[0] - 162} y={tope[1] + 70} width="24" height="8" />
          </g>
        </g>
      </g>
      {piezas.map((q, i) => (
        <path key={i} d={q.d} className={'cons-pieza ' + q.c} pathLength="1" style={{ '--t': `${q.t}s` }} />
      ))}
    </svg>
  )
}
