# HAVANA CLOUD — Prueba física de video sintético OPFS

**Estado:** código creado en GitHub, pendiente de pasar CI y publicar solo el Worker aislado de pruebas. Producción HAVANA CLOUD 673 sin alteraciones.

## Implementación y propósito
- Página existente `scripts/opfs-https-qa-worker.mjs` extendida con una tercera sección de prueba; no entra a Google Drive ni a la PWA.
- Un `canvas` de 96×96 dibuja cuadros artificiales durante ~4.3 segundos y `MediaRecorder` los codifica mediante el MIME que soporte el propio navegador (`video/mp4` o `video/webm`). Sin cámara, micrófono, archivos personales, red ni archivos en la galería.
- Solo al pulsar `Crear y guardar video` se escribe el archivo a `hn-opfs-synthetic-video-v1` dentro del OPFS exclusivo de la página de pruebas.
- Verificación física de tamaño y SHA-256 entre la grabación artificial y el archivo leído con `getFile()`.
- Fuente de reproducción: `File → Blob video/mp4 o video/webm → URL.createObjectURL()`. Se liberan URLs antes de reemplazar o eliminar.
- Botones separados para reproducir, adelantar a 2 segundos y borrar el directorio de prueba comprobando `NotFoundError`.
- Prueba offline válida: guardar con conexión, activar modo avión **sin cerrar ni recargar la pestaña**, reproducir y adelantar. Se registra si `navigator.onLine === false` en el momento de la reproducción.
- CSP de Worker independiente conserva `connect-src 'none'`, evita recursos privados, permite solamente video `blob:`. No crea Service Worker ni almacenamiento de fotos.
- **Límite:** MediaRecorder puede generar WebM en Samsung y MP4 en Safari; prueba viabilidad de reproducción OPFS del formato local, **NO prueba por sí sola el H264/MP4 del Google Drive ni videos grandes/Range**.
- Puntos 19–20 del Plan Maestro quedan sin marcar hasta QA físico de Samsung/iPhone; cuenta total 19/80.

## QA Samsung
1. Abrir el [diagnóstico HTTPS aislado](https://havana-cloud-opfs-qa.soloaplicaciones97.workers.dev/) en Chrome normal.
2. Baja a `3 · Reproducir video sintético offline`, pulsa `Crear y guardar video`.
3. Cuando confirme `Video guardado e íntegro`, **activa modo avión sin cerrar la página**.
4. Pulsa `Reproducir desde OPFS` y `Adelantar a 2 segundos`.
5. Capturar el informe `video` con `stored:true`, `exact:true`, `played:true`, `playedOffline:true`, `seeked:true`, `error:null`.
6. Vuelve a conectar internet y pulsa `Eliminar video de prueba`; verificar `deleted:true`.

**Nunca borrar caché de HAVANA CLOUD ni reinstalar PWA**.
