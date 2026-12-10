# ti3062-02 · Sistema de Gestión, Planificación y Automatización del Informe

Aplicación web que reemplaza al informe tradicional del Proyecto Integrador Cloud (Evaluación 4, TI3062 Gestión de Seguridad de la Información). Registra la planificación, la problemática, el análisis cloud, los controles NIST, la bitácora con evidencias y la validación del proyecto, y genera el documento técnico en PDF a partir de esos datos.

- **Autor:** Joel Cox (número de lista 02)
- **URL publicada:** https://ti3062-02-3ah.pages.dev/ (copia estática con JSON)
- **App conectada a la base de datos:** https://184.196.189.186 (AWS, MariaDB en bd-02)
- **Repositorio:** https://github.com/P4stfari/ti3062-02
- **Archivo de datos:** [`data/proyecto-02.json`](data/proyecto-02.json)
- **Sistema de gestión conectado a db:** https://184.196.189.186/gestion/ "Disponible solo con el laboratorio AWS encendido; certificado autofirmado"

## Módulos

| Módulo | Contenido |
|---|---|
| Panel de resumen | Indicadores calculados desde los datos: avance %, tareas por estado y rol, controles implementados, pruebas aprobadas/fallidas, riesgos residuales y cumplimiento de mínimos. |
| Datos del proyecto | Estudiante, número de lista, fechas y URLs (portada del PDF). |
| Gestión y planificación | Hitos, tareas (rol, responsable, fechas, dependencia, estado) y cronograma. |
| Problemática y requerimientos | Contexto, actores, procesos, necesidades, características clave, RF-XX / RNF-XX, dependencias y limitaciones. |
| Análisis cloud y multicloud | Alternativas (AWS y otro proveedor), tabla comparativa con costo y fuente, selección justificada. |
| Controles NIST | Componentes con control de acceso, controles NIST SP 800-53 Rev. 5 y su integración por capas. |
| Implementación y bitácora | Topología, Security Groups, disponibilidad, bitácora por fecha y evidencias con captura. |
| Validación y cierre | Pruebas P1–P10, hallazgos, análisis CIA, riesgos residuales, Gobierno TI y acciones de mejora. |
| Documento y datos | Botón **Generar PDF** (secciones 0 a 7) y exportación/importación JSON. |

## Instrucciones de uso

1. Abrir https://ti3062-02.pages.dev. La primera vez el sistema carga `data/proyecto-02.json` del repositorio.
2. Editar los datos en cada módulo. Los cambios se guardan automáticamente en el navegador (IndexedDB).
3. Presionar **Generar PDF** (arriba a la derecha) para descargar el documento técnico construido con los datos actuales.
4. En **Documento y datos → Exportar JSON** se descarga `proyecto-02.json`. Ese archivo se sube al repositorio en `data/`.
5. **Importar JSON** o **Restaurar desde el repositorio** reemplaza los datos del navegador y restaura el proyecto completo.

Las capturas pueden adjuntarse directamente (se guardan comprimidas en el JSON) o subirse a la carpeta `evidencias/` y referenciarse por su ruta (ej. `evidencias/ev-01.png`). Las evidencias no deben incluir llaves privadas, secretos MFA, códigos QR ni códigos de emergencia.

## Modo base de datos (web-02 + MariaDB)

Cuando la app se sirve desde **web-02**, detecta la API `api/proyecto.php` y **todos los datos se leen y se guardan en MariaDB** (base `ti3062_02` en bd-02); el navegador no guarda nada. En Cloudflare Pages no hay API, así que funciona con el navegador y `data/proyecto-02.json`.

- **Tablas relacionadas:** `hitos` 1─N `tareas` (clave foránea `tareas.hito_codigo`) y `colecciones` 1─N `registros`; `secciones` guarda los textos y `auditoria_app` registra cada cambio (usuario, IP, fecha).
- **Usuario de BD exclusivo:** `app_web02@'10.2.1.%'`, solo `SELECT/INSERT/UPDATE/DELETE` sobre las tablas de `ti3062_02`, con `REQUIRE SSL`.
- **Credenciales fuera del código:** `/etc/ti3062/app.ini` en web-02 (ver `servidor/web-02/app.ini.ejemplo`).
- **Cifrado en tránsito:** TLS 1.2/1.3 obligatorio entre web-02 y bd-02 (CA propia, certificado verificado por la app) y HTTPS hacia el navegador.
- **Cifrado en reposo:** cifrado de tablas InnoDB, redo log y temporales con `file_key_management` (`innodb_encrypt_tables = FORCE`), y respaldos diarios en un volumen LUKS montado en `/respaldos`.
- **Escrituras protegidas:** leer es público; insertar, editar o borrar exige autenticación HTTP sobre HTTPS.

| Ruta | Contenido |
|---|---|
| `api/proyecto.php` | API: GET devuelve el proyecto desde la BD; POST inserta, edita, elimina o importa |
| `api/conexion.php` | Conexión PDO a MariaDB con TLS verificado (lee `/etc/ti3062/app.ini`) |
| `sql/01-esquema.sql` | Base `ti3062_02` y sus tablas |
| `sql/02-usuario-app.sql` | Usuario de la app con mínimo privilegio y TLS obligatorio |
| `servidor/bd-02/` | `ti3062-cifrado.cnf`, `ti3062-tls.cnf` y `respaldo-bd.sh` |
| `servidor/web-02/` | VirtualHost HTTPS de Apache, ajustes de PHP y ejemplo de `app.ini` |

## Tecnología

HTML, CSS y JavaScript sin compilación; en web-02, Apache 2.4 + PHP 8 (PDO MySQL) y MariaDB 10.5 en bd-02. PDF con [jsPDF](https://github.com/parallax/jsPDF) 2.5.2 y [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable) 3.8.4 (incluidos en `lib/`). Publicado en Cloudflare Pages.

## Estructura

```
index.html            página principal
css/estilos.css       estilos
js/esquema.js         definición de módulos, tablas y campos
js/app.js             datos, persistencia, indicadores, import/export
js/pdf.js             generación del PDF (secciones 0 a 7)
lib/                  librerías jsPDF
data/proyecto-02.json datos del proyecto
evidencias/           capturas referenciadas por ruta
api/                  API PHP conectada a MariaDB (solo funciona en web-02)
sql/                  esquema de la base ti3062_02 y usuario de la app
servidor/             configuración de bd-02 y web-02 (cifrado, TLS, Apache, respaldo)
```
