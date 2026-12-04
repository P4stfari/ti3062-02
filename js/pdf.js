/* Generación del documento técnico en PDF a partir de los datos del sistema.
   Ningún contenido está escrito aquí: solo la estructura (secciones 0 a 7) y el formato. */

const COLOR = { primario: [31, 78, 121], gris: [110, 110, 110], claro: [235, 241, 247], texto: [30, 30, 30] };

async function cargarImagen(src) {
  if (!src) return null;
  try {
    let datos = src;
    if (!src.startsWith('data:')) {
      const r = await fetch(src);
      if (!r.ok) return null;
      const blob = await r.blob();
      datos = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
    }
    const dim = await new Promise((ok, mal) => { const im = new Image(); im.onload = () => ok({ w: im.width, h: im.height }); im.onerror = mal; im.src = datos; });
    const formato = /^data:image\/png/i.test(datos) ? 'PNG' : 'JPEG';
    return { datos, formato, ...dim };
  } catch (e) { console.warn('No se pudo cargar la imagen', src, e); return null; }
}

async function generarPDF() {
  const boton = document.getElementById('btn-pdf');
  boton.disabled = true; boton.textContent = 'Generando…';
  try { await construirPDF(); }
  catch (e) { console.error(e); alert('Error al generar el PDF: ' + e.message); }
  finally { boton.disabled = false; boton.textContent = 'Generar PDF'; }
}

/* Las fuentes estándar de jsPDF solo tienen caracteres WinAnsi: se reemplazan flechas y símbolos
   que no existen allí (→, ─, ≥…) para que el PDF no muestre caracteres extraños. */
const SIMBOLOS_PDF = { '→': '->', '←': '<-', '↔': '<->', '─': '-', '≥': '>=', '≤': '<=', '✔': 'Sí', '✖': 'No', '●': '*', '\u00a0': ' ' };
function textoPDF(v) {
  if (typeof v === 'string') return v.replace(/[→←↔─≥≤✔✖●\u00a0]/g, c => SIMBOLOS_PDF[c]);
  if (Array.isArray(v)) return v.map(textoPDF);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'imagen' ? x : textoPDF(x)]));
  return v;
}
function datosPDF() { return textoPDF(estado); }

async function construirPDF() {
  const estado = datosPDF();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const M = 18, W = 210, H = 297, ANCHO = W - 2 * M, BASE = H - 18;
  const meta = estado.meta, ind = indicadores();
  const generado = new Date();
  const indice = [];
  let y = M;

  /* ---- ayudas de maquetación ---- */
  const asegurar = alto => { if (y + alto > BASE) { doc.addPage(); y = M + 4; } };
  const fuente = (tam, estilo = 'normal', color = COLOR.texto) => { doc.setFont('helvetica', estilo); doc.setFontSize(tam); doc.setTextColor(...color); };

  function seccion(numero, titulo) {
    doc.addPage(); y = M + 4;
    indice.push({ numero, titulo, pagina: doc.getNumberOfPages() });
    doc.setFillColor(...COLOR.primario); doc.rect(M, y - 6, ANCHO, 11, 'F');
    fuente(14, 'bold', [255, 255, 255]); doc.text(`${numero}. ${titulo}`, M + 3, y + 1.5);
    y += 12;
  }
  function subtitulo(t) {
    asegurar(14); fuente(11.5, 'bold', COLOR.primario); doc.text(t, M, y); y += 2;
    doc.setDrawColor(...COLOR.primario); doc.setLineWidth(0.3); doc.line(M, y, M + ANCHO, y); y += 5;
  }
  function parrafo(t, etiqueta) {
    if (etiqueta) { asegurar(10); fuente(9.5, 'bold'); doc.text(etiqueta, M, y); y += 4.6; }
    const vacio = !t || !String(t).trim();
    fuente(9.5, vacio ? 'italic' : 'normal', vacio ? COLOR.gris : COLOR.texto);
    const lineas = doc.splitTextToSize(vacio ? 'Sin información registrada.' : String(t), ANCHO);
    lineas.forEach(l => { asegurar(5); doc.text(l, M, y); y += 4.4; });
    y += 2.5;
  }
  function tabla(cabecera, filas, opciones = {}) {
    if (!filas.length) { parrafo(''); return; }
    doc.autoTable({
      startY: y, head: [cabecera], body: filas, margin: { left: M, right: M, top: M + 4, bottom: 20 },
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.6, overflow: 'linebreak', valign: 'top', textColor: COLOR.texto },
      headStyles: { fillColor: COLOR.primario, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [247, 249, 252] },
      ...opciones,
    });
    y = doc.lastAutoTable.finalY + 6;
  }
  const ref = v => texto(v) || '—';
  const fecha = fechaCL;
  const nn = meta.numeroLista || '';

  /* ================= 0. PORTADA ================= */
  doc.setFillColor(...COLOR.primario); doc.rect(0, 0, W, 70, 'F');
  fuente(11, 'normal', [220, 230, 240]); doc.text([meta.asignatura, meta.sede].filter(Boolean).join(' · ') || ' ', M, 24);
  fuente(22, 'bold', [255, 255, 255]);
  doc.text(doc.splitTextToSize(meta.titulo || 'Documento técnico del proyecto', ANCHO), M, 38);
  fuente(11, 'normal', [220, 230, 240]); doc.text('Documento técnico generado por el sistema de gestión', M, 62);
  y = 92;
  const datosPortada = [
    ['Estudiante', meta.estudiante], ['Número de lista', nn], ['Docente', meta.docente],
    ['Fecha de generación', generado.toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' })],
    ['Fecha de entrega', fecha(meta.fechaEntrega)], ['URL del sistema', meta.urlSistema], ['URL del repositorio', meta.urlRepositorio],
  ];
  datosPortada.forEach(([k, v]) => {
    fuente(10, 'bold', COLOR.gris); doc.text(k.toUpperCase(), M, y);
    fuente(12.5, 'normal'); const l = doc.splitTextToSize(v || '—', ANCHO); doc.text(l, M, y + 6);
    if (/^https?:/.test(v || '')) doc.link(M, y + 2, ANCHO, 6, { url: v });
    y += 8 + l.length * 5.5;
  });
  y += 6;
  doc.setFillColor(...COLOR.claro); doc.roundedRect(M, y, ANCHO, 24, 2, 2, 'F');
  const resumen = [['Avance', ind.avance + '%'], ['Tareas', ind.totalTareas], ['Controles impl.', `${ind.controlesImplementados}/${ind.controlesTotal}`],
    ['Pruebas OK/Falla', `${ind.pruebasPorEstado['Aprobada']}/${ind.pruebasPorEstado['Fallida']}`], ['Riesgos resid.', ind.riesgosTotal]];
  resumen.forEach(([k, v], i) => {
    const x = M + 4 + i * (ANCHO - 8) / resumen.length;
    fuente(15, 'bold', COLOR.primario); doc.text(String(v), x, y + 11);
    fuente(8, 'normal', COLOR.gris); doc.text(k, x, y + 18);
  });
  doc.addPage(); const paginaIndice = doc.getNumberOfPages();

  /* ================= 1. PLANIFICACIÓN Y GESTIÓN ================= */
  seccion(1, 'Planificación y gestión');
  subtitulo('1.1 Avance del proyecto');
  tabla(['Indicador', 'Valor'], [
    ['Avance general (Completada = 100%, En curso = 50%)', ind.avance + '%'],
    ...Object.entries(ind.tareasPorEstado).map(([k, v]) => ['Tareas en estado ' + k, v]),
    ['Tareas atrasadas', ind.atrasadas],
    ['Días para la entrega', ind.diasEntrega ?? '—'],
  ], { columnStyles: { 1: { halign: 'center', cellWidth: 35 } } });
  subtitulo('1.2 Hitos');
  tabla(['ID', 'Hito', 'Fecha objetivo', 'Descripción', 'Tareas', 'Avance'],
    estado.hitos.map(h => { const a = ind.hitosAvance.find(x => x.id === h.id) || {}; return [h.id, h.nombre, fecha(h.fecha), h.descripcion, a.tareas ?? 0, (a.avance ?? 0) + '%']; }),
    { columnStyles: { 0: { cellWidth: 18 }, 2: { cellWidth: 22 }, 4: { halign: 'center', cellWidth: 14 }, 5: { halign: 'center', cellWidth: 15 } } });
  subtitulo('1.3 Tareas por rol');
  OPCIONES.rol.forEach(rol => {
    const ts = estado.tareas.filter(t => t.rol === rol);
    asegurar(16); fuente(10, 'bold'); doc.text(`Rol ${rol} (${ts.length} tareas)`, M, y); y += 3;
    tabla(['ID', 'Tarea', 'Hito', 'Responsable', 'Inicio', 'Término', 'Depende de', 'Estado'],
      ts.map(t => [t.id, t.nombre, t.hito, t.responsable, fecha(t.inicio), fecha(t.termino), t.dependencia || '—', t.estado]),
      { columnStyles: { 0: { cellWidth: 12 }, 4: { cellWidth: 19 }, 5: { cellWidth: 19 }, 6: { cellWidth: 16 } } });
  });
  const sinRol = estado.tareas.filter(t => !OPCIONES.rol.includes(t.rol));
  if (sinRol.length) { parrafo(sinRol.map(t => t.id).join(', '), 'Tareas sin rol asignado'); }

  subtitulo('1.4 Cronograma');
  const r = rangoTareas();
  if (!r) parrafo('');
  else {
    const colNombre = 62, anchoG = ANCHO - colNombre, dia = anchoG / r.dias, alto = 5.2;
    const pos = d => (new Date(d) - new Date(r.ini)) / 86400000;
    const dibujarCabecera = () => {
      fuente(6.5, 'normal', COLOR.gris);
      for (let k = 0; k < r.dias; k++) {
        const d = new Date(r.ini); d.setUTCDate(d.getUTCDate() + k);
        doc.text(String(d.getUTCDate()), M + colNombre + k * dia + dia / 2, y, { align: 'center' });
      }
      y += 2;
    };
    asegurar(20); dibujarCabecera();
    const colores = { 'Completada': [46, 139, 87], 'En curso': [52, 120, 198], 'Bloqueada': [192, 57, 43], 'Pendiente': [160, 160, 160] };
    r.t.forEach((t, i) => {
      if (y + alto > BASE) { doc.addPage(); y = M + 4; dibujarCabecera(); }
      if (i % 2 === 0) { doc.setFillColor(247, 249, 252); doc.rect(M, y, ANCHO, alto, 'F'); }
      fuente(7, 'normal'); doc.text(doc.splitTextToSize(`${t.id} ${t.nombre}`, colNombre - 2)[0], M + 1, y + 3.6);
      doc.setFillColor(...(colores[t.estado] || colores['Pendiente']));
      doc.roundedRect(M + colNombre + pos(t.inicio) * dia + 0.3, y + 1, Math.max((pos(t.termino) - pos(t.inicio) + 1) * dia - 0.6, 1), alto - 2, 1, 1, 'F');
      y += alto;
    });
    y += 3; fuente(7, 'normal', COLOR.gris);
    doc.text(`Periodo: ${fecha(r.ini)} a ${fecha(r.fin)} · Colores: verde completada, azul en curso, gris pendiente, rojo bloqueada`, M, y); y += 7;
  }

  /* ================= 2. PROBLEMÁTICA ================= */
  seccion(2, 'Problemática, características y requerimientos');
  const p = estado.problematica;
  subtitulo('2.1 Contexto del problema');
  parrafo(p.contexto, 'Contexto'); parrafo(p.actores, 'Actores involucrados'); parrafo(p.procesos, 'Procesos afectados'); parrafo(p.necesidades, 'Necesidades críticas');
  subtitulo('2.2 Características clave');
  tabla(['ID', 'Característica', 'Tipo', 'Descripción'], estado.caracteristicas.map(c => [c.id, c.nombre, c.tipo, c.descripcion]), { columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 40 }, 2: { cellWidth: 30 } } });
  subtitulo('2.3 Requerimientos funcionales');
  const filasReq = f => estado.requerimientos.filter(f).map(q => [q.id, q.categoria, q.descripcion, q.prioridad]);
  tabla(['ID', 'Categoría', 'Descripción', 'Prioridad'], filasReq(q => /^RF-/i.test(q.id)), { columnStyles: { 0: { cellWidth: 16 }, 1: { cellWidth: 26 }, 3: { cellWidth: 18 } } });
  subtitulo('2.4 Requerimientos no funcionales');
  tabla(['ID', 'Categoría', 'Descripción', 'Prioridad'], filasReq(q => /^RNF-/i.test(q.id)), { columnStyles: { 0: { cellWidth: 16 }, 1: { cellWidth: 26 }, 3: { cellWidth: 18 } } });
  subtitulo('2.5 Dependencias y limitaciones');
  parrafo(estado.dependencias.dependencias, 'Dependencias o componentes críticos');
  parrafo(estado.dependencias.limitaciones, 'Limitaciones técnicas o normativas');

  /* ================= 3. ALTERNATIVAS CLOUD ================= */
  seccion(3, 'Alternativas cloud y selección');
  subtitulo('3.1 Análisis de alternativas');
  estado.proveedores.forEach(pv => {
    asegurar(14); fuente(10.5, 'bold'); doc.text(`${pv.id} · ${pv.proveedor || ''}`, M, y); y += 5;
    parrafo(pv.servicio, 'Servicios relevantes'); parrafo(pv.compatibilidad, 'Compatibilidad con la solución');
    parrafo(pv.seguridad, 'Nivel de seguridad'); parrafo(pv.disponibilidad, 'Opciones de disponibilidad');
    parrafo([pv.costo !== '' && pv.costo != null ? `USD ${Number(pv.costo).toFixed(2)} mensuales` : '', pv.detalleCosto, pv.fuenteCosto ? 'Fuente: ' + pv.fuenteCosto : ''].filter(Boolean).join('\n'), 'Costo estimado');
  });
  if (!estado.proveedores.length) parrafo('');
  subtitulo('3.2 Tabla comparativa');
  if (estado.proveedores.length) {
    tabla(['Criterio', ...estado.proveedores.map(x => x.proveedor)],
      CRITERIOS_CLOUD.map(([k, l]) => [l, ...estado.proveedores.map(x => k === 'costo' ? (x[k] !== '' && x[k] != null ? 'USD ' + Number(x[k]).toFixed(2) : '—') : (x[k] || '—'))]),
      { columnStyles: { 0: { fontStyle: 'bold', cellWidth: 30, fillColor: COLOR.claro } } });
  } else parrafo('');
  subtitulo('3.3 Selección y justificación');
  parrafo(estado.seleccion.proveedor, 'Proveedor seleccionado');
  parrafo(ref(estado.seleccion.requerimientos), 'Requerimientos que respaldan la selección');
  parrafo(estado.seleccion.justificacion, 'Justificación');

  /* ================= 4. CONTROLES NIST ================= */
  seccion(4, 'Controles NIST SP 800-53 Rev. 5');
  subtitulo('4.1 Componentes que requieren control de acceso');
  tabla(['ID', 'Componente', 'Tipo', 'Control de acceso', 'Controles'], estado.componentes.map(c => [c.id, c.componente, c.tipo, c.acceso, ref(c.controles)]), { columnStyles: { 0: { cellWidth: 16 }, 4: { cellWidth: 28 } } });
  subtitulo('4.2 Controles seleccionados');
  tabla(['Código', 'Control', 'Riesgo mitigado', 'Punto de aplicación', 'Capa', 'Req.', 'Estado'],
    estado.controles.map(c => [c.id, c.nombre, c.riesgo, c.aplicacion, c.capa, ref(c.requerimiento), c.estado]),
    { columnStyles: { 0: { cellWidth: 16, fontStyle: 'bold' }, 4: { cellWidth: 19 }, 5: { cellWidth: 18 }, 6: { cellWidth: 20 } } });
  subtitulo('4.3 Justificación de cada control');
  estado.controles.forEach(c => parrafo(c.justificacion, `${c.id} ${c.nombre || ''}`));
  if (!estado.controles.length) parrafo('');
  subtitulo('4.4 Integración por capas');
  const integ = estado.integracion;
  [['Identidad', 'identidad'], ['Red', 'red'], ['Aplicación', 'aplicacion'], ['Proveedor', 'proveedor']].forEach(([capa, k]) => {
    const cs = estado.controles.filter(c => c.capa === capa).map(c => c.id);
    parrafo([cs.length ? 'Controles: ' + cs.join(', ') : '', integ[k]].filter(Boolean).join('\n'), 'Capa de ' + capa.toLowerCase());
  });

  /* ================= 5. IMPLEMENTACIÓN ================= */
  seccion(5, 'Implementación');
  const im = estado.implementacion;
  subtitulo('5.1 Topología');
  parrafo(im.topologia);
  tabla(['ID', 'Recurso', 'Tipo', 'Valor / configuración', 'Propósito'], estado.red.map(x => [x.id, x.recurso, x.tipo, x.valor, x.proposito]), { columnStyles: { 0: { cellWidth: 16 } } });
  subtitulo('5.2 Security Groups');
  tabla(['ID', 'Security Group', 'Dir.', 'Prot.', 'Puerto', 'Origen / destino', 'Justificación', 'Control'],
    estado.securityGroups.map(s => [s.id, s.sg, s.direccion, s.protocolo, s.puerto, s.origen, s.justificacion, s.control]),
    { columnStyles: { 0: { cellWidth: 13 }, 2: { cellWidth: 14 }, 3: { cellWidth: 12 }, 4: { cellWidth: 15 } } });
  subtitulo('5.3 Endurecimiento de sistemas operativos');
  parrafo(im.endurecimiento);
  const hard = estado.bitacora.filter(b => b.categoria === 'Endurecimiento');
  tabla(['Fecha', 'Configuración', 'Comando o archivo', 'Justificación', 'Control', 'Evidencia'],
    hard.map(b => [fecha(b.fecha), b.configuracion, b.comando, b.justificacion, b.control, ref(b.evidencia)]), { columnStyles: { 0: { cellWidth: 18 }, 4: { cellWidth: 16 }, 5: { cellWidth: 16 } } });
  subtitulo('5.4 Disponibilidad y respaldo');
  parrafo(im.zona, 'Zona de disponibilidad'); parrafo(im.respaldo, 'Respaldo automatizado'); parrafo(im.restauracion, 'Restauración probada'); parrafo(im.snapshots, 'Snapshots');
  subtitulo('5.5 Bitácora de implementación');
  tabla(['ID', 'Fecha', 'Categoría', 'Configuración', 'Responsable / rol', 'Tarea', 'Control', 'Evidencia'],
    [...estado.bitacora].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).map(b => [b.id, fecha(b.fecha), b.categoria, b.configuracion + (b.comando ? '\n' + b.comando : ''), [b.responsable, b.rol].filter(Boolean).join(' / '), b.tarea, b.control, ref(b.evidencia)]),
    { columnStyles: { 0: { cellWidth: 11 }, 1: { cellWidth: 17 }, 2: { cellWidth: 20 }, 5: { cellWidth: 12 }, 6: { cellWidth: 15 }, 7: { cellWidth: 15 } } });
  subtitulo('5.6 Evidencias');
  if (!estado.evidencias.length) parrafo('');
  for (const ev of estado.evidencias) {
    const img = await cargarImagen(ev.imagen);
    let alto = 0, anchoImg = 0;
    if (img) { anchoImg = Math.min(ANCHO, img.w * 0.264); alto = anchoImg * img.h / img.w; if (alto > 120) { alto = 120; anchoImg = alto * img.w / img.h; } }
    asegurar(18 + Math.min(alto, 60));
    fuente(10, 'bold'); doc.text(`${ev.id} · ${ev.titulo || ''}`, M, y); y += 4.6;
    fuente(8.5, 'italic', COLOR.gris); doc.text('Referencia: ' + ref(ev.referencia), M, y); y += 4.6;
    parrafo(ev.descripcion);
    if (img) { asegurar(alto + 4); doc.addImage(img.datos, img.formato, M, y, anchoImg, alto); doc.setDrawColor(200); doc.rect(M, y, anchoImg, alto); y += alto + 7; }
    else if (ev.imagen) { parrafo('No se pudo cargar la captura: ' + (ev.imagen.startsWith('data:') ? 'imagen adjunta' : ev.imagen)); }
  }

  /* ================= 6. VALIDACIÓN ================= */
  seccion(6, 'Validación');
  subtitulo('6.1 Pruebas técnicas');
  tabla(['ID', 'Prueba / objetivo', 'Comando', 'Esperado', 'Obtenido', 'Estado', 'Control', 'Captura'],
    estado.pruebas.map(t => [t.id, [t.nombre, t.objetivo].filter(Boolean).join('\n'), t.comando, t.esperado, t.obtenido || '—', t.estado, ref(t.control), ref(t.evidencia)]),
    { styles: { fontSize: 7, cellPadding: 1.3, overflow: 'linebreak', valign: 'top' }, columnStyles: { 0: { cellWidth: 9, fontStyle: 'bold' }, 5: { cellWidth: 16 }, 6: { cellWidth: 16 }, 7: { cellWidth: 14 } } });
  subtitulo('6.2 Verificación de controles');
  tabla(['Control', 'Estado', 'Pruebas asociadas', 'Resultado de las pruebas'],
    estado.controles.map(c => {
      const ps = estado.pruebas.filter(t => lista(t.control).includes(c.id));
      return [c.id + ' ' + (c.nombre || ''), c.estado, ps.map(t => t.id).join(', ') || '—', ps.map(t => `${t.id}: ${t.estado}`).join('\n') || 'Sin prueba asociada'];
    }), { columnStyles: { 1: { cellWidth: 24 }, 2: { cellWidth: 30 } } });
  subtitulo('6.3 Hallazgos');
  tabla(['ID', 'Descripción', 'Clasificación', 'Prueba', 'Corrección o mejora'],
    estado.hallazgos.map(h => [h.id, h.descripcion, h.clasificacion, h.prueba || '—', h.correccion]), { columnStyles: { 0: { cellWidth: 14 }, 2: { cellWidth: 26 }, 3: { cellWidth: 14 } } });
  subtitulo('6.4 Contraste con requerimientos y NIST');
  tabla(['Hallazgo', 'Clasificación', 'RF/RNF vinculado', 'Control NIST', 'Riesgo que mitiga el control'],
    estado.hallazgos.map(h => [h.id, h.clasificacion, ref(h.requerimiento), ref(h.control),
      lista(h.control).map(id => { const c = estado.controles.find(x => x.id === id); return c ? `${id}: ${c.riesgo || ''}` : id; }).join('\n') || '—']),
    { columnStyles: { 0: { cellWidth: 16 }, 1: { cellWidth: 26 }, 2: { cellWidth: 26 }, 3: { cellWidth: 22 } } });

  /* ================= 7. EVALUACIÓN FINAL ================= */
  seccion(7, 'Evaluación final');
  subtitulo('7.1 Análisis CIA');
  tabla(['Dimensión', 'Controles', 'Análisis'], estado.cia.map(c => [c.dimension, ref(c.controles), c.analisis]), { columnStyles: { 0: { cellWidth: 30, fontStyle: 'bold' }, 1: { cellWidth: 35 } } });
  subtitulo('7.2 Riesgos residuales');
  tabla(['ID', 'Riesgo o brecha', 'Impacto', 'Impacto potencial', 'Tratamiento'], estado.riesgos.map(x => [x.id, x.descripcion, x.impacto, x.detalleImpacto, x.tratamiento]), { columnStyles: { 0: { cellWidth: 12 }, 2: { cellWidth: 16 } } });
  subtitulo('7.3 Coherencia con Gobierno TI');
  tabla(['Ámbito', 'Lineamiento', 'Cómo lo cumple la solución', 'Controles'], estado.gobierno.map(g => [g.ambito, g.lineamiento, g.implementacion, ref(g.controles)]), { columnStyles: { 0: { cellWidth: 24, fontStyle: 'bold' }, 3: { cellWidth: 26 } } });
  subtitulo('7.4 Acciones de mejora');
  tabla(['ID', 'Acción', 'Control NIST', 'Fundamento', 'Prioridad', 'Riesgo'], estado.mejoras.map(m => [m.id, m.accion, m.control, m.fundamento, m.prioridad, m.riesgo || '—']), { columnStyles: { 0: { cellWidth: 11 }, 2: { cellWidth: 22 }, 4: { cellWidth: 17 }, 5: { cellWidth: 13 } } });
  subtitulo('7.5 Conclusión');
  parrafo(estado.cierre.conclusion);

  /* ---- índice (página 2) ---- */
  doc.setPage(paginaIndice); y = M + 4;
  fuente(16, 'bold', COLOR.primario); doc.text('Índice', M, y); y += 10;
  [{ numero: 0, titulo: 'Portada', pagina: 1 }, ...indice].forEach(s => {
    fuente(11, 'normal'); doc.text(`${s.numero}. ${s.titulo}`, M, y);
    doc.text(String(s.pagina), M + ANCHO, y, { align: 'right' });
    doc.setDrawColor(210); doc.setLineDashPattern([0.5, 1], 0); doc.line(M + doc.getTextWidth(`${s.numero}. ${s.titulo}`) + 2, y, M + ANCHO - 8, y); doc.setLineDashPattern([], 0);
    doc.link(M, y - 4, ANCHO, 6, { pageNumber: s.pagina });
    y += 8;
  });
  y += 6; fuente(9, 'italic', COLOR.gris);
  doc.text(doc.splitTextToSize(`Documento generado automáticamente el ${generado.toLocaleString('es-CL')} desde los datos registrados en ${meta.urlSistema || 'el sistema de gestión'}. Última modificación de datos: ${estado.actualizado ? new Date(estado.actualizado).toLocaleString('es-CL') : '—'}.`, ANCHO), M, y);

  /* ---- pie de página ---- */
  const total = doc.getNumberOfPages();
  for (let i = 2; i <= total; i++) {
    doc.setPage(i); fuente(8, 'normal', COLOR.gris);
    doc.setDrawColor(200); doc.line(M, H - 12, M + ANCHO, H - 12);
    doc.text([meta.asignatura, meta.estudiante, nn ? 'N° ' + nn : ''].filter(Boolean).join(' · '), M, H - 8);
    doc.text(`Página ${i} de ${total}`, M + ANCHO, H - 8, { align: 'right' });
  }

  const sello = generado.toISOString().slice(0, 16).replace(/[-:T]/g, '');
  doc.save(`informe-ti3062-${nn || 'NN'}-${sello}.pdf`);
  return doc;
}
