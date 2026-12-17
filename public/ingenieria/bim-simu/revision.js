// Revisión técnica dentro de la maqueta: el revisor toca un elemento (o el terreno), lo marca con color,
// le deja un error, alerta o nota, y al final descarga un informe ordenado por zona y disciplina.
// Sirve igual para revisar un diseño antes de construir o un as-built.
import * as THREE from 'three';

export const DISC = { EST: 'Estructuras', CIV: 'Obras civiles', PIP: 'Piping', ELE: 'Eléctrica', MEC: 'Mecánica', HVAC: 'Clima (HVAC)', ARQ: 'Arquitectura', INS: 'Instrumentación', GEN: 'General' };
export const TIPOS = { error: { n: 'Error', c: '#e0261b' }, alerta: { n: 'Alerta', c: '#ff8a1a' }, nota: { n: 'Nota', c: '#2f7de1' } };
const GRAV = { alta: 'Alta', media: 'Media', baja: 'Baja' };
const ESTADO = { abierta: 'Abierta', resuelta: 'Resuelta' };
const COLORES = ['#e0261b', '#ff8a1a', '#f5c400', '#2fa84f', '#2f7de1', '#9b4de0'];
const MAX_FOTO = 720;

// disciplina sugerida según el tipo de elemento del modelo
function disciplinaDe(ud) {
  if (!ud) return 'CIV';
  if (ud.disc && DISC[ud.disc]) return ud.disc; // modelo propio: viene de la clase IFC
  if (ud.grupo === 'pala' || ud.grupo === 'equipo' || ud.grupo === 'perfo') return 'MEC';
  const l = limpio(ud.label);
  if (/bandeja|lámpara|luminaria|cable/i.test(l)) return 'ELE';
  if (/tuber|codo de tub|soporte de tub|válvula|brida/i.test(l)) return 'PIP';
  if (/pedestal|hormig|fundaci|losa|terreno/i.test(l)) return 'CIV';
  if (/viga|columna|arriostr|placa|grating|baranda|escalera|perfil/i.test(l)) return 'EST';
  return 'GEN';
}
const limpio = t => String(t || '').split(/ · |_·_/)[0].replace(/_/g, ' ').trim();
const refDe = m => { const n = String(m.name || m.parent?.name || '').split(/ · |_·_/)[1] || ''; const id = n.match(/\d+/g); return id ? id[id.length - 1] : ''; };

export function crearRevision({ piezas, conjuntoDe, proyectar, sueloEn, zonaTerreno, wrapModelo, camera, box, obs, usuario, aviso, dibujar, irVista, $, esc, fmt }) {
  const R = { on: false, lista: [], cargada: false, sel: null, borr: null, filtro: { est: '', disc: '' } };
  const etis = new Map(); // id → elemento HTML del pin
  const pintadas = new Map(); // capas de color puestas sobre las piezas
  let ejes = null;

  // ---------- zonas: ejes del pipe rack según las columnas del modelo ----------
  function calcEjes() {
    const w = wrapModelo(); if (!w) return null;
    const cs = []; const b = new THREE.Box3(), c = new THREE.Vector3();
    for (const m of piezas) if (m.userData.grupo === 'modelo' && /^Columna/.test(m.userData.label)) { b.setFromObject(m); cs.push(w.worldToLocal(b.getCenter(c).clone())); }
    if (cs.length < 4) return null;
    const rango = k => Math.max(...cs.map(p => p[k])) - Math.min(...cs.map(p => p[k]));
    const largo = rango('x') >= rango('z') ? 'x' : 'z', ancho = largo === 'x' ? 'z' : 'x';
    const grupos = (k, gap) => { const v = cs.map(p => p[k]).sort((a, b) => a - b), g = []; for (const x of v) { const u = g[g.length - 1]; if (u && x - u.max < gap) { u.max = x; u.s += x; u.n++; } else g.push({ max: x, s: x, n: 1 }); } return g.map(u => u.s / u.n); };
    return { w, largo, ancho, L: grupos(largo, 1.5), A: grupos(ancho, 1.2) };
  }
  function zonaDe(p, m) {
    const ud = m?.userData;
    if (ud?.grupo === 'propio') return 'Tu modelo · ' + (ud.nivel || 'sin nivel');
    if (ud?.grupo === 'pala') return 'Pala de cables';
    if (ud?.grupo === 'equipo') return 'Equipos · ' + (ud.label || 'faena');
    if (ud?.grupo === 'perfo') return 'Equipos · Perforación';
    if (ud?.grupo === 'modelo' || /pipe rack/i.test(ud?.suelo || '')) {
      ejes ||= calcEjes(); if (!ejes) return 'Pipe rack';
      const q = ejes.w.worldToLocal(p.clone()), x = q[ejes.largo], L = ejes.L, y = q[ejes.ancho], A = ejes.A;
      if (ud?.suelo && (y < A[0] - 10 || y > A[A.length - 1] + 10 || x < L[0] - 15 || x > L[L.length - 1] + 15)) return zonaTerreno(p);
      let i = L.findIndex(v => v > x);
      const tramo = i === 0 ? 'Antes del eje 1' : i < 0 ? `Después del eje ${L.length}` : Math.abs(x - L[i - 1]) < .6 ? `Eje ${i}` : Math.abs(x - L[i]) < .6 ? `Eje ${i + 1}` : `Ejes ${i}–${i + 1}`;
      return 'Pipe rack · ' + tramo;
    }
    return zonaTerreno(p);
  }
  const ordenZona = z => { const m = z.match(/Ejes? (\d+)/); return (z.startsWith('Tu modelo') ? 0 : z.startsWith('Pipe rack') ? 1 : z.startsWith('Pala') ? 2 : z.startsWith('Equipos') ? 3 : 4) * 1000 + (m ? +m[1] : /Antes/.test(z) ? 0 : 999); };

  // ---------- elementos: clave estable dentro de su grupo ----------
  const claveDe = m => { const g = m.userData.grupo, eq = m.userData.eq?.id || ''; let i = 0; for (const x of piezas) { if (x === m) break; if (x.userData.grupo === g && (x.userData.eq?.id || '') === eq) i++; } return `${g}:${eq}:${i}` + (m.userData.modelo ? '@' + m.userData.modelo : ''); };
  function mallaDe(k) {
    if (!k) return null; const [k0, mod] = k.split('@'), [g, eq, n] = k0.split(':'); let i = 0;
    for (const x of piezas) if (x.userData.grupo === g && (x.userData.eq?.id || '') === eq && (!mod || x.userData.modelo === mod)) { if (i === +n) return x; i++; }
    return null;
  }
  // ---------- la pieza exacta: en el modelo varias piezas comparten una malla, así que se separa la parte conexa tocada ----------
  const comps = new WeakMap(), geos = new Map();
  function componentes(m) {
    let c = comps.get(m); if (c) return c;
    const g = m.geometry, pos = g.attributes.position, idx = g.index, nT = ((idx ? idx.count : pos.count) / 3) | 0;
    if (!pos || nT > 600000) { comps.set(m, null); return null; }
    const vid = new Int32Array(pos.count), mapa = new Map(), r = x => Math.round(x * 1000);
    for (let i = 0; i < pos.count; i++) { const k = r(pos.getX(i)) + ',' + r(pos.getY(i)) + ',' + r(pos.getZ(i)); let v = mapa.get(k); if (v === undefined) { v = mapa.size; mapa.set(k, v); } vid[i] = v; }
    const par = new Int32Array(mapa.size); for (let i = 0; i < par.length; i++) par[i] = i;
    const raiz = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const vert = (t, j) => vid[idx ? idx.getX(t * 3 + j) : t * 3 + j];
    for (let t = 0; t < nT; t++) { const a = raiz(vert(t, 0)), b = raiz(vert(t, 1)), d = raiz(vert(t, 2)); par[b] = a; par[raiz(d)] = a; }
    const tri = new Int32Array(nT); for (let t = 0; t < nT; t++) tri[t] = raiz(vert(t, 0));
    c = { tri, nT, idx, pos }; comps.set(m, c); return c;
  }
  function geoPieza(m, f) {
    const key = m.uuid + ':' + f; if (geos.has(key)) return geos.get(key);
    let geo = m.geometry; const c = f == null ? null : componentes(m);
    if (c && f < c.nT) {
      const raizF = c.tri[f], out = []; const v = j => out.push(c.pos.getX(j), c.pos.getY(j), c.pos.getZ(j));
      for (let t = 0; t < c.nT; t++) if (c.tri[t] === raizF) for (let j = 0; j < 3; j++) v(c.idx ? c.idx.getX(t * 3 + j) : t * 3 + j);
      geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); geo.computeVertexNormals();
    }
    geos.set(key, geo); return geo;
  }
  // mallas resaltadas de una observación: la parte tocada (pala y pipe rack) o el equipo completo
  function capasDe(k, f) {
    const m = mallaDe(k); if (!m) return [];
    if (m.userData.eq || m.userData.grupo === 'perfo') return conjuntoDe(m).map(x => [x, x.geometry]);
    return [[m, geoPieza(m, f)]];
  }
  function medidas(m, f) {
    const b = new THREE.Box3(), t = new THREE.Box3();
    for (const [x, g] of capasDe(claveDe(m), f)) { if (!g.boundingBox) g.computeBoundingBox(); x.updateWorldMatrix(true, false); b.union(t.copy(g.boundingBox).applyMatrix4(x.matrixWorld)); }
    const s = b.getSize(new THREE.Vector3()); return [Math.max(s.x, s.z), Math.min(s.x, s.z), s.y];
  }

  // ---------- color de los elementos marcados: una capa encima de la pieza, sin tocar sus materiales ----------
  function pintar() {
    for (const ov of pintadas.keys()) { ov.parent?.remove(ov); ov.material.dispose(); } pintadas.clear();
    if (!R.on) return;
    const poner = (k, f, col, fuerte) => { for (const [x, g] of capasDe(k, f)) {
      const mt = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: fuerte ? .55 : .3, roughness: .6, metalness: .1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
      const ov = new THREE.Mesh(g, mt); ov.renderOrder = 3; ov.userData.capaRev = true; x.add(ov); pintadas.set(ov, 1); } };
    if (R.borr?.k) poner(R.borr.k, R.borr.f, R.borr.col, true);
    for (const o of visibles()) if (o.k && o.id !== R.borr?.id) poner(o.k, o.f, o.estado === 'resuelta' ? '#8fa3b5' : o.col, o.id === R.sel);
  }
  const visibles = () => R.lista.filter(o => (!R.filtro.est || o.estado === R.filtro.est) && (!R.filtro.disc || o.disc === R.filtro.disc));

  // ---------- panel ----------
  function poner(on) {
    if (on === R.on) return Promise.resolve();
    R.on = on; $('bRev').setAttribute('aria-pressed', on); $('pRev').hidden = !on; $('simu').classList.toggle('en-rev', on);
    if (!on) { R.borr = null; R.sel = null; pintar(); for (const e of etis.values()) e.style.display = 'none'; aviso('Saliste de la revisión. Tus observaciones quedan guardadas.', 2000); return Promise.resolve(); }
    aviso('Revisión: toca un elemento del modelo para marcarlo.', 3000);
    window.tnVisita?.('revision');
    return cargar();
  }
  async function cargar() {
    if (!R.cargada) { $('rvLista').innerHTML = '<li class="rvvacio">Cargando tus observaciones…</li>'; try { R.lista = await obs.listar(); R.cargada = true; } catch (e) { console.error(e); aviso('No se pudieron cargar tus observaciones. Revisa tu conexión.'); } }
    lista(); formulario(); pintar();
  }
  function lista() {
    $('rvN').textContent = R.lista.length;
    const v = visibles();
    if (!v.length) { $('rvLista').innerHTML = `<li class="rvvacio">${R.lista.length ? 'Nada con este filtro.' : 'Aún no hay observaciones. Toca una viga, una tubería o cualquier elemento para crear la primera.'}</li>`; return; }
    const por = new Map(); for (const o of v) { const k = o.zona + '|' + o.disc; if (!por.has(k)) por.set(k, []); por.get(k).push(o); }
    const claves = [...por.keys()].sort((a, b) => { const [za, da] = a.split('|'), [zb, db] = b.split('|'); return ordenZona(za) - ordenZona(zb) || za.localeCompare(zb) || DISC[da].localeCompare(DISC[db]); });
    let h = '', zAnt = '';
    for (const k of claves) {
      const [z, d] = k.split('|');
      if (z !== zAnt) { h += `<li class="rvz">${esc(z)}</li>`; zAnt = z; }
      h += `<li class="rvd">${esc(DISC[d])}</li>`;
      for (const o of por.get(k)) h += `<li><button data-id="${o.id}" aria-current="${o.id === R.sel}"><span class="nro" style="background:${TIPOS[o.tipo].c}">${o.n}</span><span class="rvt">${esc(o.elem)}<em>${esc(o.texto || TIPOS[o.tipo].n)}</em></span><small class="${o.estado === 'resuelta' ? 'ok' : ''}">${o.estado === 'resuelta' ? '✓ Resuelta' : GRAV[o.grav]}</small></button></li>`;
    }
    $('rvLista').innerHTML = h;
  }
  function formulario() {
    const f = $('rvForm'), b = R.borr;
    if (!b) { f.innerHTML = `<div class="k">Cómo revisar</div><p>Recorre la maqueta y <b>toca un elemento</b> (viga, columna, tubería, bandeja…) para marcarlo con un color y dejarle un error, alerta o nota. Toca el terreno para dejar una nota en ese punto.</p>`; return; }
    const chips = (nom, obj, val) => `<div class="rvchips" data-c="${nom}">${Object.entries(obj).map(([k, x]) => `<button type="button" data-v="${k}" aria-pressed="${k === val}"${nom === 'tipo' ? ` style="--c:${x.c}"` : ''}>${esc(x.n || x)}</button>`).join('')}</div>`;
    f.innerHTML = `<div class="k">${b.id ? 'Observación ' + b.n : 'Nueva observación'} · ${esc(b.zona)}</div>
      <b>${esc(b.elem)}</b><div class="num">${b.dim ? b.dim.map(x => fmt(x)).join(' × ') + ' m (largo × ancho × alto) · ' : ''}cota ${fmt(b.p[1], 2)} m</div>
      <div class="rvfila"><span>Tipo</span>${chips('tipo', TIPOS, b.tipo)}</div>
      <div class="rvfila"><span>Gravedad</span>${chips('grav', GRAV, b.grav)}</div>
      <div class="rvfila"><span>Disciplina</span><select id="rvDisc">${Object.entries(DISC).map(([k, n]) => `<option value="${k}"${k === b.disc ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      ${b.k ? `<div class="rvfila"><span>Color</span><div class="rvcol">${COLORES.map(c => `<button type="button" data-col="${c}" style="background:${c}" aria-pressed="${c === b.col}" aria-label="Color ${c}"></button>`).join('')}</div></div>` : ''}
      <textarea id="rvTexto" rows="3" placeholder="Qué encontraste. Ej.: viga sobredimensionada para la luz, revisar perfil; o tubería sin soporte en este tramo.">${esc(b.texto || '')}</textarea>
      <input id="rvResp" placeholder="Responsable o especialista (opcional)" value="${esc(b.resp || '')}">
      <div class="acc2"><button class="btn" id="rvGuardar">${b.id ? 'Guardar cambios' : 'Guardar observación'}</button>${b.id ? `<button class="btn sec" id="rvEstado">${b.estado === 'resuelta' ? 'Reabrir' : 'Marcar resuelta'}</button><button class="btn sec" id="rvBorrar">Borrar</button>` : ''}<button class="btn sec" id="rvCancelar">Cancelar</button></div>`;
    setTimeout(() => { if (!b.id) $('rvTexto')?.focus(); }, 30);
  }
  $('rvForm').addEventListener('click', e => {
    const b = R.borr; if (!b) return;
    const ch = e.target.closest('[data-v]');
    if (ch) { const c = ch.parentElement.dataset.c; b[c] = ch.dataset.v; if (c === 'tipo' && !b.colManual) b.col = TIPOS[b.tipo].c; ch.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === ch)); if (c === 'tipo') { pintar(); formularioColores(); } return; }
    const co = e.target.closest('[data-col]');
    if (co) { b.col = co.dataset.col; b.colManual = true; formularioColores(); pintar(); return; }
    if (e.target.id === 'rvGuardar') guardar();
    if (e.target.id === 'rvCancelar') { R.borr = null; formulario(); pintar(); lista(); }
    if (e.target.id === 'rvBorrar') borrar(b.id);
    if (e.target.id === 'rvEstado') { b.estado = b.estado === 'resuelta' ? 'abierta' : 'resuelta'; guardar(true); }
  });
  $('rvForm').addEventListener('change', e => { if (e.target.id === 'rvDisc' && R.borr) R.borr.disc = e.target.value; });
  const formularioColores = () => $('rvForm').querySelectorAll('[data-col]').forEach(x => x.setAttribute('aria-pressed', x.dataset.col === R.borr.col));

  // ---------- tocar en la maqueta ----------
  function tocar(hit) {
    if (!hit) { R.borr = null; R.sel = null; formulario(); pintar(); lista(); return; }
    const m = hit.object, ud = m.userData, suelo = !!ud.suelo;
    // si ya hay una observación sobre ese elemento, se abre para editarla
    const k = suelo ? null : claveDe(m), f = suelo ? null : hit.faceIndex ?? null;
    const ya = k && R.lista.find(o => o.k === k && (o.f == null || f == null || componentes(m)?.tri[o.f] === componentes(m)?.tri[f]));
    if (ya) { elegir(ya.id, false); return; }
    const p = hit.point;
    R.sel = null;
    R.borr = { tipo: 'error', grav: 'media', estado: 'abierta', col: TIPOS.error.c, disc: suelo ? 'CIV' : disciplinaDe(ud), k, f, elem: suelo ? 'Punto en ' + (ud.suelo || 'terreno').toLowerCase() : (ud.grupo === 'propio' ? ud.label : limpio(ud.label)) || 'Elemento', ref: suelo ? '' : refDe(m), guid: ud.guid || '', modelo: ud.modelo || '', mat: ud.mat || '',
      dim: suelo ? null : medidas(m, f).map(x => Math.round(x * 100) / 100), p: [p.x, p.y, p.z].map(x => Math.round(x * 100) / 100), nivel: Math.round((p.y - sueloEn(p.x, p.z)) * 100) / 100, zona: zonaDe(p, m),
      cam: { p: camera.position.toArray().map(x => Math.round(x * 100) / 100), y: camera.rotation.y, t: camera.rotation.x } };
    formulario(); pintar(); lista();
  }
  function elegir(id, volar = true) {
    const o = R.lista.find(x => x.id === id); if (!o) return;
    R.sel = id; R.borr = { ...o }; formulario(); pintar(); lista();
    $('rvLista').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
    if (volar && o.cam) irVista(o.cam);
  }
  $('rvLista').onclick = e => { const b = e.target.closest('[data-id]'); if (b) elegir(b.dataset.id); };

  // foto de lo que ve el revisor, con un círculo en el punto marcado
  function foto(p) {
    try {
      dibujar(); const src = box.querySelector('canvas'), W = src.width, H = src.height, k = Math.min(1, MAX_FOTO / W);
      const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
      const x = c.getContext('2d'); x.drawImage(src, 0, 0, c.width, c.height);
      const q = new THREE.Vector3(...p).project(camera);
      if (q.z < 1 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1) { const px = (q.x + 1) / 2 * c.width, py = (1 - q.y) / 2 * c.height; x.lineWidth = 3; x.strokeStyle = '#fff'; x.beginPath(); x.arc(px, py, 22, 0, 7); x.stroke(); x.lineWidth = 2; x.strokeStyle = R.borr.col || '#e0261b'; x.beginPath(); x.arc(px, py, 19, 0, 7); x.stroke(); }
      return c.toDataURL('image/jpeg', .72);
    } catch (e) { console.error(e); return null; }
  }
  async function guardar(soloEstado) {
    const b = R.borr; if (!b) return;
    if (!soloEstado) { b.texto = $('rvTexto').value.trim(); b.resp = $('rvResp').value.trim(); }
    if (!b.texto && !soloEstado) { aviso('Escribe una breve descripción de lo que encontraste.'); $('rvTexto').focus(); return; }
    const nuevo = !b.id;
    if (nuevo) { b.n = R.lista.reduce((a, o) => Math.max(a, o.n || 0), 0) + 1; b.fecha = new Date().toISOString(); b.revisor = usuario.nombre; b.foto = foto(b.p); }
    b.editado = new Date().toISOString(); delete b.colManual;
    try {
      const o = await obs.guardar(b);
      const i = R.lista.findIndex(x => x.id === o.id); if (i < 0) R.lista.push(o); else R.lista[i] = o;
      R.sel = o.id; R.borr = soloEstado ? { ...o } : null; formulario(); lista(); pintar();
      aviso(soloEstado ? (o.estado === 'resuelta' ? 'Observación marcada como resuelta.' : 'Observación reabierta.') : nuevo ? `Observación ${o.n} guardada.` : 'Cambios guardados.', 1800);
      if (nuevo) window.tnVisita?.('observación');
    } catch (e) { console.error(e); aviso('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'); }
  }
  async function borrar(id) {
    const o = R.lista.find(x => x.id === id); if (!o || !confirm(`¿Borrar la observación ${o.n}?`)) return;
    try { await obs.borrar(id); R.lista = R.lista.filter(x => x.id !== id); etis.get(id)?.remove(); etis.delete(id); R.borr = null; R.sel = null; formulario(); lista(); pintar(); aviso('Observación borrada.', 1600); }
    catch (e) { aviso('No se pudo borrar. Revisa tu conexión.'); }
  }
  $('rvEst').onchange = e => { R.filtro.est = e.target.value; lista(); pintar(); };
  $('rvFDisc').innerHTML = '<option value="">Todas las disciplinas</option>' + Object.entries(DISC).map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
  $('rvFDisc').onchange = e => { R.filtro.disc = e.target.value; lista(); pintar(); };

  // ---------- pines sobre la maqueta ----------
  const _p = new THREE.Vector3();
  function etiquetas() {
    if (!R.on) return;
    const v = new Set(visibles().map(o => o.id));
    for (const o of R.lista) {
      let el = etis.get(o.id);
      if (!el) { el = document.createElement('div'); el.className = 'eti glass revpin'; el.onclick = () => elegir(o.id); $('etis').appendChild(el); etis.set(o.id, el); }
      if (!v.has(o.id)) { el.style.display = 'none'; continue; }
      _p.set(o.p[0], o.p[1], o.p[2]); const sel = o.id === R.sel;
      if (!sel && camera.position.distanceTo(_p) > 250) { el.style.display = 'none'; continue; }
      el.classList.toggle('sel', sel); el.classList.toggle('ok', o.estado === 'resuelta');
      proyectar(_p, el, `<span class="nro" style="background:${o.estado === 'resuelta' ? '#6d8296' : TIPOS[o.tipo].c}">${o.estado === 'resuelta' ? '✓' : o.n}</span>${sel ? esc(o.elem) + '<small>' + TIPOS[o.tipo].n + ' · ' + GRAV[o.grav] + '</small>' : ''}`);
    }
    if (R.borr && !R.borr.id) { // pin provisional
      let el = etis.get('_'); if (!el) { el = document.createElement('div'); el.className = 'eti glass revpin sel'; $('etis').appendChild(el); etis.set('_', el); }
      _p.set(...R.borr.p); proyectar(_p, el, `<span class="nro" style="background:${R.borr.col}">+</span>${esc(R.borr.elem)}`);
    } else etis.get('_')?.style.setProperty('display', 'none');
  }

  // ---------- informe ----------
  const ordenadas = () => [...R.lista].sort((a, b) => ordenZona(a.zona) - ordenZona(b.zona) || a.zona.localeCompare(b.zona) || DISC[a.disc].localeCompare(DISC[b.disc]) || a.n - b.n);
  const fecha = s => new Date(s).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });
  function csv() {
    if (!R.lista.length) { aviso('Aún no hay observaciones para exportar.'); return; }
    const c = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }, n = x => x == null ? '' : String(x).replace('.', ',');
    const filas = [['N°', 'Zona', 'Disciplina', 'Tipo', 'Gravedad', 'Estado', 'Elemento', 'GUID IFC', 'Material', 'Largo (m)', 'Ancho (m)', 'Alto (m)', 'Cota (m)', 'Altura sobre terreno (m)', 'Este X (m)', 'Norte Y (m)', 'Descripción', 'Responsable', 'Revisor', 'Fecha']];
    for (const o of ordenadas()) filas.push([o.n, o.zona, DISC[o.disc], TIPOS[o.tipo].n, GRAV[o.grav], ESTADO[o.estado], o.elem, o.guid || '', o.mat, ...(o.dim || ['', '', '']).map(n), n(o.p[1]), n(o.nivel), n(o.p[0]), n(Math.round(-o.p[2] * 100) / 100), o.texto, o.resp, o.revisor, fecha(o.fecha)]);
    const blob = new Blob(['\ufeff' + filas.map(f => f.map(c).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `revision-bim-simu-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    window.tnVisita?.('informe-excel');
  }
  function informe() {
    if (!R.lista.length) { aviso('Aún no hay observaciones para el informe.'); return; }
    const w = window.open('', '_blank'); if (!w) { aviso('Tu navegador bloqueó la ventana del informe. Permite ventanas emergentes para este sitio.'); return; }
    const L = ordenadas(), cuenta = f => L.reduce((m, o) => (m[f(o)] = (m[f(o)] || 0) + 1, m), {});
    const zonas = [...new Set(L.map(o => o.zona))], discs = Object.keys(DISC).filter(d => L.some(o => o.disc === d));
    const porT = cuenta(o => o.tipo), porG = cuenta(o => o.grav), abiertas = L.filter(o => o.estado !== 'resuelta').length;
    const matriz = `<table class="mat"><thead><tr><th>Zona</th>${discs.map(d => `<th>${DISC[d]}</th>`).join('')}<th>Total</th></tr></thead><tbody>${zonas.map(z => `<tr><td>${esc(z)}</td>${discs.map(d => { const n = L.filter(o => o.zona === z && o.disc === d).length; return `<td>${n || '·'}</td>`; }).join('')}<td><b>${L.filter(o => o.zona === z).length}</b></td></tr>`).join('')}</tbody></table>`;
    let det = '';
    for (const z of zonas) {
      det += `<h2>${esc(z)}</h2>`;
      for (const d of discs) {
        const os = L.filter(o => o.zona === z && o.disc === d); if (!os.length) continue;
        det += `<h3>${DISC[d]}</h3>`;
        for (const o of os) det += `<article><div class="ft">${o.foto ? `<img src="${o.foto}" alt="">` : '<div class="sinf">Sin imagen</div>'}</div><div class="tx">
          <div class="cab"><span class="n" style="background:${TIPOS[o.tipo].c}">${o.n}</span><b>${esc(o.elem)}</b><span class="tg" style="color:${TIPOS[o.tipo].c}">${TIPOS[o.tipo].n}</span><span class="tg">Gravedad ${GRAV[o.grav]}</span><span class="tg ${o.estado}">${ESTADO[o.estado]}</span></div>
          <p class="d">${esc(o.texto)}</p>
          <dl>${o.modelo ? `<dt>Modelo</dt><dd>${esc(o.modelo)}</dd>` : ''}${o.guid ? `<dt>GUID IFC</dt><dd>${esc(o.guid)}</dd>` : ''}${o.mat ? `<dt>Material</dt><dd>${esc(o.mat)}</dd>` : ''}${o.dim ? `<dt>Dimensiones</dt><dd>${o.dim.map(x => fmt(x)).join(' × ')} m</dd>` : ''}<dt>Cota</dt><dd>${fmt(o.p[1])} m (${fmt(o.nivel)} m sobre terreno)</dd><dt>Coordenadas</dt><dd>X ${fmt(o.p[0], 1)} · Y ${fmt(-o.p[2], 1)}</dd>${o.resp ? `<dt>Responsable</dt><dd>${esc(o.resp)}</dd>` : ''}<dt>Registró</dt><dd>${esc(o.revisor || '')} · ${fecha(o.fecha)}</dd></dl></div></article>`;
      }
    }
    const emp = usuario.meta?.empresa ? ' · ' + esc(usuario.meta.empresa) : '';
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Informe de revisión · BIM-SIMU</title><style>
      @page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:13px/1.45 "Century Gothic",Poppins,system-ui,sans-serif;color:#1d1d1f;margin:0;padding:28px;max-width:1000px;margin:auto}
      header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #1d1d1f;padding-bottom:12px}header h1{margin:0;font-size:24px}header .m{color:#6e6e73;text-align:right;font-size:12px}
      .kpi{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin:18px 0}.kpi div{background:#f3f1ec;border-radius:12px;padding:10px 12px}.kpi b{display:block;font-size:22px}.kpi span{color:#6e6e73;font-size:11.5px}
      table.mat{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:8px}.mat th,.mat td{border-bottom:1px solid #e3e0da;padding:6px 8px;text-align:center}.mat th:first-child,.mat td:first-child{text-align:left}.mat th{background:#f3f1ec;font-weight:600}
      h2{font-size:18px;margin:26px 0 6px;padding-top:6px;border-top:1px solid #d9d5cd;break-after:avoid}h3{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#6e6e73;margin:14px 0 8px;break-after:avoid}
      article{display:grid;grid-template-columns:300px 1fr;gap:16px;padding:12px;border-radius:14px;background:#faf9f6;margin-bottom:10px;break-inside:avoid}
      .ft img{width:100%;border-radius:10px;display:block}.sinf{height:160px;border-radius:10px;background:#ece9e3;display:grid;place-items:center;color:#999}
      .cab{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.cab b{font-size:15px}.n{width:24px;height:24px;border-radius:50%;color:#fff;font-weight:700;font-size:12px;display:inline-grid;place-items:center}
      .tg{font-size:11px;font-weight:600;padding:2px 8px;border-radius:99px;background:#ece9e3}.tg.resuelta{background:#d9eedd;color:#1f7a35}.tg.abierta{background:#fde6d6;color:#a04a10}
      .d{margin:8px 0;font-size:13.5px}dl{display:grid;grid-template-columns:120px 1fr;gap:2px 10px;margin:0;font-size:12px}dt{color:#6e6e73}dd{margin:0}
      .imp{position:fixed;right:20px;bottom:20px;box-shadow:0 6px 20px rgba(0,0,0,.2);font:600 14px inherit;padding:10px 18px;border-radius:99px;border:0;background:#1d1d1f;color:#fff;cursor:pointer}
      footer{margin-top:24px;color:#6e6e73;font-size:11px;border-top:1px solid #e3e0da;padding-top:8px}
      @media print{.imp{display:none}body{padding:0}}@media(max-width:700px){article{grid-template-columns:1fr}.kpi{grid-template-columns:repeat(2,1fr)}}
    </style></head><body><button class="imp" onclick="print()">Guardar como PDF / Imprimir</button>
      <header><div><div style="font-size:12px;color:#6e6e73;letter-spacing:.08em">TRAMO NORTE · BIM-SIMU</div><h1>Informe de revisión técnica</h1><div>Maqueta: ${[...new Set(L.map(o => o.modelo).filter(Boolean))].map(esc).join(', ') || 'faena minera · pipe rack, pala y equipos de la explanada'}</div></div><div class="m">Revisor: ${esc(usuario.nombre)}${emp}<br>Emitido: ${fecha(new Date())}<br>${L.length} observaciones</div></header>
      <div class="kpi"><div><b>${L.length}</b><span>Observaciones</span></div><div><b style="color:${TIPOS.error.c}">${porT.error || 0}</b><span>Errores</span></div><div><b style="color:${TIPOS.alerta.c}">${porT.alerta || 0}</b><span>Alertas</span></div><div><b style="color:${TIPOS.nota.c}">${porT.nota || 0}</b><span>Notas</span></div><div><b>${abiertas}</b><span>Abiertas · ${L.length - abiertas} resueltas</span></div></div>
      <p style="margin:0 0 8px;color:#6e6e73">Gravedad: ${porG.alta || 0} alta · ${porG.media || 0} media · ${porG.baja || 0} baja. Observaciones por zona y disciplina:</p>${matriz}
      ${det}<footer>Generado en BIM-SIMU de Tramo Norte. Las dimensiones y cotas se leen del modelo 3D y son referenciales.</footer></body></html>`);
    w.document.close();
    window.tnVisita?.('informe-pdf');
  }
  $('rvPdf').onclick = informe; $('rvCsv').onclick = csv; $('rvX').onclick = () => poner(false);

  return { R, poner, tocar, etiquetas, pintar, elegir, informe, csv, zonaDe };
}
