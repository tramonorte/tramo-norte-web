// Acceso a BIM-SIMU: crear cuenta, iniciar sesión y recuperar contraseña.
// Usa el mismo proyecto Supabase que TN4D (una cuenta sirve para ambos).
// Con window.TN_DEMO (vista previa sin servidor) las cuentas se guardan solo en este navegador.
const SUPABASE_URL = 'https://yiecgetpzviincgfgxyo.supabase.co';
const SUPABASE_KEY = 'sb_publishable_-QYGtW2bo8a3J5x5lqjfxw_PgTM70F_';
const DEMO = !!window.TN_DEMO || !window.supabase || /[?&]demo\b/.test(location.search);
const RECUPERANDO = /type=recovery/.test(location.hash); // se lee antes de que Supabase limpie la dirección
const $ = id => document.getElementById(id);

const ERR = [
  [/invalid login/i, 'Correo o contraseña incorrectos.'],
  [/already registered|already exists/i, 'Ese correo ya tiene una cuenta. Inicia sesión.'],
  [/password should be at least|at least 6/i, 'La contraseña debe tener al menos 6 caracteres.'],
  [/email not confirmed/i, 'Falta confirmar tu correo: revisa tu bandeja de entrada.'],
  [/invalid.*email|unable to validate email/i, 'Ese correo no es válido.'],
  [/rate limit|too many/i, 'Demasiados intentos. Espera un minuto y vuelve a probar.'],
  [/fetch|network/i, 'No hay conexión con el servidor. Revisa tu internet.'],
];
const traducir = e => { const m = String(e?.message || e || ''); for (const [re, t] of ERR) if (re.test(m)) return t; return m || 'Algo falló. Vuelve a intentarlo.'; };

// ---------- backend: Supabase o local ----------
const api = (() => {
  if (!DEMO) {
    const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    const yo = u => u && { id: u.id, email: u.email, nombre: u.user_metadata?.nombre || u.email.split('@')[0], datos: u.user_metadata?.bimsimu || null, meta: u.user_metadata || {} };
    return {
      demo: false,
      async usuario() { const { data } = await sb.auth.getSession(); return yo(data.session?.user); },
      async registrar(email, pass, nombre, empresa, extra = {}) {
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { data: { nombre, empresa, ...extra, origen: 'bim-simu' }, emailRedirectTo: location.origin + '/ingenieria/bim-simu' } });
        if (error) throw error;
        if (data.user && data.user.identities && !data.user.identities.length) throw new Error('already registered');
        return data.session ? yo(data.user) : null; // null: hay que confirmar el correo
      },
      async entrar(email, pass) { const { data, error } = await sb.auth.signInWithPassword({ email, password: pass }); if (error) throw error; return yo(data.user); },
      async olvido(email) { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/ingenieria/bim-simu' }); if (error) throw error; },
      async nuevaClave(pass) { const { data, error } = await sb.auth.updateUser({ password: pass }); if (error) throw error; return yo(data.user); },
      async guardar(datos) { const { error } = await sb.auth.updateUser({ data: { bimsimu: datos } }); if (error) throw error; },
      async perfil(p) { const { data, error } = await sb.auth.updateUser({ data: p }); if (error) throw error; return yo(data.user); },
      async salir() { await sb.auth.signOut(); },
      alRecuperar(fn) { sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') fn(); }); },
      // observaciones de la revisión (tabla bimsimu_observaciones, cada usuario ve solo las suyas)
      obs: {
        async listar() { const { data, error } = await sb.from('bimsimu_observaciones').select('id,datos,foto,creado').order('creado'); if (error) throw error; return data.map(r => ({ ...r.datos, id: r.id, foto: r.foto, creado: r.creado })); },
        async guardar(o) {
          const { id, foto, creado, ...datos } = o;
          if (id) { const { error } = await sb.from('bimsimu_observaciones').update({ datos, foto, editado: new Date().toISOString() }).eq('id', id); if (error) throw error; return o; }
          const { data, error } = await sb.from('bimsimu_observaciones').insert({ datos, foto }).select('id,creado').single(); if (error) throw error; return { ...o, id: data.id, creado: data.creado };
        },
        async borrar(id) { const { error } = await sb.from('bimsimu_observaciones').delete().eq('id', id); if (error) throw error; },
      },
      // gestión de activos (tabla bimsimu_activos + documentos en el bucket privado activos-bimsimu)
      activos: (() => {
        const B = 'activos-bimsimu', uid = async () => (await sb.auth.getSession()).data.session?.user.id;
        return {
          async listar() { const { data, error } = await sb.from('bimsimu_activos').select('id,clave,datos').order('creado'); if (error) throw error; return data.map(r => ({ ...r.datos, id: r.id, clave: r.clave })); },
          async guardar(a) { const { id, clave, ...datos } = a; const { data, error } = await sb.from('bimsimu_activos').upsert({ clave, datos, editado: new Date().toISOString() }, { onConflict: 'usuario,clave' }).select('id').single(); if (error) throw error; return { ...a, id: data.id }; },
          async borrar(clave) { const { error } = await sb.from('bimsimu_activos').delete().eq('clave', clave); if (error) throw error; },
          async subirDoc(file) { const u = await uid(), ruta = `${u}/${Date.now()}-${file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_')}`; const { error } = await sb.storage.from(B).upload(ruta, file, { contentType: file.type || 'application/octet-stream' }); if (error) throw error; return ruta; },
          async urlDoc(ruta) { const { data, error } = await sb.storage.from(B).createSignedUrl(ruta, 600); if (error) throw error; return data.signedUrl; },
          async borrarDoc(ruta) { await sb.storage.from(B).remove([ruta]); },
        };
      })(),
      // modelo propio del usuario (bucket privado modelos-bimsimu, carpeta = id del usuario)
      modelos: (() => {
        const B = 'modelos-bimsimu', uid = async () => (await sb.auth.getSession()).data.session?.user.id;
        return {
          async habilitado() { const { data, error } = await sb.rpc('bimsimu_habilitado'); if (error) throw error; return !!data; },
          async canjear(codigo) { const { data, error } = await sb.rpc('bimsimu_canjear', { cod: codigo }); if (error) throw error; return data; },
          async listar() { const u = await uid(); const { data, error } = await sb.storage.from(B).list(u, { sortBy: { column: 'updated_at', order: 'desc' } }); if (error) throw error; return data.filter(f => f.name.endsWith('.gz')).map(f => ({ ruta: u + '/' + f.name, nombre: f.name.slice(0, -3), bytes: f.metadata?.size || 0, fecha: f.updated_at })); },
          async subir(blob, nombre) { const u = await uid(), ruta = `${u}/${nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_')}.gz`; const { error } = await sb.storage.from(B).upload(ruta, blob, { upsert: true, contentType: 'application/gzip' }); if (error) throw error; return ruta; },
          async bajar(ruta) { const { data, error } = await sb.storage.from(B).download(ruta); if (error) throw error; return data; },
          async borrar(ruta) { const { error } = await sb.storage.from(B).remove([ruta]); if (error) throw error; },
        };
      })(),
    };
  }
  const K = 'bimsimu-demo', leer = () => { try { return JSON.parse(localStorage.getItem(K)) || { cuentas: {}, sesion: null }; } catch (e) { return { cuentas: {}, sesion: null }; } };
  const escribir = s => { try { localStorage.setItem(K, JSON.stringify(s)); } catch (e) { } };
  const h = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tn' + t)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const yo = (s, email) => { const c = s.cuentas[email]; return c && { id: email, email, nombre: c.nombre, datos: c.datos || null, meta: c }; };
  let mem = leer();
  return {
    demo: true,
    async usuario() { mem = leer(); return mem.sesion ? yo(mem, mem.sesion) : null; },
    async registrar(email, pass, nombre, empresa, extra = {}) { if (mem.cuentas[email]) throw new Error('already registered'); if (pass.length < 6) throw new Error('at least 6'); mem.cuentas[email] = { nombre, empresa, ...extra, clave: await h(pass) }; mem.sesion = email; escribir(mem); return yo(mem, email); },
    async entrar(email, pass) { const c = mem.cuentas[email]; if (!c || c.clave !== await h(pass)) throw new Error('invalid login'); mem.sesion = email; escribir(mem); return yo(mem, email); },
    async olvido() { throw new Error('En la vista previa no se envían correos. Crea otra cuenta de prueba.'); },
    async nuevaClave() { },
    async guardar(datos) { mem.cuentas[mem.sesion].datos = datos; escribir(mem); },
    async perfil(p) { Object.assign(mem.cuentas[mem.sesion], p); escribir(mem); return yo(mem, mem.sesion); },
    async salir() { mem.sesion = null; escribir(mem); },
    alRecuperar() { },
    activos: (() => { // en la vista previa, solo en este navegador (los documentos, solo mientras la página esté abierta)
      const K2 = 'bimsimu-demo-activos', docs = new Map(); const leerA = () => { try { return JSON.parse(localStorage.getItem(K2)) || []; } catch (e) { return []; } };
      const esc2 = l => { try { localStorage.setItem(K2, JSON.stringify(l)); } catch (e) { } };
      return {
        async listar() { return leerA(); },
        async guardar(a) { const l = leerA(), i = l.findIndex(x => x.clave === a.clave); a = { ...a, id: a.id || 'a' + Date.now() }; if (i < 0) l.push(a); else l[i] = a; esc2(l); return a; },
        async borrar(clave) { esc2(leerA().filter(x => x.clave !== clave)); },
        async subirDoc(file) { const ruta = 'demo/' + Date.now() + '-' + file.name; docs.set(ruta, URL.createObjectURL(file)); return ruta; },
        async urlDoc(ruta) { const u = docs.get(ruta); if (!u) throw new Error('En la vista previa los documentos duran solo mientras la página está abierta.'); return u; },
        async borrarDoc(ruta) { docs.delete(ruta); },
      };
    })(),
    modelos: (() => { const l = []; return { async habilitado() { return /[?&]habilitado/.test(location.search) || sessionStorage.getItem('bimsimu-demo-hab') === '1'; }, async canjear(c) { if (c.trim().toUpperCase() !== 'DEMO') return { ok: false, msg: 'Código no válido o ya usado. (En la vista previa, usa DEMO.)' }; sessionStorage.setItem('bimsimu-demo-hab', '1'); return { ok: true, hasta: null }; }, async listar() { return l; }, async subir(b, nombre) { const ruta = 'demo/' + nombre; const i = l.findIndex(x => x.ruta === ruta); const f = { ruta, nombre, bytes: b.size, fecha: new Date().toISOString(), b }; if (i < 0) l.unshift(f); else l[i] = f; return ruta; }, async bajar(ruta) { return l.find(x => x.ruta === ruta)?.b; }, async borrar(ruta) { const i = l.findIndex(x => x.ruta === ruta); if (i >= 0) l.splice(i, 1); } }; })(),
    obs: (() => { // en la vista previa, solo en este navegador
      const k = () => 'bimsimu-obs-' + mem.sesion, todo = () => { try { return JSON.parse(localStorage.getItem(k())) || []; } catch (e) { return []; } };
      const fijar = l => { try { localStorage.setItem(k(), JSON.stringify(l)); } catch (e) { throw new Error('Sin espacio en este navegador'); } };
      return {
        async listar() { return todo(); },
        async guardar(o) { const l = todo(); if (!o.id) o = { ...o, id: 'o' + Date.now().toString(36), creado: new Date().toISOString() }; const i = l.findIndex(x => x.id === o.id); if (i < 0) l.push(o); else l[i] = o; fijar(l); return o; },
        async borrar(id) { fijar(todo().filter(x => x.id !== id)); },
      };
    })(),
  };
})();

// ---------- formulario ----------
let modo = 'in';
const aviso = (t, ok = false, el = $('aviso')) => { el.textContent = t; el.classList.toggle('ok', ok); el.hidden = !t; };
function ponerModo(m) {
  modo = m;
  $('tabIn').setAttribute('aria-pressed', m === 'in'); $('tabReg').setAttribute('aria-pressed', m === 'reg');
  document.querySelectorAll('[data-reg]').forEach(e => e.hidden = m !== 'reg');
  $('cPass').hidden = m === 'olvido';
  $('bEnviar').textContent = { in: 'Iniciar sesión', reg: 'Crear cuenta y entrar', olvido: 'Enviar enlace' }[m];
  $('tTit').textContent = { in: 'Entra al simulador', reg: 'Crea tu cuenta', olvido: 'Recuperar contraseña' }[m];
  $('tSub').textContent = { in: 'Necesitas una cuenta gratuita para recorrer la faena.', reg: 'Es gratis y toma un minuto.', olvido: 'Te enviaremos un enlace a tu correo para crear una nueva.' }[m];
  $('bOlvido').textContent = m === 'olvido' ? 'Volver a iniciar sesión' : '¿Olvidaste tu contraseña?';
  $('iPass').autocomplete = m === 'reg' ? 'new-password' : 'current-password';
  aviso('');
}
$('tabIn').onclick = () => ponerModo('in');
$('tabReg').onclick = () => ponerModo('reg');
$('bCrear').onclick = e => { e.preventDefault(); ponerModo('reg'); $('acceso').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => $('iNom').focus({ preventScroll: true }), 500); };
$('bOlvido').onclick = () => ponerModo(modo === 'olvido' ? 'in' : 'olvido');
if (api.demo) $('nota').textContent = 'Vista previa: las cuentas de prueba se guardan solo en este navegador.';

$('fAcc').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('iMail').value.trim().toLowerCase(), pass = $('iPass').value, nombre = $('iNom').value.trim(), empresa = $('iEmp').value.trim();
  const extra = { cargo: $('iCargo').value.trim(), telefono: $('iTel').value.trim(), interes: $('iInt').value };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return aviso('Escribe un correo válido.');
  if (modo !== 'olvido' && pass.length < 6) return aviso('La contraseña debe tener al menos 6 caracteres.');
  if (modo === 'reg' && !nombre) return aviso('Escribe tu nombre.');
  if (modo === 'reg' && !empresa) return aviso('Escribe tu empresa (o "independiente").');
  if (modo === 'reg' && !extra.cargo) return aviso('Escribe tu cargo.');
  if (modo === 'reg' && !extra.interes) return aviso('Elige qué te interesa.');
  const b = $('bEnviar'), txt = b.textContent; b.disabled = true; b.textContent = 'Un momento…';
  try {
    if (modo === 'olvido') { await api.olvido(email); aviso('Listo. Revisa tu correo y abre el enlace para crear una nueva contraseña.', true); }
    else if (modo === 'reg') { const u = await api.registrar(email, pass, nombre, empresa, extra); if (u) entrar(u); else aviso('Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.', true); }
    else { marcar('inicio de sesión'); entrar(await api.entrar(email, pass)); }
  } catch (err) { aviso(traducir(err)); }
  b.disabled = false; b.textContent = txt;
});

api.alRecuperar(() => { $('formAcceso').hidden = true; $('fNueva').hidden = false; $('iNueva').focus(); });
$('fNueva').addEventListener('submit', async e => {
  e.preventDefault();
  const p = $('iNueva').value; if (p.length < 6) return aviso('La contraseña debe tener al menos 6 caracteres.', false, $('aviso2'));
  try { entrar(await api.nuevaClave(p)); } catch (err) { aviso(traducir(err), false, $('aviso2')); }
});

// ---------- entrar al simulador (el 3D se descarga solo con sesión iniciada) ----------
// Actividad: se envía al contador de visitas (public/visita.js), que la liga a la cuenta con la sesión de Supabase.
const marcar = (det, ruta) => { try { window.tnVisita && window.tnVisita(det, ruta); } catch (e) { } };
let ultimaMarca = '', ultimaHora = 0;
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('#simu button, #simu [role=button]'); if (!b) return;
  const t = (b.getAttribute('aria-label') || b.title || b.textContent || b.dataset.ir || b.dataset.m || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!t || (t === ultimaMarca && Date.now() - ultimaHora < 3000)) return;
  ultimaMarca = t; ultimaHora = Date.now(); marcar('simulador: ' + t);
}, true);

// Perfil incompleto (cuentas creadas antes de pedir cargo e interés): se pide una vez por navegador, se puede saltar.
const INTERESES = [...$('iInt').options].map(o => o.value);
function pedirPerfil(u) {
  return new Promise(listo => {
    const m = u.meta || {};
    $('pInt').innerHTML = $('iInt').innerHTML; $('pInt').value = m.interes || '';
    $('pEmp').value = m.empresa || ''; $('pCargo').value = m.cargo || ''; $('pTel').value = m.telefono || '';
    $('formAcceso').hidden = true; $('fPerfil').hidden = false; $('acceso').scrollIntoView({ behavior: 'smooth', block: 'center' });
    const fin = r => { try { localStorage.setItem('bimsimu-perfil-' + u.id, '1'); } catch (e) { } $('fPerfil').hidden = true; $('formAcceso').hidden = false; listo(r); };
    $('bSaltar').onclick = () => fin(u);
    $('fPerfil').onsubmit = async e => {
      e.preventDefault();
      const p = { empresa: $('pEmp').value.trim(), cargo: $('pCargo').value.trim(), telefono: $('pTel').value.trim(), interes: INTERESES.includes($('pInt').value) ? $('pInt').value : '' };
      try { fin(await api.perfil(p) || u); marcar('completó perfil'); } catch (err) { fin(u); }
    };
  });
}
const perfilIncompleto = u => { const m = u.meta || {}; let visto = false; try { visto = !!localStorage.getItem('bimsimu-perfil-' + u.id); } catch (e) { } return !visto && (!m.cargo || !m.interes); };

let dentro = false;
async function entrar(u) {
  if (dentro || !u) return; dentro = true;
  if (perfilIncompleto(u)) { u = await pedirPerfil(u); }
  marcar('entró al simulador');
  document.body.classList.add('en-simu'); $('simu').hidden = false; $('usr').textContent = u.nombre;
  $('bSalir').onclick = async () => { await api.salir(); location.href = location.pathname; };
  const m = await import('./simu.js');
  m.iniciar({ usuario: u, guardar: d => api.guardar(d), obs: api.obs, modelos: api.modelos, activos: api.activos });
}
api.usuario().then(u => { if (u && !RECUPERANDO) entrar(u); }).catch(() => { });
