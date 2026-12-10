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
    const yo = u => u && { id: u.id, email: u.email, nombre: u.user_metadata?.nombre || u.email.split('@')[0], datos: u.user_metadata?.bimsimu || null };
    return {
      demo: false,
      async usuario() { const { data } = await sb.auth.getSession(); return yo(data.session?.user); },
      async registrar(email, pass, nombre, empresa) {
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { data: { nombre, empresa, origen: 'bim-simu' }, emailRedirectTo: location.origin + '/ingenieria/bim-simu' } });
        if (error) throw error;
        if (data.user && data.user.identities && !data.user.identities.length) throw new Error('already registered');
        return data.session ? yo(data.user) : null; // null: hay que confirmar el correo
      },
      async entrar(email, pass) { const { data, error } = await sb.auth.signInWithPassword({ email, password: pass }); if (error) throw error; return yo(data.user); },
      async olvido(email) { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/ingenieria/bim-simu' }); if (error) throw error; },
      async nuevaClave(pass) { const { data, error } = await sb.auth.updateUser({ password: pass }); if (error) throw error; return yo(data.user); },
      async guardar(datos) { const { error } = await sb.auth.updateUser({ data: { bimsimu: datos } }); if (error) throw error; },
      async salir() { await sb.auth.signOut(); },
      alRecuperar(fn) { sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') fn(); }); },
    };
  }
  const K = 'bimsimu-demo', leer = () => { try { return JSON.parse(localStorage.getItem(K)) || { cuentas: {}, sesion: null }; } catch (e) { return { cuentas: {}, sesion: null }; } };
  const escribir = s => { try { localStorage.setItem(K, JSON.stringify(s)); } catch (e) { } };
  const h = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tn' + t)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const yo = (s, email) => { const c = s.cuentas[email]; return c && { id: email, email, nombre: c.nombre, datos: c.datos || null }; };
  let mem = leer();
  return {
    demo: true,
    async usuario() { mem = leer(); return mem.sesion ? yo(mem, mem.sesion) : null; },
    async registrar(email, pass, nombre, empresa) { if (mem.cuentas[email]) throw new Error('already registered'); if (pass.length < 6) throw new Error('at least 6'); mem.cuentas[email] = { nombre, empresa, clave: await h(pass) }; mem.sesion = email; escribir(mem); return yo(mem, email); },
    async entrar(email, pass) { const c = mem.cuentas[email]; if (!c || c.clave !== await h(pass)) throw new Error('invalid login'); mem.sesion = email; escribir(mem); return yo(mem, email); },
    async olvido() { throw new Error('En la vista previa no se envían correos. Crea otra cuenta de prueba.'); },
    async nuevaClave() { },
    async guardar(datos) { mem.cuentas[mem.sesion].datos = datos; escribir(mem); },
    async salir() { mem.sesion = null; escribir(mem); },
    alRecuperar() { },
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
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return aviso('Escribe un correo válido.');
  if (modo !== 'olvido' && pass.length < 6) return aviso('La contraseña debe tener al menos 6 caracteres.');
  if (modo === 'reg' && !nombre) return aviso('Escribe tu nombre.');
  const b = $('bEnviar'), txt = b.textContent; b.disabled = true; b.textContent = 'Un momento…';
  try {
    if (modo === 'olvido') { await api.olvido(email); aviso('Listo. Revisa tu correo y abre el enlace para crear una nueva contraseña.', true); }
    else if (modo === 'reg') { const u = await api.registrar(email, pass, nombre, empresa); if (u) entrar(u); else aviso('Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.', true); }
    else entrar(await api.entrar(email, pass));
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
let dentro = false;
async function entrar(u) {
  if (dentro || !u) return; dentro = true;
  document.body.classList.add('en-simu'); $('simu').hidden = false; $('usr').textContent = u.nombre;
  $('bSalir').onclick = async () => { await api.salir(); location.href = location.pathname; };
  const m = await import('./simu.js');
  m.iniciar({ usuario: u, guardar: d => api.guardar(d) });
}
api.usuario().then(u => { if (u && !RECUPERANDO) entrar(u); }).catch(() => { });
