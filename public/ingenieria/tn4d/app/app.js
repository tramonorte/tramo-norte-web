// app.js - TN4D: 4D (modelo + cronograma), Campo (registro en terreno), Control (plan vs real, AWP) y Datos.
{
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const D = window.TNDatos;
const api = D.crear();
const MODO_LOCAL = api.tipo === "local";

// ---------- fechas: número de día (UTC) para no depender de la zona horaria ----------
const dia = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ""); return m ? Date.UTC(+m[1], m[2] - 1, +m[3]) / 864e5 : NaN; };
const iso = n => new Date(n * 864e5).toISOString().slice(0, 10);
const HOY = (() => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; })();
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fTxt = n => { const d = new Date(n * 864e5); return `${d.getUTCDate()} ${MES[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const fCorta = n => { const d = new Date(n * 864e5); return `${d.getUTCDate()} ${MES[d.getUTCMonth()]}`; };
const pctTxt = v => `${Math.round(v)} %`;
function fechaFlex(s) {   // AAAA-MM-DD..., DD-MM-AAAA, DD/MM/AAAA
  s = String(s || "").trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}

// ---------- estado ----------
const S = {
  sesion: null, emp: null, rol: "admin", empresas: [], proyectos: [], pid: null, demo: false,
  acts: [], actMap: new Map(), porIwp: new Map(), nombresPaq: {},
  elems: new Map(), porAct: new Map(), vinc: {},
  regs: [], cola: [], colaUrls: new Map(), avPorAct: new Map(), elemHecho: new Map(),
  fecha: HOY, ini: HOY - 30, fin: HOY + 60, modo: "real", sel: new Set(), actSel: null,
  tipo: "avance", fotos: [], fuente: { crono: "", modelo: "", vinc: "" }, sucio: {},
};
const puede = { planificar: () => ["admin", "planificador"].includes(S.rol), registrar: () => S.rol !== "visor", admin: () => S.rol === "admin" };

function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove("on"), 3200); }

// Diálogo propio (alert/prompt no funcionan en todos los visores)
function pedir(titulo, campos, ok = "Aceptar") {
  const dlg = $("#dlg"), f = $("#dlgF");
  f.innerHTML = `<h3>${esc(titulo)}</h3>` + campos.map((c, i) => `<div class="campo"><label for="dq${i}">${esc(c.label)}</label>` +
    (c.opciones ? `<select id="dq${i}">${c.opciones.map(o => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join("")}</select>` :
      `<input id="dq${i}" type="${c.tipo || "text"}" value="${esc(c.valor || "")}" ${c.req === false ? "" : "required"}>`) + `</div>`).join("") +
    `<p style="display:flex;gap:8px;justify-content:flex-end"><button class="btn sec" value="no" formnovalidate>Cancelar</button><button class="btn pri" value="si">${esc(ok)}</button></p>`;
  return new Promise(res => {
    dlg.onclose = () => res(dlg.returnValue === "si" ? campos.map((c, i) => $("#dq" + i).value.trim()) : null);
    dlg.showModal();
  });
}

// ================= Lectores de cronograma =================
function leerCSV(txt) {
  txt = txt.replace(/^﻿/, "");
  const prim = txt.split(/\r?\n/, 1)[0];
  const sep = [";", "\t", ","].map(s => [s, prim.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const filas = []; let f = [], c = "", q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { f.push(c); c = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && txt[i + 1] === "\n") i++; f.push(c); filas.push(f); f = []; c = ""; }
    else c += ch;
  }
  if (c || f.length) { f.push(c); filas.push(f); }
  const norm = h => h.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9%]/g, "");
  const cab = (filas.shift() || []).map(norm);
  return filas.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(cab.map((h, i) => [h, (r[i] || "").trim()])));
}
const col = (o, ...nombres) => { for (const n of nombres) if (o[n] !== undefined && o[n] !== "") return o[n]; return ""; };

function cronoCSV(txt) {
  return leerCSV(txt).map(o => ({
    id: col(o, "id", "codigo", "idactividad", "taskcode", "actividadid", "activityid"),
    nombre: col(o, "nombre", "name", "actividad", "taskname", "descripcion"),
    ini: fechaFlex(col(o, "inicio", "start", "comienzo", "fechainicio")),
    fin: fechaFlex(col(o, "fin", "finish", "termino", "fechafin")),
    pct: parseFloat(col(o, "avance", "pct", "%", "avance%", "percentcomplete", "completado").replace(",", ".")) || 0,
    cwa: col(o, "cwa", "area"), cwp: col(o, "cwp"), iwp: col(o, "iwp"),
  })).filter(a => a.id && a.ini && a.fin);
}

function cronoXML(txt) {
  const x = new DOMParser().parseFromString(txt, "application/xml");
  if (x.querySelector("parsererror")) throw new Error("El XML no se pudo leer.");
  const hijos = (n, tag) => [...n.children].filter(c => c.localName === tag);
  const val = (n, tag) => { const h = hijos(n, tag)[0]; return h ? h.textContent.trim() : ""; };
  const alias = {};   // FieldID -> cwa/cwp/iwp según el alias del campo personalizado
  const proj = x.documentElement;
  const ea = hijos(proj, "ExtendedAttributes")[0];
  if (ea) for (const a of hijos(ea, "ExtendedAttribute")) {
    const al = (val(a, "Alias") || val(a, "FieldName")).toLowerCase();
    const k = ["cwa", "cwp", "iwp"].find(k => al.includes(k)); if (k) alias[val(a, "FieldID")] = k;
  }
  const tasks = hijos(hijos(proj, "Tasks")[0] || proj, "Task");
  const out = [], ruta = [];
  for (const t of tasks) {
    const nivel = +val(t, "OutlineLevel") || 1, nombre = val(t, "Name");
    if (!nombre) continue;
    ruta.length = nivel - 1; ruta[nivel - 1] = nombre;
    if (val(t, "Summary") === "1") {
      const m = /^(CWA|CWP|IWP)[-\s]?\S*/i.exec(nombre); if (m) S.nombresPaq[m[0]] = nombre.slice(m[0].length).trim();
      continue;
    }
    const a = { id: val(t, "WBS") || val(t, "ID"), nombre, ini: fechaFlex(val(t, "Start")), fin: fechaFlex(val(t, "Finish")),
      pct: parseFloat(val(t, "PercentComplete")) || 0, cwa: "", cwp: "", iwp: "" };
    for (const e of hijos(t, "ExtendedAttribute")) { const k = alias[val(e, "FieldID")]; if (k) a[k] = val(e, "Value"); }
    if (!a.cwa && ruta[0] && nivel > 1) a.cwa = (/^CWA[-\s]?\S*/i.exec(ruta[0]) || [ruta[0]])[0];
    if (a.ini && a.fin) out.push(a);
  }
  return out;
}

function cronoXER(txt) {
  const T = {}; let tabla = null, campos = [];
  for (const l of txt.split(/\r?\n/)) {
    const p = l.split("\t");
    if (p[0] === "%T") { tabla = p[1]; T[tabla] = []; }
    else if (p[0] === "%F") campos = p.slice(1);
    else if (p[0] === "%R" && tabla) T[tabla].push(Object.fromEntries(campos.map((c, i) => [c, p[i + 1] ?? ""])));
  }
  if (!T.TASK) throw new Error("El XER no trae la tabla TASK.");
  const wbs = Object.fromEntries((T.PROJWBS || []).map(w => [w.wbs_id, w]));
  const tipos = Object.fromEntries((T.ACTVTYPE || []).map(t => [t.actv_code_type_id, (t.actv_code_type || "").toLowerCase()]));
  const codigos = Object.fromEntries((T.ACTVCODE || []).map(c => [c.actv_code_id, c]));
  const porTarea = {};
  for (const ta of T.TASKACTV || []) {
    const c = codigos[ta.actv_code_id]; if (!c) continue;
    const k = ["cwa", "cwp", "iwp"].find(k => (tipos[ta.actv_code_type_id] || "").includes(k));
    if (k) (porTarea[ta.task_id] = porTarea[ta.task_id] || {})[k] = c.short_name;
  }
  for (const w of T.PROJWBS || []) if (/^CWA/i.test(w.wbs_short_name)) S.nombresPaq[w.wbs_short_name] = w.wbs_name;
  return T.TASK.filter(t => t.task_type !== "TT_WBS").map(t => {
    const c = porTarea[t.task_id] || {};
    return { id: t.task_code, nombre: t.task_name,
      ini: fechaFlex(t.target_start_date || t.early_start_date || t.act_start_date),
      fin: fechaFlex(t.target_end_date || t.early_end_date || t.act_end_date),
      pct: parseFloat(t.phys_complete_pct || t.complete_pct) || 0,
      cwa: c.cwa || (wbs[t.wbs_id] ? wbs[t.wbs_id].wbs_short_name : ""), cwp: c.cwp || "", iwp: c.iwp || "" };
  }).filter(a => a.id && a.ini && a.fin);
}

function vincCSV(txt) {
  const v = {};
  for (const o of leerCSV(txt)) {
    const g = col(o, "ifcguid", "globalid", "guid", "ifc_guid"); if (!g) continue;
    v[g] = { act: col(o, "idactividad", "actividad", "codigoactividad", "activityid"), cwa: col(o, "cwa"), cwp: col(o, "cwp"), iwp: col(o, "iwp") };
  }
  return v;
}

async function leerTexto(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); }
}

// ================= Cronograma y vínculos =================
function ponerCronograma(acts) {
  S.acts = acts.map(a => { let i = dia(a.ini), f = dia(a.fin); if (f < i) [i, f] = [f, i]; return Object.assign({}, a, { i, f: Math.max(f, i + 1) }); })
    .filter(a => !isNaN(a.i)).sort((a, b) => a.i - b.i || String(a.id).localeCompare(b.id));
  S.actMap = new Map(S.acts.map(a => [String(a.id), a]));
  S.porIwp = new Map(); for (const a of S.acts) if (a.iwp && !S.porIwp.has(a.iwp)) S.porIwp.set(a.iwp, a);
  if (S.acts.length) { S.ini = Math.min(...S.acts.map(a => a.i)); S.fin = Math.max(...S.acts.map(a => a.f)); }
  const r = $("#rangoFecha"); r.min = S.ini - 7; r.max = S.fin + 14;
  resolverVinculos();
}
function resolverVinculos() {
  S.porAct = new Map();
  for (const e of S.elems.values()) {
    const v = S.vinc[e.gid];
    if (v) { if (v.cwa) e.cwa = v.cwa; if (v.cwp) e.cwp = v.cwp; if (v.iwp) e.iwp = v.iwp; }
    let a = (v && v.act) || e.actOrig;
    if (!S.actMap.has(a)) a = S.porIwp.has(e.iwp) ? S.porIwp.get(e.iwp).id : null;
    e.a = a;
    if (a) { if (!S.porAct.has(a)) S.porAct.set(a, []); S.porAct.get(a).push(e); }
  }
  for (const l of S.porAct.values()) l.sort((x, y) => x.nombre.localeCompare(y.nombre, "es", { numeric: true }));
}

// ================= Registros: avance real =================
function todosRegs() {
  return S.regs.concat(S.cola.map(c => Object.assign({}, c.rec, { pend: true, fotosUrl: S.colaUrls.get(c.id) || [] })));
}
function indexarRegs() {
  S.avPorAct = new Map(); S.elemHecho = new Map();
  for (const r of todosRegs()) {
    if (r.tipo !== "avance") continue;
    const d = dia(r.fecha); if (isNaN(d)) continue;
    if (!S.avPorAct.has(r.act)) S.avPorAct.set(r.act, []);
    S.avPorAct.get(r.act).push({ d, pct: +r.pct || 0, c: r.creado || "" });
    for (const g of r.elems || []) if (!S.elemHecho.has(g) || S.elemHecho.get(g) > d) S.elemHecho.set(g, d);
  }
  for (const l of S.avPorAct.values()) l.sort((a, b) => a.d - b.d || (a.c < b.c ? -1 : 1));
}
const planPct = (a, d) => d < a.i ? 0 : d >= a.f ? 100 : (d - a.i) / (a.f - a.i) * 100;
function ultimoReg(a, d) { const l = S.avPorAct.get(a.id); let u = null; if (l) for (const r of l) { if (r.d <= d) u = r; else break; } return u; }
function realPct(a, d) {
  const u = ultimoReg(a, d); if (u) return u.pct;
  return d >= HOY ? a.pct : Math.min(planPct(a, d), a.pct);   // sin registro: el % del cronograma vale a la fecha de corte
}
const atrasada = (a, d) => planPct(a, d) - realPct(a, d) > 5;

// estado de cada elemento de una actividad: los marcados en terreno primero, luego en orden hasta cubrir el %
function estadosAct(a, d, pct, usarMarcas) {
  const l = S.porAct.get(a.id) || [], out = new Map();
  let k = Math.round(pct / 100 * l.length);
  if (usarMarcas) for (const e of l) { const h = S.elemHecho.get(e.gid); if (h !== undefined && h <= d) { out.set(e.gid, "hecho"); k--; } }
  for (const e of l) { if (out.has(e.gid)) continue; out.set(e.gid, k > 0 ? "hecho" : pct > 0 ? "wip" : "fut"); k--; }
  return out;
}
function estados(d, modo) {
  const res = new Map();
  for (const a of S.acts) {
    if (!S.porAct.has(a.id)) continue;
    const pl = estadosAct(a, d, planPct(a, d), false);
    if (modo === "plan") { pl.forEach((v, g) => res.set(g, v)); continue; }
    const re = estadosAct(a, d, realPct(a, d), true);
    if (modo === "real") { re.forEach((v, g) => res.set(g, v)); continue; }
    re.forEach((v, g) => { const p = pl.get(g); res.set(g, v === "hecho" && p !== "hecho" ? "adelanto" : v !== "hecho" && p === "hecho" ? "atraso" : v); });
  }
  return res;
}
function avanceGlobal(d, fn) { let w = 0, s = 0; for (const a of S.acts) { const p = Math.max(1, a.f - a.i); w += p; s += p * fn(a, d); } return w ? s / w : 0; }

// ================= Visor 3D =================
const V = { meshes: [], modelo: null, pend: false };
const COL = { hecho: null, wip: "#E39B26", atraso: "#C8412F", adelanto: "#2F8F5B", fut: "#9aa4ad", sin: "#b9b2a9", sel: "#2F6FDE" };
const LEY = { real: [["hecho", "Construido"], ["wip", "En ejecución"], ["fut", "No iniciado"]], plan: [["hecho", "Terminado según plan"], ["wip", "En ejecución según plan"], ["fut", "Por iniciar"]],
  comp: [["hecho", "Al día"], ["atraso", "Atrasado"], ["adelanto", "Adelantado"], ["wip", "En ejecución"], ["fut", "No iniciado"]] };
function initVisor() {
  const cont = $("#visor");
  V.scene = new THREE.Scene();
  V.cam = new THREE.PerspectiveCamera(45, 1, 0.1, 20000);
  V.cam.position.set(60, 50, 80);
  try { V.r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
  catch (e) { V.r = null; V.sin3D = true; return; }   // sin WebGL: el modelo se lee igual (elementos para Campo y Control), solo no se dibuja
  V.r.setPixelRatio(Math.min(devicePixelRatio, 2)); V.r.outputEncoding = THREE.sRGBEncoding;
  cont.prepend(V.r.domElement);
  V.ctl = new THREE.OrbitControls(V.cam, V.r.domElement); V.ctl.enableDamping = false;
  V.ctl.addEventListener("change", dibujar);
  V.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 0.65));
  const sol = new THREE.DirectionalLight(0xffffff, 0.55); sol.position.set(80, 140, 60); V.scene.add(sol);
  V.mat = {};
  for (const [k, c] of Object.entries(COL)) if (c) V.mat[k] = new THREE.MeshStandardMaterial({ color: c, roughness: .8, metalness: 0,
    transparent: k === "fut" || k === "sin", opacity: k === "fut" ? .14 : k === "sin" ? .08 : 1, depthWrite: !(k === "fut" || k === "sin"),
    emissive: k === "sel" ? 0x10307a : 0x000000 });
  const roV = new ResizeObserver(() => { const w = cont.clientWidth, h = cont.clientHeight; if (!w || !h) return; V.r.setSize(w, h, false); V.cam.aspect = w / h; V.cam.updateProjectionMatrix(); dibujar(); });
  roV.observe(cont);
  // tocar un elemento
  let p0 = null;
  V.r.domElement.addEventListener("pointerdown", e => { p0 = [e.clientX, e.clientY]; });
  V.r.domElement.addEventListener("pointerup", e => {
    if (!p0 || Math.hypot(e.clientX - p0[0], e.clientY - p0[1]) > 6) return;
    const b = V.r.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1), V.cam);
    const hit = ray.intersectObjects(V.meshes, false).find(h => h.object.visible && h.object.material.opacity > .1) || ray.intersectObjects(V.meshes, false)[0];
    const g = hit && hit.object.userData.gid;
    if (!(e.shiftKey || e.ctrlKey || e.metaKey)) S.sel.clear();
    if (g) S.sel.has(g) && (e.shiftKey || e.ctrlKey || e.metaKey) ? S.sel.delete(g) : S.sel.add(g);
    pintar(); ficha();
  });
  if (window.TNCAD) TNCAD.init(V, dibujar);   // capa técnica CAD y selector de LOD (cad.js)
}
function dibujar() { if (!V.r || V.pend) return; V.pend = true; requestAnimationFrame(() => { V.pend = false; V.r.render(V.scene, V.cam); if (window.TNCAD) TNCAD.render(); }); }

function cargarGLB(buf, sidecar) {
  return new Promise((ok, mal) => {
    $("#carga").textContent = "Leyendo modelo…"; $("#carga").hidden = false;
    new THREE.GLTFLoader().parse(buf, "", gltf => {
      if (V.modelo) V.scene.remove(V.modelo);
      V.modelo = gltf.scene; V.scene.add(V.modelo); V.meshes = [];
      const datos = new Map(((sidecar && (sidecar.Elementos || sidecar.elementos)) || []).map(x => [x.GlobalId, x]));
      S.elems = new Map(); S.sel.clear();
      const gidDe = o => {
        for (let n = o; n; n = n.parent) for (const c of [n.userData.name, n.name, (n.name || "").replace(/_\d+$/, ""), n.userData.GlobalId])
          if (c && (datos.has(c) || /^[0-9A-Za-z_$]{22}$/.test(c))) return { g: c, n };
        return null;
      };
      V.modelo.traverse(o => {
        if (!o.isMesh) return;
        if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();   // sin normales los materiales de estado se ven negros
        const r = gidDe(o); if (!r) return;
        const ud = Object.assign({}, r.n.userData, o.userData, datos.get(r.g) || {});
        let e = S.elems.get(r.g);
        if (!e) {
          e = { gid: r.g, nombre: ud.Nombre || ud.Name || r.g, tipo: ud.Tipo || "", cwa: ud.CWA || ud.Area || "", cwp: ud.CWP || "", iwp: ud.IWP || "", actOrig: String(ud.ID_ACTIVIDAD || ""), objs: [] };
          S.elems.set(r.g, e);
        }
        o.userData.gid = r.g; o.userData.orig = o.material; e.objs.push(o); V.meshes.push(o);
      });
      const caja = new THREE.Box3().setFromObject(V.modelo), c = caja.getCenter(new THREE.Vector3()), t = caja.getSize(new THREE.Vector3()).length() || 50;
      if (V.ctl) V.ctl.target.copy(c); V.cam.position.copy(c).add(new THREE.Vector3(.55, .45, .7).multiplyScalar(t)); V.cam.near = t / 1000; V.cam.far = t * 20; V.cam.updateProjectionMatrix(); if (V.ctl) V.ctl.update();
      if (V.sin3D) $("#carga").textContent = "Este equipo no puede dibujar 3D (WebGL apagado). El cronograma, Campo y Control funcionan igual.";
      else $("#carga").hidden = true;
      if (window.TNCAD && !V.sin3D) TNCAD.modelo(S.elems);
      resolverVinculos(); ok();
    }, er => { $("#carga").textContent = "No se pudo leer el modelo."; mal(er); });
  });
}

function pintar() {
  const est = estados(S.fecha, S.modo), resalta = S.actSel ? new Set((S.porAct.get(S.actSel) || []).map(e => e.gid)) : null;
  if (V.mat) for (const e of S.elems.values()) {
    const k = e.a ? est.get(e.gid) || "fut" : "sin";
    const m = S.sel.has(e.gid) || (resalta && resalta.has(e.gid)) ? V.mat.sel : k === "hecho" ? null : V.mat[k];
    for (const o of e.objs) o.material = m || o.userData.orig;
  }
  $("#leyenda").innerHTML = LEY[S.modo].map(([k, t]) => `<span><i style="background:${k === "hecho" ? "#c9c4bc" : COL[k]};${k === "fut" ? "opacity:.5" : ""}"></i>${t}</span>`).join("") +
    `<span><i style="background:${COL.sin};opacity:.5"></i>Sin vincular (${[...S.elems.values()].filter(e => !e.a).length})</span>`;
  dibujar();
}

function ficha() {
  const f = $("#ficha"), sel = [...S.sel].map(g => S.elems.get(g)).filter(Boolean);
  if (!sel.length) { f.classList.remove("on"); return; }
  const act = S.actSel && S.actMap.get(S.actSel);
  let h;
  if (sel.length === 1) {
    const e = sel[0], a = e.a && S.actMap.get(e.a);
    h = `<h3>${esc(e.nombre)}</h3><dl><dt>Tipo</dt><dd>${esc(e.tipo || "—")}</dd><dt>GlobalId</dt><dd>${esc(e.gid)}</dd>
      <dt>CWA</dt><dd>${esc(e.cwa || "—")}</dd><dt>CWP</dt><dd>${esc(e.cwp || "—")}</dd><dt>IWP</dt><dd>${esc(e.iwp || "—")}</dd>
      <dt>Actividad</dt><dd>${a ? esc(a.id + " · " + a.nombre) : "Sin vincular"}</dd>
      ${a ? `<dt>Plan</dt><dd>${fCorta(a.i)} a ${fCorta(a.f)} · ${pctTxt(planPct(a, S.fecha))}</dd><dt>Real</dt><dd>${pctTxt(realPct(a, S.fecha))}${S.elemHecho.has(e.gid) ? " · marcado terminado" : ""}</dd>` : ""}</dl>`;
    if (a) h += `<button class="btn peq pri" data-ir="${esc(a.id)}">Registrar en terreno</button> `;
  } else h = `<h3>${sel.length} elementos seleccionados</h3><p class="small muted">Mantén Shift o Ctrl para sumar o quitar.</p>`;
  if (act && puede.planificar()) h += `<button class="btn peq" id="bVinc">Vincular a ${esc(act.id)}</button>`;
  else if (puede.planificar()) h += `<p class="small muted">Para vincular, elige una actividad en el cronograma.</p>`;
  h += ` <button class="btn peq sec" id="bLimpiar">Cerrar</button>`;
  f.innerHTML = h; f.classList.add("on");
  const bi = f.querySelector("[data-ir]"); if (bi) bi.onclick = () => { irTerreno(bi.dataset.ir); };
  if ($("#bVinc")) $("#bVinc").onclick = () => {
    for (const e of sel) S.vinc[e.gid] = Object.assign({}, S.vinc[e.gid], { act: act.id, cwa: act.cwa || e.cwa, cwp: act.cwp || e.cwp, iwp: act.iwp || e.iwp });
    S.sucio.vinc = true; resolverVinculos(); pintar(); ficha(); gantt(); datosUI(); toast(`${sel.length} elemento(s) vinculados a ${act.id}. Guarda en Datos para compartirlo.`);
  };
  $("#bLimpiar").onclick = () => { S.sel.clear(); pintar(); ficha(); };
}

// ================= Gantt =================
function filasGantt() {
  const grupos = new Map();
  for (const a of S.acts) { const k = a.cwa || "Sin CWA"; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(a); }
  const out = [];
  for (const [k, l] of grupos) { out.push({ g: k, i: Math.min(...l.map(a => a.i)), f: Math.max(...l.map(a => a.f)), l }); l.forEach(a => out.push({ a })); }
  return out;
}
function gantt() {
  const cont = $("#gantt");
  if (!S.acts.length) { cont.innerHTML = `<p class="muted">Sin cronograma. Cárgalo en <a href="#datos">Datos</a> (MS Project XML, Primavera XER o CSV).</p>`; return; }
  const W = Math.max(cont.clientWidth - 2, 640), L = W < 820 ? 170 : 300, RH = 28, filas = filasGantt(), H = filas.length * RH + 30;
  const g0 = S.ini - 3, g1 = S.fin + 7, x = d => L + (d - g0) / (g1 - g0) * (W - L - 8);
  const cort = (s, n) => s.length > n ? s.slice(0, n - 1) + "…" : s;
  let s = `<svg width="${W}" height="${H}" role="img" aria-label="Carta Gantt">`;
  for (let d = g0; d <= g1; d++) { const dt = new Date(d * 864e5); if (dt.getUTCDate() === 1) s += `<line x1="${x(d)}" x2="${x(d)}" y1="0" y2="${H}" stroke="var(--line)"/><text x="${x(d) + 4}" y="14" font-size="13" fill="var(--mute)">${MES[dt.getUTCMonth()]} ${dt.getUTCFullYear() % 100}</text>`; }
  filas.forEach((r, n) => {
    const y = 24 + n * RH;
    if (r.g) {
      s += `<g><text x="4" y="${y + 18}" font-weight="700" font-size="14" fill="var(--ink)">${esc(cort(r.g + (S.nombresPaq[r.g] ? " " + S.nombresPaq[r.g] : ""), L / 7.3))}</text>
        <rect x="${x(r.i)}" y="${y + 11}" width="${Math.max(2, x(r.f) - x(r.i))}" height="6" fill="var(--cafe2)"/></g>`;
      return;
    }
    const a = r.a, pr = realPct(a, S.fecha), pl = planPct(a, S.fecha), atr = pl - pr > 5, sel = S.actSel === a.id;
    const bw = Math.max(3, x(a.f) - x(a.i)), colR = pr >= 100 ? "var(--verde)" : atr ? "var(--rojo)" : "var(--amb)";
    s += `<g class="fila" data-a="${esc(a.id)}"><rect class="fondo" x="0" y="${y}" width="${W}" height="${RH}" fill="${sel ? "color-mix(in srgb,var(--azul) 14%,transparent)" : "transparent"}"/>
      <text x="14" y="${y + 18}" font-size="13" fill="var(--ink)"><tspan font-weight="600">${esc(a.id)}</tspan> ${esc(cort(a.nombre, L / 7.3 - String(a.id).length - 2))}</text>
      <rect x="${x(a.i)}" y="${y + 6}" width="${bw}" height="16" rx="3" fill="var(--bg2)" stroke="var(--cafe2)"/>
      <rect x="${x(a.i)}" y="${y + 6}" width="${bw * pr / 100}" height="16" rx="3" fill="${colR}"/>
      <text x="${x(a.f) + 5}" y="${y + 18}" font-size="12" fill="${atr ? "var(--rojo)" : "var(--mute)"}">${Math.round(pr)}%${S.porAct.has(a.id) ? "" : " · sin elementos"}</text></g>`;
  });
  s += `<line x1="${x(HOY)}" x2="${x(HOY)}" y1="18" y2="${H}" stroke="var(--rojo)" stroke-dasharray="4 3"/><text x="${x(HOY) + 3}" y="${H - 4}" font-size="12" fill="var(--rojo)">hoy</text>`;
  s += `<line x1="${x(S.fecha)}" x2="${x(S.fecha)}" y1="18" y2="${H}" stroke="var(--azul)" stroke-width="2"/></svg>`;
  cont.innerHTML = s;
  cont.querySelectorAll(".fila").forEach(g => g.onclick = () => elegirAct(g.dataset.a));
  const atr = S.acts.filter(a => atrasada(a, S.fecha)).length;
  $("#ganttInfo").textContent = `${S.acts.length} actividades · ${S.elems.size} elementos · ${atr} atrasadas al ${fTxt(S.fecha)}`;
}
function elegirAct(id) { S.actSel = S.actSel === id ? null : id; S.sel.clear(); pintar(); ficha(); gantt(); }
const roG = new ResizeObserver(() => gantt()); roG.observe($("#gantt"));

// ================= Fecha y simulación =================
function ponerFecha(d) {
  S.fecha = Math.round(d); $("#rangoFecha").value = S.fecha;
  $("#fechaTxt").textContent = fTxt(S.fecha) + (S.fecha === HOY ? " · hoy" : "");
  pintar(); gantt(); if (S.sel.size) ficha();
  if (vista === "control") control();
}
$("#rangoFecha").addEventListener("input", e => ponerFecha(+e.target.value));
$("#btnHoy").onclick = () => { parar(); ponerFecha(HOY); };
$$(".barra4d .seg button").forEach(b => b.onclick = () => { S.modo = b.dataset.modo; $$(".barra4d .seg button").forEach(x => x.setAttribute("aria-pressed", x === b)); pintar(); });
let reloj = null;
const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
function parar() { clearInterval(reloj); reloj = null; $("#btnPlay").textContent = "▶ Simular"; }
$("#btnPlay").onclick = () => {
  if (reloj) return parar();
  if (S.fecha >= S.fin + 7) ponerFecha(S.ini - 7);
  $("#btnPlay").textContent = "❚❚ Pausa";
  reloj = setInterval(() => { if (S.fecha >= S.fin + 7) return parar(); ponerFecha(S.fecha + (quieto ? 7 : 2)); }, quieto ? 600 : 110);
};

// ================= Campo (terreno) =================
function actsHoy() {
  return S.acts.filter(a => { const pl = planPct(a, HOY), pr = realPct(a, HOY); return (pl > 0 && pr < 100) || (pr > 0 && pr < 100); });
}
function terreno() {
  const hoy = actsHoy();
  $("#chips").innerHTML = hoy.length ? hoy.map(a => `<button type="button" class="chip ${atrasada(a, HOY) ? "atr" : ""}" data-a="${esc(a.id)}"><b>${esc(a.id)} · ${pctTxt(realPct(a, HOY))}</b><span>${esc(a.nombre)}</span></button>`).join("")
    : `<p class="muted small">No hay actividades en ejecución hoy según el cronograma.</p>`;
  $$("#chips .chip").forEach(c => c.onclick = () => { $("#tAct").value = c.dataset.a; actCampo(); $("#tAct").scrollIntoView({ block: "center", behavior: quieto ? "auto" : "smooth" }); });
  const sel = $("#tAct"), v = sel.value;
  const grupos = new Map(); for (const a of S.acts) { const k = a.cwa || "Sin CWA"; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(a); }
  sel.innerHTML = `<option value="">Elige una actividad</option>` + [...grupos].map(([k, l]) => `<optgroup label="${esc(k)}">${l.map(a => `<option value="${esc(a.id)}">${esc(a.id)} · ${esc(a.nombre)}</option>`).join("")}</optgroup>`).join("");
  if (v && S.actMap.has(v)) sel.value = v;
  if (!$("#tFecha").value) $("#tFecha").value = iso(HOY);
  lista();
  $("#fTerreno button.pri").disabled = !puede.registrar();
}
function actCampo() {
  const a = S.actMap.get($("#tAct").value);
  if (!a) { $("#tElems").innerHTML = `<span class="small muted">Elige una actividad.</span>`; $("#tPctPrev").textContent = ""; return; }
  const u = ultimoReg(a, HOY + 365), pr = realPct(a, HOY);
  $("#tPct").value = Math.round(pr / 5) * 5; $("#tPctO").textContent = pctTxt($("#tPct").value);
  $("#tPctPrev").textContent = u ? `Último registro: ${pctTxt(u.pct)} el ${fTxt(u.d)}. Plan a hoy: ${pctTxt(planPct(a, HOY))}.` : `Según cronograma: ${pctTxt(a.pct)}. Plan a hoy: ${pctTxt(planPct(a, HOY))}.`;
  const l = S.porAct.get(a.id) || [];
  $("#tElems").innerHTML = l.length ? l.map(e => `<label><input type="checkbox" value="${esc(e.gid)}" ${S.elemHecho.has(e.gid) ? "checked" : ""}>${esc(e.nombre)}</label>`).join("")
    : `<span class="small muted">Esta actividad no tiene elementos del modelo vinculados.</span>`;
}
$("#tAct").addEventListener("change", actCampo);
$("#tPct").addEventListener("input", e => $("#tPctO").textContent = pctTxt(e.target.value));
$$("#segTipo button").forEach(b => b.onclick = () => {
  S.tipo = b.dataset.t; $$("#segTipo button").forEach(x => x.setAttribute("aria-pressed", x === b));
  $("#cPct").hidden = $("#cElems").hidden = S.tipo !== "avance"; $("#cSev").hidden = S.tipo !== "incidencia"; $("#cRes").hidden = S.tipo !== "inspeccion";
});
async function comprimir(file) {   // fotos livianas para terreno: 1600 px, JPEG 0,75
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(b || file), "image/jpeg", .75));
  } catch { return file; }
}
$("#tFotos").addEventListener("change", async e => {
  for (const f of e.target.files) S.fotos.push(await comprimir(f));
  e.target.value = "";
  $("#tFotosPrev").innerHTML = S.fotos.map((b, i) => `<img src="${URL.createObjectURL(b)}" alt="Foto ${i + 1}">`).join("") + (S.fotos.length ? `<button type="button" class="btn peq sec" id="bQuitarFotos">Quitar fotos</button>` : "");
  if ($("#bQuitarFotos")) $("#bQuitarFotos").onclick = () => { S.fotos = []; $("#tFotosPrev").innerHTML = ""; };
});
$("#fTerreno").addEventListener("submit", async e => {
  e.preventDefault();
  const a = S.actMap.get($("#tAct").value); if (!a) return toast("Elige una actividad.");
  const rec = { id: D.uuid(), proyecto: S.pid, tipo: S.tipo, act: a.id, pct: S.tipo === "avance" ? +$("#tPct").value : null,
    elems: S.tipo === "avance" ? $$("#tElems input:checked").map(i => i.value) : [], nota: $("#tNota").value.trim(),
    severidad: S.tipo === "incidencia" ? $("#tSev").value : null, resultado: S.tipo === "inspeccion" ? $("#tRes").value : null,
    estado: S.tipo === "incidencia" ? "abierta" : null, fecha: $("#tFecha").value || iso(HOY), creado: new Date().toISOString(),
    autor: (S.sesion && S.sesion.usuario.nombre) || "" };
  const item = { id: rec.id, pid: S.pid, emp: S.emp, rec, fotos: S.fotos.slice() };
  try { await D.cola.poner(item); } catch { }
  S.cola.push(item); S.colaUrls.set(item.id, item.fotos.map(b => URL.createObjectURL(b)));
  S.fotos = []; $("#tFotosPrev").innerHTML = ""; $("#tNota").value = "";
  recalcular(); toast("Registro guardado."); sincronizar();
});
function lista() {
  const l = todosRegs().sort((a, b) => (b.creado || "").localeCompare(a.creado || "")).slice(0, 40);
  $("#tLista").innerHTML = l.length ? l.map(itemReg).join("") : `<li><span></span><span class="muted">Aún no hay registros en este proyecto.</span></li>`;
  enlazarCerrar($("#tLista"));
}
const TIPO = { avance: "Avance", incidencia: "Incidencia", inspeccion: "Inspección" };
function itemReg(r) {
  const a = S.actMap.get(r.act);
  const det = r.tipo === "avance" ? pctTxt(r.pct) + (r.elems && r.elems.length ? ` · ${r.elems.length} elem.` : "") : r.tipo === "incidencia" ? `${esc(r.severidad || "")} · ${r.estado === "cerrada" ? "cerrada" : "abierta"}` : esc(r.resultado || "");
  return `<li><span class="tag ${esc(r.tipo)}">${TIPO[r.tipo] || esc(r.tipo)}</span>
    <span><b>${esc(r.act)}</b> ${esc(a ? a.nombre : "")}<br><span class="small">${det}${r.nota ? " · " + esc(r.nota) : ""}</span><br>
    <span class="small muted">${fTxt(dia(r.fecha))}${r.autor ? " · " + esc(r.autor) : ""}</span>
    ${(r.fotosUrl || []).length ? `<span class="fotos" style="margin-top:6px">${r.fotosUrl.filter(u => /^(blob:|https:)/.test(u)).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Foto del registro"></a>`).join("")}</span>` : ""}</span>
    <span>${r.pend ? `<span class="tag pend">por enviar</span>` : ""}${r.tipo === "incidencia" && r.estado !== "cerrada" && !r.pend && puede.registrar() ? `<button class="btn peq sec" data-cerrar="${esc(r.id)}">Cerrar</button>` : ""}</span></li>`;
}
function enlazarCerrar(cont) {
  cont.querySelectorAll("[data-cerrar]").forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { await api.actualizarRegistro(S.pid, b.dataset.cerrar, { estado: "cerrada" }); const r = S.regs.find(x => x.id === b.dataset.cerrar); if (r) r.estado = "cerrada"; recalcular(); toast("Incidencia cerrada."); }
    catch (er) { b.disabled = false; toast("No se pudo cerrar: " + (er.message || er)); }
  });
}
function irTerreno(actId) { location.hash = "terreno"; setTimeout(() => { $("#tAct").value = actId; actCampo(); }, 0); }

// cola offline -> servidor
let sincronizando = false;
async function sincronizar() {
  if (sincronizando) return; sincronizando = true;
  try {
    for (const it of S.cola.slice()) {
      if (!navigator.onLine && !MODO_LOCAL) break;
      try { await api.guardarRegistro(it.pid, it.emp, it.rec, it.fotos); }
      catch (e) { console.warn("Sin enviar", e); break; }
      try { await D.cola.quitar(it.id); } catch { }
      S.cola = S.cola.filter(x => x.id !== it.id);
    }
    await recargarRegs();
  } finally { sincronizando = false; pill(); }
}
async function recargarRegs() {
  if (!S.pid) return;
  try { S.regs = await api.registros(S.pid); } catch (e) { console.warn(e); }
  const cola = await D.cola.todos().catch(() => S.cola);
  S.cola = cola.filter(c => c.pid === S.pid);
  for (const c of S.cola) if (!S.colaUrls.has(c.id)) S.colaUrls.set(c.id, (c.fotos || []).map(b => URL.createObjectURL(b)));
  recalcular();
}
function pill() {
  const p = $("#pillSync"), n = S.cola.length;
  p.className = "pill" + (n ? " pend" : "");
  p.textContent = n ? `${n} por enviar` : MODO_LOCAL ? "Modo demo" : navigator.onLine ? "Sincronizado" : "Sin conexión";
}
addEventListener("online", sincronizar); addEventListener("offline", pill);
setInterval(() => { if (S.cola.length) sincronizar(); }, 45000);

// ================= Control =================
function control() {
  if (!S.acts.length) { $("#kpis").innerHTML = ""; $("#cSub").textContent = "Carga un cronograma en Datos para ver el control."; return; }
  const d = S.fecha, pl = avanceGlobal(d, planPct), pr = avanceGlobal(d, realPct), atr = S.acts.filter(a => atrasada(a, d));
  const inc = todosRegs().filter(r => r.tipo === "incidencia" && r.estado !== "cerrada");
  $("#cTitulo").textContent = pr >= pl - 2 ? `La obra va al día: ${pctTxt(pr)} real contra ${pctTxt(pl)} planificado` : `La obra va ${Math.round(pl - pr)} puntos atrasada: ${pctTxt(pr)} real contra ${pctTxt(pl)} planificado`;
  $("#cSub").textContent = `Corte al ${fTxt(d)}. Cambia la fecha en el 4D para ver otro corte.`;
  const spi = pl > 0 ? pr / pl : 1;
  $("#kpis").innerHTML = [[pctTxt(pr), "avance real"], [pctTxt(pl), "avance planificado"], [(pr - pl >= 0 ? "+" : "") + Math.round(pr - pl) + " pts", "desviación"],
    [spi.toFixed(2), "índice de cumplimiento (real/plan)"], [`${atr.length} de ${S.acts.length}`, "actividades atrasadas"], [String(inc.length), "incidencias abiertas"]]
    .map(([v, t]) => `<div class="kpi"><b>${esc(v)}</b><span>${esc(t)}</span></div>`).join("");
  curvaS();
  $("#cInc").innerHTML = inc.length ? inc.sort((a, b) => (b.creado || "").localeCompare(a.creado || "")).map(itemReg).join("") : `<li><span></span><span class="muted">Sin incidencias abiertas.</span></li>`;
  enlazarCerrar($("#cInc"));
  awp();
}
function curvaS() {
  const svg = $("#curvaS svg"), W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
  const m = { l: 40, r: 56, t: 12, b: 26 }, g0 = S.ini, g1 = S.fin, x = d => m.l + (d - g0) / (g1 - g0 || 1) * (W - m.l - m.r), y = v => H - m.b - v / 100 * (H - m.t - m.b);
  const paso = Math.max(1, Math.round((g1 - g0) / 120));
  const linea = (fn, hasta) => { let s = ""; for (let d = g0; d <= hasta; d += paso) s += (s ? "L" : "M") + x(d).toFixed(1) + "," + y(avanceGlobal(d, fn)).toFixed(1); return s + "L" + x(hasta).toFixed(1) + "," + y(avanceGlobal(hasta, fn)).toFixed(1); };
  const hastaR = Math.min(S.fecha, Math.max(HOY, ...[...S.avPorAct.values()].flat().map(r => r.d)), g1);
  let s = "";
  for (const v of [0, 25, 50, 75, 100]) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="var(--mute)">${v}</text>`;
  for (let d = g0; d <= g1; d++) { const dt = new Date(d * 864e5); if (dt.getUTCDate() === 1 && (W > 520 || dt.getUTCMonth() % 2 === 0)) s += `<text x="${x(d)}" y="${H - 6}" font-size="12" text-anchor="middle" fill="var(--mute)">${MES[dt.getUTCMonth()]}</text>`; }
  s += `<path d="${linea(planPct, g1)}" fill="none" stroke="var(--cafe2)" stroke-width="2" stroke-dasharray="6 4"/>`;
  if (hastaR > g0) s += `<path d="${linea(realPct, hastaR)}" fill="none" stroke="var(--azul)" stroke-width="3"/>`;
  const vp = avanceGlobal(g1, planPct), vr = avanceGlobal(hastaR, realPct);
  s += `<text x="${x(g1) + 6}" y="${y(vp) + 4}" font-size="13" fill="var(--cafe2)">Plan</text>`;
  if (hastaR > g0) s += `<circle cx="${x(hastaR)}" cy="${y(vr)}" r="4" fill="var(--azul)"/><text x="${x(hastaR) + 8}" y="${y(vr) + 16}" font-size="13" font-weight="600" fill="var(--azul)">Real ${Math.round(vr)}%</text>`;
  s += `<line x1="${x(S.fecha)}" x2="${x(S.fecha)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--azul)" stroke-opacity=".35"/>`;
  svg.innerHTML = s;
}
const roS = new ResizeObserver(() => { if (vista === "control") curvaS(); }); roS.observe($("#curvaS"));

function grupoAWP() {
  const arbol = new Map();
  for (const a of S.acts) {
    const c = a.cwa || "Sin CWA", p = a.cwp || "Sin CWP", w = a.iwp || a.id;
    if (!arbol.has(c)) arbol.set(c, new Map()); const cp = arbol.get(c);
    if (!cp.has(p)) cp.set(p, new Map()); const ip = cp.get(p);
    if (!ip.has(w)) ip.set(w, []); ip.get(w).push(a);
  }
  return arbol;
}
function agregado(acts, d) {
  let w = 0, sp = 0, sr = 0, n = 0;
  for (const a of acts) { const p = Math.max(1, a.f - a.i); w += p; sp += p * planPct(a, d); sr += p * realPct(a, d); n += (S.porAct.get(a.id) || []).length; }
  return { i: Math.min(...acts.map(a => a.i)), f: Math.max(...acts.map(a => a.f)), pl: sp / w, pr: sr / w, n };
}
function awp() {
  const d = S.fecha, filas = [];
  const fila = (cls, nombre, acts, actId) => {
    const g = agregado(acts, d), dv = g.pr - g.pl;
    filas.push(`<tr class="${cls}"${actId ? ` data-a="${esc(actId)}" style="cursor:pointer"` : ""}><td>${esc(nombre)}</td><td>${fCorta(g.i)}</td><td>${fCorta(g.f)}</td>
      <td class="n">${pctTxt(g.pl)}</td><td class="n">${pctTxt(g.pr)}</td><td class="n" style="color:${dv < -5 ? "var(--rojo)" : dv > 5 ? "var(--verde)" : "inherit"}">${dv >= 0 ? "+" : ""}${Math.round(dv)}</td>
      <td><div class="bar"><i style="width:${g.pr}%;background:${dv < -5 ? "var(--rojo)" : "var(--verde)"}"></i><s style="left:${g.pl}%"></s></div></td><td class="n">${g.n}</td></tr>`);
  };
  for (const [c, cps] of grupoAWP()) {
    fila("cwa", c + (S.nombresPaq[c] ? " · " + S.nombresPaq[c] : ""), [...cps.values()].flatMap(m => [...m.values()].flat()));
    for (const [p, iwps] of cps) {
      fila("cwp", p, [...iwps.values()].flat());
      for (const [w, acts] of iwps) fila("iwp", acts.length === 1 && w !== acts[0].id ? `${w} · ${acts[0].id} ${acts[0].nombre}` : w === acts[0].id ? `${acts[0].id} ${acts[0].nombre}` : w, acts, acts[0].id);
    }
  }
  $("#tAwp tbody").innerHTML = filas.join("");
  $$("#tAwp tr[data-a]").forEach(t => t.onclick = () => { location.hash = "modelo-4d"; S.actSel = null; elegirAct(t.dataset.a); });
}

// ================= Datos: importar, guardar, exportar =================
function datosUI() {
  const f = S.fuente;
  $("#dFuente").textContent = `Proyecto: ${(S.proyectos.find(p => p.id === S.pid) || {}).nombre || "—"}. Modelo: ${f.modelo || "sin modelo"}. Cronograma: ${f.crono || "sin cronograma"}. Vínculos: ${Object.keys(S.vinc).length} manuales o del plugin.`;
  const cambios = ["crono", "vinc", "modelo"].filter(k => S.sucio[k]);
  const dest = MODO_LOCAL ? "en este equipo" : "para todo el equipo";
  $("#dGuardar").innerHTML = puede.planificar()
    ? (cambios.length ? `<div class="aviso">Hay cambios sin guardar (${cambios.map(k => ({ crono: "cronograma", vinc: "vínculos", modelo: "modelo" })[k]).join(", ")}).</div><button class="btn pri" id="bGuardar">Guardar ${dest}</button>` : `<p class="small muted">Todo guardado ${dest}.</p>`)
    : `<p class="small muted">Tu rol permite ver y registrar; cargar datos es para administradores y planificadores.</p>`;
  if ($("#bGuardar")) $("#bGuardar").onclick = guardarTodo;
  equipoUI();
}
async function guardarTodo() {
  const b = $("#bGuardar"); b.disabled = true; b.textContent = "Guardando…";
  try {
    if (S.sucio.crono) { await api.guardarCronograma(S.pid, S.emp, S.acts.map(({ id, nombre, cwa, cwp, iwp, ini, fin, pct }) => ({ id, nombre, cwa, cwp, iwp, ini, fin, pct }))); S.sucio.crono = false; }
    if (S.sucio.vinc) { await api.guardarVinculos(S.pid, S.emp, S.vinc); S.sucio.vinc = false; }
    if (S.sucio.modelo) { await api.guardarModelo(S.pid, S.emp, S.sucio.modelo.glb, S.sucio.modelo.sidecar); S.sucio.modelo = null; }
    toast("Guardado.");
  } catch (e) { toast("No se pudo guardar: " + (e.message || e)); }
  datosUI();
}
let sidecarPend = null;
$("#fModelo").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  try { await cargarGLB(await f.arrayBuffer(), sidecarPend); S.sucio.modelo = { glb: f, sidecar: sidecarPend }; S.fuente.modelo = f.name + " (sin guardar)"; recalcular(); toast(`${S.elems.size} elementos leídos.`); }
  catch (er) { toast("El archivo no es un GLB válido."); }
});
$("#fSidecar").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    sidecarPend = JSON.parse(await leerTexto(f));
    for (const x of sidecarPend.Elementos || sidecarPend.elementos || []) { const el = S.elems.get(x.GlobalId); if (!el) continue;
      Object.assign(el, { nombre: x.Nombre || el.nombre, tipo: x.Tipo || el.tipo, cwa: x.CWA || x.Area || el.cwa, cwp: x.CWP || el.cwp, iwp: x.IWP || el.iwp, actOrig: String(x.ID_ACTIVIDAD || el.actOrig) }); }
    if (S.sucio.modelo) S.sucio.modelo.sidecar = sidecarPend;
    resolverVinculos(); recalcular(); toast("Datos de elementos aplicados.");
  } catch { toast("El JSON no se pudo leer."); }
});
$("#fCrono").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const t = await leerTexto(f), ext = f.name.split(".").pop().toLowerCase();
    const acts = ext === "xml" ? cronoXML(t) : ext === "xer" || t.startsWith("ERMHDR") ? cronoXER(t) : cronoCSV(t);
    if (!acts.length) throw new Error("No se encontraron actividades con fechas.");
    ponerCronograma(acts); S.sucio.crono = true; S.fuente.crono = f.name + " (sin guardar)"; recalcular(); toast(`${acts.length} actividades leídas.`);
  } catch (er) { toast(er.message || "No se pudo leer el cronograma."); }
});
$("#fVinc").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  const v = vincCSV(await leerTexto(f)); const n = Object.keys(v).length;
  if (!n) return toast("El CSV no trae la columna IfcGUID o GlobalId.");
  Object.assign(S.vinc, v); S.sucio.vinc = true; resolverVinculos(); recalcular(); toast(`${n} vínculos leídos.`);
});

const csv = (cab, filas) => [cab, ...filas].map(f => f.map(v => { v = v == null ? "" : String(v); return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(";")).join("\r\n");
async function descargar(nombre, texto) {
  const blob = new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" });
  try {
    if (window.claude && typeof window.claude.use === "function") {
      const dl = await window.claude.use("downloads");
      if (dl) { await dl.save({ filename: nombre, data: blob }); return; }
    }
  } catch (e) { console.warn(e); }
  try { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.append(a); a.click(); a.remove(); }
  catch { try { await navigator.clipboard.writeText(texto); toast("Copiado al portapapeles."); } catch { toast("No se pudo descargar."); } }
}
const nomArch = b => `${b}_${iso(HOY)}.csv`;
$("#xRegs").onclick = () => descargar(nomArch("tn4d_registros"), csv(["Fecha", "Tipo", "Actividad", "Nombre", "CWA", "CWP", "IWP", "Avance_%", "Elementos", "Gravedad", "Resultado", "Estado", "Comentario", "Autor", "Fotos", "Creado"],
  todosRegs().map(r => { const a = S.actMap.get(r.act) || {}; return [r.fecha, TIPO[r.tipo] || r.tipo, r.act, a.nombre, a.cwa, a.cwp, a.iwp, r.pct, (r.elems || []).join(" "), r.severidad, r.resultado, r.estado, r.nota, r.autor, (r.fotos || []).length, r.creado]; })));
$("#xElems").onclick = () => {   // mismo encabezado que lee el nodo Dynamo 03 (GlobalId, Avance_%, Desviacion_mm, Estado)
  const est = estados(S.fecha, "real"), NOM = { hecho: "Construido", wip: "En ejecucion", fut: "No iniciado" };
  descargar(nomArch("tn4d_avance_elementos"), csv(["GlobalId", "Avance_%", "Desviacion_mm", "Estado", "Fecha_Captura", "ID_ACTIVIDAD", "CWA", "CWP", "IWP", "Nombre"],
    [...S.elems.values()].map(e => { const k = est.get(e.gid) || "fut"; return [e.gid, k === "hecho" ? 100 : k === "wip" ? Math.round(realPct(S.actMap.get(e.a), S.fecha)) : 0, "", e.a ? NOM[k] : "", iso(S.fecha), e.a || "", e.cwa, e.cwp, e.iwp, e.nombre]; })));
};
$("#xAwp").onclick = () => {
  const filas = [];
  for (const [c, cps] of grupoAWP()) for (const [p, iwps] of cps) for (const [w, acts] of iwps) { const g = agregado(acts, S.fecha); filas.push([iso(S.fecha), c, p, w, acts.map(a => a.id).join(" "), iso(g.i), iso(g.f), g.pl.toFixed(1), g.pr.toFixed(1), (g.pr - g.pl).toFixed(1), g.n]); }
  descargar(nomArch("tn4d_avance_awp"), csv(["Corte", "CWA", "CWP", "IWP", "Actividades", "Inicio", "Fin", "Plan_%", "Real_%", "Desviacion_pts", "Elementos"], filas));
};

async function equipoUI() {
  const c = $("#dEquipo");
  let h = `<h2 style="margin-top:28px">Proyectos y equipo</h2>`;
  if (puede.planificar()) h += `<p><button class="btn" id="bNuevoP">Nuevo proyecto</button></p>`;
  if (!MODO_LOCAL && puede.admin()) {
    h += `<p><button class="btn" id="bInvitar">Invitar persona</button></p><div class="scroll"><table class="stack"><thead><tr><th>Persona</th><th>Rol</th></tr></thead><tbody id="tMiem"><tr><td colspan="2" class="muted">Cargando…</td></tr></tbody></table></div>`;
  }
  if (MODO_LOCAL) h += `<p class="small muted">Modo demo: los datos quedan en este navegador. Con el servidor conectado (config.js) se activan cuentas, empresas e invitaciones.</p>`;
  c.innerHTML = h;
  if ($("#bNuevoP")) $("#bNuevoP").onclick = async () => {
    const r = await pedir("Nuevo proyecto", [{ label: "Nombre del proyecto" }], "Crear"); if (!r || !r[0]) return;
    try { const p = await api.crearProyecto(S.emp, r[0]); await cargarProyectos(p.id); toast("Proyecto creado. Carga su modelo y cronograma."); } catch (e) { toast("No se pudo crear: " + (e.message || e)); }
  };
  if ($("#bInvitar")) {
    $("#bInvitar").onclick = async () => {
      const r = await pedir("Invitar a la empresa", [{ label: "Correo", tipo: "email" }, { label: "Rol", opciones: [["terreno", "Terreno: registra avance e incidencias"], ["planificador", "Planificador: carga cronograma y modelo"], ["visor", "Visualizador: solo mira"], ["admin", "Administrador"]] }], "Invitar");
      if (!r) return;
      try { await api.invitar(S.emp, r[0], r[1]); toast(`Invitación creada. Pide a ${r[0]} que cree su cuenta con ese correo.`); equipoUI(); } catch (e) { toast("No se pudo invitar: " + (e.message || e)); }
    };
    try { const m = await api.miembros(S.emp); $("#tMiem").innerHTML = m.map(x => `<tr><td>${esc(x.nombre || x.email)}${x.pendiente ? " <span class='tag pend'>invitado</span>" : ""}</td><td>${esc(x.rol)}</td></tr>`).join(""); }
    catch { $("#tMiem").innerHTML = `<tr><td colspan="2" class="muted">No se pudo leer el equipo.</td></tr>`; }
  }
}

// ================= Proyecto =================
async function cargarDemo(que) {
  const r = await fetch("demo/" + que); if (!r.ok) throw new Error(que);
  return que.endsWith(".glb") ? r.arrayBuffer() : que.endsWith(".json") ? r.json() : r.text();
}
async function abrirProyecto(pid) {
  parar(); S.pid = pid; S.vinc = {}; S.sucio = {}; S.actSel = null; S.sel.clear(); S.nombresPaq = {}; S.fuente = { crono: "", modelo: "", vinc: "" };
  const p = S.proyectos.find(x => x.id === pid) || {}; S.demo = !!p.demo;
  try { localStorage.setItem("tn4d.proyecto", S.emp + "|" + pid); } catch { }
  $("#carga").hidden = false; $("#carga").textContent = "Cargando modelo…";
  let crono = null, vinc = null, modelo = null;
  try { [crono, vinc, modelo] = await Promise.all([api.cargarCronograma(pid), api.cargarVinculos(pid), api.cargarModelo(pid)]); } catch (e) { toast("No se pudieron leer los datos del proyecto."); console.warn(e); }
  if (!crono && S.demo) { try { crono = cronoXML(await cargarDemo("cronograma_demo.xml")); S.fuente.crono = "demo (MS Project XML)"; } catch { } }
  else if (crono) S.fuente.crono = MODO_LOCAL ? "guardado en este equipo" : "del servidor";
  S.vinc = vinc || {};
  ponerCronograma(crono || []);
  try {
    if (modelo) { await cargarGLB(await modelo.glb.arrayBuffer(), modelo.sidecar); S.fuente.modelo = MODO_LOCAL ? "guardado en este equipo" : "del servidor"; }
    else if (S.demo) { const [g, sc] = await Promise.all([cargarDemo("modelo_demo.glb").catch(() => cargarDemo("modelo_demo.glb.b64.txt").then(t => Uint8Array.from(atob(t.trim()), c => c.charCodeAt(0)).buffer)), cargarDemo("modelo_demo_elementos.json")]); await cargarGLB(g, sc); S.fuente.modelo = "demo (GLB por áreas)"; }
    else { if (V.modelo) V.scene.remove(V.modelo); V.modelo = null; V.meshes = []; S.elems = new Map(); resolverVinculos(); $("#carga").hidden = false; $("#carga").textContent = "Este proyecto aún no tiene modelo. Súbelo en Datos."; }
  } catch (e) { console.warn(e); $("#carga").textContent = "No se pudo cargar el modelo."; }
  if (stopRT) stopRT();
  stopRT = api.escuchar ? api.escuchar(pid, () => { clearTimeout(rtT); rtT = setTimeout(recargarRegs, 800); }) : null;
  await recargarRegs();
  ponerFecha(Math.min(Math.max(HOY, S.ini), S.fin + 14));
  sincronizar();
}
let stopRT = null, rtT = null;
function recalcular() { indexarRegs(); pintar(); gantt(); terreno(); if ($("#tAct").value) actCampo(); if (vista === "control") control(); datosUI(); pill(); }

async function cargarProyectos(elegir) {
  S.proyectos = [];
  const sel = $("#selProyecto"); let html = "";
  for (const e of S.empresas) {
    let ps = []; try { ps = await api.proyectos(e.id); } catch (er) { console.warn(er); }
    ps.forEach(p => { p.emp = e.id; S.proyectos.push(p); });
    html += (S.empresas.length > 1 ? `<optgroup label="${esc(e.nombre)}">` : "") + ps.map(p => `<option value="${esc(e.id + "|" + p.id)}">${esc(p.nombre)}</option>`).join("") + (S.empresas.length > 1 ? "</optgroup>" : "");
  }
  sel.innerHTML = html || `<option value="">Sin proyectos</option>`;
  let guard = ""; try { guard = localStorage.getItem("tn4d.proyecto") || ""; } catch { }
  const p = S.proyectos.find(x => x.id === elegir) || S.proyectos.find(x => x.emp + "|" + x.id === guard) || S.proyectos[0];
  if (!p) { S.emp = S.empresas[0].id; S.rol = S.empresas[0].rol; datosUI(); return; }
  sel.value = p.emp + "|" + p.id; S.emp = p.emp; S.rol = (S.empresas.find(e => e.id === p.emp) || {}).rol || "visor";
  await abrirProyecto(p.id);
}
$("#selProyecto").addEventListener("change", e => { const [emp, pid] = e.target.value.split("|"); if (!pid) return; S.emp = emp; S.rol = (S.empresas.find(x => x.id === emp) || {}).rol || "visor"; abrirProyecto(pid); });

// ================= Vistas y sesión =================
let vista = "modelo-4d";
const VISTAS = ["modelo-4d", "terreno", "control", "datos"];
function mostrar(v) {
  $$("main>section").forEach(s => s.classList.toggle("on", s.id === "v-" + v));
  $$("nav.tabs a").forEach(a => a.toggleAttribute("aria-current", a.dataset.v === v) || a.dataset.v === v && a.setAttribute("aria-current", "page"));
  $$("nav.tabs a").forEach(a => a.dataset.v === v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  const conSesion = v !== "login" && v !== "empresa";
  $("nav.tabs").hidden = $("#selProyecto").hidden = !conSesion;
}
function ruta() {
  if (!S.sesion || !S.empresas.length) return;
  const h = location.hash.slice(1); vista = VISTAS.includes(h) ? h : "modelo-4d"; mostrar(vista);
  if (vista === "control") control();
  if (vista === "modelo-4d") { gantt(); dibujar(); }
}
addEventListener("hashchange", ruta);

let modoLogin = "ingresar";
$("#lCambiar").onclick = e => { e.preventDefault(); modoLogin = modoLogin === "ingresar" ? "registrar" : "ingresar";
  $("#loginTit").textContent = modoLogin === "ingresar" ? "Ingresar" : "Crear cuenta"; $("#lBtn").textContent = modoLogin === "ingresar" ? "Ingresar" : "Crear cuenta";
  $("#cNombre").hidden = modoLogin === "ingresar"; $("#lCambiar").textContent = modoLogin === "ingresar" ? "Crear cuenta" : "Ya tengo cuenta";
  $("#lPass").autocomplete = modoLogin === "ingresar" ? "current-password" : "new-password"; $("#lMsg").textContent = ""; };
$("#lOlvido").onclick = async e => { e.preventDefault(); const m = $("#lEmail").value.trim(); if (!m) { $("#lMsg").textContent = "Escribe tu correo arriba."; return; }
  try { await api.recuperar(m); $("#lMsg").style.color = "var(--verde)"; $("#lMsg").textContent = "Te enviamos un correo para crear una contraseña nueva."; } catch (er) { $("#lMsg").textContent = er.message || "No se pudo enviar."; } };
$("#fLogin").addEventListener("submit", async e => {
  e.preventDefault(); $("#lMsg").style.color = ""; $("#lMsg").textContent = ""; $("#lBtn").disabled = true;
  try {
    if (modoLogin === "ingresar") await api.ingresar($("#lEmail").value.trim(), $("#lPass").value);
    else if (!(await api.registrar($("#lEmail").value.trim(), $("#lPass").value, $("#lNombre").value.trim()))) {
      $("#lMsg").style.color = "var(--verde)"; $("#lMsg").textContent = "Cuenta creada. Confirma tu correo con el enlace que te enviamos y luego ingresa."; return;
    }
    await entrar();
  } catch (er) { $("#lMsg").textContent = /invalid login/i.test(er.message || "") ? "Correo o contraseña incorrectos." : er.message || "No se pudo ingresar."; }
  finally { $("#lBtn").disabled = false; }
});
$("#fEmpresa").addEventListener("submit", async e => { e.preventDefault(); try { await api.crearEmpresa($("#eNombre").value.trim()); await entrar(); } catch (er) { toast(er.message || "No se pudo crear."); } });
$("#eRecargar").onclick = () => entrar();
$("#btnSalir").onclick = async () => { await api.salir(); location.hash = ""; location.reload(); };

async function entrar() {
  S.sesion = await api.sesion().catch(() => null);
  if (!S.sesion) { mostrar("login"); return; }
  S.empresas = S.sesion.empresas;
  $("#quien").textContent = MODO_LOCAL ? "" : S.sesion.usuario.nombre; $("#btnSalir").hidden = MODO_LOCAL;
  if (!S.empresas.length) { mostrar("empresa"); return; }
  ruta(); pill();
  await cargarProyectos();
}

if (!MODO_LOCAL && api.sb) api.sb.auth.onAuthStateChange(async ev => {
  if (ev !== "PASSWORD_RECOVERY") return;
  const r = await pedir("Nueva contraseña", [{ label: "Contraseña nueva (mínimo 8 caracteres)", tipo: "password" }], "Guardar");
  if (r && r[0]) { const { error } = await api.sb.auth.updateUser({ password: r[0] }); toast(error ? error.message : "Contraseña actualizada."); }
});

$("#btnTema").onclick = () => {   // mismo interruptor y misma clave "tema" que tramonorte.cl
  const r = document.documentElement, act = r.dataset.tema || (matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro");
  r.dataset.tema = act === "oscuro" ? "claro" : "oscuro"; try { localStorage.setItem("tema", r.dataset.tema); } catch { }
  gantt(); if (vista === "control") control();
};
addEventListener("storage", e => { if (e.key === "tema" && e.newValue) { document.documentElement.dataset.tema = e.newValue; gantt(); } });   // el sitio cambió de tema
try { if ("serviceWorker" in navigator && /^https:|^http:\/\/localhost/.test(location.href) && window.top === window) navigator.serviceWorker.register("sw.js").catch(() => { }); } catch { }
try { initVisor(); } catch (e) { V.sin3D = true; console.warn(e); }
entrar();
}
