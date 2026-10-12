# HAVANA CLOUD 3: manual AI analysis and gallery diagnostics

Branch: `experimental-manual-ai-gallery-telemetry`.

## Behavior
- `Similares` and `Calidad` retain their existing `ANALIZAR` buttons. `Analizar todo` still triggers its complete run.
- The old 15-second foreground-start and 90-second repeating `runAiVisualScan(12)` are removed. Stored fingerprints and semantic CLIP vectors are left untouched.
- Opening photos, refreshing online/offline catalogs, and manual Smart Offline Sync remain otherwise unchanged. No Android APK install or Durable Object schema migration is required.
- The Google Drive auto-sync path has **not** been redesigned in this change; it can still run outside the AI hub. Any further high quota consumption must be measured before attributing it.

## Diagnostics
- `bootstrapRequests` = browser fetches to `/api/bootstrap`.
- `bootstrapNotModified` = HTTP 304, a valid local ETag matches, so the backend does not traverse full lists.
- `bootstrapFullResponse` = other HTTP 2xx (currently 200), requiring accounts/folders/media retrieval.
- `bootstrapWithoutEtag` = fetch was issued without a known local ETag. This may be normal before the first valid snapshot and if offline is disabled.
- `bootstrapFailed` = fetch unavailable or non-2xx/non-304; don't infer it read zero rows.
- Gallery miniatures/previews/originals = completed `PerformanceResourceTiming` resource entries in the main page with `initiatorType=img|video` and matching `/api/media/{key}/{thumbnail|preview|content}` paths. These include cache hits and may be unavailable/incomplete on some WebViews. Native Media3 requests, worker-origin requests, and requests made on the **other phone** are NOT observed.
- Counters persist only a UTC day's counts in the existing `localStorage` diagnostic key. No file keys, names, URLs, photo content or tokens are saved.
- `PerformanceObserver` is passive and does not cause HTTP requests. Writes batch after approximately 3 seconds to prevent Android scrolling lag.
- GraphQL Rows Read/Written in Perfil remain the authoritative Cloudflare account metrics. Device counters cannot prove how many SQL rows any individual request read.

## Validation before declaring quota savings
1. Open gallery on a single device, leave AI modules paused and inspect the initial counters.
2. Open 10 photos, return to Perfil and view the resource counters. Do not infer per-image SQL billing from those counters.
3. Compare `bootstrapNotModified` and `bootstrapFullResponse`. A high number of full responses while catalog unchanged warrants reviewing catalog version churn / Drive auto-sync.
4. Wait for Cloudflare Analytics reporting lag, compare billed SQL rows across controlled periods, and consider all phones on the account.
