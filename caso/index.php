<?php
/* ti3062-02 · App del caso: Mesa de ayuda TI (web-02 → MariaDB en bd-02)
   Formulario que inserta solicitudes y vista que las lista desde la BD.
   Credenciales fuera del código: /etc/ti3062/caso.ini (root:apache 640). */
declare(strict_types=1);
header("Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'");
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');

function e(string $s): string { return htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); }

$mensaje = ''; $error = ''; $areas = []; $filas = [];
try {
    $c = parse_ini_file('/etc/ti3062/caso.ini');
    if (!$c) throw new RuntimeException('Sin configuración');
    $bd = new PDO(
        sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['host'], (int)($c['puerto'] ?? 3306), $c['base']),
        $c['usuario'], $c['clave'],
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
         PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_TIMEOUT => 5]
    );

    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        // Validación de datos (RF-03)
        $area = filter_input(INPUT_POST, 'area_id', FILTER_VALIDATE_INT) ?: 0;
        $sol  = trim((string)($_POST['solicitante'] ?? ''));
        $asu  = trim((string)($_POST['asunto'] ?? ''));
        $pri  = (string)($_POST['prioridad'] ?? '');
        $det  = trim((string)($_POST['detalle'] ?? ''));
        if ($area < 1 || $sol === '' || $asu === '' || $det === ''
            || mb_strlen($sol) > 80 || mb_strlen($asu) > 120 || mb_strlen($det) > 2000
            || !in_array($pri, ['Baja', 'Media', 'Alta'], true)) {
            $error = 'Revisa los campos: todos son obligatorios y tienen un largo máximo.';
        } else {
            // Consulta preparada: evita inyección SQL
            $st = $bd->prepare('INSERT INTO solicitudes (area_id, solicitante, asunto, prioridad, detalle) VALUES (?,?,?,?,?)');
            $st->execute([$area, $sol, $asu, $pri, $det]);
            header('Location: ./?ok=' . $bd->lastInsertId(), true, 303);
            exit;
        }
    }
    if (isset($_GET['ok'])) $mensaje = 'Solicitud N° ' . (int)$_GET['ok'] . ' registrada en la base de datos.';

    $areas = $bd->query('SELECT id, nombre FROM areas ORDER BY nombre')->fetchAll();
    // Vista con las 2 tablas relacionadas (JOIN areas ↔ solicitudes)
    $filas = $bd->query('SELECT s.id, s.creado, a.nombre AS area, s.solicitante, s.asunto, s.prioridad, s.detalle
                         FROM solicitudes s JOIN areas a ON a.id = s.area_id
                         ORDER BY s.id DESC LIMIT 100')->fetchAll();
} catch (Throwable $t) {
    error_log('ti3062-02 caso: ' . $t->getMessage());   // el detalle va al log, no al navegador
    $error = 'Sin conexión con la base de datos.';
}
?><!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mesa de ayuda TI · web-02</title>
<style>
 body{font-family:system-ui,sans-serif;margin:0;background:#f4f6f9;color:#1d2733}
 header{background:#1f3a5f;color:#fff;padding:14px 24px} header small{opacity:.8}
 main{max-width:1100px;margin:20px auto;padding:0 16px;display:grid;gap:20px;grid-template-columns:330px 1fr}
 section{background:#fff;border-radius:8px;padding:16px;box-shadow:0 1px 3px #0002}
 label{display:block;font-size:13px;margin-top:10px} input,select,textarea{width:100%;box-sizing:border-box;padding:7px;margin-top:3px}
 button{margin-top:14px;padding:9px 16px;background:#1f3a5f;color:#fff;border:0;border-radius:5px;cursor:pointer}
 table{width:100%;border-collapse:collapse;font-size:13px} th,td{border-bottom:1px solid #e3e7ec;padding:6px;text-align:left;vertical-align:top}
 .ok{background:#e3f6e8;padding:8px;border-radius:5px} .err{background:#fde8e8;padding:8px;border-radius:5px}
 .Alta{color:#b42318;font-weight:600} @media(max-width:800px){main{grid-template-columns:1fr}}
</style></head><body>
<header><strong>Mesa de ayuda TI</strong> · <small>ti3062-02 · servidor web-02 · base ti3062_02 en bd-02</small></header>
<main>
<section>
  <h2>Nueva solicitud</h2>
  <?php if ($mensaje): ?><p class="ok"><?= e($mensaje) ?></p><?php endif; ?>
  <?php if ($error): ?><p class="err"><?= e($error) ?></p><?php endif; ?>
  <form method="post" action="./">
    <label>Área<select name="area_id" required>
      <?php foreach ($areas as $a): ?><option value="<?= (int)$a['id'] ?>"><?= e($a['nombre']) ?></option><?php endforeach; ?>
    </select></label>
    <label>Solicitante<input name="solicitante" maxlength="80" required></label>
    <label>Asunto<input name="asunto" maxlength="120" required></label>
    <label>Prioridad<select name="prioridad"><option>Baja</option><option selected>Media</option><option>Alta</option></select></label>
    <label>Detalle<textarea name="detalle" rows="4" maxlength="2000" required></textarea></label>
    <button type="submit">Registrar solicitud</button>
  </form>
</section>
<section>
  <h2>Solicitudes registradas (<?= count($filas) ?>)</h2>
  <table><thead><tr><th>N°</th><th>Fecha</th><th>Área</th><th>Solicitante</th><th>Asunto</th><th>Prioridad</th><th>Detalle</th></tr></thead><tbody>
  <?php foreach ($filas as $f): ?>
    <tr><td><?= (int)$f['id'] ?></td><td><?= e($f['creado']) ?></td><td><?= e($f['area']) ?></td><td><?= e($f['solicitante']) ?></td>
        <td><?= e($f['asunto']) ?></td><td class="<?= e($f['prioridad']) ?>"><?= e($f['prioridad']) ?></td><td><?= e($f['detalle']) ?></td></tr>
  <?php endforeach; ?>
  <?php if (!$filas): ?><tr><td colspan="7">Aún no hay solicitudes.</td></tr><?php endif; ?>
  </tbody></table>
</section>
</main></body></html>
