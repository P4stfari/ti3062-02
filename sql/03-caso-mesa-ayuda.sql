-- ============================================================
-- ti3062-02 · App del caso "Mesa de ayuda TI" · base ti3062_02 (bd-02)
-- Ejecutar en bd-02:  sudo mysql < 03-caso-mesa-ayuda.sql
-- Relación: areas 1 ── N solicitudes (solicitudes.area_id → areas.id)
-- ============================================================
CREATE DATABASE IF NOT EXISTS ti3062_02
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ti3062_02;

CREATE TABLE IF NOT EXISTS areas (
  id      INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  nombre  VARCHAR(60)  NOT NULL,
  UNIQUE KEY uk_areas_nombre (nombre)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS solicitudes (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  area_id      INT UNSIGNED NOT NULL,
  solicitante  VARCHAR(80)  NOT NULL,
  asunto       VARCHAR(120) NOT NULL,
  prioridad    ENUM('Baja','Media','Alta') NOT NULL DEFAULT 'Media',
  detalle      TEXT         NOT NULL,
  creado       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_solicitudes_area FOREIGN KEY (area_id) REFERENCES areas(id)
) ENGINE=InnoDB;

INSERT IGNORE INTO areas (nombre) VALUES
  ('Finanzas'), ('Ventas'), ('Operaciones'), ('Recursos Humanos');
