/* Sistema de Gestión, Planificación y Automatización del Informe - TI3062
   Lógica principal: datos, persistencia, módulos, indicadores e import/export JSON.

   Dos modos de persistencia, elegidos automáticamente al cargar:
   - 'bd'    : servido desde web-02. Lee y escribe en MariaDB (bd-02) a través de api/proyecto.php
               (conexión TLS). Cada cambio se guarda en la BD y la vista se vuelve a consultar desde ella.
   - 'local' : Cloudflare Pages (sin servidor). Datos en el navegador (IndexedDB) y en data/proyecto-02.json.
   En Cloudflare se intenta primero leer MariaDB a través de la API de web-02 (solo lectura, CORS).
   Si web-02 no responde (laboratorio apagado), se usa el modo 'local'. */

const ARCHIVO_DATOS = 'data/proyecto-02.json';
const API_WEB02 = 'https://184.196.189.186/gestion/api/proyecto.php';
const EN_CLOUDFLARE = /\.(pages|workers)\.dev$/.test(location.hostname);
const API = EN_CLOUDFLARE ? API_WEB02 : 'api/proyecto.php';
let estado = null;
let modo = 'local';      // 'bd' | 'local'
let servidor = null;     // información de la conexión a MariaDB (solo modo 'bd')

/* ---------- utilidades ---------- */
const $ = sel => document.querySelector(sel);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ids = col => (estado[col] || []).map(r => r.id).filter(Boolean);
const lista = v => Array.isArray(v) ? v : (v ? [v] : []);
const texto = v => Array.isArray(v) ? v.join(', ') : String(v ?? '');
const hoyISO = () => new Date().toISOString().slice(0, 10);
const lleno = v => !!(v && String(v).trim() && !String(v).trim().startsWith('[Completar'));
const fechaCL = iso => iso ? iso.split('-').reverse().join('-') : '';

function estadoVacio() {
  const e = { version: 1, actualizado: null };
  Object.keys(TEXTOS).forEach(k => (e[k] = {}));
  Object.keys(COLECCIONES).forEach(k => (e[k] = []));
  return e;
}

function normalizar(datos) {
  const base = estadoVacio();
  if (!datos || typeof datos !== 'object') throw new Error('El archivo no contiene un objeto JSON válido.');
  Object.keys(TEXTOS).forEach(k => (base[k] = { ...(datos[k] || {}) }));
  Object.keys(COLECCIONES).forEach(k => (base[k] = Array.isArray(datos[k]) ? datos[k].map(r => ({ ...r })) : []));
  base.version = datos.version || 1;
  base.actualizado = datos.actualizado || null;
  return base;
}

/* ---------- persistencia en el navegador (IndexedDB) ---------- */
const BD = {
  abrir() {
    return new Promise((ok, mal) => {
      const req = indexedDB.open('ti3062-gestion', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('proyecto');
      req.onsuccess = () => ok(req.result);
      req.onerror = () => mal(req.error);
    });
  },
  async leer() {
    const db = await this.abrir();
    return new Promise((ok, mal) => {
      const r = db.transaction('proyecto').objectStore('proyecto').get('actual');
      r.onsuccess = () => ok(r.result || null);
      r.onerror = () => mal(r.error);
    });
  },
  async leerClave(clave) {
    const db = await this.abrir();
    return new Promise((ok, mal) => {
      const r = db.transaction('proyecto').objectStore('proyecto').get(clave);
      r.onsuccess = () => ok(r.result ?? null);
      r.onerror = () => mal(r.error);
    });
  },
  async escribir(valor, clave = 'actual') {
    const db = await this.abrir();
    return new Promise((ok, mal) => {
      const tx = db.transaction('proyecto', 'readwrite');
      tx.objectStore('proyecto').put(valor, clave);
      tx.oncomplete = () => ok();
      tx.onerror = () => mal(tx.error);
    });
  },
};

/* ---------- persistencia en MariaDB (bd-02) vía API ---------- */
const horaCL = () => new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

function avisoEstado(textoEstado, error = false) {
  const el = $('#estado-guardado');
  el.textContent = textoEstado;
  el.classList.toggle('error', error);
}

async function api(accion, cuerpo) {
  if (EN_CLOUDFLARE) throw new Error('Solo lectura en Cloudflare: los datos vienen de MariaDB vía web-02. Para modificarlos usa https://184.196.189.186/gestion/');
  const r = await fetch(API + '?accion=' + encodeURIComponent(accion), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(cuerpo),
  });
  let datos = null;
  try { datos = await r.json(); } catch (e) { /* respuesta no JSON */ }
  if (r.status === 401) throw new Error('Se requieren credenciales para modificar datos.');
  if (!r.ok || !datos || datos.ok === false) throw new Error((datos && datos.error) || 'Error HTTP ' + r.status);
  return datos;
}

/* Devuelve el proyecto consultado en MariaDB, o null si no hay API (p. ej. Cloudflare Pages) */
async function consultarBD() {
  let r;
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), EN_CLOUDFLARE ? 8000 : 20000);
  try { r = await fetch(API + '?t=' + Date.now(), { cache: 'no-store', credentials: EN_CLOUDFLARE ? 'omit' : 'same-origin', signal: corte.signal }); }
  catch (e) { if (EN_CLOUDFLARE) console.warn('web-02 no respondió; se usan los datos del navegador', e); return null; }
  finally { clearTimeout(reloj); }
  if (!(r.headers.get('content-type') || '').includes('application/json')) return null;
  const d = await r.json().catch(() => null);
  if (!d) return null;
  if (d.ok === false) throw new Error(d.error || 'La API respondió con error');
  if (!d._servidor || d._servidor.origen !== 'mariadb') return null;
  servidor = d._servidor;
  return normalizar(d);
}

function avisoConexion() {
  if (modo !== 'bd' || !servidor) return;
  const tls = servidor.tls ? `TLS ${servidor.tlsVersion || ''} ${servidor.tls}`.replace(/\s+/g, ' ') : 'sin TLS';
  const via = EN_CLOUDFLARE ? ' (vía web-02, solo lectura)' : '';
  avisoEstado(`MariaDB ${servidor.base}${via} · ${tls} · consultado ${horaCL()}`, !servidor.tls);
}

async function recargarDesdeBD() {
  const d = await consultarBD();
  if (!d) throw new Error('No se pudo consultar la base de datos.');
  estado = d;
  avisoConexion();
}

/* Guardado de bloques de texto: en modo 'bd' se envía solo la sección modificada */
let temporizador = null;
const pendientes = new Set();
function guardar(clave) {
  estado.actualizado = new Date().toISOString();
  avisoEstado('Guardando…');
  if (modo === 'bd' && clave) pendientes.add(clave);
  clearTimeout(temporizador);
  temporizador = setTimeout(async () => {
    try {
      if (modo === 'bd') {
        for (const k of [...pendientes]) { await api('seccion', { clave: k, datos: estado[k] }); pendientes.delete(k); }
        avisoEstado(`Guardado en MariaDB (${servidor ? servidor.base : 'bd-02'}) ${horaCL()}`);
      } else {
        await BD.escribir(estado);
        avisoEstado('Guardado en este navegador ' + horaCL());
      }
    } catch (e) {
      avisoEstado('No se pudo guardar: ' + e.message, true);
    }
  }, modo === 'bd' ? 700 : 300);
}

/* Altas, ediciones y bajas de registros */
async function guardarRegistro(col, nuevo, indice) {
  if (modo === 'bd') {
    const idOriginal = indice === null ? null : estado[col][indice].id;
    await api('registro', { coleccion: col, registro: nuevo, idOriginal });
    await recargarDesdeBD();
    return;
  }
  if (indice === null) estado[col].push(nuevo); else estado[col][indice] = nuevo;
  if (col === 'tareas' || col === 'bitacora') estado[col].sort((a, b) => String(a.id).localeCompare(String(b.id), 'es', { numeric: true }));
  guardar();
}

async function eliminarRegistro(col, i) {
  if (modo === 'bd') {
    await api('eliminar', { coleccion: col, id: estado[col][i].id });
    await recargarDesdeBD();
    return;
  }
  estado[col].splice(i, 1);
  guardar();
}

async function reemplazarProyecto(datos) {
  if (modo === 'bd') {
    const r = await api('importar', datos);
    await recargarDesdeBD();
    return r.importado;
  }
  estado = datos;
  guardar();
  return null;
}

async function leerRepositorio() {
  const r = await fetch(ARCHIVO_DATOS + '?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('No se encontró ' + ARCHIVO_DATOS + ' (HTTP ' + r.status + ')');
  const textoJSON = await r.text();
  return { datos: normalizar(JSON.parse(textoJSON)), firma: firmaTexto(textoJSON) };
}

async function cargarDesdeRepositorio() {
  const { datos, firma } = await leerRepositorio();
  await BD.escribir({ firma, sincronizado: new Date().toISOString() }, 'repo').catch(() => {});
  return datos;
}

/* Huella simple del archivo publicado, para saber si cambió desde la última vez que se cargó */
function firmaTexto(t) {
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
  return t.length + ':' + h;
}

/* Modo local: si el data/proyecto-02.json publicado cambió (p. ej. se editó y subió a GitHub),
   se carga esa versión en vez de la copia antigua guardada en el navegador. */
async function datosLocalesOActualizados(guardado) {
  let repo;
  try { repo = await leerRepositorio(); } catch (e) { console.warn(e); return guardado; }
  const ultimo = await BD.leerClave('repo').catch(() => null);
  if (ultimo && ultimo.firma === repo.firma) return guardado;          // el repositorio no ha cambiado
  const editadoDespues = !!guardado.actualizado && (!ultimo || guardado.actualizado > ultimo.sincronizado);
  if (editadoDespues && !confirm('El archivo data/proyecto-02.json publicado cambió, pero también hay cambios en este navegador que no están en el repositorio.\n\nAceptar: cargar la versión del repositorio.\nCancelar: seguir con los datos de este navegador.')) {
    await BD.escribir({ firma: repo.firma, sincronizado: new Date().toISOString() }, 'repo').catch(() => {});
    return guardado;
  }
  await BD.escribir(repo.datos).catch(() => {});
  await BD.escribir({ firma: repo.firma, sincronizado: new Date().toISOString() }, 'repo').catch(() => {});
  return repo.datos;
}

async function iniciar() {
  try {
    const d = await consultarBD();
    if (d) { estado = d; modo = 'bd'; }
  } catch (e) {
    if (EN_CLOUDFLARE) {
      console.warn('La API de web-02 respondió con error; se usan los datos del navegador', e);
    } else {
      // La API existe (web-02) pero la BD no respondió: no se usan datos del navegador para no mezclar fuentes
      modo = 'bd';
      estado = estadoVacio();
      avisoEstado(e.message, true);
    }
  }
  if (modo === 'local') {
    try {
      const guardado = await BD.leer();
      if (guardado) estado = await datosLocalesOActualizados(normalizar(guardado));
    } catch (e) { console.warn('IndexedDB no disponible', e); }
    if (!estado) {
      try { estado = await cargarDesdeRepositorio(); await BD.escribir(estado).catch(() => {}); }
      catch (e) { console.warn(e); estado = estadoVacio(); }
    }
    avisoEstado('Datos cargados (navegador)');
  } else if (servidor) {
    avisoConexion();
  }
  document.body.dataset.modo = modo;
  window.addEventListener('hashchange', render);
  $('#btn-pdf').addEventListener('click', () => generarPDF());
  $('#input-importar').addEventListener('change', importarArchivo);
  render();
}

/* ---------- indicadores calculados ---------- */
function contar(arr, campo, opciones) {
  const r = {};
  opciones.forEach(o => (r[o] = 0));
  arr.forEach(x => { const v = x[campo] || 'Sin definir'; r[v] = (r[v] || 0) + 1; });
  return r;
}

function indicadores() {
  const t = estado.tareas, hoy = hoyISO();
  const peso = { 'Completada': 1, 'En curso': 0.5 };
  const avance = t.length ? Math.round(t.reduce((s, x) => s + (peso[x.estado] || 0), 0) / t.length * 100) : 0;
  const reqs = estado.requerimientos;
  const rf = reqs.filter(r => /^RF-/i.test(r.id)).length;
  const rnf = reqs.filter(r => /^RNF-/i.test(r.id));
  const ctrlImpl = estado.controles.filter(c => c.estado === 'Implementado' || c.estado === 'Verificado').length;
  const pruebasPorEstado = contar(estado.pruebas, 'estado', OPCIONES.estadoPrueba);
  const obligatorias = ['P1', 'P2', 'P3', 'P4'];
  const idsPruebas = estado.pruebas.map(p => (p.id || '').toUpperCase());
  const cats = new Set(rnf.map(r => r.categoria));
  let diasEntrega = null;
  if (estado.meta.fechaEntrega) diasEntrega = Math.ceil((new Date(estado.meta.fechaEntrega) - new Date(hoy)) / 86400000);
  const hitosAvance = estado.hitos.map(h => {
    const ts = t.filter(x => x.hito === h.id);
    const a = ts.length ? Math.round(ts.reduce((s, x) => s + (peso[x.estado] || 0), 0) / ts.length * 100) : 0;
    return { id: h.id, nombre: h.nombre, tareas: ts.length, avance: a };
  });
  const sinEvidencia = estado.bitacora.filter(b => !lista(b.evidencia).length).length;
  const cumplimiento = [
    ['Mínimo 3 hitos', estado.hitos.length >= 3, estado.hitos.length],
    ['Mínimo 10 tareas con rol, responsable, fechas, dependencia y estado', t.length >= 10 && t.every(x => x.rol && x.responsable && x.inicio && x.termino && x.estado), t.length],
    ['Entre 3 y 5 características clave', estado.caracteristicas.length >= 3 && estado.caracteristicas.length <= 5, estado.caracteristicas.length],
    ['Mínimo 4 RF', rf >= 4, rf],
    ['Mínimo 4 RNF que cubran seguridad, disponibilidad y rendimiento', rnf.length >= 4 && ['Seguridad', 'Disponibilidad', 'Rendimiento'].every(c => cats.has(c)), rnf.length],
    ['Mínimo 2 proveedores cloud con costo y fuente', estado.proveedores.length >= 2 && estado.proveedores.every(p => p.costo !== '' && p.costo != null && p.fuenteCosto), estado.proveedores.length],
    ['Selección cloud justificada', !!(estado.seleccion.proveedor && lleno(estado.seleccion.justificacion)), estado.seleccion.proveedor || '—'],
    ['Mínimo 3 controles NIST con riesgo, aplicación, capa y requerimiento', estado.controles.length >= 3 && estado.controles.every(c => c.riesgo && c.aplicacion && c.capa && lista(c.requerimiento).length), estado.controles.length],
    ['Bitácora con evidencia en cada registro', estado.bitacora.length > 0 && sinEvidencia === 0, estado.bitacora.length + ' reg.'],
    ['Pruebas P1 a P4 registradas', obligatorias.every(p => idsPruebas.includes(p)), estado.pruebas.length],
    ['Todas las pruebas con resultado obtenido', estado.pruebas.length > 0 && estado.pruebas.every(p => p.obtenido && p.estado !== 'Pendiente'), pruebasPorEstado['Pendiente'] + ' pend.'],
    ['Análisis CIA de las 3 dimensiones', OPCIONES.dimensionCIA.every(d => estado.cia.some(c => c.dimension === d)), estado.cia.length],
    ['Mínimo 3 riesgos residuales con impacto', estado.riesgos.length >= 3 && estado.riesgos.every(r => r.impacto), estado.riesgos.length],
    ['Gobierno TI: identidad, acceso, monitoreo, continuidad y respaldo', OPCIONES.ambitoGobierno.every(a => estado.gobierno.some(g => g.ambito === a)), estado.gobierno.length],
    ['Mínimo 3 acciones de mejora con control NIST', estado.mejoras.length >= 3 && estado.mejoras.every(m => m.control), estado.mejoras.length],
  ];
  return {
    avance,
    totalTareas: t.length,
    tareasPorEstado: contar(t, 'estado', OPCIONES.estadoTarea),
    tareasPorRol: contar(t, 'rol', OPCIONES.rol),
    atrasadas: t.filter(x => x.termino && x.termino < hoy && x.estado !== 'Completada').length,
    hitosAvance,
    rf, rnf: rnf.length,
    controlesTotal: estado.controles.length, controlesImplementados: ctrlImpl,
    controlesPorCapa: contar(estado.controles, 'capa', OPCIONES.capa),
    pruebasPorEstado, pruebasTotal: estado.pruebas.length,
    hallazgos: estado.hallazgos.length,
    riesgosTotal: estado.riesgos.length,
    riesgosPorImpacto: contar(estado.riesgos, 'impacto', OPCIONES.impacto),
    evidencias: estado.evidencias.length, bitacora: estado.bitacora.length, sinEvidencia,
    diasEntrega,
    cumplimiento,
    cumplidos: cumplimiento.filter(c => c[1]).length,
  };
}

/* ---------- render general ---------- */
function moduloActual() {
  const id = location.hash.replace('#', '') || 'panel';
  return MODULOS.find(m => m.id === id) || MODULOS[0];
}

function render() {
  const m = moduloActual();
  const meta = estado.meta;
  $('#marca-titulo').textContent = meta.titulo || 'Sistema de Gestión TI3062';
  $('#marca-sub').textContent = [meta.estudiante, meta.numeroLista ? 'N° ' + meta.numeroLista : ''].filter(Boolean).join(' · ');
  $('#menu').innerHTML = MODULOS.map(x => `<a href="#${x.id}" class="${x.id === m.id ? 'activo' : ''}">${esc(x.titulo)}</a>`).join('');
  const c = $('#contenido');
  c.innerHTML = `<h1>${esc(m.titulo)}</h1>`;
  m.bloques.forEach(b => {
    const sec = document.createElement('section');
    sec.className = 'bloque';
    if (b.panel) renderPanel(sec);
    else if (b.textos) renderTextos(sec, b.textos);
    else if (b.tabla) renderTabla(sec, b.tabla);
    else if (b.gantt) renderGantt(sec);
    else if (b.comparativa) renderComparativa(sec);
    else if (b.documento) renderDocumento(sec);
    c.appendChild(sec);
  });
}

/* ---------- panel de resumen ---------- */
function barra(valor, total) {
  const p = total ? Math.round(valor / total * 100) : 0;
  return `<div class="barra-prog"><span style="width:${p}%"></span></div>`;
}

function renderPanel(sec) {
  const i = indicadores();
  const tarjeta = (titulo, valor, detalle = '') => `<div class="tarjeta"><div class="t-titulo">${esc(titulo)}</div><div class="t-valor">${valor}</div><div class="t-detalle">${detalle}</div></div>`;
  const filas = obj => Object.entries(obj).map(([k, v]) => `<div class="fila"><span>${esc(k)}</span><b>${v}</b></div>`).join('');
  sec.innerHTML = `
    <div class="tarjetas">
      ${tarjeta('Avance del proyecto', i.avance + '%', barra(i.avance, 100) + `<small>Completada = 100%, En curso = 50% (${i.totalTareas} tareas)</small>`)}
      ${tarjeta('Controles implementados', `${i.controlesImplementados}/${i.controlesTotal}`, barra(i.controlesImplementados, i.controlesTotal))}
      ${tarjeta('Pruebas aprobadas / fallidas', `${i.pruebasPorEstado['Aprobada']} / ${i.pruebasPorEstado['Fallida']}`, `${i.pruebasPorEstado['Pendiente']} pendientes de ${i.pruebasTotal}`)}
      ${tarjeta('Riesgos residuales', i.riesgosTotal, `Alto ${i.riesgosPorImpacto['Alto']} · Medio ${i.riesgosPorImpacto['Medio']} · Bajo ${i.riesgosPorImpacto['Bajo']}`)}
      ${tarjeta('Evidencias / bitácora', `${i.evidencias} / ${i.bitacora}`, !i.bitacora ? 'Aún no hay registros en la bitácora' : i.sinEvidencia ? `${i.sinEvidencia} registro(s) sin evidencia` : 'Todos los registros con evidencia')}
      ${tarjeta('Días para la entrega', i.diasEntrega ?? '—', estado.meta.fechaEntrega ? fechaCL(estado.meta.fechaEntrega) + (i.atrasadas ? ` · ${i.atrasadas} tarea(s) atrasada(s)` : '') : 'Define la fecha en Datos del proyecto')}
    </div>
    <div class="grid2">
      <div class="caja"><h3>Tareas por estado</h3>${filas(i.tareasPorEstado)}</div>
      <div class="caja"><h3>Tareas por rol</h3>${filas(i.tareasPorRol)}</div>
      <div class="caja"><h3>Avance por hito</h3>${i.hitosAvance.map(h => `<div class="fila"><span>${esc(h.id)} ${esc(h.nombre)}</span><b>${h.avance}%</b></div>${barra(h.avance, 100)}`).join('') || '<p class="vacio">Sin hitos</p>'}</div>
      <div class="caja"><h3>Requerimientos y controles</h3>${filas({ 'Requerimientos funcionales (RF)': i.rf, 'Requerimientos no funcionales (RNF)': i.rnf, 'Hallazgos registrados': i.hallazgos })}${filas(Object.fromEntries(Object.entries(i.controlesPorCapa).map(([k, v]) => ['Controles capa ' + k, v])))}</div>
    </div>
    <div class="caja"><h3>Cumplimiento de mínimos de la pauta (${i.cumplidos}/${i.cumplimiento.length})</h3>
      <ul class="checklist">${i.cumplimiento.map(([t, ok, v]) => `<li class="${ok ? 'ok' : 'no'}"><span>${ok ? '✔' : '✖'}</span> ${esc(t)} <em>(${esc(v)})</em></li>`).join('')}</ul>
    </div>`;
}

/* ---------- formularios de texto ---------- */
function opcionesDe(campo) {
  if (campo.opciones) return OPCIONES[campo.opciones];
  if (campo.ref) return REFS[campo.ref]();
  return [];
}

function controlHTML(campo, valor, nombre) {
  const n = `name="${nombre}" id="f-${nombre}"`;
  switch (campo.tipo) {
    case 'textarea': return `<textarea ${n} rows="3">${esc(valor)}</textarea>`;
    case 'date': return `<input type="date" ${n} value="${esc(valor)}">`;
    case 'number': return `<input type="number" step="0.01" min="0" ${n} value="${esc(valor)}">`;
    case 'url': return `<input type="url" ${n} value="${esc(valor)}" placeholder="https://">`;
    case 'select': case 'ref': {
      const ops = opcionesDe(campo);
      const extra = valor && !ops.includes(valor) ? [valor] : [];
      return `<select ${n}><option value="">— Seleccionar —</option>${[...ops, ...extra].map(o => `<option ${o === valor ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    }
    case 'multiref': {
      const ops = opcionesDe(campo), sel = lista(valor);
      const todas = [...ops, ...sel.filter(v => !ops.includes(v))];
      if (!todas.length) return `<p class="vacio">Aún no hay elementos para vincular.</p><input type="hidden" ${n} value="">`;
      return `<div class="multi" data-multi="${nombre}">${todas.map(o => `<label><input type="checkbox" value="${esc(o)}" ${sel.includes(o) ? 'checked' : ''}> ${esc(o)}</label>`).join('')}</div>`;
    }
    case 'imagen': return `
      <div class="campo-imagen">
        <input type="text" ${n} value="${esc(valor && !String(valor).startsWith('data:') ? valor : '')}" placeholder="evidencias/ev-01.png">
        <input type="file" accept="image/*" data-imagen="${nombre}">
        <input type="hidden" data-imagen-datos="${nombre}" value="${esc(String(valor || '').startsWith('data:') ? valor : '')}">
        <div class="vista-previa" data-vista="${nombre}">${valor ? `<img src="${esc(valor)}" alt="vista previa">` : ''}</div>
      </div>`;
    default: return `<input type="text" ${n} value="${esc(valor)}">`;
  }
}

function leerCampo(raiz, campo, nombre) {
  if (campo.tipo === 'multiref') {
    const c = raiz.querySelector(`[data-multi="${nombre}"]`);
    return c ? [...c.querySelectorAll('input:checked')].map(x => x.value) : [];
  }
  if (campo.tipo === 'imagen') {
    const datos = raiz.querySelector(`[data-imagen-datos="${nombre}"]`).value;
    const ruta = raiz.querySelector(`[name="${nombre}"]`).value.trim();
    return datos || ruta;
  }
  const el = raiz.querySelector(`[name="${nombre}"]`);
  if (!el) return '';
  if (campo.tipo === 'number') return el.value === '' ? '' : Number(el.value);
  return el.value.trim();
}

function renderTextos(sec, clave) {
  const def = TEXTOS[clave];
  const obj = estado[clave];
  sec.innerHTML = `<h2>${esc(def.titulo)}</h2><div class="campos">${def.campos.map(c => `
    <label class="campo ${c.tipo === 'textarea' ? 'ancho' : ''}"><span>${esc(c.label)}</span>${controlHTML(c, obj[c.k] ?? '', clave + '__' + c.k)}</label>`).join('')}</div>`;
  const actualizar = () => {
    def.campos.forEach(c => (obj[c.k] = leerCampo(sec, c, clave + '__' + c.k)));
    guardar(clave);
    if (clave === 'meta') { $('#marca-titulo').textContent = obj.titulo || 'Sistema de Gestión TI3062'; }
  };
  sec.addEventListener('change', actualizar);
  sec.addEventListener('input', e => { if (e.target.matches('textarea, input[type=text], input[type=url]')) actualizar(); });
}

/* ---------- tablas (colecciones) ---------- */
function celda(col, campo, valor) {
  if (campo && campo.tipo === 'imagen') return valor ? `<img class="miniatura" src="${esc(valor)}" alt="">` : '<span class="vacio">sin captura</span>';
  if (campo && campo.tipo === 'date') return esc(fechaCL(valor));
  if (campo && campo.tipo === 'url' && valor) return `<a href="${esc(valor)}" target="_blank" rel="noopener">enlace</a>`;
  if (col === 'estado' || col === 'clasificacion' || col === 'impacto') return valor ? `<span class="chip chip-${esc(String(valor).toLowerCase().replace(/\s+/g, '-'))}">${esc(valor)}</span>` : '';
  const t = texto(valor);
  return esc(t.length > 120 ? t.slice(0, 117) + '…' : t);
}

function renderTabla(sec, col) {
  const def = COLECCIONES[col];
  const filas = estado[col];
  const campos = Object.fromEntries(def.campos.map(c => [c.k, c]));
  let aviso = '';
  if (def.minimo && filas.length < def.minimo) aviso = `<span class="aviso">Mínimo ${def.minimo} (tienes ${filas.length})</span>`;
  if (def.maximo && filas.length > def.maximo) aviso = `<span class="aviso">Máximo ${def.maximo} (tienes ${filas.length})</span>`;
  sec.innerHTML = `
    <div class="cabecera-bloque"><h2>${esc(def.titulo)} <small>(${filas.length})</small></h2>${aviso}
      <button class="btn" data-accion="nuevo">+ Agregar ${esc(def.singular)}</button></div>
    <div class="tabla-scroll"><table>
      <thead><tr>${def.columnas.map(k => `<th>${esc(campos[k].label)}</th>`).join('')}<th></th></tr></thead>
      <tbody>${filas.length ? filas.map((f, i) => `<tr>${def.columnas.map(k => `<td>${celda(k, campos[k], k === 'hito' && f.hitoNombre ? f.hito + ' · ' + f.hitoNombre : f[k])}</td>`).join('')}
        <td class="acciones"><button class="btn-icono" data-accion="editar" data-i="${i}" title="Editar">✎</button>
        <button class="btn-icono" data-accion="borrar" data-i="${i}" title="Eliminar">🗑</button></td></tr>`).join('')
        : `<tr><td colspan="${def.columnas.length + 1}" class="vacio">Sin registros. Usa “Agregar”.</td></tr>`}</tbody>
    </table></div>`;
  sec.addEventListener('click', e => {
    const b = e.target.closest('[data-accion]');
    if (!b) return;
    const i = Number(b.dataset.i);
    if (b.dataset.accion === 'nuevo') abrirDialogo(col, null);
    if (b.dataset.accion === 'editar') abrirDialogo(col, i);
    if (b.dataset.accion === 'borrar' && confirm(`¿Eliminar ${def.singular} ${filas[i].id || ''}?`)) {
      eliminarRegistro(col, i).then(render).catch(err => alert('No se pudo eliminar: ' + err.message));
    }
  });
}

function siguienteId(col) {
  const def = COLECCIONES[col];
  if (col === 'requerimientos' || !def.prefijo) return def.prefijo;
  const nums = ids(col).map(x => parseInt(String(x).replace(/\D+/g, ''), 10)).filter(n => !isNaN(n));
  const n = (nums.length ? Math.max(...nums) : 0) + 1;
  return def.prefijo + (def.prefijo === 'P' ? n : String(n).padStart(2, '0'));
}

function abrirDialogo(col, indice) {
  const def = COLECCIONES[col];
  const registro = indice === null ? { id: siguienteId(col) } : estado[col][indice];
  if (indice === null && col === 'bitacora') { registro.fecha = hoyISO(); registro.responsable = estado.meta.estudiante || ''; }
  if (indice === null && col === 'tareas') { registro.responsable = estado.meta.estudiante || ''; registro.estado = 'Pendiente'; }
  const dlg = $('#dialogo');
  $('#dialogo-titulo').textContent = (indice === null ? 'Agregar ' : 'Editar ') + def.singular;
  const cont = $('#dialogo-campos');
  cont.innerHTML = def.campos.map(c => `<label class="campo ${['textarea', 'multiref', 'imagen'].includes(c.tipo) ? 'ancho' : ''}"><span>${esc(c.label)}</span>${controlHTML(c, registro[c.k] ?? '', 'd__' + c.k)}</label>`).join('');
  cont.querySelectorAll('[data-imagen]').forEach(inp => inp.addEventListener('change', async () => {
    const f = inp.files[0]; if (!f) return;
    const datos = await comprimirImagen(f);
    const nombre = inp.dataset.imagen;
    cont.querySelector(`[data-imagen-datos="${nombre}"]`).value = datos;
    cont.querySelector(`[name="${nombre}"]`).value = '';
    cont.querySelector(`[data-vista="${nombre}"]`).innerHTML = `<img src="${datos}" alt="vista previa">`;
  }));
  cont.querySelectorAll('.campo-imagen input[type=text]').forEach(inp => inp.addEventListener('input', () => {
    const nombre = inp.name;
    cont.querySelector(`[data-imagen-datos="${nombre}"]`).value = '';
    cont.querySelector(`[data-vista="${nombre}"]`).innerHTML = inp.value ? `<img src="${esc(inp.value)}" alt="vista previa">` : '';
  }));
  $('#form-dialogo').onsubmit = async e => {
    e.preventDefault();
    const nuevo = { ...registro };
    def.campos.forEach(c => (nuevo[c.k] = leerCampo(cont, c, 'd__' + c.k)));
    if (!nuevo.id) { alert('El ID es obligatorio.'); return; }
    const repetido = estado[col].findIndex(r => r.id === nuevo.id);
    if (repetido !== -1 && repetido !== indice) { alert('Ya existe un registro con ID ' + nuevo.id); return; }
    const btn = $('#btn-guardar');
    btn.disabled = true;
    try {
      await guardarRegistro(col, nuevo, indice);
      dlg.close(); render();
    } catch (err) {
      alert('No se pudo guardar: ' + err.message);
    } finally { btn.disabled = false; }
  };
  $('#btn-cancelar').onclick = () => dlg.close();
  dlg.showModal();
}

function comprimirImagen(archivo, maxAncho = 1400, calidad = 0.8) {
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onerror = () => mal(lector.error);
    lector.onload = () => {
      const img = new Image();
      img.onload = () => {
        const escala = Math.min(1, maxAncho / img.width);
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * escala); cv.height = Math.round(img.height * escala);
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        ok(cv.toDataURL('image/jpeg', calidad));
      };
      img.onerror = () => mal(new Error('Imagen no válida'));
      img.src = lector.result;
    };
    lector.readAsDataURL(archivo);
  });
}

/* ---------- cronograma (Gantt) ---------- */
function rangoTareas() {
  const t = estado.tareas.filter(x => x.inicio && x.termino);
  if (!t.length) return null;
  const ini = t.map(x => x.inicio).sort()[0], fin = t.map(x => x.termino).sort().slice(-1)[0];
  const dias = Math.round((new Date(fin) - new Date(ini)) / 86400000) + 1;
  return { t, ini, fin, dias };
}

function renderGantt(sec) {
  const r = rangoTareas();
  if (!r) { sec.innerHTML = '<h2>Cronograma</h2><p class="vacio">Agrega tareas con fecha de inicio y término.</p>'; return; }
  const pos = d => (new Date(d) - new Date(r.ini)) / 86400000;
  const cab = Array.from({ length: r.dias }, (_, k) => { const d = new Date(r.ini); d.setUTCDate(d.getUTCDate() + k); return `<span>${d.getUTCDate()}</span>`; }).join('');
  sec.innerHTML = `<h2>Cronograma</h2><div class="gantt">
    <div class="g-fila g-cab"><div class="g-nombre">Tarea</div><div class="g-dias" style="--n:${r.dias}">${cab}</div></div>
    ${r.t.map(x => `<div class="g-fila"><div class="g-nombre" title="${esc(x.nombre)}">${esc(x.id)} ${esc(x.nombre)}</div>
      <div class="g-dias" style="--n:${r.dias}"><div class="g-barra est-${esc((x.estado || '').toLowerCase().replace(/\s+/g, '-'))}" style="left:${pos(x.inicio) / r.dias * 100}%;width:${(pos(x.termino) - pos(x.inicio) + 1) / r.dias * 100}%" title="${esc(x.rol)} · ${esc(x.estado)}"></div></div></div>`).join('')}
  </div>`;
}

/* ---------- tabla comparativa cloud ---------- */
const CRITERIOS_CLOUD = [
  ['servicio', 'Servicio equivalente'], ['compatibilidad', 'Compatibilidad'], ['seguridad', 'Seguridad'], ['disponibilidad', 'Disponibilidad'],
  ['costo', 'Costo mensual (USD)'], ['fuenteCosto', 'Fuente del costo'], ['beneficios', 'Beneficios'], ['limitaciones', 'Limitaciones'], ['riesgos', 'Riesgos'],
];
function renderComparativa(sec) {
  const p = estado.proveedores;
  if (!p.length) { sec.innerHTML = '<h2>Tabla comparativa</h2><p class="vacio">Agrega al menos 2 proveedores.</p>'; return; }
  sec.innerHTML = `<h2>Tabla comparativa</h2><div class="tabla-scroll"><table class="comparativa">
    <thead><tr><th>Criterio</th>${p.map(x => `<th>${esc(x.proveedor)}</th>`).join('')}</tr></thead>
    <tbody>${CRITERIOS_CLOUD.map(([k, l]) => `<tr><th>${l}</th>${p.map(x => `<td>${k === 'fuenteCosto' && x[k] ? `<a href="${esc(x[k])}" target="_blank" rel="noopener">${esc(x[k])}</a>` : esc(k === 'costo' && x[k] !== '' && x[k] != null ? 'USD ' + Number(x[k]).toFixed(2) : x[k])}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

/* ---------- documento y datos ---------- */
function renderDocumento(sec) {
  const i = indicadores();
  sec.innerHTML = `
    <div class="caja">
      <h2>Documento técnico PDF</h2>
      <p>El PDF se construye en este momento a partir de los datos registrados (secciones 0 a 7). Si cambias cualquier dato y lo vuelves a generar, el cambio aparece en el documento.</p>
      <p>Mínimos cumplidos: <b>${i.cumplidos}/${i.cumplimiento.length}</b> · Avance: <b>${i.avance}%</b></p>
      <button class="btn primario" id="btn-pdf-2">Generar PDF</button>
    </div>
    ${modo === 'bd' ? `<div class="caja">
      <h2>Origen de datos: base de datos MariaDB</h2>
      ${servidor ? `<div class="fila"><span>Servidor</span><b>${esc(servidor.host)}</b></div>
      <div class="fila"><span>Base de datos</span><b>${esc(servidor.base)}</b></div>
      <div class="fila"><span>Versión del motor</span><b>${esc(servidor.version || '—')}</b></div>
      <div class="fila"><span>Cifrado de la conexión</span><b>${servidor.tls ? esc((servidor.tlsVersion || '') + ' · ' + servidor.tls) : '<span class="aviso">sin TLS</span>'}</b></div>
      <div class="fila"><span>Última consulta</span><b>${esc(new Date(servidor.consultado).toLocaleString('es-CL'))}</b></div>` : '<p class="aviso">Sin conexión con la base de datos.</p>'}
      <div class="botones"><button class="btn" id="btn-recargar">Volver a consultar la base de datos</button></div>
    </div>` : ''}
    <div class="caja">
      <h2>Datos del proyecto (JSON)</h2>
      <p>${modo === 'bd'
        ? 'Los datos se guardan en la base de datos <b>' + esc(servidor ? servidor.base : 'ti3062_02') + '</b>. “Importar” y “Restaurar” reemplazan el contenido de la base de datos.'
        : 'Los datos se guardan automáticamente en este navegador.'} Para el repositorio, exporta el archivo y súbelo como <code>${ARCHIVO_DATOS}</code>.</p>
      <div class="botones">
        <button class="btn" id="btn-exportar">Exportar JSON</button>
        <button class="btn" id="btn-importar">Importar JSON…</button>
        <button class="btn" id="btn-repo">Restaurar desde el repositorio</button>
        <button class="btn peligro" id="btn-vaciar">Vaciar proyecto</button>
      </div>
      <p class="nota">Última modificación: ${estado.actualizado ? new Date(estado.actualizado).toLocaleString('es-CL') : '—'}</p>
    </div>`;
  sec.querySelector('#btn-pdf-2').onclick = () => generarPDF();
  sec.querySelector('#btn-exportar').onclick = exportarJSON;
  sec.querySelector('#btn-importar').onclick = () => $('#input-importar').click();
  const destino = modo === 'bd' ? 'la base de datos' : 'este navegador';
  const recargar = sec.querySelector('#btn-recargar');
  if (recargar) recargar.onclick = async () => {
    try { await recargarDesdeBD(); render(); } catch (e) { avisoEstado(e.message, true); alert(e.message); }
  };
  sec.querySelector('#btn-repo').onclick = async () => {
    if (!confirm('Se reemplazarán los datos de ' + destino + ' por los del archivo ' + ARCHIVO_DATOS + ' publicado. ¿Continuar?')) return;
    try { await reemplazarProyecto(await cargarDesdeRepositorio()); render(); alert('Proyecto restaurado desde el repositorio en ' + destino + '.'); }
    catch (e) { alert(e.message); }
  };
  sec.querySelector('#btn-vaciar').onclick = async () => {
    if (!confirm('¿Borrar todos los datos de ' + destino + '? (Exporta antes un respaldo)')) return;
    try { await reemplazarProyecto(estadoVacio()); render(); } catch (e) { alert(e.message); }
  };
}

function exportarJSON() {
  const nn = (estado.meta.numeroLista || '02').padStart(2, '0');
  const blob = new Blob([JSON.stringify(estado, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `proyecto-${nn}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importarArchivo(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const datos = normalizar(JSON.parse(await f.text()));
    if (!confirm(`Importar "${f.name}" reemplazará el proyecto actual${modo === 'bd' ? ' en la base de datos' : ''}. ¿Continuar?`)) return;
    await reemplazarProyecto(datos); render();
    alert('Proyecto importado: ' + Object.keys(COLECCIONES).map(k => `${estado[k].length} ${k}`).join(', '));
  } catch (err) { alert('No se pudo importar: ' + err.message); }
}

document.addEventListener('DOMContentLoaded', iniciar);
