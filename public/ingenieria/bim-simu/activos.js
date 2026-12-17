// Gestión de activos dentro de la maqueta: cada equipo o elemento se registra como activo con su ficha
// (datos técnicos, ubicación, criticidad), documentos adjuntos, plan e historial de mantención.
// En el modelo cada activo se pinta verde, amarillo o rojo según su mantención. Cada uno tiene su código QR
// y todo se exporta a Excel, a un formato de carga para Maximo / SAP o a un plan imprimible.
import * as THREE from 'three';
import qrcode from '../lib/qr/qrcode.mjs';

export const CATEG = { MOV: 'Equipo móvil', BOM: 'Bomba', MOT: 'Motor / accionamiento', COR: 'Correa / transportador', EST: 'Estructura', TUB: 'Tubería / válvula', ELE: 'Eléctrico', INS: 'Instrumento', EDI: 'Edificio / recinto', CLI: 'Clima (HVAC)', OTR: 'Otro' };
const CRIT = { alta: 'Alta', media: 'Media', baja: 'Baja' };
const OPER = { operativo: 'Operativo', mantencion: 'En mantención', fuera: 'Fuera de servicio' };
const TIPO_M = { preventiva: 'Preventiva', correctiva: 'Correctiva', inspeccion: 'Inspección' };
const FREC = { 0: 'Sin plan', 7: 'Semanal', 30: 'Mensual', 90: 'Trimestral', 180: 'Semestral', 365: 'Anual' };
export const SIT = {
  atrasado: { n: 'Atrasada', c: '#e0261b' },
  vence: { n: 'Por vencer', c: '#f0a800' },
  aldia: { n: 'Al día', c: '#2fa84f' },
  sinplan: { n: 'Sin plan', c: '#8a96a3' },
};
const AVISO_DIAS = 15; // "por vencer" cuando faltan estos días o menos
const DIA = 864e5;

const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const fechaISO = d => d ? new Date(d).toISOString().slice(0, 10) : '';
const fechaCL = s => s ? new Date(s + (s.length === 10 ? 'T12:00' : '')).toLocaleDateString('es-CL') : '';
export function proxima(a) {
  const f = +a.frec || 0; if (!f) return null;
  const base = a.ultima || a.instalado; if (!base) return hoy();
  return new Date(new Date(base + 'T12:00').getTime() + f * DIA);
}
export function situacion(a) {
  const p = proxima(a); if (!p) return 'sinplan';
  const d = Math.round((p - hoy()) / DIA);
  return d < 0 ? 'atrasado' : d <= AVISO_DIAS ? 'vence' : 'aldia';
}
const diasA = a => { const p = proxima(a); return p ? Math.round((p - hoy()) / DIA) : null; };
const textoDias = d => d == null ? '' : d < 0 ? `atrasada ${-d} día${d === -1 ? '' : 's'}` : d === 0 ? 'hoy' : `en ${d} día${d === 1 ? '' : 's'}`;
const limpio = t => String(t || '').split(/ · |_·_/)[0].replace(/_/g, ' ').trim();

// categoría sugerida según el elemento tocado
function categoriaDe(ud, nombre) {
  const l = (nombre || '').toLowerCase();
  if (ud.grupo === 'pala' || ud.grupo === 'perfo' || /camión|cargador|camioneta|pala|perfor|bulldozer|grúa|manlift/.test(l)) return 'MOV';
  if (/bomba/.test(l)) return 'BOM';
  if (/motor|reductor/.test(l)) return 'MOT';
  if (/correa|transport|polea|polín/.test(l)) return 'COR';
  if (/tuber|válvula|brida|codo/.test(l)) return 'TUB';
  if (/bandeja|tablero|transform|luminaria|lámpara|torre de luz|eléctric|cable|poste/.test(l)) return 'ELE';
  if (/sensor|instrument|medidor|transmisor/.test(l)) return 'INS';
  if (/ducto|hvac|ventil|clima/.test(l)) return 'CLI';
  if (/viga|columna|placa|losa|muro|pedestal|estructura|arriostr|escalera/.test(l)) return 'EST';
  if (ud.disc === 'ARQ') return 'EDI';
  if (ud.grupo === 'equipo') return 'MOV';
  return 'OTR';
}

export function crearActivos({ piezas, conjuntoDe, proyectar, camera, usuario, aviso, irVista, ubicacionDe, $, esc, fmt, api }) {
  const A = { on: false, lista: [], cargada: false, sel: null, borr: null, hist: null, filtro: '', color: true };
  const etis = new Map(); // clave → pin
  const capas = new Map(); // clave → mallas de color puestas sobre el activo
  const mats = Object.fromEntries(Object.entries(SIT).map(([k, s]) => [k, new THREE.MeshBasicMaterial({ color: s.c, transparent: true, opacity: .38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })]));
  const matSel = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });

  // ---------- qué es un activo: el conjunto que se elige al tocar (equipo, elemento IFC o pieza del pipe rack) ----------
  let indice = null, nIndice = 0;
  function claveDe(m) {
    const ud = m.userData;
    if (ud.grupo === 'propio') return 'ifc:' + (ud.guid || ud.label) + '@' + (ud.modelo || '');
    if (ud.grupo === 'pala' || ud.grupo === 'perfo') return ud.grupo;
    if (ud.eq) return 'eq:' + ud.eq.id;
    return null; // las piezas del pipe rack se numeran en el índice
  }
  function armarIndice() {
    indice = new Map(); nIndice = piezas.length; const cuenta = new Map();
    for (const m of piezas) {
      let k = claveDe(m);
      if (!k) { const l = limpio(m.userData.label) || 'pieza', g = m.userData.grupo, n = cuenta.get(g + l) || 0; cuenta.set(g + l, n + 1); k = `${g}:${l}:${n}`; }
      m.userData.activo = k;
      if (!indice.has(k)) indice.set(k, []);
      indice.get(k).push(m);
    }
  }
  const mallasDe = k => { if (!indice || nIndice !== piezas.length) armarIndice(); return (indice.get(k) || []).filter(m => m.parent); };
  const claveDeMalla = m => { if (!indice || nIndice !== piezas.length) armarIndice(); return m.userData.activo; };
  const _b = new THREE.Box3();
  function cajaDe(k) { _b.makeEmpty(); for (const m of mallasDe(k)) _b.expandByObject(m); return _b.isEmpty() ? null : _b.clone(); }

  // ---------- color en el modelo ----------
  function pintar() {
    for (const [, l] of capas) for (const x of l) x.parent?.remove(x);
    capas.clear();
    if (!A.on) return;
    const poner = (k, mat) => { const l = []; for (const m of mallasDe(k)) { if (!m.geometry || m.isInstancedMesh) continue; const c = new THREE.Mesh(m.geometry, mat); c.renderOrder = 3; c.userData.capa = true; c.raycast = () => { }; m.add(c); l.push(c); } capas.set(k + (mat === matSel ? '#sel' : ''), l); };
    if (A.color) for (const a of visibles()) poner(a.clave, mats[situacion(a)]);
    const s = A.borr?.clave || A.sel; if (s) poner(s, matSel);
  }

  function poner(on) {
    if (on === A.on) return Promise.resolve();
    A.on = on; $('bAct').setAttribute('aria-pressed', on); $('pAct').hidden = !on; $('simu').classList.toggle('en-act', on);
    if (!on) { A.borr = null; A.sel = null; A.hist = null; pintar(); for (const [, el] of etis) el.style.display = 'none'; return Promise.resolve(); }
    formulario(); return cargar().then(() => window.tnVisita?.('activos'));
  }
  async function cargar() {
    if (!A.cargada) {
      $('acLista').innerHTML = '<li class="rvvacio">Cargando tus activos…</li>';
      try { A.lista = await api.listar(); A.cargada = true; } catch (e) { console.error(e); aviso('No se pudieron cargar tus activos. Revisa tu conexión.'); A.lista = []; }
    }
    lista(); pintar();
  }
  const visibles = () => A.lista.filter(a => !A.filtro || situacion(a) === A.filtro);

  // ---------- lista y resumen ----------
  function lista() {
    const cuenta = { atrasado: 0, vence: 0, aldia: 0, sinplan: 0 }; for (const a of A.lista) cuenta[situacion(a)]++;
    $('acN').textContent = A.lista.length;
    $('acKpi').innerHTML = Object.entries(cuenta).map(([k, n]) => `<button type="button" data-sit="${k}" aria-pressed="${A.filtro === k}" style="--c:${SIT[k].c}"><b>${n}</b>${SIT[k].n}</button>`).join('');
    const L = visibles().sort((a, b) => (diasA(a) ?? 1e9) - (diasA(b) ?? 1e9) || String(a.tag).localeCompare(b.tag));
    if (!L.length) { $('acLista').innerHTML = `<li class="rvvacio">${A.lista.length ? 'No hay activos con ese estado.' : 'Aún no registras activos. Toca un equipo o elemento del modelo para crear su ficha.'}</li>`; return; }
    $('acLista').innerHTML = L.map(a => { const s = situacion(a), d = diasA(a); return `<li><button data-k="${esc(a.clave)}" aria-current="${a.clave === A.sel}"><span class="acdot" style="background:${SIT[s].c}"></span><span class="rvt">${esc(a.tag)} · ${esc(a.nombre)}<em>${esc(a.ubicacion || '')}</em></span><small style="color:${SIT[s].c}">${s === 'sinplan' ? 'Sin plan' : esc(textoDias(d))}</small></button></li>`; }).join('');
  }
  $('acLista').onclick = e => { const b = e.target.closest('[data-k]'); if (b) elegir(b.dataset.k); };
  $('acKpi').onclick = e => { const b = e.target.closest('[data-sit]'); if (!b) return; A.filtro = A.filtro === b.dataset.sit ? '' : b.dataset.sit; lista(); pintar(); };

  // ---------- ficha ----------
  const chips = (nom, obj, val) => `<div class="rvchips" data-c="${nom}">${Object.entries(obj).map(([k, x]) => `<button type="button" data-v="${k}" aria-pressed="${k === val}">${esc(x)}</button>`).join('')}</div>`;
  const campo = (id, et, val, tipo = 'text', ph = '') => `<label class="acc"><span>${et}</span><input id="${id}" type="${tipo}" value="${esc(val || '')}" placeholder="${esc(ph)}"></label>`;
  function formulario() {
    const f = $('acForm'), a = A.borr;
    if (!a) { f.innerHTML = `<div class="k">Cómo usarlo</div><p><b>Toca un equipo o elemento</b> del modelo (pala, camión, bomba, tubería, viga…) para abrir su ficha de activo: datos técnicos, documentos y plan de mantención. En el modelo se pinta <b style="color:${SIT.aldia.c}">verde</b> si está al día, <b style="color:${SIT.vence.c}">amarillo</b> si vence pronto y <b style="color:${SIT.atrasado.c}">rojo</b> si está atrasado.</p>`; return; }
    const s = situacion(a), d = diasA(a), p = proxima(a);
    const frec = FREC[a.frec] !== undefined ? a.frec : 'otro';
    f.innerHTML = `<div class="k">${a.id ? 'Activo ' + esc(a.tag) : 'Nuevo activo'} · ${esc(a.ubicacion || '')}</div>
      <div class="acsem" style="--c:${SIT[s].c}"><span></span>${s === 'sinplan' ? 'Sin plan de mantención' : `Próxima mantención ${p.toLocaleDateString('es-CL')} · ${textoDias(d)}`}</div>
      ${campo('acNom', 'Nombre', a.nombre)}
      <div class="acdos">${campo('acTag', 'Tag / código', a.tag)}<label class="acc"><span>Categoría</span><select id="acCat">${Object.entries(CATEG).map(([k, n]) => `<option value="${k}"${k === a.cat ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class="acdos">${campo('acFab', 'Fabricante', a.fab)}${campo('acMod', 'Modelo', a.mod)}</div>
      <div class="acdos">${campo('acSerie', 'N° de serie', a.serie)}${campo('acUbi', 'Ubicación', a.ubicacion)}</div>
      <div class="rvfila"><span>Criticidad</span>${chips('crit', CRIT, a.crit)}</div>
      <div class="rvfila"><span>Estado</span>${chips('oper', OPER, a.oper)}</div>
      <div class="acdos">${campo('acInst', 'Puesta en marcha', a.instalado, 'date')}<label class="acc"><span>Mantención</span><select id="acFrec">${Object.entries(FREC).map(([k, n]) => `<option value="${k}"${String(k) === String(frec) ? ' selected' : ''}>${n}</option>`).join('')}<option value="otro"${frec === 'otro' ? ' selected' : ''}>Cada N días…</option></select></label></div>
      <div class="acdos">${campo('acFrecN', 'Cada (días)', frec === 'otro' ? a.frec : '', 'number', 'Ej.: 45')}${campo('acUlt', 'Última mantención', a.ultima, 'date')}</div>
      ${campo('acResp', 'Responsable', a.resp, 'text', 'Mantenedor, contratista o área')}
      <label class="acc"><span>Notas</span><textarea id="acNotas" rows="2" placeholder="Capacidad, potencia, repuestos críticos, observaciones…">${esc(a.notas || '')}</textarea></label>
      <div class="acc2"><button class="btn" id="acGuardar">${a.id ? 'Guardar cambios' : 'Registrar activo'}</button>${a.id ? `<button class="btn sec" id="acQr">Código QR</button><button class="btn sec" id="acQuitar">Quitar</button>` : ''}<button class="btn sec" id="acCerrar">Cerrar</button></div>
      ${a.id ? docsHtml(a) + histHtml(a) : '<p class="acnota">Registra el activo para adjuntarle documentos y llevar su historial de mantención.</p>'}`;
    $('acFrecN').closest('label').hidden = frec !== 'otro';
  }
  function docsHtml(a) {
    const ds = a.docs || [];
    return `<div class="acsec"><div class="k">Documentos <small>${ds.length}</small></div>
      <ul class="acdocs">${ds.map((d, i) => `<li><button type="button" class="aclink" data-doc="${i}">${esc(d.nombre)}</button><small>${fechaCL(d.fecha)}</small><button type="button" class="acx" data-docx="${i}" aria-label="Quitar documento">×</button></li>`).join('') || '<li class="acnota">Manuales, fichas técnicas, certificados, planos o fotos.</li>'}</ul>
      <label class="btn sec acsubir"><input type="file" id="acDoc" hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.dwg,.txt">Adjuntar documento</label></div>`;
  }
  function histHtml(a) {
    const hs = [...(a.hist || [])].sort((x, y) => y.fecha.localeCompare(x.fecha)), h = A.hist;
    return `<div class="acsec"><div class="k">Historial de mantención <small>${hs.length}</small></div>
      ${h ? `<div class="acreg"><div class="acdos">${campo('ahFecha', 'Fecha', h.fecha, 'date')}${campo('ahCosto', 'Costo (opcional)', h.costo, 'text', 'CLP o USD')}</div>
        <div class="rvfila"><span>Tipo</span>${chips('htipo', TIPO_M, h.tipo)}</div>
        <textarea id="ahDesc" rows="2" placeholder="Qué se hizo. Ej.: cambio de rodamientos y lubricación.">${esc(h.desc || '')}</textarea>
        ${campo('ahResp', 'Ejecutó', h.resp || usuario.nombre)}
        <div class="acc2"><button class="btn" id="ahGuardar">Guardar mantención</button><button class="btn sec" id="ahCancelar">Cancelar</button></div></div>`
        : '<div class="acc2"><button class="btn" id="ahNueva">Registrar mantención</button></div>'}
      <ul class="achist">${hs.map(x => `<li><b>${fechaCL(x.fecha)}</b> <span class="tg">${TIPO_M[x.tipo] || x.tipo}</span>${x.costo ? ` <small>${esc(x.costo)}</small>` : ''}<div>${esc(x.desc)}</div><small>${esc(x.resp || '')}</small></li>`).join('')}</ul></div>`;
  }
  // lo que está escrito en el formulario se guarda en el borrador antes de redibujarlo
  function leer() {
    const a = A.borr; if (!a || !$('acNom')) return;
    const v = id => $(id)?.value.trim() ?? '';
    Object.assign(a, { nombre: v('acNom'), tag: v('acTag'), cat: v('acCat'), fab: v('acFab'), mod: v('acMod'), serie: v('acSerie'), ubicacion: v('acUbi'), instalado: v('acInst'), ultima: v('acUlt'), resp: v('acResp'), notas: v('acNotas') });
    const fr = v('acFrec'); a.frec = fr === 'otro' ? Math.max(0, parseInt(v('acFrecN')) || 0) : +fr;
    if (A.hist && $('ahFecha')) Object.assign(A.hist, { fecha: v('ahFecha'), costo: v('ahCosto'), desc: v('ahDesc'), resp: v('ahResp') });
  }
  $('acForm').addEventListener('click', e => {
    const a = A.borr; if (!a) return;
    const ch = e.target.closest('[data-v]');
    if (ch) { const c = ch.parentElement.dataset.c; leer(); if (c === 'htipo') A.hist.tipo = ch.dataset.v; else a[c] = ch.dataset.v; ch.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === ch)); return; }
    const id = e.target.id;
    if (id === 'acGuardar') { leer(); guardar(); }
    else if (id === 'acCerrar') { A.borr = null; A.sel = null; A.hist = null; formulario(); lista(); pintar(); }
    else if (id === 'acQuitar') quitar();
    else if (id === 'acQr') qr(a);
    else if (id === 'ahNueva') { leer(); A.hist = { fecha: fechaISO(new Date()), tipo: 'preventiva', resp: usuario.nombre }; formulario(); setTimeout(() => $('ahDesc')?.focus(), 30); }
    else if (id === 'ahCancelar') { leer(); A.hist = null; formulario(); }
    else if (id === 'ahGuardar') { leer(); guardarMant(); }
    const d = e.target.closest('[data-doc]'); if (d) abrirDoc(a.docs[+d.dataset.doc]);
    const dx = e.target.closest('[data-docx]'); if (dx) quitarDoc(+dx.dataset.docx);
  });
  $('acForm').addEventListener('change', e => {
    if (e.target.id === 'acFrec') { leer(); $('acFrecN').closest('label').hidden = e.target.value !== 'otro'; }
    if (e.target.id === 'acDoc') { const f = e.target.files[0]; e.target.value = ''; if (f) subirDoc(f); }
  });

  // ---------- tocar en la maqueta ----------
  function tocar(hit) {
    if (!hit || hit.object.userData.suelo) { leer(); A.borr = null; A.sel = null; A.hist = null; formulario(); lista(); pintar(); return; }
    const m = hit.object, k = claveDeMalla(m);
    const ya = A.lista.find(a => a.clave === k); if (ya) { elegir(k, false); return; }
    const ud = m.userData, nombre = ud.grupo === 'propio' ? ud.label : ud.grupo === 'pala' ? 'Pala de cables' : ud.grupo === 'perfo' ? 'Perforadora' : (ud.eq?.nombre || limpio(ud.label) || 'Elemento');
    const cat = categoriaDe(ud, nombre), n = A.lista.filter(a => a.cat === cat).length + 1;
    const c = cajaDe(k), ctr = c ? c.getCenter(new THREE.Vector3()) : hit.point.clone();
    A.sel = null; A.hist = null;
    A.borr = { clave: k, nombre, tag: `TN-${cat}-${String(n).padStart(3, '0')}`, cat, crit: 'media', oper: 'operativo', frec: 90, instalado: '', ultima: '', fab: '', mod: '', serie: '', resp: '', notas: '',
      ubicacion: ubicacionDe(m, ctr), guid: ud.guid || '', modelo: ud.modelo || '', p: [ctr.x, c ? c.max.y : ctr.y, ctr.z].map(x => Math.round(x * 100) / 100),
      cam: { p: camera.position.toArray().map(x => Math.round(x * 100) / 100), y: camera.rotation.y, t: camera.rotation.x }, docs: [], hist: [] };
    formulario(); lista(); pintar();
    setTimeout(() => $('acNom')?.select(), 30);
  }
  function elegir(k, volar = true) {
    const a = A.lista.find(x => x.clave === k); if (!a) return;
    A.sel = k; A.borr = structuredClone(a); A.hist = null; formulario(); lista(); pintar();
    $('acLista').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
    if (volar && a.cam) irVista(a.cam);
  }

  async function guardar(silencio) {
    const a = A.borr; if (!a) return;
    if (!a.nombre) { aviso('Ponle un nombre al activo.'); $('acNom')?.focus(); return; }
    if (!a.tag) { aviso('Ponle un tag o código al activo.'); $('acTag')?.focus(); return; }
    const nuevo = !a.id; a.editado = new Date().toISOString(); if (nuevo) { a.creado = a.editado; a.registro = usuario.nombre; }
    try {
      const o = await api.guardar(a);
      const i = A.lista.findIndex(x => x.clave === o.clave); if (i < 0) A.lista.push(o); else A.lista[i] = o;
      A.sel = o.clave; A.borr = structuredClone(o); formulario(); lista(); pintar();
      if (!silencio) aviso(nuevo ? `Activo ${o.tag} registrado.` : 'Ficha guardada.', 1800);
      if (nuevo) window.tnVisita?.('activo-nuevo');
      return true;
    } catch (e) { console.error(e); aviso('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'); return false; }
  }
  async function guardarMant() {
    const a = A.borr, h = A.hist; if (!a || !h) return;
    if (!h.fecha) { aviso('Indica la fecha de la mantención.'); return; }
    if (!h.desc) { aviso('Describe brevemente qué se hizo.'); $('ahDesc')?.focus(); return; }
    a.hist = [...(a.hist || []), { ...h }];
    if (h.tipo !== 'correctiva' && (!a.ultima || h.fecha > a.ultima)) a.ultima = h.fecha; // la preventiva o inspección reinicia el plazo
    A.hist = null;
    if (await guardar(true)) aviso('Mantención registrada.', 1800);
  }
  async function quitar() {
    const a = A.borr; if (!a?.id || !confirm(`¿Quitar el activo ${a.tag} con su historial y documentos?`)) return;
    try {
      for (const d of a.docs || []) await api.borrarDoc(d.ruta).catch(() => { });
      await api.borrar(a.clave); A.lista = A.lista.filter(x => x.clave !== a.clave);
      etis.get(a.clave)?.remove(); etis.delete(a.clave); A.borr = null; A.sel = null; formulario(); lista(); pintar(); aviso('Activo quitado.', 1600);
    } catch (e) { aviso('No se pudo quitar. Revisa tu conexión.'); }
  }
  async function subirDoc(f) {
    if (f.size > 20 * 1048576) { aviso('El archivo supera los 20 MB.'); return; }
    leer(); aviso('Subiendo ' + f.name + '…', 60000);
    try { const ruta = await api.subirDoc(f); A.borr.docs = [...(A.borr.docs || []), { nombre: f.name, ruta, fecha: fechaISO(new Date()), bytes: f.size }]; if (await guardar(true)) aviso('Documento adjuntado.', 1600); }
    catch (e) { console.error(e); aviso('No se pudo subir el documento.'); }
  }
  async function abrirDoc(d) {
    const w = window.open('', '_blank');
    try { const u = await api.urlDoc(d.ruta); if (w) w.location = u; else location.assign(u); } catch (e) { w?.close(); aviso(e.message || 'No se pudo abrir el documento.'); }
  }
  async function quitarDoc(i) {
    const d = A.borr.docs[i]; if (!d || !confirm(`¿Quitar "${d.nombre}"?`)) return;
    leer(); await api.borrarDoc(d.ruta).catch(() => { }); A.borr.docs = A.borr.docs.filter((_, j) => j !== i); guardar(true);
  }

  // ---------- pins sobre cada activo ----------
  const _p = new THREE.Vector3();
  function etiquetas() {
    if (!A.on) return;
    const v = new Set(visibles().map(a => a.clave));
    for (const a of A.lista) {
      let el = etis.get(a.clave);
      if (!el) { el = document.createElement('div'); el.className = 'eti glass acpin'; el.onclick = () => elegir(a.clave); $('etis').appendChild(el); etis.set(a.clave, el); }
      if (!v.has(a.clave) || !a.p) { el.style.display = 'none'; continue; }
      _p.set(a.p[0], a.p[1] + 1.5, a.p[2]); const sel = a.clave === A.sel;
      if (!sel && camera.position.distanceTo(_p) > 400) { el.style.display = 'none'; continue; }
      el.classList.toggle('sel', sel);
      const s = situacion(a);
      proyectar(_p, el, `<span class="acdot" style="background:${SIT[s].c}"></span>${esc(a.tag)}${sel ? '<small>' + esc(a.nombre) + ' · ' + SIT[s].n + '</small>' : ''}`);
    }
  }

  // ---------- código QR: abre la ficha del activo en el celular ----------
  const enlace = a => location.origin + location.pathname.replace(/index\.html$/, '') + '#activo=' + encodeURIComponent(a.clave);
  function qrSvg(texto, celda = 5) { const q = qrcode(0, 'M'); q.addData(unescape(encodeURIComponent(texto))); q.make(); return q.createSvgTag({ cellSize: celda, margin: 2, scalable: true }); }
  function qr(a) {
    const w = window.open('', '_blank'); if (!w) { aviso('Tu navegador bloqueó la ventana. Permite ventanas emergentes para este sitio.'); return; }
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>QR ${esc(a.tag)} · BIM-SIMU</title><style>
      @page{size:A4;margin:14mm}body{font:14px/1.4 "Century Gothic",Poppins,system-ui,sans-serif;color:#1d1d1f;margin:0;padding:30px;display:flex;flex-wrap:wrap;gap:20px}
      .et{width:86mm;border:1px dashed #bbb;border-radius:4mm;padding:5mm;display:grid;grid-template-columns:32mm 1fr;gap:4mm;align-items:center;break-inside:avoid}
      .et svg{width:32mm;height:32mm}.et b{font-size:17px;display:block}.et small{color:#666;font-size:10px;display:block;margin-top:2mm}.et .m{font-size:9px;letter-spacing:.08em;color:#888}
      .imp{position:fixed;right:20px;bottom:20px;font:600 14px inherit;padding:10px 18px;border-radius:99px;border:0;background:#1d1d1f;color:#fff;cursor:pointer}
      @media print{.imp{display:none}body{padding:0}}</style></head><body><button class="imp" onclick="print()">Imprimir etiqueta</button>
      ${[0, 1].map(() => `<div class="et">${qrSvg(enlace(a))}<div><span class="m">TRAMO NORTE · BIM-SIMU</span><b>${esc(a.tag)}</b>${esc(a.nombre)}<small>${esc(a.ubicacion || '')}<br>Escanea para ver la ficha, documentos y mantenciones.</small></div></div>`).join('')}
      </body></html>`);
    w.document.close();
    window.tnVisita?.('activo-qr');
  }
  // al abrir un enlace del QR: entra al modo activos y va a esa ficha cuando el equipo ya cargó
  async function abrirEnlace(k) {
    await poner(true);
    for (let i = 0; i < 40; i++) {
      const a = A.lista.find(x => x.clave === k);
      if (!a) { if (A.cargada) { aviso('Ese activo no está en tu cuenta. Inicia sesión con la cuenta que lo registró.'); return; } }
      else if (mallasDe(k).length || i > 20) { elegir(k); return; }
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  // ---------- exportar ----------
  const ordenados = () => [...A.lista].sort((a, b) => (diasA(a) ?? 1e9) - (diasA(b) ?? 1e9) || String(a.tag).localeCompare(b.tag));
  const celda = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function bajar(filas, nombre) {
    const blob = new Blob(['\ufeff' + filas.map(f => f.map(celda).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const n2 = x => x == null ? '' : String(x).replace('.', ',');
  function csv() {
    if (!A.lista.length) { aviso('Aún no hay activos para exportar.'); return; }
    const filas = [['Tag', 'Nombre', 'Categoría', 'Ubicación', 'Fabricante', 'Modelo', 'N° de serie', 'Criticidad', 'Estado', 'Puesta en marcha', 'Frecuencia (días)', 'Última mantención', 'Próxima mantención', 'Días restantes', 'Situación', 'Responsable', 'Mantenciones registradas', 'Documentos', 'GUID IFC', 'Este X (m)', 'Norte Y (m)', 'Cota (m)', 'Notas']];
    for (const a of ordenados()) { const p = proxima(a); filas.push([a.tag, a.nombre, CATEG[a.cat] || '', a.ubicacion, a.fab, a.mod, a.serie, CRIT[a.crit] || '', OPER[a.oper] || '', fechaCL(a.instalado), a.frec || '', fechaCL(a.ultima), p ? p.toLocaleDateString('es-CL') : '', diasA(a) ?? '', SIT[situacion(a)].n, a.resp, (a.hist || []).length, (a.docs || []).map(d => d.nombre).join(', '), a.guid || '', n2(a.p?.[0]), n2(a.p ? Math.round(-a.p[2] * 100) / 100 : null), n2(a.p?.[1]), a.notas]); }
    bajar(filas, `activos-bim-simu-${fechaISO(new Date())}.csv`); window.tnVisita?.('activos-excel');
  }
  // formato de carga de activos (campos estándar de Maximo; SAP PM los recibe con el mismo mapeo)
  function maximo() {
    if (!A.lista.length) { aviso('Aún no hay activos para exportar.'); return; }
    const est = { operativo: 'OPERATING', mantencion: 'BROKEN', fuera: 'DECOMMISSIONED' }, pri = { alta: 1, media: 2, baja: 3 };
    const f = d => d ? d.replace(/-/g, '') : ''; // AAAAMMDD
    const filas = [['ASSETNUM', 'DESCRIPTION', 'ASSETTYPE', 'LOCATION', 'MANUFACTURER', 'MODELNUM', 'SERIALNUM', 'PRIORITY', 'STATUS', 'INSTALLDATE', 'PM_FREQUENCY', 'PM_FREQUNIT', 'PM_LASTCOMPDATE', 'PM_NEXTDATE', 'IFC_GUID', 'X', 'Y', 'Z']];
    for (const a of ordenados()) { const p = proxima(a); filas.push([a.tag, a.nombre.slice(0, 100), (CATEG[a.cat] || '').toUpperCase(), a.ubicacion, a.fab, a.mod, a.serie, pri[a.crit] || 2, est[a.oper] || 'OPERATING', f(a.instalado), a.frec || '', a.frec ? 'DAYS' : '', f(a.ultima), p ? f(fechaISO(p)) : '', a.guid || '', a.p?.[0] ?? '', a.p ? -a.p[2] : '', a.p?.[1] ?? '']); }
    bajar(filas, `activos-maximo-sap-${fechaISO(new Date())}.csv`); window.tnVisita?.('activos-maximo');
  }
  function plan() {
    if (!A.lista.length) { aviso('Aún no hay activos para el plan.'); return; }
    const w = window.open('', '_blank'); if (!w) { aviso('Tu navegador bloqueó la ventana. Permite ventanas emergentes para este sitio.'); return; }
    const L = ordenados(), cuenta = { atrasado: 0, vence: 0, aldia: 0, sinplan: 0 }; L.forEach(a => cuenta[situacion(a)]++);
    const filas = L.map(a => { const s = situacion(a), p = proxima(a), u = [...(a.hist || [])].sort((x, y) => y.fecha.localeCompare(x.fecha))[0];
      return `<tr><td><span class="d" style="background:${SIT[s].c}"></span></td><td><b>${esc(a.tag)}</b><br>${esc(a.nombre)}</td><td>${esc(CATEG[a.cat] || '')}<br><small>${esc([a.fab, a.mod].filter(Boolean).join(' · '))}</small></td><td>${esc(a.ubicacion || '')}</td><td>${CRIT[a.crit] || ''}</td><td>${FREC[a.frec] || (a.frec ? 'Cada ' + a.frec + ' días' : 'Sin plan')}</td><td>${fechaCL(a.ultima) || '—'}</td><td style="color:${SIT[s].c};font-weight:600">${p ? p.toLocaleDateString('es-CL') + '<br><small>' + textoDias(diasA(a)) + '</small>' : 'Sin plan'}</td><td>${u ? esc(TIPO_M[u.tipo] || '') + ' ' + fechaCL(u.fecha) + '<br><small>' + esc(u.desc) + '</small>' : '—'}</td><td>${esc(a.resp || '')}</td></tr>`; }).join('');
    const emp = usuario.meta?.empresa ? ' · ' + esc(usuario.meta.empresa) : '';
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Plan de mantención · BIM-SIMU</title><style>
      @page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:12px/1.4 "Century Gothic",Poppins,system-ui,sans-serif;color:#1d1d1f;margin:0;padding:26px;max-width:1200px;margin:auto}
      header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #1d1d1f;padding-bottom:10px}header h1{margin:0;font-size:22px}header .m{color:#6e6e73;text-align:right;font-size:11.5px}
      .kpi{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin:16px 0}.kpi div{background:#f3f1ec;border-radius:12px;padding:9px 12px}.kpi b{display:block;font-size:21px}.kpi span{color:#6e6e73;font-size:11px}
      table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #e3e0da;padding:6px 7px;text-align:left;vertical-align:top}th{background:#f3f1ec;font-weight:600;font-size:11px}tr{break-inside:avoid}small{color:#6e6e73}
      .d{display:inline-block;width:12px;height:12px;border-radius:50%;margin-top:3px}
      .imp{position:fixed;right:20px;bottom:20px;font:600 14px inherit;padding:10px 18px;border-radius:99px;border:0;background:#1d1d1f;color:#fff;cursor:pointer}
      footer{margin-top:20px;color:#6e6e73;font-size:10.5px}@media print{.imp{display:none}body{padding:0}}</style></head><body><button class="imp" onclick="print()">Guardar como PDF / Imprimir</button>
      <header><div><div style="font-size:11px;color:#6e6e73;letter-spacing:.08em">TRAMO NORTE · BIM-SIMU</div><h1>Plan de mantención de activos</h1></div><div class="m">${esc(usuario.nombre)}${emp}<br>Emitido: ${new Date().toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })}<br>${L.length} activos</div></header>
      <div class="kpi"><div><b>${L.length}</b><span>Activos</span></div>${Object.entries(cuenta).map(([k, n]) => `<div><b style="color:${SIT[k].c}">${n}</b><span>${SIT[k].n}</span></div>`).join('')}</div>
      <table><thead><tr><th></th><th>Activo</th><th>Categoría</th><th>Ubicación</th><th>Criticidad</th><th>Frecuencia</th><th>Última</th><th>Próxima</th><th>Último registro</th><th>Responsable</th></tr></thead><tbody>${filas}</tbody></table>
      <footer>Generado en BIM-SIMU de Tramo Norte. "Por vencer": faltan ${AVISO_DIAS} días o menos.</footer></body></html>`);
    w.document.close(); window.tnVisita?.('activos-plan');
  }
  $('acPlan').onclick = plan; $('acCsv').onclick = csv; $('acMax').onclick = maximo; $('acX').onclick = () => poner(false);
  $('acColor').onchange = e => { A.color = e.target.checked; pintar(); };

  return { A, poner, tocar, etiquetas, pintar, elegir, abrirEnlace, csv, maximo, plan };
}
