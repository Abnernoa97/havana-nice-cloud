# SN-10 — Restore the original HAVANA CLOUD interface

Acceptance: original Álbumes / Book interface is the only user-facing library, online or offline. Native storage is a data engine, not an alternative app.

- SN-10A: alternate activity removed from production navigation and manifest. Native queue, copies, credentials, SQLite catalog and upload implementation preserved.
- SN-10B: compile the existing frontend during APK build; include its static assets in the APK. Keep original HTTPS origin and legacy data; no runtime HTTP navigation for initial document. Disable old shell worker registration in bundled client without clearing stored media.
- SN-10C: original frontend reads exact native device proof for catalog admission, then shows the local catalog while server validation proceeds separately. Live authorization/revocation and mutations stay gated.

HOLD: no production worker/PWA changes, no APK distribution approved. Compile/packaging test and actual disconnected Android upgrade from 1.1.63 remain mandatory, including album covers, photos, videos, startup speed, native receipts, original UI after process death, reconnect and authorization revocation. Verify video playback and sync controls against device-owned receipts; do not claim they are complete from static tests.
