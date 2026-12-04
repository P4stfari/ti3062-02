/* Esquema de datos del sistema: define colecciones (tablas), campos y módulos.
   Todo lo que se muestra en pantalla y en el PDF sale de estos datos. */

const OPCIONES = {
  rol: ['Administración', 'Desarrollo', 'Auditoría'],
  estadoTarea: ['Pendiente', 'En curso', 'Completada', 'Bloqueada'],
  tipoReq: ['Funcional', 'No funcional'],
  categoriaReq: ['Funcional', 'Seguridad', 'Disponibilidad', 'Rendimiento'],
  prioridad: ['Alta', 'Media', 'Baja'],
  tipoCaracteristica: ['Servicio afectado', 'Restricción técnica', 'Necesidad de acceso', 'Continuidad operativa'],
  capa: ['Identidad', 'Red', 'Aplicación', 'Proveedor'],
  estadoControl: ['Planificado', 'Implementado', 'Verificado'],
  categoriaBitacora: ['Red', 'Security Groups', 'Instancias', 'Endurecimiento', 'Disponibilidad', 'Aplicación', 'Sistema de gestión'],
  estadoPrueba: ['Pendiente', 'Aprobada', 'Fallida'],
  clasificacionHallazgo: ['Falla', 'Desviación', 'Comportamiento esperado', 'Riesgo'],
  impacto: ['Alto', 'Medio', 'Bajo'],
  dimensionCIA: ['Confidencialidad', 'Integridad', 'Disponibilidad'],
  ambitoGobierno: ['Identidad', 'Acceso', 'Monitoreo', 'Continuidad', 'Respaldo'],
  direccion: ['Entrada', 'Salida'],
  protocolo: ['TCP', 'UDP', 'ICMP', 'Todos'],
};

/* Opciones dinámicas: listas de identificadores tomadas de otras colecciones */
const REFS = {
  hitos: () => ids('hitos'),
  tareas: () => ids('tareas'),
  requerimientos: () => ids('requerimientos'),
  controles: () => ids('controles'),
  evidencias: () => ids('evidencias'),
  proveedores: () => (estado.proveedores || []).map(p => p.proveedor).filter(Boolean),
  tareasYControles: () => [...ids('tareas'), ...ids('controles'), ...ids('pruebas')],
};

/* Cada colección: titulo, prefijo de ID, campos y columnas visibles en la tabla.
   tipos de campo: text, textarea, date, number, url, select, ref, multiref, imagen */
const COLECCIONES = {
  hitos: {
    titulo: 'Hitos', singular: 'hito', prefijo: 'HITO-', minimo: 3,
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'nombre', label: 'Nombre del hito', tipo: 'text' },
      { k: 'fecha', label: 'Fecha objetivo', tipo: 'date' },
      { k: 'descripcion', label: 'Descripción / entregable', tipo: 'textarea' },
    ],
    columnas: ['id', 'nombre', 'fecha', 'descripcion'],
  },
  tareas: {
    titulo: 'Tareas', singular: 'tarea', prefijo: 'T-', minimo: 10,
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'hito', label: 'Hito', tipo: 'ref', ref: 'hitos' },
      { k: 'nombre', label: 'Tarea', tipo: 'text' },
      { k: 'rol', label: 'Rol responsable', tipo: 'select', opciones: 'rol' },
      { k: 'responsable', label: 'Responsable', tipo: 'text' },
      { k: 'inicio', label: 'Fecha de inicio', tipo: 'date' },
      { k: 'termino', label: 'Fecha de término', tipo: 'date' },
      { k: 'dependencia', label: 'Depende de', tipo: 'ref', ref: 'tareas' },
      { k: 'estado', label: 'Estado', tipo: 'select', opciones: 'estadoTarea' },
    ],
    columnas: ['id', 'hito', 'nombre', 'rol', 'responsable', 'inicio', 'termino', 'dependencia', 'estado'],
  },
  caracteristicas: {
    titulo: 'Características clave (3 a 5)', singular: 'característica', prefijo: 'C-', minimo: 3, maximo: 5,
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'nombre', label: 'Característica', tipo: 'text' },
      { k: 'tipo', label: 'Tipo', tipo: 'select', opciones: 'tipoCaracteristica' },
      { k: 'descripcion', label: 'Descripción', tipo: 'textarea' },
    ],
    columnas: ['id', 'nombre', 'tipo', 'descripcion'],
  },
  requerimientos: {
    titulo: 'Requerimientos (RF-XX / RNF-XX)', singular: 'requerimiento', prefijo: 'RF-',
    campos: [
      { k: 'id', label: 'ID (RF-XX o RNF-XX)', tipo: 'text' },
      { k: 'tipo', label: 'Tipo', tipo: 'select', opciones: 'tipoReq' },
      { k: 'categoria', label: 'Categoría', tipo: 'select', opciones: 'categoriaReq' },
      { k: 'descripcion', label: 'Descripción', tipo: 'textarea' },
      { k: 'prioridad', label: 'Prioridad', tipo: 'select', opciones: 'prioridad' },
    ],
    columnas: ['id', 'tipo', 'categoria', 'descripcion', 'prioridad'],
  },
  proveedores: {
    titulo: 'Alternativas cloud (mínimo 2 proveedores)', singular: 'proveedor', prefijo: 'ALT-', minimo: 2,
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'proveedor', label: 'Proveedor', tipo: 'text' },
      { k: 'servicio', label: 'Servicio equivalente', tipo: 'textarea' },
      { k: 'compatibilidad', label: 'Compatibilidad con la solución', tipo: 'textarea' },
      { k: 'seguridad', label: 'Seguridad', tipo: 'textarea' },
      { k: 'disponibilidad', label: 'Disponibilidad', tipo: 'textarea' },
      { k: 'costo', label: 'Costo mensual estimado (USD)', tipo: 'number' },
      { k: 'fuenteCosto', label: 'Fuente del costo (URL calculadora oficial)', tipo: 'url' },
      { k: 'detalleCosto', label: 'Detalle de la estimación', tipo: 'textarea' },
      { k: 'beneficios', label: 'Beneficios', tipo: 'textarea' },
      { k: 'limitaciones', label: 'Limitaciones', tipo: 'textarea' },
      { k: 'riesgos', label: 'Riesgos', tipo: 'textarea' },
    ],
    columnas: ['id', 'proveedor', 'servicio', 'costo', 'fuenteCosto'],
  },
  componentes: {
    titulo: 'Componentes que requieren control de acceso', singular: 'componente', prefijo: 'COMP-',
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'componente', label: 'Componente', tipo: 'text' },
      { k: 'tipo', label: 'Tipo (usuario, rol, servicio, BD, endpoint…)', tipo: 'text' },
      { k: 'acceso', label: 'Control de acceso requerido', tipo: 'textarea' },
      { k: 'controles', label: 'Controles NIST', tipo: 'multiref', ref: 'controles' },
    ],
    columnas: ['id', 'componente', 'tipo', 'acceso', 'controles'],
  },
  controles: {
    titulo: 'Controles NIST SP 800-53 Rev. 5 (mínimo 3)', singular: 'control', prefijo: '', minimo: 3,
    campos: [
      { k: 'id', label: 'Código (ej. AC-6, IA-2(1))', tipo: 'text' },
      { k: 'nombre', label: 'Nombre del control', tipo: 'text' },
      { k: 'riesgo', label: 'Riesgo mitigado', tipo: 'textarea' },
      { k: 'aplicacion', label: 'Punto de aplicación', tipo: 'textarea' },
      { k: 'capa', label: 'Capa', tipo: 'select', opciones: 'capa' },
      { k: 'requerimiento', label: 'Requerimiento asociado', tipo: 'multiref', ref: 'requerimientos' },
      { k: 'justificacion', label: 'Justificación', tipo: 'textarea' },
      { k: 'estado', label: 'Estado', tipo: 'select', opciones: 'estadoControl' },
    ],
    columnas: ['id', 'nombre', 'capa', 'requerimiento', 'estado'],
  },
  red: {
    titulo: 'Topología: recursos de red e instancias', singular: 'recurso', prefijo: 'NET-',
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'recurso', label: 'Recurso', tipo: 'text' },
      { k: 'tipo', label: 'Tipo', tipo: 'text' },
      { k: 'valor', label: 'Valor / configuración', tipo: 'textarea' },
      { k: 'proposito', label: 'Propósito', tipo: 'textarea' },
    ],
    columnas: ['id', 'recurso', 'tipo', 'valor', 'proposito'],
  },
  securityGroups: {
    titulo: 'Reglas de Security Groups', singular: 'regla', prefijo: 'SG-',
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'sg', label: 'Security Group', tipo: 'text' },
      { k: 'direccion', label: 'Dirección', tipo: 'select', opciones: 'direccion' },
      { k: 'protocolo', label: 'Protocolo', tipo: 'select', opciones: 'protocolo' },
      { k: 'puerto', label: 'Puerto(s)', tipo: 'text' },
      { k: 'origen', label: 'Origen / destino', tipo: 'text' },
      { k: 'justificacion', label: 'Justificación', tipo: 'textarea' },
      { k: 'control', label: 'Control NIST', tipo: 'ref', ref: 'controles' },
    ],
    columnas: ['id', 'sg', 'direccion', 'protocolo', 'puerto', 'origen', 'control'],
  },
  bitacora: {
    titulo: 'Bitácora de implementación', singular: 'registro', prefijo: 'B-',
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'fecha', label: 'Fecha', tipo: 'date' },
      { k: 'categoria', label: 'Categoría', tipo: 'select', opciones: 'categoriaBitacora' },
      { k: 'configuracion', label: 'Configuración realizada', tipo: 'textarea' },
      { k: 'comando', label: 'Comando o archivo aplicado', tipo: 'textarea' },
      { k: 'justificacion', label: 'Justificación breve', tipo: 'textarea' },
      { k: 'responsable', label: 'Responsable', tipo: 'text' },
      { k: 'rol', label: 'Rol', tipo: 'select', opciones: 'rol' },
      { k: 'tarea', label: 'Tarea', tipo: 'ref', ref: 'tareas' },
      { k: 'control', label: 'Control NIST', tipo: 'ref', ref: 'controles' },
      { k: 'evidencia', label: 'Evidencia adjunta', tipo: 'multiref', ref: 'evidencias' },
    ],
    columnas: ['id', 'fecha', 'categoria', 'configuracion', 'responsable', 'tarea', 'evidencia'],
  },
  evidencias: {
    titulo: 'Evidencias', singular: 'evidencia', prefijo: 'EV-',
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'titulo', label: 'Título', tipo: 'text' },
      { k: 'descripcion', label: 'Descripción', tipo: 'textarea' },
      { k: 'referencia', label: 'Referencia (tarea, control o prueba)', tipo: 'multiref', ref: 'tareasYControles' },
      { k: 'imagen', label: 'Captura (sube una imagen o escribe la ruta, ej. evidencias/ev-01.png)', tipo: 'imagen' },
    ],
    columnas: ['id', 'titulo', 'descripcion', 'referencia', 'imagen'],
  },
  pruebas: {
    titulo: 'Pruebas técnicas (P1 a P4 obligatorias)', singular: 'prueba', prefijo: 'P', minimo: 4,
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'nombre', label: 'Prueba', tipo: 'text' },
      { k: 'objetivo', label: 'Objetivo', tipo: 'textarea' },
      { k: 'comando', label: 'Comando ejecutado', tipo: 'textarea' },
      { k: 'esperado', label: 'Resultado esperado', tipo: 'textarea' },
      { k: 'obtenido', label: 'Resultado obtenido', tipo: 'textarea' },
      { k: 'estado', label: 'Estado', tipo: 'select', opciones: 'estadoPrueba' },
      { k: 'control', label: 'Control NIST asociado', tipo: 'multiref', ref: 'controles' },
      { k: 'evidencia', label: 'Captura (evidencia)', tipo: 'multiref', ref: 'evidencias' },
    ],
    columnas: ['id', 'nombre', 'esperado', 'obtenido', 'estado', 'control', 'evidencia'],
  },
  hallazgos: {
    titulo: 'Hallazgos', singular: 'hallazgo', prefijo: 'HZ-',
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'descripcion', label: 'Descripción', tipo: 'textarea' },
      { k: 'clasificacion', label: 'Clasificación', tipo: 'select', opciones: 'clasificacionHallazgo' },
      { k: 'prueba', label: 'Prueba relacionada', tipo: 'ref', ref: 'tareasYControles' },
      { k: 'requerimiento', label: 'RF/RNF vinculado', tipo: 'multiref', ref: 'requerimientos' },
      { k: 'control', label: 'Control NIST vinculado', tipo: 'multiref', ref: 'controles' },
      { k: 'correccion', label: 'Corrección o mejora', tipo: 'textarea' },
    ],
    columnas: ['id', 'descripcion', 'clasificacion', 'requerimiento', 'control', 'correccion'],
  },
  cia: {
    titulo: 'Análisis CIA', singular: 'dimensión', prefijo: 'CIA-',
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'dimension', label: 'Dimensión', tipo: 'select', opciones: 'dimensionCIA' },
      { k: 'controles', label: 'Controles que la protegen', tipo: 'multiref', ref: 'controles' },
      { k: 'analisis', label: 'Cómo se protege / verificación', tipo: 'textarea' },
    ],
    columnas: ['id', 'dimension', 'controles', 'analisis'],
  },
  riesgos: {
    titulo: 'Riesgos residuales (mínimo 3)', singular: 'riesgo', prefijo: 'R-', minimo: 3,
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'descripcion', label: 'Riesgo o brecha', tipo: 'textarea' },
      { k: 'impacto', label: 'Impacto', tipo: 'select', opciones: 'impacto' },
      { k: 'detalleImpacto', label: 'Impacto potencial en la operación', tipo: 'textarea' },
      { k: 'tratamiento', label: 'Tratamiento propuesto', tipo: 'textarea' },
    ],
    columnas: ['id', 'descripcion', 'impacto', 'detalleImpacto', 'tratamiento'],
  },
  gobierno: {
    titulo: 'Coherencia con Gobierno TI', singular: 'ámbito', prefijo: 'GTI-',
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'ambito', label: 'Ámbito', tipo: 'select', opciones: 'ambitoGobierno' },
      { k: 'lineamiento', label: 'Lineamiento de Gobierno TI', tipo: 'textarea' },
      { k: 'implementacion', label: 'Cómo lo cumple la solución', tipo: 'textarea' },
      { k: 'controles', label: 'Controles NIST', tipo: 'multiref', ref: 'controles' },
    ],
    columnas: ['id', 'ambito', 'lineamiento', 'implementacion', 'controles'],
  },
  mejoras: {
    titulo: 'Acciones de mejora (mínimo 3)', singular: 'acción', prefijo: 'M-', minimo: 3,
    campos: [
      { k: 'id', label: 'ID', tipo: 'text' },
      { k: 'accion', label: 'Acción de mejora', tipo: 'textarea' },
      { k: 'control', label: 'Control NIST', tipo: 'text' },
      { k: 'fundamento', label: 'Fundamento (NIST, buenas prácticas, Gobierno TI)', tipo: 'textarea' },
      { k: 'prioridad', label: 'Prioridad', tipo: 'select', opciones: 'prioridad' },
      { k: 'riesgo', label: 'Riesgo residual que atiende', tipo: 'ref', ref: 'riesgosIds' },
    ],
    columnas: ['id', 'accion', 'control', 'prioridad', 'riesgo'],
  },
};
REFS.riesgosIds = () => ids('riesgos');

/* Campos de texto libre agrupados por objeto */
const TEXTOS = {
  meta: {
    titulo: 'Datos del proyecto (portada)',
    campos: [
      { k: 'titulo', label: 'Título del proyecto', tipo: 'text' },
      { k: 'estudiante', label: 'Estudiante', tipo: 'text' },
      { k: 'numeroLista', label: 'Número de lista (NN)', tipo: 'text' },
      { k: 'asignatura', label: 'Asignatura', tipo: 'text' },
      { k: 'docente', label: 'Docente', tipo: 'text' },
      { k: 'sede', label: 'Sede', tipo: 'text' },
      { k: 'fechaEntrega', label: 'Fecha de entrega', tipo: 'date' },
      { k: 'urlSistema', label: 'URL del sistema (Cloudflare Pages)', tipo: 'url' },
      { k: 'urlRepositorio', label: 'URL del repositorio (GitHub)', tipo: 'url' },
    ],
  },
  problematica: {
    titulo: 'Contexto del problema',
    campos: [
      { k: 'contexto', label: 'Contexto del problema', tipo: 'textarea' },
      { k: 'actores', label: 'Actores involucrados', tipo: 'textarea' },
      { k: 'procesos', label: 'Procesos afectados', tipo: 'textarea' },
      { k: 'necesidades', label: 'Necesidades críticas', tipo: 'textarea' },
    ],
  },
  dependencias: {
    titulo: 'Dependencias y limitaciones',
    campos: [
      { k: 'dependencias', label: 'Dependencias o componentes críticos', tipo: 'textarea' },
      { k: 'limitaciones', label: 'Limitaciones técnicas o normativas', tipo: 'textarea' },
    ],
  },
  seleccion: {
    titulo: 'Selección de la tecnología cloud',
    campos: [
      { k: 'proveedor', label: 'Proveedor seleccionado', tipo: 'ref', ref: 'proveedores' },
      { k: 'requerimientos', label: 'Requerimientos que respaldan la selección', tipo: 'multiref', ref: 'requerimientos' },
      { k: 'justificacion', label: 'Justificación (RF/RNF, capacidades, controles, Gobierno TI)', tipo: 'textarea' },
    ],
  },
  integracion: {
    titulo: 'Integración de controles por capas',
    campos: [
      { k: 'identidad', label: 'Capa de identidad', tipo: 'textarea' },
      { k: 'red', label: 'Capa de red', tipo: 'textarea' },
      { k: 'aplicacion', label: 'Capa de aplicación', tipo: 'textarea' },
      { k: 'proveedor', label: 'Capa de proveedor cloud', tipo: 'textarea' },
    ],
  },
  implementacion: {
    titulo: 'Topología y disponibilidad',
    campos: [
      { k: 'topologia', label: 'Descripción de la topología', tipo: 'textarea' },
      { k: 'zona', label: 'Zona de disponibilidad y justificación', tipo: 'textarea' },
      { k: 'respaldo', label: 'Respaldo automatizado (cron)', tipo: 'textarea' },
      { k: 'restauracion', label: 'Restauración probada', tipo: 'textarea' },
      { k: 'snapshots', label: 'Snapshots de volúmenes', tipo: 'textarea' },
      { k: 'endurecimiento', label: 'Resumen del endurecimiento de SO', tipo: 'textarea' },
    ],
  },
  cierre: {
    titulo: 'Conclusión',
    campos: [
      { k: 'conclusion', label: 'Conclusión final', tipo: 'textarea' },
    ],
  },
};

/* Módulos del menú y qué bloques muestra cada uno */
const MODULOS = [
  { id: 'panel', titulo: 'Panel de resumen', bloques: [{ panel: true }] },
  { id: 'proyecto', titulo: 'Datos del proyecto', bloques: [{ textos: 'meta' }] },
  { id: 'planificacion', titulo: 'Gestión y planificación', bloques: [{ tabla: 'hitos' }, { tabla: 'tareas' }, { gantt: true }] },
  { id: 'problematica', titulo: 'Problemática y requerimientos', bloques: [{ textos: 'problematica' }, { tabla: 'caracteristicas' }, { tabla: 'requerimientos' }, { textos: 'dependencias' }] },
  { id: 'cloud', titulo: 'Análisis cloud y multicloud', bloques: [{ tabla: 'proveedores' }, { comparativa: true }, { textos: 'seleccion' }] },
  { id: 'nist', titulo: 'Controles NIST', bloques: [{ tabla: 'componentes' }, { tabla: 'controles' }, { textos: 'integracion' }] },
  { id: 'implementacion', titulo: 'Implementación y bitácora', bloques: [{ textos: 'implementacion' }, { tabla: 'red' }, { tabla: 'securityGroups' }, { tabla: 'bitacora' }, { tabla: 'evidencias' }] },
  { id: 'validacion', titulo: 'Validación y cierre', bloques: [{ tabla: 'pruebas' }, { tabla: 'hallazgos' }, { tabla: 'cia' }, { tabla: 'riesgos' }, { tabla: 'gobierno' }, { tabla: 'mejoras' }, { textos: 'cierre' }] },
  { id: 'documento', titulo: 'Documento y datos', bloques: [{ documento: true }] },
];
