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

Los dos workflows activos son `havana-cloud-main-ci.yml` (sin despliegue automático) y `android-apk.yml` (Android). Las versiones de Cloudflare se promocionan de forma controlada. **Producción actual: Worker 899 (100 %, 11-Nov-2026); respaldo inmediato Worker 868. Plan estructural `App.tsx` 80/80 publicado**, fuente `e51d06bfd0f3591d4c31f70011aa46ff46c75256`, [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) 2/2 SUCCESS 197/197 + 131/131. **QA física Samsung/iPhone y retención Offline 24/48/72 h pendientes.** HAVANA CLOUD no comparte almacenamiento ni rutas con otras aplicaciones.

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

## VIDEO · Original Google Drive sin conversión (10-Nov-2026)

- **Producción actual:** Worker **868** (`46bf78be-53a2-4a72-b052-5f00b7a2f246`), restaurado al **100 %** a las **00:38:03 UTC del 11-Nov-2026**, deployment `f3304d81-899a-47ae-ba25-b65ec7567c27`; `/api/health` **200 OK**. Fuente original preexperimento `03d86f76b5569d8cb9245cbafe98990c225d9030`.
- **Reproducción:** se reproduce directamente el archivo ORIGINAL alojado en Google Drive por streaming. En la galería se siguen viendo miniaturas rápidas. En el visor web no se precarga el original hasta pulsar reproducir; la reproducción nativa Media3 sigue su ruta existente.
- **Reversión solicitada:** se eliminó del código la función experimental de conversiones WebM/720p, subida de copias ligeras, catálogo `video-preview:`, botones y rutas API asociadas. No hay generación automática ni manual de nuevas versiones reducidas.
- **Protegido:** Google Drive original, descarga original, Audio hasta 10 GB, fotos, OPFS, caché del teléfono, Android nativo, R2 de otra app, secrets y bindings. No se solicitó borrar archivos de Google Drive.
- **Historial:** Worker 891 quedó sin tráfico (0 %); Worker 868 fue restaurado antes de la actualización AUDIO y permanece como respaldo. La prueba de video ligero fue anulada antes de pruebas reales en dispositivo.


## AUDIO · Selección larga, Detalles y Papelera (11-Nov-2026)

- **Producción:** Worker **899** (`d06a314f-dba7-44be-b994-a0ed69c627d5`) al 100 %, deployment `ef413ff7-3f31-4282-88f6-02194902ac62`, servidor `/api/health` 200 OK. Respaldo Worker 868.
- **Gestos:** una pulsación prolongada selecciona MP3 y abre la barra contextual **DESCARGAR / MOVER / BORRAR**, igual que la galería. Toque normal mantiene la reproducción. Arrastrar a carpetas sigue disponible si el dedo se mueve después de seleccionar.
- **Detalles:** panel con las mismas clases visuales que Fotos y Videos: nombre, cuenta Google Drive, ubicación, tamaño, carpeta y fecha.
- **Borrado:** `POST /api/audio/delete` marca registros AUDIO como `trashedAt`, no llama a Google Drive DELETE; la Papelera AUDIO permite listar y restaurar. Archivos borrados dejan de aparecer en AUDIO y de reproducirse, pero los originales siguen intactos en Drive.
- **Descarga:** usa ruta autenticada del MP3 original, header de adjunto y el mismo puente Android DownloadManager cuando está disponible.
- **Aislamiento:** no se cambió APK Android, OPFS, R2, archivos originales ni lógica de Fotos y Videos. Únicamente las etiquetas configurables de los dos paneles visuales existentes permiten reutilizarlos desde AUDIO sin crear duplicados de UI.
- **QA:** compilación Cloudflare completada correctamente para commit `8ac71166176b0702db6d68173672c9dc17deb06d`; verificación independiente del flujo, rutas y selectores AUDIO sin CSS huérfano. **GitHub Actions no completó su suite:** los últimos jobs fallaron antes de iniciar (cero pasos / sin logs), de modo que no debe afirmarse CI aprobado. Se requiere prueba táctil en el dispositivo para cerrar validación del usuario.
