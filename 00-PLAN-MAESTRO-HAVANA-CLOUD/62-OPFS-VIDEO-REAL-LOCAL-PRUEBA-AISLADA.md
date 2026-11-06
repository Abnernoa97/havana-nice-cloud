# Prueba aislada de video real en OPFS

Se añadió a la página QA una sección 4 para seleccionar un MP4 o WebM **local** de hasta 30 MB. Se escribe en directorio OPFS exclusivo `hn-opfs-real-video-qa-v1`, con manifiesto SHA-256, lectura íntegra, reproducción y borrado explícito. No se sube el archivo a Cloudflare, Drive ni otros servidores; tampoco se toca la PWA oficial. Esta prueba usa un archivo elegido por el usuario; no descarga aún contenido de Drive.

## Prueba física pendiente

1. Abrir página QA con internet, seleccionar MP4 corto (5–20 MB) y pulsar **Guardar video elegido en OPFS**.
2. Comprobar informe `realVideo.stored:true`, `exact:true`.
3. Cerrar pestaña y volver a abrir la página con internet; pulsar **Recuperar video real** y comprobar `restored:true`.
4. Activar modo avión **sin cerrar la pestaña**; reproducir y adelantar manualmente en el reproductor.
5. Volver a conectar internet y pulsar **Borrar copia de prueba**. Verificar `deleted:true`.

No está validado físicamente hasta completar esta prueba. El tamaño máximo de 30 MB limita uso de memoria al calcular SHA-256. No usar material sensible para el ensayo.
