# SN-10 — Restore the original HAVANA CLOUD interface

Acceptance: original Álbumes / Book interface is the only user-facing library, online or offline. Native storage is a data engine, not an alternative app.

This reversible checkpoint removes the alternate activity from production navigation and the manifest. It preserves the native queue, media files, credentials, catalog and upload implementation. The historical Android native library remains source-only for storage tests. No production worker or PWA changes. No APK distribution approved at this checkpoint.

Outstanding before the next same-signer upgrade: package the existing frontend and all required static assets with the APK; consume the device-owned catalog proof and local media receipts through the original interface, with no network dependency for previously synchronized data; preserve existing upload/auth security; prove airplane-mode cold start, return from background, existing 1.1.63 data upgrade, folders/album covers/photos/videos and reconnect without alternate interface. The legacy remote URL is still present at this intermediate checkpoint; do not distribute it as offline-ready.
