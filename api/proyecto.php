<?php
/* ti3062-02 · API de la aplicación: lee y escribe los datos del proyecto en MariaDB (bd-02).

   GET  api/proyecto.php                      → proyecto completo consultado desde la BD
   GET  api/proyecto.php?accion=estado        → estado de la conexión (TLS, versión, conteos)
   POST api/proyecto.php?accion=registro      → inserta o actualiza un registro  {coleccion, registro, idOriginal}
   POST api/proyecto.php?accion=eliminar      → elimina un registro              {coleccion, id}
   POST api/proyecto.php?accion=seccion       → guarda un bloque de texto         {clave, datos}
   POST api/proyecto.php?accion=importar      → reemplaza el proyecto completo    {…JSON del proyecto…}

   Las escrituras (POST) exigen autenticación en Apache (servidor/web-02/ti3062-02.conf)
   y quedan registradas en la tabla auditoria_app. */
declare(strict_types=1);
require __DIR__ . '/conexion.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const SECCIONES = ['meta', 'problematica', 'dependencias', 'seleccion', 'integracion', 'implementacion', 'cierre'];
const GENERICAS = ['caracteristicas', 'requerimientos', 'proveedores', 'componentes', 'controles', 'red', 'securityGroups',
    'bitacora', 'evidencias', 'pruebas', 'hallazgos', 'cia', 'riesgos', 'gobierno', 'mejoras'];
const MAX_REGISTRO = 4 * 1024 * 1024; // 4 MB por registro (capturas comprimidas)

function responder(int $codigo, array $cuerpo): void
{
    http_response_code($codigo);
    echo json_encode($cuerpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fallar(int $codigo, string $mensaje): void
{
    responder($codigo, ['ok' => false, 'error' => $mensaje]);
}

/* ---------- validación ---------- */
function txt($v, int $max, string $campo): string
{
    if (is_array($v)) $v = implode(', ', $v);
    $v = trim((string) ($v ?? ''));
    if (mb_strlen($v) > $max) fallar(422, "El campo '$campo' supera $max caracteres.");
    return $v;
}

function fecha($v, string $campo): ?string
{
    $v = trim((string) ($v ?? ''));
    if ($v === '') return null;
    $d = DateTime::createFromFormat('!Y-m-d', $v);
    if (!$d || $d->format('Y-m-d') !== $v) fallar(422, "El campo '$campo' debe ser una fecha AAAA-MM-DD.");
    return $v;
}

function codigo($v): string
{
    $v = txt($v, 40, 'ID');
    if ($v === '') fallar(422, 'El ID es obligatorio.');
    if (!preg_match('/^[\p{L}\p{N} ._()\-\/]+$/u', $v)) fallar(422, 'El ID contiene caracteres no permitidos.');
    return $v;
}

function nulo(string $v): ?string
{
    return $v === '' ? null : $v;
}

/* ---------- lectura del proyecto desde la BD ---------- */
function leerProyecto(PDO $bd): array
{
    $p = ['version' => 1, 'actualizado' => null];
    $marcas = [];
    foreach (SECCIONES as $s) $p[$s] = new stdClass();
    foreach ($bd->query('SELECT clave, datos, actualizado FROM secciones') as $f) {
        $p[$f['clave']] = json_decode($f['datos'], true) ?: new stdClass();
        $marcas[] = $f['actualizado'];
    }

    $p['hitos'] = [];
    foreach ($bd->query('SELECT codigo, nombre, fecha, descripcion, actualizado FROM hitos ORDER BY orden, id') as $f) {
        $p['hitos'][] = ['id' => $f['codigo'], 'nombre' => $f['nombre'], 'fecha' => $f['fecha'] ?? '', 'descripcion' => $f['descripcion'] ?? ''];
        $marcas[] = $f['actualizado'];
    }

    // Consulta relacionada: cada tarea trae el nombre de su hito (JOIN hitos ↔ tareas)
    $p['tareas'] = [];
    $sql = 'SELECT t.codigo, t.hito_codigo, h.nombre AS hito_nombre, t.nombre, t.rol, t.responsable, t.inicio, t.termino,
                   t.dependencia, t.estado, t.actualizado
            FROM tareas t LEFT JOIN hitos h ON h.codigo = t.hito_codigo
            ORDER BY t.orden, t.id';
    foreach ($bd->query($sql) as $f) {
        $p['tareas'][] = [
            'id' => $f['codigo'], 'hito' => $f['hito_codigo'] ?? '', 'hitoNombre' => $f['hito_nombre'] ?? '',
            'nombre' => $f['nombre'], 'rol' => $f['rol'], 'responsable' => $f['responsable'],
            'inicio' => $f['inicio'] ?? '', 'termino' => $f['termino'] ?? '', 'dependencia' => $f['dependencia'] ?? '',
            'estado' => $f['estado'],
        ];
        $marcas[] = $f['actualizado'];
    }

    foreach (GENERICAS as $c) $p[$c] = [];
    foreach ($bd->query('SELECT coleccion, datos, actualizado FROM registros ORDER BY coleccion, orden, id') as $f) {
        $r = json_decode($f['datos'], true);
        if (is_array($r)) $p[$f['coleccion']][] = $r;
        $marcas[] = $f['actualizado'];
    }

    $marcas = array_filter($marcas);
    if ($marcas) $p['actualizado'] = str_replace(' ', 'T', max($marcas));
    $p['_servidor'] = estadoServidor($bd);
    return $p;
}

function estadoServidor(PDO $bd): array
{
    $c = ti3062_config();
    $e = [
        'origen' => 'mariadb',
        'base' => $c['base'] ?? '',
        'host' => $c['host'] ?? '',
        'consultado' => gmdate('c'),
        'version' => null,
        'tls' => null,
        'tlsVersion' => null,
    ];
    if ($bd->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql') {
        $e['version'] = $bd->query('SELECT VERSION()')->fetchColumn();
        foreach ($bd->query("SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher','Ssl_version')") as $f) {
            $v = array_values($f);
            if ($v[0] === 'Ssl_cipher') $e['tls'] = $v[1] ?: null;
            if ($v[0] === 'Ssl_version') $e['tlsVersion'] = $v[1] ?: null;
        }
    }
    return $e;
}

/* ---------- escritura ---------- */
function auditar(PDO $bd, string $accion, ?string $coleccion, ?string $codigo): void
{
    $st = $bd->prepare('INSERT INTO auditoria_app (accion, coleccion, codigo, usuario, ip_cliente) VALUES (?, ?, ?, ?, ?)');
    $st->execute([$accion, $coleccion, $codigo, $_SERVER['REMOTE_USER'] ?? null, $_SERVER['REMOTE_ADDR'] ?? null]);
}

function siguienteOrden(PDO $bd, string $tabla, ?string $coleccion = null): int
{
    if ($coleccion === null) return (int) $bd->query("SELECT COALESCE(MAX(orden), 0) + 1 FROM $tabla")->fetchColumn();
    $st = $bd->prepare('SELECT COALESCE(MAX(orden), 0) + 1 FROM registros WHERE coleccion = ?');
    $st->execute([$coleccion]);
    return (int) $st->fetchColumn();
}

function filaHito(array $r): array
{
    return [
        'codigo' => codigo($r['id'] ?? ''),
        'nombre' => txt($r['nombre'] ?? '', 200, 'nombre'),
        'fecha' => fecha($r['fecha'] ?? '', 'fecha'),
        'descripcion' => txt($r['descripcion'] ?? '', 5000, 'descripcion'),
    ];
}

function filaTarea(array $r): array
{
    return [
        'codigo' => codigo($r['id'] ?? ''),
        'hito_codigo' => nulo(txt($r['hito'] ?? '', 30, 'hito')),
        'nombre' => txt($r['nombre'] ?? '', 255, 'nombre'),
        'rol' => txt($r['rol'] ?? '', 30, 'rol'),
        'responsable' => txt($r['responsable'] ?? '', 120, 'responsable'),
        'inicio' => fecha($r['inicio'] ?? '', 'inicio'),
        'termino' => fecha($r['termino'] ?? '', 'termino'),
        'dependencia' => nulo(txt($r['dependencia'] ?? '', 30, 'dependencia')),
        'estado' => txt($r['estado'] ?? 'Pendiente', 20, 'estado') ?: 'Pendiente',
    ];
}

function datosGenericos(array $r): string
{
    $limpio = [];
    foreach ($r as $k => $v) {
        if (!is_string($k) || !preg_match('/^[A-Za-z][A-Za-z0-9_]{0,39}$/', $k)) continue;
        if (is_array($v)) $v = array_values(array_map(fn($x) => (string) $x, $v));
        elseif (!is_string($v) && !is_int($v) && !is_float($v) && $v !== null) $v = (string) $v;
        $limpio[$k] = $v;
    }
    $limpio['id'] = codigo($r['id'] ?? '');
    $json = json_encode($limpio, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (strlen($json) > MAX_REGISTRO) fallar(413, 'El registro es demasiado grande (máx. 4 MB). Reduce la captura.');
    return $json;
}

function guardarRegistro(PDO $bd, string $col, array $r, ?string $original, ?int $orden = null): string
{
    if ($col === 'hitos' || $col === 'tareas') {
        $f = $col === 'hitos' ? filaHito($r) : filaTarea($r);
        $cols = array_keys($f);
        if ($original !== null) {
            $set = implode(', ', array_map(fn($c) => "$c = ?", $cols));
            $st = $bd->prepare("UPDATE $col SET $set WHERE codigo = ?");
            $st->execute([...array_values($f), $original]);
            if ($st->rowCount() === 0 && !existe($bd, $col, null, $original)) fallar(404, "No existe $original.");
        } else {
            $f['orden'] = $orden ?? siguienteOrden($bd, $col);
            $cols = array_keys($f);
            $st = $bd->prepare("INSERT INTO $col (" . implode(', ', $cols) . ') VALUES (' . implode(', ', array_fill(0, count($cols), '?')) . ')');
            $st->execute(array_values($f));
        }
        return $f['codigo'];
    }
    $cod = codigo($r['id'] ?? '');
    $json = datosGenericos($r);
    if ($original !== null) {
        $st = $bd->prepare('UPDATE registros SET codigo = ?, datos = ? WHERE coleccion = ? AND codigo = ?');
        $st->execute([$cod, $json, $col, $original]);
        if ($st->rowCount() === 0 && !existe($bd, 'registros', $col, $original)) fallar(404, "No existe $original.");
    } else {
        $st = $bd->prepare('INSERT INTO registros (coleccion, codigo, orden, datos) VALUES (?, ?, ?, ?)');
        $st->execute([$col, $cod, $orden ?? siguienteOrden($bd, 'registros', $col), $json]);
    }
    return $cod;
}

function existe(PDO $bd, string $tabla, ?string $col, string $cod): bool
{
    $st = $col === null
        ? $bd->prepare("SELECT 1 FROM $tabla WHERE codigo = ?")
        : $bd->prepare('SELECT 1 FROM registros WHERE coleccion = ? AND codigo = ?');
    $st->execute($col === null ? [$cod] : [$col, $cod]);
    return (bool) $st->fetchColumn();
}

function coleccionValida($c): string
{
    $c = (string) $c;
    if ($c !== 'hitos' && $c !== 'tareas' && !in_array($c, GENERICAS, true)) fallar(422, 'Colección no válida.');
    return $c;
}

function importar(PDO $bd, array $p): array
{
    $bd->exec('DELETE FROM tareas');
    $bd->exec('DELETE FROM hitos');
    $bd->exec('DELETE FROM registros');
    $bd->exec('DELETE FROM secciones');
    $n = [];
    foreach (SECCIONES as $s) {
        $d = is_array($p[$s] ?? null) ? $p[$s] : [];
        $bd->prepare('INSERT INTO secciones (clave, datos) VALUES (?, ?)')
           ->execute([$s, json_encode((object) $d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
    }
    $hitos = [];
    foreach (array_values($p['hitos'] ?? []) as $i => $r) {
        if (!is_array($r)) continue;
        $hitos[] = guardarRegistro($bd, 'hitos', $r, null, $i + 1);
    }
    $n['hitos'] = count($hitos);
    $n['tareas'] = 0;
    foreach (array_values($p['tareas'] ?? []) as $i => $r) {
        if (!is_array($r)) continue;
        if (!in_array($r['hito'] ?? '', $hitos, true)) $r['hito'] = ''; // hito inexistente → sin hito
        guardarRegistro($bd, 'tareas', $r, null, $i + 1);
        $n['tareas']++;
    }
    foreach (GENERICAS as $c) {
        $n[$c] = 0;
        foreach (array_values($p[$c] ?? []) as $i => $r) {
            if (!is_array($r)) continue;
            guardarRegistro($bd, $c, $r, null, $i + 1);
            $n[$c]++;
        }
    }
    return $n;
}

/* Traduce errores de la BD a mensajes entendibles */
function mensajeBD(PDOException $e): array
{
    $cod = (int) ($e->errorInfo[1] ?? 0);
    $txt = $e->getMessage();
    if ($cod === 1062 || str_contains($txt, 'UNIQUE')) return [409, 'Ya existe un registro con ese ID.'];
    if ($cod === 1451) return [409, 'No se puede eliminar: hay registros que dependen de este (por ejemplo, tareas de este hito).'];
    if ($cod === 1452 || str_contains($txt, 'FOREIGN KEY')) return [409, 'El hito indicado no existe en la base de datos.'];
    if ($cod === 4025 || str_contains($txt, 'CHECK')) return [422, 'Datos no válidos: la fecha de término no puede ser anterior a la de inicio.'];
    if ($cod === 1142 || $cod === 1044 || $cod === 1045) return [403, 'La base de datos rechazó la operación por permisos.'];
    error_log('ti3062-02 BD: ' . $txt);
    return [500, 'Error de base de datos.'];
}

/* ---------- enrutamiento ---------- */
$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$accion = $_GET['accion'] ?? '';

try {
    $bd = ti3062_conectar();
} catch (Throwable $e) {
    error_log('ti3062-02 conexión: ' . $e->getMessage());
    fallar(503, 'Sin conexión con la base de datos: ' . ($e instanceof PDOException ? 'el servidor bd-02 no respondió o rechazó el usuario.' : $e->getMessage()));
}

try {
    if ($metodo === 'GET') {
        if ($accion === 'estado') {
            $e = estadoServidor($bd);
            $e['conteos'] = [];
            foreach (['hitos', 'tareas', 'registros', 'secciones', 'auditoria_app'] as $t) {
                $e['conteos'][$t] = (int) $bd->query("SELECT COUNT(*) FROM $t")->fetchColumn();
            }
            responder(200, ['ok' => true] + $e);
        }
        responder(200, leerProyecto($bd));
    }

    if ($metodo !== 'POST') fallar(405, 'Método no permitido.');
    // Solo JSON: un formulario de otro sitio no puede enviar este tipo sin preflight CORS (anti-CSRF)
    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) fallar(415, 'Se espera application/json.');
    $cuerpo = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($cuerpo)) fallar(400, 'El cuerpo no es un JSON válido.');

    $bd->beginTransaction();
    switch ($accion) {
        case 'registro':
            $col = coleccionValida($cuerpo['coleccion'] ?? '');
            if (!is_array($cuerpo['registro'] ?? null)) fallar(422, 'Falta el registro.');
            $orig = isset($cuerpo['idOriginal']) && $cuerpo['idOriginal'] !== '' ? (string) $cuerpo['idOriginal'] : null;
            $cod = guardarRegistro($bd, $col, $cuerpo['registro'], $orig);
            auditar($bd, $orig === null ? 'INSERT' : 'UPDATE', $col, $cod);
            $res = ['ok' => true, 'id' => $cod];
            break;
        case 'eliminar':
            $col = coleccionValida($cuerpo['coleccion'] ?? '');
            $cod = codigo($cuerpo['id'] ?? '');
            $st = ($col === 'hitos' || $col === 'tareas')
                ? $bd->prepare("DELETE FROM $col WHERE codigo = ?")
                : $bd->prepare('DELETE FROM registros WHERE coleccion = ? AND codigo = ?');
            $st->execute(($col === 'hitos' || $col === 'tareas') ? [$cod] : [$col, $cod]);
            if ($st->rowCount() === 0) fallar(404, "No existe $cod.");
            auditar($bd, 'DELETE', $col, $cod);
            $res = ['ok' => true];
            break;
        case 'seccion':
            $clave = (string) ($cuerpo['clave'] ?? '');
            if (!in_array($clave, SECCIONES, true)) fallar(422, 'Sección no válida.');
            $d = is_array($cuerpo['datos'] ?? null) ? $cuerpo['datos'] : [];
            $limpio = [];
            foreach ($d as $k => $v) {
                if (is_string($k) && preg_match('/^[A-Za-z][A-Za-z0-9_]{0,39}$/', $k)) {
                    $limpio[$k] = is_array($v) ? array_values(array_map('strval', $v)) : txt($v, 20000, $k);
                }
            }
            $json = json_encode((object) $limpio, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $st = $bd->prepare('UPDATE secciones SET datos = ? WHERE clave = ?');
            $st->execute([$json, $clave]);
            if ($st->rowCount() === 0 && !(bool) $bd->query('SELECT 1 FROM secciones WHERE clave = ' . $bd->quote($clave))->fetchColumn()) {
                $bd->prepare('INSERT INTO secciones (clave, datos) VALUES (?, ?)')->execute([$clave, $json]);
            }
            auditar($bd, 'SECCION', null, $clave);
            $res = ['ok' => true];
            break;
        case 'importar':
            $n = importar($bd, $cuerpo);
            auditar($bd, 'IMPORTAR', null, null);
            $res = ['ok' => true, 'importado' => $n];
            break;
        default:
            fallar(400, 'Acción no válida.');
    }
    $bd->commit();
    responder(200, $res);
} catch (PDOException $e) {
    if ($bd->inTransaction()) $bd->rollBack();
    [$c, $m] = mensajeBD($e);
    fallar($c, $m);
}
