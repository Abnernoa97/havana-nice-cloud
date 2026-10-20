# HAVANA CLOUD — Android Native Engine 01

## Contract approved 20 October 2026

Keep the existing PWA **visual presentation** (all CSS, layout, typography, icons,
buttons, albums, visual gestures). The target engine is Android/Kotlin.
Do not substitute a Compose UI. Do not merge earlier PWA-only PR #38
or Compose prototype PR #37.

First executable native component: Android-owned, app-private, read-through
thumbnail bytes for **existing visible WebView image requests**, with the
same URLs, authentication cookies, layout and React event handlers. This
phase does not yet implement the native viewer, prefetch or offline gallery.

### Production protections

* Production `applicationId = com.havananice.cloud`; official debug and release
  variants have `NATIVE_GALLERY_ENGINE_ENABLED = false`. Existing behavior
  is unchanged even if compiled from this branch.
* Only `nativePilot` uses a separate Android package
  `com.havananice.cloud.nativepilot`, separate private data and separate
  cache and a distinct launcher title.
* No MediaStore, DCIM, public Gallery, DownloadManager, Google Drive
  or Cloudflare backend changes. No originals, videos or full photos saved.
* Never write to or delete existing offline/Media3/WebView/upload caches.
* Native cache is `context.cacheDir/hn-native-gallery-thumbs-pilot-v1`,
  48 MiB maximum, five-minute thumbnail TTL, max 3 MiB per item.
* Every native read requires the WebView's current same-origin Cookie header,
  and disk keys are scoped to SHA256(cookie string + exact thumbnail URL).
  Cookie contents/tokens are never persisted. Cookie changes prune only
  this new cache. Do not log URLs, tokens or filenames.
* Interception applies only to same-origin HTTPS GET
  `/api/media/<key>/thumbnail` requests, with image header/signature checks.
  Authorization errors, redirects, bad images, timeouts and exceptions all
  fall back to original WebView loading. No extra proactive Cloudflare calls.
* Never enable nativePilot build flag for production builds until measured,
  authenticated, verified and explicitly approved.

### Follow-up native pipeline

1. Measure request latency, memory and cache hit patterns in nativePilot,
   benchmark album scroll, and verify logout/account changes.
2. Opt-in bounded visible-neighbor native image prefetch (no unexpected
   Cloudflare traffic), existing photo zoom/gesture engine via Kotlin,
   photo bitmap decoding, cancellation, and activity lifecycle control.
3. Android-owned catalog indexing and native storage database for authorized
   metadata with version/receipt validation, preserving private cache,
   user-selected offline policy and rollback.
4. Repeat pixel comparison against original Android screenshot before any
   change to the official application.

This PR must stay DRAFT / unmerged and must not be released as the
official APK. It is an engine pilot, not a second visual application.

## 20 October 2026 — NativePilot slow gray thumbnails: field diagnosis

Observed in user's nativePilot screenshots: gallery album metadata, UI and
video play badges rendered quickly, but many photo and video thumbnails remained
gray. This is a **real pilot regression** and no speedup can be claimed.

Root-cause analysis of the first native pilot: its intercept handler blocked
until the entire cold image downloaded into memory (up to 3 MiB; upstream read
timeout 12s), then returned the WebView response. On non-200 statuses the
handler gave WebView `null`, making a second same-URL network fetch possible.
The original pilot's private 45-second cache TTL offered limited warm-hit reuse. Cloudflare /
network and unprepared server video thumbnails may still contribute; these
must be measured on-device before claiming a complete fix.

Changes in Engine 01 streaming pilot:
- Authenticated cold image requests return a live InputStream after only a
  tiny file-signature check. WebView begins consuming immediately.
- The response/body belongs to that stream and stays open until EOF or close.
- Private cache TTL in this pilot is now five minutes rather than 45 seconds;\n  session changes still invalidate it, and 48 MiB remains the storage bound.\n- Only complete images <=3 MiB are saved. Too-large images still display
  through WebView but are not saved in private Android storage.
- 401, 403, 404 and 5xx return their real HTTP status to the unchanged
  network-first PWA Service Worker; it still applies its offline fallback.
- Native interception excludes explicit `x-hn-offline-sync: 1` fetches.
- A mid-download session change cannot populate the new session's cache.
- No changes to layout, CSS, catalog, photos, originals, permissions or cloud.
- Tests cover first-chunk delivery, EOF-only caching, interrupted responses,
  size limits, original private-cache session/TTL protection.

Do NOT declare FPS/latency improvement until physical comparison against
stable 1.1.13; no scripts should write/move/delete originals during testing.
This is a draft pilot, not an approved production version.
