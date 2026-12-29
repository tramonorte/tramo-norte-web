// Contador de visitas privado de Tramo Norte (los datos solo se ven en la planilla de Jesús).
// Anónimo: un identificador al azar por navegador, sin IP ni datos personales.
// Registra: página vista, segundos en la página, clics de contacto (WhatsApp, correo, teléfono, formularios),
// y de dónde llega (sitio de origen y parámetros utm_ de las campañas).
// Con sesión iniciada en BIM-SIMU/TN4D se liga a la cuenta y registra también las acciones en el simulador.
// ?nocontar en cualquier URL deja de contar este navegador (para no contarse a uno mismo); ?contar lo vuelve a activar.
(function () {
  try {
    if (window.__tnVisitas || navigator.webdriver) return
    window.__tnVisitas = 1
    var q = new URLSearchParams(location.search), ls = window.localStorage, ss = window.sessionStorage
    if (q.has('nocontar')) ls.setItem('tn-nocontar', '1')
    if (q.has('contar')) ls.removeItem('tn-nocontar')
    if (ls.getItem('tn-nocontar') || !/(^|\.)tramonorte\.cl$/.test(location.hostname)) return

    var URL_RPC = 'https://yiecgetpzviincgfgxyo.supabase.co/rest/v1/rpc/registrar_visita'
    var CLAVE = 'sb_publishable_-QYGtW2bo8a3J5x5lqjfxw_PgTM70F_'
    var vis = ls.getItem('tn-vid')
    if (!vis) { vis = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now(); ls.setItem('tn-vid', vis) }

    // origen de la sesión: se guarda la primera vez para atribuir los contactos a la campaña
    var origen = JSON.parse(ss.getItem('tn-origen') || 'null')
    if (!origen) {
      var ref = ''
      try { if (document.referrer) { var r = new URL(document.referrer); if (r.hostname !== location.hostname) ref = r.hostname.replace(/^www\./, '') } } catch (e) {}
      origen = { ref: ref, fuente: q.get('utm_source') || (q.has('fbclid') ? 'facebook' : q.has('gclid') ? 'google-ads' : ''), campana: q.get('utm_campaign') || '' }
      ss.setItem('tn-origen', JSON.stringify(origen))
    }
    var base = {
      vis: vis, ref: origen.ref, fuente: origen.fuente, campana: origen.campana,
      disp: /iPad|Tablet/i.test(navigator.userAgent) ? 'tablet' : /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'celular' : 'computador',
      zona: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''), idioma: navigator.language || '',
    }
    var enviar = function (d) {
      var o = {}; for (var k in base) o[k] = base[k]; for (var k2 in d) o[k2] = d[k2]
      var h = { apikey: CLAVE, 'Content-Type': 'application/json' }, tk = sesion()
      if (tk) h.Authorization = 'Bearer ' + tk
      try { fetch(URL_RPC, { method: 'POST', keepalive: true, headers: h, body: JSON.stringify({ d: o }) }).catch(function () {}) } catch (e) {}
    }
    // Si la persona inició sesión en BIM-SIMU o TN4D, la visita queda ligada a su cuenta (solo con un token vigente).
    var sesion = function () {
      try {
        var s = JSON.parse(ls.getItem('sb-yiecgetpzviincgfgxyo-auth-token') || 'null'); s = s && (s.currentSession || s)
        return s && s.access_token && s.expires_at * 1000 > Date.now() + 30000 ? s.access_token : ''
      } catch (e) { return '' }
    }
    var ruta = function () { return location.pathname.replace(/index\.html$/, '').replace(/(.)\/$/, '$1') || '/' }

    // página vista + tiempo en la página (también en la navegación interna de Next.js)
    var actual = null, desde = 0, activo = 0
    var cerrar = function () {
      if (!actual) return
      var seg = Math.round((activo + (document.visibilityState === 'visible' ? Date.now() - desde : 0)) / 1000)
      if (seg >= 2) enviar({ tipo: 'tiempo', ruta: actual, seg: seg })
      actual = null
    }
    var abrir = function () {
      var p = ruta(); if (p === actual) return
      cerrar(); actual = p; desde = Date.now(); activo = 0
      enviar({ tipo: 'vista', ruta: p })
    }
    document.addEventListener('visibilitychange', function () {
      if (!actual) return
      if (document.visibilityState === 'hidden') { activo += Date.now() - desde } else { desde = Date.now() }
    })
    addEventListener('pagehide', cerrar)
    var envolver = function (n) { var f = history[n]; history[n] = function () { var r = f.apply(this, arguments); setTimeout(abrir, 50); return r } }
    envolver('pushState'); envolver('replaceState'); addEventListener('popstate', function () { setTimeout(abrir, 50) })
    abrir()
    // acciones dentro de las herramientas (ej. botones del simulador)
    window.tnVisita = function (detalle, r) { enviar({ tipo: 'accion', ruta: r || ruta(), detalle: String(detalle || '').slice(0, 120) }) }

    // contactos: WhatsApp, correo, teléfono y envío de formularios
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]'); if (!a) return
      var h = a.getAttribute('href') || '', det = /wa\.me|whatsapp/i.test(h) ? 'whatsapp' : /^mailto:/i.test(h) ? 'correo' : /^tel:/i.test(h) ? 'telefono' : /instagram|facebook|tiktok|linkedin/i.test(h) ? 'red social' : ''
      if (det) enviar({ tipo: 'contacto', ruta: ruta(), detalle: det })
    }, true)
    var ultimoEnvio = 0 // un formulario que además abre WhatsApp es un solo contacto
    document.addEventListener('submit', function (e) {
      var f = e.target; if (f.hasAttribute && f.hasAttribute('data-nocontacto')) return
      ultimoEnvio = Date.now()
      var n = (f.getAttribute('aria-label') || f.getAttribute('name') || f.className || 'formulario').toString().slice(0, 60)
      enviar({ tipo: 'contacto', ruta: ruta(), detalle: 'formulario: ' + n })
    }, true)
    // los botones que abren WhatsApp por código (window.open) también cuentan
    var abrirV = window.open
    window.open = function (u) { try { if (/wa\.me|whatsapp/i.test(String(u)) && Date.now() - ultimoEnvio > 3000) enviar({ tipo: 'contacto', ruta: ruta(), detalle: 'whatsapp' }) } catch (e) {} return abrirV.apply(this, arguments) }
  } catch (e) {}
})()
