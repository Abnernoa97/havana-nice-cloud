# HAVANA CLOUD 3 — Safe release gate (LOCAL FIRST 05.3–06.6)

## Verified deployment architecture

The repository README says **Cloudflare Workers Builds deploys `main` automatically**. `wrangler.jsonc` names the production Worker `havana-nice-cloud` with `GoogleAccountStore` SQLite Durable Object. The production callback is bound to its real Worker. Consequently merging PR #27 into `main` may publish directly without a GitHub Actions deploy.

## Current validated candidate

Branch: `experimental-local-first-integrated-validation` (draft PR #27).
Automated integrated workflow: last run green as observed in GitHub Actions on 2026-10-13. This validates tested code/build only, not actual client-side offline behavior or SQL savings.

### Before a real staging preview

- A preview must have a **distinct Worker name, dedicated DO binding/storage, distinct hostname and separate OAuth credentials/callback**; do not point staging at the production Durable Object namespace or real Drive records.
- Never copy production secrets/tokens into public GitHub or preview artifacts.
- Do not invoke `npm run deploy` using the current `wrangler.jsonc`: it targets the production worker.
- If the goal is to test the **existing production photo catalog**, a separate staging environment cannot do this without explicit, secure authorization; use synthetic seeded data until a controlled rollout plan is approved.
- Browser-only build/automated synthetic tests are permitted against experimental branches and do not access production storage.
- Confirm Cloudflare automatic build settings and preview deployment isolation in the Cloudflare account before any remote preview is created. GitHub repo configuration alone cannot prove the Cloudflare dashboard's actual settings.

## Physical test after a safe deployment exists

Samsung:
1. Open the controlled preview; verify only synthetic/test media are shown.
2. Open albums, navigate thumbnails, swipe previews, back navigation.
3. Restore a synthetic test photo and verify its real backend state, never use production content as disposable test data.
4. Compare visible catalog before/after controlled synchronization.

Vivo:
1. With test photos synchronized, enable airplane mode and confirm cached thumbnails/previews remain available in the test build.
2. Reopen and reconnect to check recovery, without modifying the visible phone Gallery.
3. Leave video decoding unchanged.

## Exit requirements

CI green on exact candidate; isolated preview verified; no production data access; manual phone acceptance; rollback reviewed; user permission for promotion to main. Until then **DO NOT MERGE PR #27**.
