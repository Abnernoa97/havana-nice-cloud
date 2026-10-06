# HAVANA NICE CLOUD

Private multi-provider media cloud for HAVANA NICE.

## Production architecture

- GitHub: source code only. No photos, videos, OAuth tokens, or storage payloads.
- Cloudflare Workers: production runtime for the React PWA and backend API.
- Cloudflare Workers Builds: direct GitHub integration for deploys. GitHub Actions are not required.
- Cloudflare Access: required before provider connections; the Worker refuses account routes without an authenticated Access identity.
- Durable Objects (SQLite): secure persistent account registry and Google refresh-token storage. Cloudflare encrypts Durable Object data at rest.
- Storage providers: Google Drive first, then Cloudflare R2, Backblaze B2, and other legitimate providers.
- Browser: never receives provider client secrets or long-lived refresh tokens.

## Google OAuth

Production callback:

`https://havana-nice-cloud.soloaplicaciones97.workers.dev/api/oauth/google/callback`

Google Drive scope:

`https://www.googleapis.com/auth/drive.file`

The callback exchanges the authorization code server-side, reads Drive account/quota metadata, and stores the refresh token only in the Durable Object.

## Runtime configuration

Dashboard variable:

- `GOOGLE_CLIENT_ID`

Dashboard secret:

- `GOOGLE_CLIENT_SECRET`

`keep_vars: true` preserves dashboard variables across Wrangler deployments. The secret is declared as required and is never committed.

## GitHub Actions policy

No GitHub Actions workflow is included. Cloudflare's Git integration builds and deploys the app directly from `main`.
