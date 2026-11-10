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

Los dos workflows activos son `havana-cloud-main-ci.yml` (sin despliegue automático) y `android-apk.yml` (Android). Las versiones de Cloudflare se promocionan de forma controlada. **Producción actual: Worker 858 (100 %, 10-Nov-2026 04:20:27 UTC); respaldo inmediato Worker 845. Plan estructural `App.tsx` 80/80 publicado**, fuente `e51d06bfd0f3591d4c31f70011aa46ff46c75256`, [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) 2/2 SUCCESS 197/197 + 131/131. **QA física Samsung/iPhone y retención Offline 24/48/72 h pendientes.** HAVANA CLOUD no comparte almacenamiento ni rutas con otras aplicaciones.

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
