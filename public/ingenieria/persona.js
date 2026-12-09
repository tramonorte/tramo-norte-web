// Trabajador con casco, chaleco reflectante y botas (vista frontal, peso sobre la pierna derecha), en dibujo técnico.
// 400 unidades = 1,75 m; x centrado, y hacia abajo; '!' = esquina.
const DER = [ // cuello -> brazo -> costado -> pierna -> entrepierna
  [11,48],[12,64],[21,71],[35,75],[46,79],[53,88],[56,102],[57,122],[58,144],[59,162],[58,184],[56,204],[54,215],
  [55,230],[54,246],[50,258],[45,256],[43,244],[43,228],[44,214],[46,196],[46,170],[43,146],[40,124],[38,108,'!'],
  [37,126],[34,150],[32,168],[34,186],[39,200],[41,210,'!'],[38,214],[38,232],[36,258],[33,286],[34,304],[35,322],[32,348],[26,368],
  [28,377],[34,382],[39,388],[40,400,'!'],[7,400,'!'],[7,388],[9,370],[11,348],[12,324],[9,292],[7,262],[3,232],[0,220,'!']
];
const IZQ = [ // entrepierna -> pierna (algo abierta y flectada) -> costado -> brazo -> cuello
  [-3,232],[-8,262],[-12,290],[-15,318],[-17,346],[-19,368],[-20,384],[-20,400,'!'],[-52,400,'!'],[-52,389],[-46,383],[-40,378],[-38,368],
  [-38,346],[-41,320],[-41,300],[-40,284],[-41,258],[-40,232],[-40,215],[-43,210,'!'],[-40,200],[-35,186],[-33,168],[-35,150],[-37,126],[-38,108,'!'],
  [-41,124],[-44,146],[-46,168],[-47,190],[-48,206],[-49,218],[-49,232],[-50,246],[-54,258],[-58,257],[-61,247],[-61,232],
  [-60,218],[-61,200],[-61,180],[-60,160],[-59,140],[-58,120],[-56,101],[-53,88],[-46,79],[-35,75],[-21,71],[-12,64],[-11,48]
];
export const CUERPO = [...DER, ...IZQ];
export const CABEZA = [[-15,24],[-17,34],[-19.5,37],[-20.5,42],[-18.5,47],[-16.5,51],[-11,58],[-5,61.5],[0,62],[5,61.5],[11,58],[16.5,51],[18.5,47],[20.5,42],[19.5,37],[17,34],[15,24]];
export const CASCO = [[-30,31,'!'],[-30,27.5,'!'],[-23,26.5],[-23,16],[-20,7],[-12,1],[-3,-1],[0,-3,'!'],[3,-1],[12,1],[20,7],[23,16],[23,26.5],[30,27.5,'!'],[30,31,'!']];
// líneas interiores: casco, cuello, chaleco con cintas reflectantes, guantes, cinta de pantalón y botas
const DETALLE = [
  [[-23,27.5],[23,27.5]], [[0,-2],[0,26]],
  [[-12,64],[0,96],[12,64]],
  [[-21,72],[-21,150]], [[-26,74],[-26,150]], [[21,72],[21,150]], [[26,74],[26,150]],
  [[-36,148],[36,148]], [[-35,154],[35,154]], [[-33,176],[34,176]], [[-34,182],[35,182]],
  [[-40,205],[39,205]],
  [[44,214],[54,214]], [[-49,218],[-60,218]],
  [[11,328],[35,328]], [[11,334],[34,334]], [[-16,328],[-40,328]], [[-16,334],[-40,334]],
  [[8,372],[26,372]], [[-19,370],[-38,370]], [[7,394],[40,394]], [[-20,394],[-52,394]]
];
// Catmull-Rom cerrado -> Bezier, respetando esquinas
export function trazo(ctx, pts, X, Y, s) {
  const P = pts.map(p => [X + p[0] * s, Y + p[1] * s, p[2] === '!']), n = P.length, g = i => P[(i + n) % n];
  ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2), k = 1 / 6;
    const a = p1[2] ? p1 : [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k];
    const b = p2[2] ? p2 : [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k];
    ctx.bezierCurveTo(a[0], a[1], b[0], b[1], p2[0], p2[1]);
  }
  ctx.closePath();
}
// dibuja a 1,75 m de alto con los pies en (x, yb). estilo: color de relleno, o { relleno, linea }
export function persona(ctx, x, yb, ppm, estilo) {
  const s = 1.75 * ppm / 400, Y = yb - 400 * s, e = typeof estilo === 'string' ? { relleno: estilo } : estilo, alto = 400 * s;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // la silueta se arma en una capa aparte para que el contorno no se cruce entre cuerpo, cara y casco
  const c = document.createElement('canvas'), pad = 4; c.width = Math.ceil(140 * s + pad * 2); c.height = Math.ceil(alto + 8 * s + pad * 2);
  const q = c.getContext('2d'), cx = c.width / 2, cy = pad + 3 * s;
  q.fillStyle = '#000'; for (const f of [CUERPO, CABEZA, CASCO]) { trazo(q, f, cx, cy, s); q.fill(); }
  if (e.linea) { // contorno: silueta engrosada menos silueta
    const lw = Math.max(1, Math.min(1.6, alto / 160));
    const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const r = o.getContext('2d');
    for (const [dx, dy] of [[-lw, 0], [lw, 0], [0, -lw], [0, lw], [-lw * .7, -lw * .7], [lw * .7, lw * .7], [-lw * .7, lw * .7], [lw * .7, -lw * .7]]) r.drawImage(c, dx, dy);
    r.globalCompositeOperation = 'source-in'; r.fillStyle = e.linea; r.fillRect(0, 0, o.width, o.height);
    q.globalCompositeOperation = 'source-in'; q.fillStyle = e.relleno; q.fillRect(0, 0, c.width, c.height); q.globalCompositeOperation = 'source-over';
    if (alto > 70) { // detalles interiores solo si la figura es legible
      q.strokeStyle = e.linea; q.globalAlpha = .55; q.lineWidth = Math.max(.6, lw * .7); q.lineCap = 'round'; q.beginPath();
      for (const l of DETALLE) l.forEach(([px, py], k) => k ? q.lineTo(cx + px * s, cy + py * s) : q.moveTo(cx + px * s, cy + py * s));
      q.stroke(); q.globalAlpha = 1;
    }
    ctx.drawImage(o, x - cx, Y - cy);
  } else { q.globalCompositeOperation = 'source-in'; q.fillStyle = e.relleno; q.fillRect(0, 0, c.width, c.height); }
  ctx.drawImage(c, x - cx, Y - cy);
  ctx.restore();
}
