#!/bin/bash
# ti3062-02 · bd-02 · /usr/local/sbin/respaldo-bd.sh
# Respaldo diario de ti3062_02 en el volumen cifrado LUKS /respaldos (CP-9, SC-28).
# Lo ejecuta cron como root (/etc/cron.d/respaldo-bd); root entra a MariaDB por unix_socket, sin clave.
set -euo pipefail
umask 077
DESTINO=/respaldos/mariadb
RETENCION_DIAS=7

if ! mountpoint -q /respaldos; then
  logger -t respaldo-bd "ERROR: /respaldos no está montado (volumen LUKS cerrado)"
  exit 1
fi
mkdir -p "$DESTINO"
ARCHIVO="$DESTINO/ti3062_02-$(date +%F_%H%M).sql.gz"

mysqldump --single-transaction --routines --triggers ti3062_02 | gzip -9 > "$ARCHIVO"
sha256sum "$ARCHIVO" > "$ARCHIVO.sha256"
find "$DESTINO" -name 'ti3062_02-*' -mtime +"$RETENCION_DIAS" -delete

logger -t respaldo-bd "OK $ARCHIVO ($(du -h "$ARCHIVO" | cut -f1))"
echo "Respaldo creado: $ARCHIVO"
