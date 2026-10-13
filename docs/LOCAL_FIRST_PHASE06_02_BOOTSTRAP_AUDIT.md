# HAVANA CLOUD 3 — Phase 06.2: Catalog SQL fast-path baseline

## Audited implementation

The authenticated `GET /api/bootstrap` route first reads `GoogleAccountStore.getCatalogRevision()` (single Durable Object storage key) and checks `If-None-Match`. A matching revision returns HTTP 304 **before** `listGoogleAccounts()`, `listFolders()`, and `listMedia()`. A change builds the full response. Revision is updated with `catalogChanged()` on relevant writes.

The client already persists the ETag alongside the snapshot in a single IndexedDB record when Smart Offline Sync opt-in is enabled. It can display the known gallery immediately while awaiting authenticated confirmation. A 304 cannot replace 401/403: server auth remains mandatory.

## Important limits

* HTTP 304 is not zero SQL cost: the DO revision lookup still accesses storage, and auth may also use reads.
* DO storage may already provide automatic caching. An additional application-level revision cache risks stale ETags under concurrent writes and would need rigorous consistency tests.
* Never cache private catalog responses in shared Worker/edge caches or across users.
* Neither 200/304 HTTP counters nor synthetic tests measure Cloudflare billed SQL rows. Measure the official analytics before claiming savings.

## Next safe changes

1. Baseline 200/304 rates and SQL reads in matching observation windows.
2. Trace multiple `loadPrivateData()` event sources and check overlapping requests.
3. Coalesce in-flight authenticated catalog refreshes while ensuring logout, upload, trash, restore, and forced reconciliation invalidate old results.
4. Only then evaluate SQL-side changes with complete mutation coverage and rollback.
5. Test separate devices, stale caches, 401/403, uploads, deletions, airplane mode, and resume.

This experimental PR adds **contract tests only**, with no production runtime changes.
