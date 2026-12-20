#!/usr/bin/env bash
# Crea, una sola vez, la clave que firma el APK. La deja FUERA del proyecto y no la muestra.
set -euo pipefail
umask 077
carpeta="${1:-$HOME/Documents/Firma control-gastos}"
if [ -e "$carpeta" ]; then
  echo "Ya existe «$carpeta». No se cambió nada: con otra clave no podrías actualizar el APK instalado."
  exit 1
fi
mkdir -p "$carpeta"
cd "$carpeta"
openssl rand -hex 24 | tr -d '\r\n' > APK_CLAVE.txt
MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:4096 -sha256 -days 10000 -nodes \
  -subj "/CN=Control de gastos" -keyout temporal.pem -out certificado.pem 2> /dev/null
openssl pkcs12 -export -name control-gastos -inkey temporal.pem -in certificado.pem \
  -out firma.p12 -passout file:APK_CLAVE.txt
rm temporal.pem
openssl base64 -A -in firma.p12 -out APK_FIRMA_BASE64.txt
echo "Clave creada en: $carpeta"
echo "Guarda una copia de esa carpeta en un lugar privado. Si se pierde, no podrás actualizar el APK."
