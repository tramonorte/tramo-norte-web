// Modelo propio: el usuario sube su IFC (o un FBX/GLB, por ejemplo un federado exportado desde Navisworks)
// y lo recorre con todas las herramientas del simulador. El archivo se lee dentro del navegador (web-ifc, MPL-2.0).
import * as THREE from 'three';

// clases IFC → nombre en castellano y disciplina sugerida
const CLASES = {
  IFCBEAM: ['Viga', 'EST'], IFCCOLUMN: ['Columna', 'EST'], IFCMEMBER: ['Perfil / miembro', 'EST'], IFCPLATE: ['Placa', 'EST'],
  IFCFOOTING: ['Fundación', 'CIV'], IFCPILE: ['Pilote', 'CIV'], IFCREINFORCINGBAR: ['Armadura', 'EST'], IFCREINFORCINGMESH: ['Malla de refuerzo', 'EST'],
  IFCSLAB: ['Losa', 'EST'], IFCWALL: ['Muro', 'ARQ'], IFCWALLSTANDARDCASE: ['Muro', 'ARQ'], IFCCURTAINWALL: ['Muro cortina', 'ARQ'],
  IFCROOF: ['Techumbre', 'ARQ'], IFCSTAIR: ['Escalera', 'ARQ'], IFCSTAIRFLIGHT: ['Tramo de escalera', 'ARQ'], IFCRAMP: ['Rampa', 'ARQ'], IFCRAMPFLIGHT: ['Tramo de rampa', 'ARQ'],
  IFCRAILING: ['Baranda', 'ARQ'], IFCDOOR: ['Puerta', 'ARQ'], IFCWINDOW: ['Ventana', 'ARQ'], IFCCOVERING: ['Revestimiento', 'ARQ'], IFCFURNISHINGELEMENT: ['Mobiliario', 'ARQ'], IFCFURNITURE: ['Mobiliario', 'ARQ'],
  IFCPIPESEGMENT: ['Tubería', 'PIP'], IFCPIPEFITTING: ['Fitting de tubería', 'PIP'], IFCVALVE: ['Válvula', 'PIP'], IFCFLOWSEGMENT: ['Tramo de flujo', 'PIP'], IFCFLOWFITTING: ['Fitting', 'PIP'], IFCFLOWCONTROLLER: ['Válvula / control', 'PIP'],
  IFCPUMP: ['Bomba', 'MEC'], IFCTANK: ['Estanque', 'MEC'], IFCFLOWMOVINGDEVICE: ['Equipo de impulsión', 'MEC'], IFCFLOWSTORAGEDEVICE: ['Estanque', 'MEC'], IFCFLOWTERMINAL: ['Terminal', 'MEC'], IFCFLOWTREATMENTDEVICE: ['Equipo de tratamiento', 'MEC'],
  IFCENERGYCONVERSIONDEVICE: ['Equipo', 'MEC'], IFCDISTRIBUTIONELEMENT: ['Elemento de distribución', 'MEC'],
  IFCDUCTSEGMENT: ['Ducto', 'HVAC'], IFCDUCTFITTING: ['Fitting de ducto', 'HVAC'], IFCAIRTERMINAL: ['Difusor / rejilla', 'HVAC'],
  IFCCABLECARRIERSEGMENT: ['Bandeja eléctrica', 'ELE'], IFCCABLECARRIERFITTING: ['Fitting de bandeja', 'ELE'], IFCCABLESEGMENT: ['Cable', 'ELE'], IFCLIGHTFIXTURE: ['Luminaria', 'ELE'],
  IFCELECTRICAPPLIANCE: ['Equipo eléctrico', 'ELE'], IFCELECTRICDISTRIBUTIONBOARD: ['Tablero eléctrico', 'ELE'], IFCFLOWINSTRUMENT: ['Instrumento', 'INS'], IFCSENSOR: ['Sensor', 'INS'],
  IFCBUILDINGELEMENTPROXY: ['Elemento genérico', 'GEN'], IFCEARTHWORKSFILL: ['Relleno', 'CIV'], IFCGEOGRAPHICELEMENT: ['Terreno', 'CIV'],
};
const SALTAR = /^IFC(SPACE|OPENINGELEMENT|SITE|ANNOTATION|GRID|VIRTUALELEMENT)$/; // volúmenes que no son piezas
const DISC_NOMBRE = [[/viga|beam|columna|column|pilar|brace|arriostr|perfil|steel|acero|placa|plate|losa|slab/i, 'EST'], [/tuber|pipe|valv|v[aá]lvula|flange|brida|codo|elbow/i, 'PIP'],
  [/bandeja|cable|tray|luminaria|light|el[eé]ctric|tablero/i, 'ELE'], [/ducto|duct|hvac|difusor/i, 'HVAC'], [/fundaci|footing|pedestal|hormig|concrete|terreno/i, 'CIV'],
  [/muro|wall|puerta|door|ventana|window|techo|roof|escalera|stair|baranda|rail/i, 'ARQ'], [/bomba|pump|motor|equipo|tank|estanque/i, 'MEC']];
const discDeNombre = n => { for (const [re, d] of DISC_NOMBRE) if (re.test(n)) return d; return 'GEN'; };

let ifcApi = null;
async function webIfc() {
  if (ifcApi) return ifcApi;
  const W = await import('../lib/ifc/web-ifc-api.js');
  const api = new W.IfcAPI(); api.SetWasmPath(new URL('../lib/ifc/', import.meta.url).href, true);
  await api.Init(undefined, true); // un solo hilo: no requiere cabeceras especiales del servidor
  ifcApi = { api, W }; return ifcApi;
}
const espera = () => new Promise(r => setTimeout(r, 0));

// ---------- IFC ----------
async function leerIfc(buf, avance) {
  const { api, W } = await webIfc();
  const id = api.OpenModel(new Uint8Array(buf), { COORDINATE_TO_ORIGIN: true });
  avance('Leyendo niveles y propiedades…'); await espera();
  // nivel (IfcBuildingStorey) de cada elemento
  const nivelDe = new Map();
  const rels = api.GetLineIDsWithType(id, W.IFCRELCONTAINEDINSPATIALSTRUCTURE);
  for (let i = 0; i < rels.size(); i++) {
    const r = api.GetLine(id, rels.get(i)); const est = r.RelatingStructure && api.GetLine(id, r.RelatingStructure.value);
    const nom = est?.Name?.value || est?.LongName?.value || ''; for (const e of r.RelatedElements || []) nivelDe.set(e.value, nom);
  }
  const mats = new Map(), grupo = new THREE.Group(), piezas = [], tipos = {};
  const mat = c => { const k = [c.x, c.y, c.z, c.w].map(v => Math.round(v * 255)).join(','); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: new THREE.Color(c.x, c.y, c.z), roughness: .75, metalness: .05, transparent: c.w < .99, opacity: c.w, side: THREE.DoubleSide, depthWrite: c.w >= .99 })); return mats.get(k); };
  const mt = new THREE.Matrix4(); let n = 0;
  avance('Armando la geometría…'); await espera();
  api.StreamAllMeshes(id, mesh => {
    const e = mesh.expressID, clase = (api.GetNameFromTypeCode(api.GetLineType(id, e)) || '').toUpperCase();
    if (SALTAR.test(clase)) return;
    let linea = null; try { linea = api.GetLine(id, e); } catch (er) { }
    const [tipo, disc] = CLASES[clase] || [clase.replace(/^IFC/, '').toLowerCase().replace(/^./, c => c.toUpperCase()), 'GEN'];
    const nombre = linea?.Name?.value || '', guid = linea?.GlobalId?.value || '', nivel = nivelDe.get(e) || '';
    const eq = { id: 'ifc' + e, meshes: [] };
    for (let i = 0; i < mesh.geometries.size(); i++) {
      const pg = mesh.geometries.get(i), g = api.GetGeometry(id, pg.geometryExpressID);
      const v = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize()), ix = api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
      const pos = new Float32Array(v.length / 2), nor = new Float32Array(v.length / 2);
      for (let k = 0, j = 0; k < v.length; k += 6, j += 3) { pos[j] = v[k]; pos[j + 1] = v[k + 1]; pos[j + 2] = v[k + 2]; nor[j] = v[k + 3]; nor[j + 1] = v[k + 4]; nor[j + 2] = v[k + 5]; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1));
      geo.applyMatrix4(mt.fromArray(pg.flatTransformation)); g.delete?.();
      const m = new THREE.Mesh(geo, mat(pg.color).clone()); m.castShadow = m.receiveShadow = true; m.name = nombre || tipo;
      m.userData = { grupo: 'propio', label: tipo + (nombre ? ' · ' + nombre : ''), tipo, nombre, nivel, guid, disc, clase, mat: '', eq, vidrio: pg.color.w < .99 };
      eq.meshes.push(m); grupo.add(m); piezas.push(m);
    }
    tipos[tipo] = (tipos[tipo] || 0) + 1; n++;
  });
  api.CloseModel(id);
  return { grupo, piezas, n, tipos };
}

// ---------- FBX / GLB (por ejemplo un federado exportado desde Navisworks) ----------
async function leer3d(buf, ext) {
  let raiz;
  if (ext === 'fbx') { const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js'); raiz = new FBXLoader().parse(buf, ''); }
  else { const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js'); const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); raiz = (await l.parseAsync(buf, '')).scene; }
  raiz.updateMatrixWorld(true);
  const grupo = new THREE.Group(), piezas = [], tipos = {}; let n = 0, tri = 0;
  const mallas = []; raiz.traverse(o => { if (o.isMesh) mallas.push(o); });
  for (const o of mallas) {
    // los GLB comprimidos traen posiciones y normales cuantizadas (enteros normalizados o entrelazados):
    // se pasan a Float32 antes de moverlas, si no quedan recortadas a ±1 (el modelo se ve como un cubo)
    const geo = new THREE.BufferGeometry(); if (o.geometry.index) geo.setIndex(o.geometry.index.clone());
    for (const [k, a] of Object.entries(o.geometry.attributes)) geo.setAttribute(k, plano(a));
    geo.applyMatrix4(o.matrixWorld); if (!geo.attributes.normal) geo.computeVertexNormals();
    tri += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
    const om = Array.isArray(o.material) ? o.material[0] : o.material, col = om?.color ? om.color.clone() : new THREE.Color(0xb0b4b8);
    const mt = new THREE.MeshStandardMaterial({ color: col, map: om?.map || null, roughness: .7, metalness: .05, side: THREE.DoubleSide, transparent: (om?.opacity ?? 1) < .99, opacity: om?.opacity ?? 1 });
    const nombre = (o.name || o.parent?.name || 'Elemento').replace(/_/g, ' ').trim(), tipo = nombre.split(/[:\[(]/)[0].trim().slice(0, 60) || 'Elemento';
    const m = new THREE.Mesh(geo, mt); m.castShadow = m.receiveShadow = true; m.name = nombre;
    m.userData = { grupo: 'propio', label: nombre.slice(0, 90), tipo, nombre, nivel: '', guid: '', disc: discDeNombre(nombre + ' ' + (om?.name || '')), mat: om?.name || '' };
    grupo.add(m); piezas.push(m); tipos[tipo] = (tipos[tipo] || 0) + 1; n++;
  }
  // modelos muy grandes (federados de millones de triángulos) sin sombras propias: el recorrido va mucho más fluido
  if (tri > 1.5e6) for (const m of piezas) m.castShadow = false;
  return { grupo, piezas, n, tipos, tri };
}
const plano = a => { const n = a.count, s = a.itemSize, f = new Float32Array(n * s), g = ['getX', 'getY', 'getZ', 'getW']; for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) f[i * s + j] = a[g[j]](i); return new THREE.BufferAttribute(f, s); };

const UNIDAD = { m: 1, cm: .01, mm: .001, ft: .3048, in: .0254 };
// lee el archivo, lo escala a metros, lo deja sobre el suelo en el sitio indicado y devuelve sus piezas
export async function cargarModeloPropio(file, { sitio, unidad = 'auto', avance = () => { } }) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!['ifc', 'fbx', 'glb', 'gltf'].includes(ext)) throw new Error('Formato no soportado. Usa IFC, FBX o GLB.');
  avance('Abriendo ' + file.name + '…');
  const buf = await file.arrayBuffer();
  const r = ext === 'ifc' ? await leerIfc(buf, avance) : await leer3d(buf, ext);
  if (!r.piezas.length) throw new Error('El archivo no trae geometría 3D.');
  // unidades: los IFC ya vienen en metros; en FBX/GLB se adivina por el tamaño si no se indica
  let k = UNIDAD[unidad] || 1;
  const caja = new THREE.Box3().setFromObject(r.grupo), s = caja.getSize(new THREE.Vector3()), mx = Math.max(s.x, s.y, s.z);
  if (unidad === 'auto' && ext !== 'ifc') k = mx > 8000 ? .001 : mx > 1500 ? .01 : 1;
  if (k !== 1) { for (const m of r.piezas) m.geometry.scale(k, k, k); caja.min.multiplyScalar(k); caja.max.multiplyScalar(k); }
  const c = caja.getCenter(new THREE.Vector3());
  for (const m of r.piezas) m.geometry.translate(-c.x, -caja.min.y, -c.z);
  r.grupo.position.copy(sitio); r.grupo.updateMatrixWorld(true);
  r.tam = caja.getSize(new THREE.Vector3()); r.nombre = file.name; r.ext = ext;
  for (const m of r.piezas) m.userData.modelo = file.name;
  return r;
}

// archivo guardado en la cuenta: se comprime en el navegador antes de subirlo
export async function comprimir(file) {
  if (!('CompressionStream' in window)) return file;
  const s = file.stream().pipeThrough(new CompressionStream('gzip')); return new Blob([await new Response(s).arrayBuffer()], { type: 'application/gzip' });
}
export async function descomprimir(blob, nombre) {
  const s = blob.stream().pipeThrough(new DecompressionStream('gzip')); return new File([await new Response(s).arrayBuffer()], nombre);
}
