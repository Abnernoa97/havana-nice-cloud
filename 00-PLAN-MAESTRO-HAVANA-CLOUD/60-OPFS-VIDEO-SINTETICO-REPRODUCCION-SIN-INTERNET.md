# HAVANA CLOUD — Prueba física de video sintético OPFS

**Estado:** código probado y página de diagnóstico aislada **publicada** al 100 %. Prueba de reproducción y salto de tiempo en Samsung aún pendiente. HAVANA CLOUD de producción permanece en Worker 673.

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

## Publicación verificada · 06/11/2026

- [Abrir página HTTPS OPFS del Samsung](https://havana-cloud-opfs-qa.soloaplicaciones97.workers.dev/).
- Se actualizó **solamente** el Worker de QA `havana-cloud-opfs-qa`, versión **2**, ID `e9bb2d93-7fb8-45ea-a0e0-1dae130033e9`, deployment `844e7398-2cb8-4c2e-a93f-6bbe17f3f61b`, tráfico **100 %** confirmado en Cloudflare.
- Binding count **0**. Subdominio workers.dev activo, sin servicios externos.
- Código GitHub `85b85ca38d44c840ca5d95e757fe37939ad889f9`, [Actions 42156489978](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42156489978) **2/2 SUCCESS**.
- Producción HAVANA CLOUD confirmada SIN cambios: Worker **673**, ID `40291024-a71d-481c-8bcd-fcaaa2cddd78`, deployment `80fb4f30-aaf8-457c-a80a-4acdce14fced`, 100 %.
- El navegador de verificación externo no pudo abrir este dominio; Cloudflare sí confirma la ruta. La comprobación real de reproducción en Samsung la hará el propietario.
- Se mantiene el avance del Plan Maestro **19/80**; ningún punto de video reproducido se marca aún como finalizado.

## Resultados que hay que esperar del Samsung

Tras pulsar «Crear y guardar video», verificar `video.created`, `video.stored`, `video.exact` y un formato real en `video.mimeType`. Sin cerrar la pestaña, poner el dispositivo en modo avión, pulsar «Reproducir desde OPFS» y «Adelantar a 2 segundos»; esperar `video.played`, `video.playedOffline`, `video.seeked` y `video.error:null`. Cuando se termine, pulsar «Eliminar video de prueba» y confirmar `video.deleted:true`. Si alguno falla, registrar el error en vez de tacharlo.
