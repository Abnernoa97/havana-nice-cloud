#!/usr/bin/env bash
set -euo pipefail

# Optional, LOCAL ONLY. Preserves the original Google Drive file unchanged.
# Usage: bash scripts/make-compatible-mp4.sh "20260726_125627.mp4"
# Creates: "20260726_125627_compatible.mp4" in the same local folder.
if [[ $# -ne 1 || ! -f "$1" ]]; then
  echo 'Uso: bash scripts/make-compatible-mp4.sh archivo_original.mp4' >&2
  exit 2
fi
command -v ffmpeg >/dev/null || { echo 'ERROR: falta FFmpeg en la computadora.' >&2; exit 2; }
if ! ffmpeg -hide_banner -filters 2>/dev/null | grep -q ' zscale '; then
  echo 'ERROR: FFmpeg necesita el filtro zscale para convertir HDR a SDR correctamente.' >&2
  exit 2
fi
src="$1"
case "$src" in
  *.[mM][pP]4) out="${src%.[mM][pP]4}_compatible.mp4" ;;
  *) echo 'ERROR: el archivo original debe ser MP4.' >&2; exit 2 ;;
esac
if [[ -e "$out" ]]; then
  echo "ERROR: no se sobrescribe el archivo existente: $out" >&2
  exit 2
fi
echo "Original conservado: $src"
echo "Creando MP4 compatible H.264 SDR: $out"

ffmpeg -hide_banner -nostdin -n \
  -i "$src" \
  -map 0:v:0 -map 0:a:0? \
  -vf "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,scale=w=1280:h=720:force_original_aspect_ratio=decrease:force_divisible_by=2" \
  -c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p \
  -profile:v high -level:v 4.0 -maxrate 3M -bufsize 6M \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -c:a aac -b:a 128k \
  -movflags +faststart \
  "$out"

echo "Listo: $out"
echo 'Sube este MP4 compatible a la MISMA carpeta/cuenta Google Drive y vincúlalo desde Detalles del video original.'
