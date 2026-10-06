# HAVANA NICE CLOUD

Private multi-provider media cloud for HAVANA NICE.

## Production architecture

- GitHub: source code only. No photos, videos, OAuth tokens, or storage payloads.
- Cloudflare Workers: production runtime for the React PWA and backend API.
- Cloudflare Workers Builds: direct GitHub integration for deploys. GitHub Actions are not required.
- Storage providers: Google Drive first, then Cloudflare R2, Backblaze B2, and other legitimate providers.
- OAuth credentials and refresh tokens: backend-only secrets / encrypted server-side storage.
- Browser: never receives provider client secrets or long-lived refresh tokens.

## Google OAuth

The backend route is reserved at:

`/api/oauth/google/callback`

The exact authorized redirect URI must use the final Cloudflare production origin and match Google exactly.

The initial Google Drive scope is intentionally narrow:

`https://www.googleapis.com/auth/drive.file`

This allows the app to manage files used with HAVANA NICE CLOUD without requesting blanket access to every Drive file.

## GitHub Actions policy

No GitHub Actions workflow is included. Cloudflare's Git integration builds and deploys the app directly from `main`.
