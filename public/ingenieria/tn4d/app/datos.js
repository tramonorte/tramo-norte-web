// datos.js - capa de datos de TN4D.
// Dos backends con la misma interfaz:
//   Local:    sin servidor (demo, piloto en un equipo). Todo en IndexedDB de este navegador.
//   Supabase: login, multiempresa y datos compartidos (ver backend/esquema.sql).
// La app llama solo a estas funciones; cambiar de backend no toca la interfaz.
window.TNDatos = (() => {
  "use strict";
  // ---------- IndexedDB mínimo ----------
  let _db = null;
  function idb() {
    if (_db) return _db;
    _db = new Promise((ok, mal) => {
      try {
        const r = indexedDB.open("tn4d", 1);
        r.onupgradeneeded = () => {
          const d = r.result;
          d.createObjectStore("kv");
          d.createObjectStore("cola", { keyPath: "id" });
          d.createObjectStore("regs", { keyPath: "id" });
        };
        r.onsuccess = () => ok(r.result);
        r.onerror = () => mal(r.error);
      } catch (e) { mal(e); }
    });
    return _db;
  }
  async function tx(store, modo, fn) {
    const d = await idb();
    return new Promise((ok, mal) => {
      const t = d.transaction(store, modo), s = t.objectStore(store);
      const r = fn(s);
      t.oncomplete = () => ok(r && "result" in r ? r.result : undefined);
      t.onerror = () => mal(t.error);
    });
  }
  const kvGet = k => tx("kv", "readonly", s => s.get(k)).catch(() => undefined);
  const kvSet = (k, v) => tx("kv", "readwrite", s => s.put(v, k));
  const todos = st => tx(st, "readonly", s => s.getAll()).catch(() => []);
  const poner = (st, v) => tx(st, "readwrite", s => s.put(v));
  const quitar = (st, k) => tx(st, "readwrite", s => s.delete(k));

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
    "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }));

  // Cola offline común a los dos backends: registros con sus fotos (Blob) esperando envío.
  const cola = {
    todos: () => todos("cola"),
    poner: item => poner("cola", item),
    quitar: id => quitar("cola", id),
  };

  // ======================= Backend local =======================
  function Local() {
    const EMP = { id: "local", nombre: "Demo local", rol: "admin" };
    return {
      tipo: "local",
      async sesion() { return { usuario: { id: "local", nombre: "Usuario local", email: "" }, empresas: [EMP] }; },
      async salir() {},
      async proyectos() {
        const p = await kvGet("proyectos");
        return p && p.length ? p : [{ id: "demo", nombre: "Planta demo (datos de prueba)", demo: true }];
      },
      async crearProyecto(emp, nombre) {
        const ps = await this.proyectos();
        const p = { id: uuid(), nombre }; ps.push(p); await kvSet("proyectos", ps); return p;
      },
      cargarCronograma: async pid => (await kvGet("crono:" + pid)) || null,
      guardarCronograma: async (pid, emp, acts) => kvSet("crono:" + pid, acts),
      cargarVinculos: async pid => (await kvGet("vinc:" + pid)) || null,
      guardarVinculos: async (pid, emp, v) => kvSet("vinc:" + pid, v),
      cargarModelo: async pid => (await kvGet("modelo:" + pid)) || null,          // {glb: Blob, sidecar: obj|null}
      guardarModelo: async (pid, emp, glb, sidecar) => kvSet("modelo:" + pid, { glb, sidecar }),
      async registros(pid) {
        return (await todos("regs")).filter(r => r.proyecto === pid).map(r => {
          const c = Object.assign({}, r);
          c.fotosUrl = (r.fotosBlob || []).map(b => URL.createObjectURL(b));
          delete c.fotosBlob; return c;
        });
      },
      async guardarRegistro(pid, emp, rec, fotos) { await poner("regs", Object.assign({}, rec, { fotosBlob: fotos })); },
      async actualizarRegistro(pid, id, cambios) {
        const r = (await todos("regs")).find(x => x.id === id); if (!r) return;
        await poner("regs", Object.assign(r, cambios));
      },
      async miembros() { return []; },
    };
  }

  // ======================= Backend Supabase =======================
  function Supa(cfg) {
    const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    const B = cfg.BUCKET || "obra";
    const err = r => { if (r.error) throw r.error; return r.data; };
    async function paginar(q) {   // PostgREST entrega de a 1000 filas
      const out = [];
      for (let i = 0; ; i += 1000) { const d = err(await q().range(i, i + 999)); out.push(...d); if (d.length < 1000) return out; }
    }
    const firmadas = new Map();
    async function url(path) {
      const c = firmadas.get(path); if (c && c.t > Date.now()) return c.u;
      const d = err(await sb.storage.from(B).createSignedUrl(path, 3600));
      firmadas.set(path, { u: d.signedUrl, t: Date.now() + 3300e3 }); return d.signedUrl;
    }
    return {
      tipo: "supabase", sb,
      async sesion() {
        const { data } = await sb.auth.getSession();
        if (!data.session) return null;
        const u = data.session.user;
        await sb.rpc("aceptar_invitaciones");     // convierte invitaciones pendientes de este correo en membresías
        const m = err(await sb.from("miembros").select("rol, empresas(id, nombre, activa)").eq("user_id", u.id));
        const perfil = (await sb.from("perfiles").select("nombre").eq("user_id", u.id).maybeSingle()).data;
        return {
          usuario: { id: u.id, email: u.email, nombre: (perfil && perfil.nombre) || u.email },
          empresas: m.filter(x => x.empresas && x.empresas.activa !== false).map(x => ({ id: x.empresas.id, nombre: x.empresas.nombre, rol: x.rol })),
        };
      },
      async ingresar(email, pass) { err(await sb.auth.signInWithPassword({ email, password: pass })); },
      async registrar(email, pass, nombre) {
        const d = err(await sb.auth.signUp({ email, password: pass, options: { data: { nombre }, emailRedirectTo: location.origin + location.pathname } }));
        return !!d.session;   // false = debe confirmar el correo
      },
      async recuperar(email) { err(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); },
      async salir() { await sb.auth.signOut(); },
      async crearEmpresa(nombre) { return err(await sb.rpc("crear_empresa", { p_nombre: nombre })); },
      async invitar(emp, email, rol) { err(await sb.from("invitaciones").insert({ empresa_id: emp, email: email.toLowerCase().trim(), rol })); },
      async miembros(emp) { return err(await sb.rpc("miembros_empresa", { p_empresa: emp })); },
      async proyectos(emp) { return err(await sb.from("proyectos").select("id, nombre, codigo, modelo_path, sidecar_path").eq("empresa_id", emp).order("creado")); },
      async crearProyecto(emp, nombre) { return err(await sb.from("proyectos").insert({ empresa_id: emp, nombre }).select().single()); },
      async cargarCronograma(pid) {
        const d = await paginar(() => sb.from("actividades").select("*").eq("proyecto_id", pid).order("orden"));
        return d.length ? d.map(a => ({ id: a.codigo, nombre: a.nombre, cwa: a.cwa || "", cwp: a.cwp || "", iwp: a.iwp || "", ini: a.inicio, fin: a.fin, pct: Number(a.pct_crono) || 0 })) : null;
      },
      async guardarCronograma(pid, emp, acts) {
        err(await sb.from("actividades").delete().eq("proyecto_id", pid));
        const filas = acts.map((a, i) => ({ proyecto_id: pid, empresa_id: emp, codigo: a.id, nombre: a.nombre, cwa: a.cwa, cwp: a.cwp, iwp: a.iwp, inicio: a.ini, fin: a.fin, pct_crono: a.pct, orden: i }));
        for (let i = 0; i < filas.length; i += 500) err(await sb.from("actividades").insert(filas.slice(i, i + 500)));
      },
      async cargarVinculos(pid) {
        const d = await paginar(() => sb.from("vinculos").select("ifc_guid, codigo_actividad, cwa, cwp, iwp").eq("proyecto_id", pid));
        if (!d.length) return null;
        const v = {}; d.forEach(x => v[x.ifc_guid] = { act: x.codigo_actividad || "", cwa: x.cwa || "", cwp: x.cwp || "", iwp: x.iwp || "" }); return v;
      },
      async guardarVinculos(pid, emp, v) {
        const filas = Object.entries(v).map(([g, x]) => ({ proyecto_id: pid, empresa_id: emp, ifc_guid: g, codigo_actividad: x.act || null, cwa: x.cwa || null, cwp: x.cwp || null, iwp: x.iwp || null }));
        for (let i = 0; i < filas.length; i += 500) err(await sb.from("vinculos").upsert(filas.slice(i, i + 500), { onConflict: "proyecto_id,ifc_guid" }));
      },
      async cargarModelo(pid) {
        const p = err(await sb.from("proyectos").select("modelo_path, sidecar_path").eq("id", pid).single());
        if (!p.modelo_path) return null;
        const glb = err(await sb.storage.from(B).download(p.modelo_path));
        let sidecar = null;
        if (p.sidecar_path) { const s = await sb.storage.from(B).download(p.sidecar_path); if (!s.error) sidecar = JSON.parse(await s.data.text()); }
        return { glb, sidecar };
      },
      async guardarModelo(pid, emp, glb, sidecar) {
        const base = `${emp}/${pid}/modelo`;
        err(await sb.storage.from(B).upload(base + ".glb", glb, { upsert: true, contentType: "model/gltf-binary" }));
        let sp = null;
        if (sidecar) { sp = base + "_elementos.json"; err(await sb.storage.from(B).upload(sp, new Blob([JSON.stringify(sidecar)], { type: "application/json" }), { upsert: true })); }
        err(await sb.from("proyectos").update({ modelo_path: base + ".glb", sidecar_path: sp }).eq("id", pid));
      },
      async registros(pid) {
        const d = await paginar(() => sb.from("registros").select("*").eq("proyecto_id", pid).order("creado"));
        const out = [];
        for (const r of d) {
          out.push({ id: r.id, proyecto: pid, tipo: r.tipo, act: r.codigo_actividad, pct: r.pct, elems: r.elementos || [], nota: r.nota || "",
            severidad: r.severidad, resultado: r.resultado, estado: r.estado, fecha: r.fecha, creado: r.creado, autor: r.autor_nombre || "",
            fotos: r.fotos || [], fotosUrl: await Promise.all((r.fotos || []).map(p => url(p).catch(() => ""))) });
        }
        return out;
      },
      async guardarRegistro(pid, emp, rec, fotos) {
        const paths = [];
        for (let i = 0; i < fotos.length; i++) {
          const p = `${emp}/${pid}/fotos/${rec.id}_${i}.jpg`;
          const r = await sb.storage.from(B).upload(p, fotos[i], { upsert: true, contentType: "image/jpeg" });
          if (r.error && !/exists/i.test(r.error.message)) throw r.error;
          paths.push(p);
        }
        err(await sb.from("registros").upsert({ id: rec.id, proyecto_id: pid, empresa_id: emp, tipo: rec.tipo, codigo_actividad: rec.act, pct: rec.pct,
          elementos: rec.elems, nota: rec.nota, severidad: rec.severidad, resultado: rec.resultado, estado: rec.estado, fecha: rec.fecha, creado: rec.creado, fotos: paths }));
      },
      async actualizarRegistro(pid, id, cambios) { err(await sb.from("registros").update(cambios).eq("id", id)); },
      escuchar(pid, fn) {   // tiempo real: otro usuario guarda un registro
        const ch = sb.channel("reg-" + pid).on("postgres_changes", { event: "*", schema: "public", table: "registros", filter: "proyecto_id=eq." + pid }, fn).subscribe();
        return () => sb.removeChannel(ch);
      },
    };
  }

  function crear() {
    const c = window.TN_CONFIG || {};
    if (c.SUPABASE_URL && c.SUPABASE_ANON_KEY && window.supabase) return Supa(c);
    return Local();
  }
  return { crear, cola, uuid, kvGet, kvSet };
})();
