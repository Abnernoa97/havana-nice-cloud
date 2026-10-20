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
  48 MiB maximum, 45-second thumbnail TTL, max 3 MiB per item.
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
