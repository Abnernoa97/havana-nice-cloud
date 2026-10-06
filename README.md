# HAVANA NICE CLOUD

Private multi-provider media cloud for HAVANA NICE.

## Production architecture

- GitHub: source code only. No photos, videos, passwords, OAuth tokens, or storage payloads.
- Cloudflare Workers: React PWA plus private backend API.
- Cloudflare Workers Builds: direct GitHub integration. GitHub Actions are not required.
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

No GitHub Actions workflow is included. Cloudflare's Git integration builds and deploys from `main`.
