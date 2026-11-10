# HAVANA NICE CLOUD

Private multi-provider media cloud for HAVANA NICE.

## Production architecture

- GitHub: source code only. No photos, videos, passwords, OAuth tokens, or storage payloads.
- Cloudflare Workers: React PWA plus private backend API.
- Cloudflare Workers Builds: GitHub `main` compiles y sube versiones sin publicarlas automáticamente.
- GitHub Actions: prueba TypeScript/React/Worker/Offline/Drive y compila Android solo cuando procede.
- Private app login: one server-side access password stored only as the Cloudflare secret `APP_ACCESS_PASSWORD`.
- Session: signed HttpOnly + Secure + SameSite=Lax cookie.
- Login protection: failed attempts are rate-limited in the Durable Object.
- Durable Objects (SQLite): persistent Google account registry and refresh-token storage.
- Storage providers: Google Drive first, followed later by R2, Backblaze B2 and other legitimate providers.

## Runtime secrets and variables

Cloudflare dashboard variable:

- `GOOGLE_CLIENT_ID`

Cloudflare dashboard secrets:

- `GOOGLE_CLIENT_SECRET`
- `APP_ACCESS_PASSWORD`

The access password is deliberately not stored in GitHub.

## Google OAuth

Production callback:

`https://havana-nice-cloud.soloaplicaciones97.workers.dev/api/oauth/google/callback`

Scope:

`https://www.googleapis.com/auth/drive.file`

The Worker exchanges the authorization code server-side, reads Drive identity/quota metadata, and stores the refresh token only in the Durable Object.

## GitHub Actions policy

Los dos workflows activos son `havana-cloud-main-ci.yml` (sin despliegue automático) y `android-apk.yml` (Android). Las versiones de Cloudflare se promocionan de forma controlada. **Producción actual: Worker 891 (100 %, 10-Nov-2026 22:56:06 UTC); respaldo inmediato Worker 868. Plan estructural `App.tsx` 80/80 publicado**, fuente `e51d06bfd0f3591d4c31f70011aa46ff46c75256`, [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) 2/2 SUCCESS 197/197 + 131/131. **QA física Samsung/iPhone y retención Offline 24/48/72 h pendientes.** HAVANA CLOUD no comparte almacenamiento ni rutas con otras aplicaciones.

## Publicación controlada de AUDIO · 10-Nov-2026 (UTC)

- **Producción:** Worker **845**, `9c8641ab-806e-43ee-963c-ae93a69b8442`, al **100 %**. Despliegue `5eb72024-87d2-4077-b1fc-05db50fb2d37` a las **03:38:32 UTC**.
- **Fuente compilada por Cloudflare Workers Builds:** commit `9929c1824851c750d55a4078d023e1c608541a2f` (compilación exitosa). El siguiente commit en main, `f5741a32ff50647ee562a08b18be174b38f6ac29`, modificó solamente documentación y tests; el código ejecutable es el mismo.
- **Pruebas previas:** [GitHub Actions #42749630277](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42749630277), ambos trabajos exitosos. Compatibilidad, assets/CSP, siete bindings, DO SQLite y handlers sin cambios respecto a 839.
- **Verificación posterior:** el listado de despliegues confirma Worker 845 al 100 %; `GET /api/health` respondió **200** y `ok:true` mediante Cloudflare Browser Rendering. Las solicitudes adicionales de navegador público recibieron **429 por cuota del servicio de pruebas**, no del Worker; siguen pendientes.
- **Rollback sin alterar datos:** crear un nuevo despliegue Cloudflare de `havana-nice-cloud` al **100 %** de Worker **839**, `20eb3ac9-7460-43a8-9502-12f9830e0558`. Revierte código y assets, **no** los datos persistentes de Durable Objects/Google Drive.
- **QA manual:** subir MP3 desde Chrome/PWA, crear carpetas/subcarpetas, arrastrar MP3, reproducir/pausar, navegar Atrás y verificar foto/video. La APK no tiene selector nativo de MP3; no se modificaron OPFS ni Service Worker.

## AUDIO · Carpetas editables y portadas (publicado 10-Nov-2026)

- **Producción:** Worker **858** (`a408c0cd-178b-4af3-ab36-20dc7bf010f5`), promoción 100 % a las 04:20:27 UTC. Despliegue `544a6f55-46c2-4072-b689-f04d7bb162a7`.
- **Fuente y validación:** main `59ecc11a98f70dff8c2e8b74efef79991e9e1eec`, Workers Builds exitoso (`ead38026-83ca-46a9-a193-a76d20fea23c`) y [CI #42755000653](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42755000653) con 2/2 jobs SUCCESS, incluyendo Chromium sintético móvil y escritorio.
- **Funciones:** tres puntos por carpeta de AUDIO: cambiar nombre, reubicar con protección de ciclos, portada tomada del catálogo de fotos existente (sin duplicar archivos), quitar portada, eliminar árbol virtual manteniendo MP3 y reubicándolos en la carpeta superior. Subidas tardías a carpetas borradas caen en raíz de AUDIO.
- **Confirmaciones:** nueva versión al 100 % del tráfico; `GET /api/health` respondió HTTP 200 tras el despliegue. Sin cambios de las siete vinculaciones, configuración de assets, DO, Android, OPFS ni Service Worker.
- **Reversión segura:** desplegar Worker **845** (`9c8641ab-806e-43ee-963c-ae93a69b8442`) al 100 %; revertir una versión no revierte los datos en Durable Objects ni elimina fotos o MP3.
- **QA física restante:** probar los tres puntos, portada, mover, renombrar, borrar y volver atrás en Chrome/PWA y Samsung con una carpeta de prueba, además de confirmar Fotos/Videos. No declarar QA física completada a partir de Chromium sintético.

## AUDIO · Menú ⋮ dentro de la carpeta (10-Nov-2026)

- **Producción:** Worker **860** (`fa5a40c1-f780-4fd2-bd8d-8bace79bcae4`) al **100 %**, despliegue `a8202cf8-51b9-4a81-a3b4-a267b83c8c74` a las **04:34:29 UTC**.
- **Código y pruebas:** commit `c2b1ca000094195f4f4dcd791b7ce339857e87f7`, Cloudflare Workers Builds exitoso; [GitHub Actions #42756515320](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42756515320), **2 de 2** aprobadas, incluido Chromium con datos sintéticos.
- **Interfaz:** las carpetas de Audio no muestran ⋮ en las carátulas. Solo cuando se entra en una carpeta aparece un botón ⋮ discreto arriba a la derecha que abre las acciones existentes: renombrar, mover, portada y borrar.
- **Navegación:** tras borrar la carpeta abierta se vuelve a la carpeta superior real; el único listener de App corrige entradas antiguas que apunten a carpetas eliminadas. Se conservan todos los MP3.
- **Infraestructura protegida:** siete bindings, assets/CSP, compatibilidad, Google Drive, OPFS, fotos/videos y APK sin cambios. `GET /api/health` devolvió **200**, `ok:true` tras el despliegue.
- **Rollback:** Worker **858** (`a408c0cd-178b-4af3-ab36-20dc7bf010f5`) al 100 %. No revierte datos almacenados.
- **Prueba física pendiente:** comprobar en Samsung/Chrome la posición y discreción del ⋮ dentro de la carpeta, así como las opciones, portada y navegación.

## Android 1.1.16 · MP3 desde React (10-Nov-2026)

- **React publicado:** Worker **864** (`64089db6-a25c-4095-8255-4fc78200b03c`), despliegue `58dec53c-fb8a-4c04-a1c9-b503954315c9`, al 100 % a las **04:55:45 UTC**. La respuesta privada de salud `/api/health` dio HTTP 200 con `ok:true`. Respaldo: Worker **860**.
- **Código auditado:** fuente `96b8660e6f7dd6da3aed6a777e74791ecca36337`, compilación de Cloudflare exitosa; [CI principal](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42758618601) con 2 de 2 trabajos aprobados.
- **Android actualizado sin cambiar de aplicación:** `applicationId=com.havananice.cloud`, `versionCode=18`, `versionName=1.1.16`, compilado en [Android APK](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42758361714) (SUCCESS). Firma de depuración estable a través de `.ci/debug.keystore.b64`, preservando la posibilidad de actualizar instalaciones con esa misma firma.
- **MP3:** en React, `+ → SUBIR AUDIO` llama a su único `<input type=file accept=.mp3,audio/mpeg>`; Android 1.1.16 implementa únicamente `WebChromeClient.onShowFileChooser` para ese tipo, usa `OpenDocument()` del sistema y devuelve un URI `content://` con nombre `.mp3`. React conserva su protocolo original `/api/audio/upload/session` y `/api/audio/upload/chunk` con progreso y registro confirmados.
- **Compatibilidad:** la APK antigua no declara `supportsAudioPicker()`: la web muestra `SUBIR AUDIO (ACTUALIZA APP)` y ofrece Chrome; no abre un selector inoperante. Las subidas nativas de fotos/videos conservan su contrato, `UploadStore` y `UploadWorker`, sin mezclar sesiones.
- **Entrega:** la descarga oficial mediante GitHub Release conserva el control manual `workflow_dispatch`. El workflow de Android adjunta además un artefacto APK de prueba a cada compilación de código Android, sin publicar automáticamente la Release.
- **Pendiente:** instalar APK 1.1.16 en Samsung y comprobar picker, cancelación, selección válida e inválida, progreso, subida dentro de carpeta, reabrir y reproducir; probar Fotos/Videos y Atrás. Esta validación física no la sustituyen CI/Chromium.

## AUDIO · Límite explícito por archivo de 10 GB (10-Nov-2026)

- **Producción:** Worker **867** (`649228c4-bf8b-4466-873c-41fab4417fd7`) al **100 %**, despliegue `a579f58c-f20e-4cd8-94f4-d5da59b11762` a las **06:36:35 UTC**; estado `/api/health` **200**, `ok:true`.
- **Fuente y validación:** commit `a0145943f45f14752e88d49b2fc10f96ec5fdabc`, compilación Cloudflare exitosa, [CI #42769404257](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42769404257) con **2 de 2 trabajos aprobados**.
- **Tamaño real:** máximo **10,000,000,000 bytes por MP3** (10 GB decimales) en admisión React y Worker; se valida sin crear sesiones de Google Drive para archivos mayores. La UI muestra GB para archivos grandes.
- **Transporte:** fragmentos AUDIO reanudables de **8 MiB** para reducir peticiones, manteniendo **4 MiB** en el protocolo visual/gallery. Fragmentos muy por debajo de límites de Cloudflare y del máximo de memoria; el archivo íntegro no se lee en memoria ni se almacena en caché local.
- **Límite físico independiente:** se exige al menos el tamaño del archivo disponible **dentro de una sola cuenta Google Drive**; 10 GB no se reparten entre cuentas de 15 GB. No hay garantía de subida completa si el navegador se cierra, Android suspende la sesión o la red cae por un período largo; no se añadió continuidad persistente entre reinicios.
- **Sin actualizar APK:** la actualización funciona desde Chrome/PWA. El usuario ha decidido conservar su Android nativo instalado y acumular mejoras para otra actualización futura; no se instaló ni se modificó la APK, las cachés ni OPFS.
- **Reversión:** Worker **864** (`64089db6-a25c-4095-8255-4fc78200b03c`) al 100 %. El cambio de versión no revierte los archivos persistentes.

## VIDEO · Vista inicial ligera sin OPFS (10-Nov-2026)

- **Producción:** Worker **868** (`46bf78be-53a2-4a72-b052-5f00b7a2f246`) al **100 %**, deployment `8bb4dbb1-2014-423c-8989-209388855bf4` a las **06:59:34 UTC**; `/api/health` responde **200**, `ok:true`.
- **Fuente y QA:** commit `03d86f76b5569d8cb9245cbafe98990c225d9030`, [CI #42771920183](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42771920183) con **2/2 aprobados**; prueba permanente en `tests/viewer-media-carousel-owner.test.mjs`.
- **Cambio:** el video HTML5 del visor web conserva el mismo `poster` miniatura cacheada en Cloudflare, pero deja de cargar bytes del original al abrir (`preload=none` en video online); inicia el stream auténtico de Drive cuando se pulsa Play. La carga OPFS offline conserva su política anterior `preload=auto` y no está implicada en la optimización online.
- **Limitación honesta:** **no se ha generado video 720p ni compresión real de reproducción**. La reducción en peso exige transcodificación. Media Transformations admite solo fuentes de menos de **100 MB** y clips de **hasta 60 s**, por lo que no sirve como solución general. Cloudflare Stream admite HLS adaptativo para videos completos pero factura minutos almacenados/reproducidos. La API Stream de la cuenta devolvió **HTTP 403** por permisos actuales; no se activó un producto de pago ni se duplicaron videos.
- **Preservado:** APK/Media3 nativa, Google Drive original, fotos, OPFS, cachés locales, claves/secretos, Durable Object schema y 7 bindings. Respaldo Worker **867** (`649228c4-bf8b-4466-873c-41fab4417fd7`).
- **Pendiente para lograr el objetivo completo:** autorización de uso de Stream, permisos API adecuados y decisión explícita sobre el coste. Solo entonces implementar ingest seguro desde Drive privado a Stream, asociación por ID, token firmado, 720p/HLS preferente, fallback al original y descarga del original.

## VIDEO · Copias ligeras 720p a Google Drive sin OPFS ni coste adicional (10-Nov-2026)

- **Producción:** Worker **891** (`ee0ad09b-a09b-4f4c-b2d0-db746ee33e57`), desplegado **100 %** con ID `047f3841-d7ce-46cb-94be-30ba5be2f9d1` a las **22:56:06 UTC**; `/api/health` **200** y `ok:true`. Respaldo inmediato Worker 868.
- **Validación:** fuente de Cloudflare `48fb79db79f66eec8ec639bb0c599e39c36e2967`, [CI #42917972830](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42917972830) **2/2 SUCCESS**. El último commit `c68457ef93238af7ad013bfe0e720e0698cfaa48` modificó **solo** `tests/cloud-video-preview.test.mjs`, [CI #42918665324](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42918665324) **2/2 SUCCESS**; el ejecutable publicado es el mismo.
- **Operación:** desde el detalle de un video, `CREAR VERSIÓN LIGERA · 720P` genera localmente en primer plano WebM de altura máxima 720p usando el codificador compartido, con botón Cancelar y progreso de compresión y subida. Los navegadores incompatibles no generan la versión y conservan el original.
- **Almacenamiento:** crea una copia WebM privada de máximo 192 MiB en la **misma cuenta Google Drive del original**, después de validar capacidad libre, por fragmentos de 4 MiB. El catálogo de previsualizaciones tiene namespace propio `video-preview:`; la versión reducida se oculta de la cuadrícula visual. No se modifican ni el archivo original, ni las carpetas de Fotos y Videos, ni sus descargas originales.
- **Reproducción:** una previsualización disponible y asociada al mismo ID/tamaño/revisión del original se prefiere en el visor React y mediante la URL que recibe Media3 cuando la aplicación está online. En ausencia de versión ligera, la reproducción normal conserva la ruta original. En modo offline, la política OPFS existente permanece intacta, sin dependencia nueva.
- **Sin cargos nuevos:** no se contratan Cloudflare Stream/Media Transformations, no se usa R2, ni se crea un proceso backend de transcoding. Solo se usa la infraestructura Worker y el espacio gratuito de Drive ya conectado. Se aplican cuotas y límites del proveedor; no se garantiza gratuidad si un plan existente ya incurre en cargos por excedentes.
- **Rendimiento:** el conversor y el módulo de subida son dinámicos: solo se cargan al solicitar creación, y el panel de detalles se importa bajo demanda. Se conserva el presupuesto de JavaScript inicial existente.
- **Limitaciones:** la conversión requiere mantener la página abierta durante la duración del video, necesita soporte `captureStream` y `MediaRecorder` WebM, y por seguridad rechaza resultados de más de 192 MiB. **No todos los videos se convierten automáticamente**. No se ha probado una conversión completa en el Samsung/iPhone real; primero validar generación, reproducción, descarga original y recuperación ante cancelación en dispositivo.
- **Protegido:** APK instalada sin reinstalación, OPFS, cachés del teléfono, Audio, fotos, R2 de Havana App V2 y todos los bindings/secretos de Cloudflare.
