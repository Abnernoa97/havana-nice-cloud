# SN-10 — Restore the original HAVANA CLOUD interface

Acceptance: original Álbumes / Book interface is the only user-facing library, online or offline. Native storage is a data engine, not an alternative app.

- SN-10A: alternate activity removed from production navigation and manifest. Native queue, copies, credentials, SQLite catalog and upload implementation preserved.
- SN-10B: compile the existing frontend during APK build; include its static assets in the APK. Keep original HTTPS origin and legacy data; no runtime HTTP navigation for initial document. Disable old shell worker registration in bundled client without clearing stored media.
- SN-10C: original frontend reads exact native device proof for catalog admission, then shows the local catalog while server validation proceeds separately. Live authorization/revocation and mutations stay gated.

HOLD: no production worker/PWA changes, no APK distribution approved. Compile/packaging test and actual disconnected Android upgrade from 1.1.63 remain mandatory, including album covers, photos, videos, startup speed, native receipts, original UI after process death, reconnect and authorization revocation. Verify video playback and sync controls against device-owned receipts; do not claim they are complete from static tests.

## Candidate 1.1.64 — exact combined acceptance gate
- Source: `bd4fc389a45262a35f7f5805f73cf6f8c8c9e158`. Android CI 52891906460, original UI emulator 52891906428; signed artifact is blocked unless both pass.
- Original app UI is bundled and rendered on-device. Synchronized photo previews, thumbnails, compressed video copies and catalog use the private Android store; network is required for new sync or remote actions, not local reads. The PWA and backend are not deployed by this build.
- Native queue control owns phone downloads; retains verified copies, supports pause/resume and exact catalog proof. Existing synchronized copies remain in place on an in-place update. Local UI stays admitted during failed web transport, while explicit device credential rejection still revokes access.
- Preserve original package and signing certificate; Android versionCode 66. No uninstall, data clear, or public release. Physical Samsung acceptance remains pending.
