# HAVANA NICE CLOUD

Private multi-provider media cloud for HAVANA NICE.

## Architecture
- GitHub: source code only — no media or storage payloads.
- Storage provider layer: Google Drive, Cloudflare R2, Backblaze B2 and Oracle Object Storage.
- Central catalog will map each media object to its provider/account while keeping provider details invisible in the UI.
- Credentials are never committed to this repository.

## Current phase
Foundation only. Provider entries are placeholders until OAuth/API credentials are connected. No user media is moved or deleted during this phase.

## GitHub Actions policy
No GitHub Actions workflow is included. Builds/uploads must not use Actions as a media transport or archive.
