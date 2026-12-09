-- ============================================================
-- ti3062-02 · Usuario exclusivo de la app (mínimo privilegio, AC-6)
-- Ejecutar en bd-02:  sudo mysql   y pegar (cambiando la clave).
-- Sin ALL, sin '%', solo sobre ti3062_02 y solo desde la subred de web-02.
-- ============================================================
CREATE USER IF NOT EXISTS 'app_web02'@'10.2.1.%' IDENTIFIED BY 'CAMBIAR_CLAVE';
ALTER USER 'app_web02'@'10.2.1.%' IDENTIFIED BY 'CAMBIAR_CLAVE';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'app_web02'@'10.2.1.%';
GRANT SELECT ON ti3062_02.areas       TO 'app_web02'@'10.2.1.%';
GRANT SELECT, INSERT ON ti3062_02.solicitudes TO 'app_web02'@'10.2.1.%';
DROP DATABASE IF EXISTS app02;   -- base antigua (hallazgo HZ-02)
FLUSH PRIVILEGES;
SHOW GRANTS FOR 'app_web02'@'10.2.1.%';
