<?php
/* ti3062-02 · Conexión del sistema de gestión a MariaDB (bd-02, base ti3062_02).
   Las credenciales NO están en el código: se leen de /etc/ti3062/app.ini en web-02
   (root:apache, permisos 640). Ver servidor/web-02/app.ini.ejemplo.
   TLS: si app.ini define ssl_ca, la conexión exige TLS y verifica el certificado de bd-02.
   Sin ssl_ca la conexión va sin cifrar dentro de la VPC (hallazgo HZ-08, mejora M-07). */
declare(strict_types=1);

function ti3062_config(): array
{
    $ruta = $_SERVER['TI3062_CONFIG'] ?? (getenv('TI3062_CONFIG') ?: '/etc/ti3062/app.ini');
    $c = @parse_ini_file($ruta, false, INI_SCANNER_NORMAL);
    if (!is_array($c)) {
        throw new RuntimeException('No se pudo leer la configuración del servidor (' . basename($ruta) . ').');
    }
    return $c;
}

/* Constantes PDO MySQL: PHP 8.4+ usa Pdo\Mysql::ATTR_*, versiones anteriores PDO::MYSQL_ATTR_* */
function ti3062_pdo_mysql(string $nombre): int
{
    $nuevo = 'Pdo\\Mysql::ATTR_' . $nombre;
    return defined($nuevo) ? constant($nuevo) : constant('PDO::MYSQL_ATTR_' . $nombre);
}

function ti3062_conectar(): PDO
{
    $c = ti3062_config();
    $opciones = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 5,
    ];
    if (!empty($c['dsn'])) {
        // Solo para pruebas locales del código (nunca en web-02)
        $bd = new PDO($c['dsn'], null, null, $opciones);
        if ($bd->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite') $bd->exec('PRAGMA foreign_keys = ON');
        return $bd;
    }
    foreach (['host', 'base', 'usuario', 'clave'] as $k) {
        if (empty($c[$k])) {
            throw new RuntimeException("Falta '$k' en la configuración del servidor.");
        }
    }
    // TLS con verificación del certificado de bd-02 solo si está configurado (SC-8, pendiente M-07)
    if (!empty($c['ssl_ca'])) {
        $opciones[ti3062_pdo_mysql('SSL_CA')] = $c['ssl_ca'];
        $opciones[ti3062_pdo_mysql('SSL_VERIFY_SERVER_CERT')] = true;
    }
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $c['host'],
        (int) ($c['puerto'] ?? 3306),
        $c['base']
    );
    return new PDO($dsn, $c['usuario'], $c['clave'], $opciones);
}
