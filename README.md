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

Los dos workflows activos son `havana-cloud-main-ci.yml` (sin despliegue automático) y `android-apk.yml` (Android). Las versiones de Cloudflare se promocionan de forma controlada. **Producción: Worker 638 (100 %, 05-Nov-2026 07:58:24 UTC); respaldo Worker 623. Plan estructural `App.tsx` 80/80 publicado**, fuente `e51d06bfd0f3591d4c31f70011aa46ff46c75256`, [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) 2/2 SUCCESS 197/197 + 131/131. **QA física Samsung/iPhone y retención Offline 24/48/72 h pendientes.** HAVANA CLOUD no comparte almacenamiento ni rutas con otras aplicaciones.
