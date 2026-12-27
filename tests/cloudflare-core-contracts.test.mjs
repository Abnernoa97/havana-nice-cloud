import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// These are source-level safeguards migrated from two isolated branch workflows.
// Production build, strict frontend+Worker types and synthetic unit tests run in
// havana-cloud-main-ci.yml; this file preserves the previously unique guards.

const backend = readWorkerImplementation();
const panel = readFileSync('src/features/profile/CloudflareUsage.tsx', 'utf8');

test('quota refresh changes catalog revision only when account quota changes', () => {
  const start = backend.indexOf("if (url.pathname === '/api/google/accounts/refresh'");
  const end = backend.indexOf("if (url.pathname === '/api/google/upload/fast'", start);
  assert(start > 0 && end > start, 'expected Google account refresh route');
  const refresh = backend.slice(start, end);
  assert(refresh.includes('if (googleQuotaChanged(account, nextQuota)) {'));
  assert(refresh.includes('observations.push({ account, next: nextQuota });'));
  assert(refresh.includes('await store.applyGoogleQuotaObservations(observations.slice(offset, offset + 64));'));
  assert(!refresh.includes('await store.upsertGoogleAccount('), 'no stale per-account replacement');
  const commitStart=backend.indexOf('  async applyGoogleQuotaObservations(');
  const commitEnd=backend.indexOf('  async listGoogleAccounts(',commitStart);
  const commit=backend.slice(commitStart,commitEnd);
  assert(commitStart>0&&commitEnd>commitStart);
  assert(commit.includes('this.ctx.storage.transaction(async tx =>'));
  assert(commit.includes('mergeGoogleQuotaObservation(records.get(key), account, next)'));
  assert(commit.includes('if (!Object.keys(writes).length) return null;'));
  assert(commit.includes('await tx.put(writes);'));
  assert.equal((commit.match(/await tx.put\(CATALOG_REVISION_KEY,/g)||[]).length,1);
  assert(commit.includes('if (changed) {'));
  assert(commit.includes('this.catalogRevisionJournal.record(changed.from, changed.to, { media: [], accounts: changed.accounts });'));
  assert(commit.includes('this.notifyCatalogChanged();'));
  assert(!refresh.includes('await store.updateMedia('), 'refresh must not mutate media');
  // Current contract is the header-aware helper, replacing a historical
  // direct string comparison; separate conditional-header tests cover it.
  assert(backend.includes('clientHasCurrentCatalogVersion(request.headers, etag)'));
  assert(backend.includes("return new Response(null, { status: 304"));
});

test('thumbnail legacy-trash fallback has exactly one backend owner and three guarded callers', () => {
  const start = backend.indexOf("const mediaThumbnailMatch = url.pathname.match(");
  const end = backend.indexOf("if (url.pathname === '/api/media/register'", start);
  assert(start > 0 && end > start, 'one thumbnail route before media registration');
  const route = backend.slice(start, end);
  assert.equal((route.match(/legacyTrashedImageFallback = async/g) || []).length, 1);
  assert.equal((route.match(/await legacyTrashedImageFallback\(\)/g) || []).length, 3);
  assert.equal((route.match(/LEGACY-ORIGINAL/g) || []).length, 1);
  assert.equal((route.match(/alt=media/g) || []).length, 1);
  assert(route.includes("!media.trashedAt || !media.mimeType.startsWith('image/')"));
  assert(route.includes("'cache-control': 'private, max-age=3600'"));
  assert(route.includes("return json({ error: 'thumbnail_metadata_failed' }"));
});

test('edge thumbnail version key separates modified Drive media without multiplying retries', () => {
  const start = backend.indexOf('const requestedVersion = url.searchParams.get(\'v\');');
  const end = backend.indexOf('const cachedThumbnail = await thumbnailCache.match(thumbnailCacheKey);', start);
  assert(start > 0 && end > start, 'expected single version-aware thumbnail cache key');
  const snippet = backend.slice(start, end);
  const cacheKey = query => vm.runInNewContext(snippet + '\nthumbnailCacheKey.url', {
    url: new URL('https://havana.test/api/media/media-1/thumbnail' + query),
    mediaKey: 'media-1', Request, encodeURIComponent,
  });
  const old = 'https://havana.test/__hn_thumb_cache/media-1';
  assert.equal(cacheKey(''), old, 'legacy clients retain stable cache key');
  assert.equal(cacheKey('?retry=3'), old, 'legacy retries do not fork edge cache');
  const first = cacheKey('?v=2026-10-10T10%3A00%3A00Z');
  const updated = cacheKey('?v=2026-11-04T10%3A00%3A00Z');
  assert.notEqual(first, old);
  assert.notEqual(first, updated, 'new catalog version must not serve old thumbnail');
  assert.equal(first, cacheKey('?v=2026-10-10T10%3A00%3A00Z&retry=6'),
    'retry does not allocate a second edge copy');
  assert.equal(cacheKey('?v=' + 'x'.repeat(129)), old, 'oversize version falls back to bounded key');
  const thumbnail = readFileSync('src/features/gallery/GalleryThumbnail.tsx', 'utf8');
  assert(thumbnail.includes("encodeURIComponent(item.driveModifiedAt || item.uploadedAt || '1')"));
  // Shared URL builder adds locator parameters only for Drime; Google must
  // retain its exact old version/retry URL, including separator.
  const expression = thumbnail.match(/: (`\$\{thumbnailBase\}[^\n]+);/)[1];
  const build = new Function('thumbnailBase','revision','attempt','isDrime','decodeRetry','identity','return '+expression);
  assert.equal(build('/api/media/media-1/thumbnail','v1',0,false,'','id'),'/api/media/media-1/thumbnail?v=v1');
  assert.equal(build('/api/media/media-1/thumbnail','v1',2,false,'','id'),'/api/media/media-1/thumbnail?v=v1&retry=2');
  assert.equal(build('/api/media/drime%3A1/thumbnail?drimeId=1&drimeHash=abc&drimeSize=10','v1',0,true,'','id'),'/api/media/drime%3A1/thumbnail?drimeId=1&drimeHash=abc&drimeSize=10&v=v1');
  assert(thumbnail.includes("&retry="));
  const sw = readFileSync('public/sw.js', 'utf8');
  assert(sw.includes("kind === 'thumbnail'"));
  assert(sw.includes('url.origin + url.pathname'), 'offline thumbnail fallback ignores URL query');
});

test('private Cloudflare usage panel stays authenticated and keeps secrets server side', () => {
  const authentication = backend.indexOf('if (!authenticated) {');
  const route = backend.indexOf("if (url.pathname === '/api/admin/cloudflare-usage'");
  assert(authentication !== -1 && route > authentication, 'auth gate must precede usage API');
  assert(panel.includes("document.visibilityState === 'visible'"));
  assert(panel.includes("credentials: 'same-origin'"));
  assert(panel.includes("fetch('/api/admin/cloudflare-usage'"));
  assert(!panel.includes('https://api.cloudflare.com/client/v4/graphql'),
    'browser must not access Cloudflare GraphQL directly');
  assert(!backend.includes('CF_ANALYTICS_TOKEN:'),
    'secret token must never be embedded as a literal in Worker code');
});


const main = readAppImplementation();
const driveSync = readFileSync('src/features/drive/runDriveSync.ts', 'utf8');
const photoSync = readFileSync('src/features/offline/runPhotoSync.ts', 'utf8');
const semantic = readFileSync('src/features/ai/SemanticSearch.tsx', 'utf8');
const visualWorker = readFileSync('src/features/ai/semantic-search.worker.ts', 'utf8');
const diagnostics = readFileSync('src/features/profile/UnifiedCloudDiagnostics.tsx', 'utf8');
const onnxStage = readFileSync('scripts/stage-onnx-runtime.mjs', 'utf8');

test('AI visual indexing remains user-triggered, avoiding background SQL and thumbnail scans', () => {
  assert(!main.includes('const scanQuietly = () => {'));
  assert(!main.includes('runAiVisualScan(12)'));
  for (const mode of ['similar', 'quality']) {
    assert(main.includes("void runAiVisualScan(null, '" + mode + "');"));
  }
  assert(main.includes("await runAiVisualScan(null, 'all');"));
  assert(main.includes('semanticIndexingRef.current ||'));
  assert(semantic.includes('onIndexingChange(true);'));
  assert(semantic.includes('onIndexingChange(false);'));
  assert(visualWorker.includes('verifiedOfflineThumbnails(items)'));
  assert(visualWorker.includes('readyKeys.has(recordId(item.key))'));
  assert(visualWorker.includes('request.transaction?.abort()'));
});

test('Drive sync preserves manually organized folders, photos and authoritative final scan', () => {
  const begin = backend.indexOf('  async syncDriveBatch(');
  const end = backend.indexOf('  async finishDriveSync(');
  const after = backend.indexOf('  async registerUploadSession(', end);
  assert(begin > 0 && end > begin && after > end);
  const sync = backend.slice(begin, end);
  const finish = backend.slice(end, after);
  for (const fragment of [
    'this.driveRunCache.getOrLoad(account.id, runId',
    'existingByRemote.set(file.id, updated)',
    'projectDriveAccountRootFolder(',
    'projectSyncedDriveFolder(',
    'manuallyPlaced',
    'if(!this.historyEnabled()){if (wroteRoot || wroteEntries) await this.catalogChanged();}',
    'if(this.historyEnabled())await this.writeFolderCatalog({[FOLDER_PREFIX+accountFolderKey]:accountFolder})',
    'if(this.historyEnabled())await this.atomicMediaRevision(tx,projectSyncHistoryKeys(pendingWrites,MEDIA_PREFIX))',
  ]) assert(sync.includes(fragment), 'missing sync safety: ' + fragment);
  const syncPolicy = readFileSync('worker/drive-sync-projections.ts', 'utf8');
  for (const fragment of [
    'driveSyncRunId: runId',
    'existingFolder?.manualParent',
    'existing.folderKey !== previousDriveParentKey',
    'folderKey: imported && !manuallyPlaced ? parentKey : existing.folderKey',
  ]) assert(syncPolicy.includes(fragment), 'missing extracted Drive sync safety: ' + fragment);
  for (const fragment of [
    'this.driveRunCache.clear()',
    'this.ctx.storage.list({ prefix: MEDIA_PREFIX })',
    'this.ctx.storage.list({ prefix: FOLDER_PREFIX })',
    'shouldRemoveHiddenDriveMedia(',
    'shouldRemoveStaleDriveMedia(',
    'shouldRemoveHiddenDriveFolder(',
    'shouldRemoveStaleDriveFolder(',
    'this.ctx.storage.put(newHidden)',
  ]) assert(finish.includes(fragment), 'missing authoritative scan: ' + fragment);
  assert(syncPolicy.includes('record.driveSyncRunId !== runId'),
    'stale import must remain tied to the original Drive run');
  for (const mutation of [
    'registerFolder', 'updateFolder', 'updateFolders', 'deleteFolders',
    'registerMedia', 'updateMedia', 'deleteMedia', 'trashMediaFast',
    'moveMedia', 'markDriveFoldersHidden',
  ]) {
    const location = backend.indexOf('async ' + mutation + '(');
    assert(location > 0, 'missing mutation ' + mutation);
    const nextMethod = backend.indexOf('\n  async ', location + 1);
    const section = backend.slice(location, nextMethod < 0 ? undefined : nextMethod);
    if (mutation === 'trashMediaFast' || mutation === 'moveMedia') {
      assert(section.includes('return await this.changeMediaRows(keys,'), 'mutation must delegate: ' + mutation);
      const ownerStart = backend.indexOf('  private async changeMediaRows(');
      const ownerEnd = backend.indexOf('  async trashMediaFast(', ownerStart);
      assert(ownerStart > 0 && ownerEnd > ownerStart);
      const owner = backend.slice(ownerStart, ownerEnd);
      assert(owner.indexOf('this.driveRunCache.clear()') >= 0 && owner.indexOf('this.driveRunCache.clear()') < owner.indexOf('projectMediaMutationKeys(keys)'),
        'shared mutation must invalidate the cached catalog before selecting rows');
    } else {
      assert(section.includes('this.driveRunCache.clear()'), 'mutation must invalidate the cached catalog: ' + mutation);
    }
  }
});

test('gallery diagnostics remain local, explicit and available in the private panel', () => {
  assert(main.includes('useEffect(() => observeGalleryMediaResources(), []);'));
  assert(main.includes('useEffect(() => installCloudDiagnostics(), [])'));
  for (const action of ['openVideoNative', 'viewerSwipe']) {
    assert(main.includes("recordDiagnosticAction('" + action + "')"));
  }
  assert(driveSync.includes("recordDiagnosticAction('driveSyncStart')"));
  assert(photoSync.includes("recordDiagnosticAction('offlineSyncStart')"));
  for (const event of [
    'bootstrapNotModified', 'bootstrapFullResponse', 'bootstrapWithoutEtag', 'bootstrapFailed',
  ]) assert(main.includes("recordCloudActivity('" + event + "')"));
  assert(panel.includes('<UnifiedCloudDiagnostics official={usage} activity={activity} mediaItems={mediaItems}/>'));
  for (const title of [
    'Copiar informe completo', 'Últimos errores detectados', 'Solicitudes al servidor por operación',
  ]) assert(diagnostics.includes(title));
});

test('CLIP same-origin ONNX assets are guarded by byte-matching checksum at build time', () => {
  assert(onnxStage.includes('ort-wasm-simd-threaded.jsep.mjs'));
  assert(onnxStage.includes('ort-wasm-simd-threaded.jsep.wasm'));
  assert(onnxStage.includes("createHash('sha256')"));
  assert(onnxStage.includes('checksum(originalBytes) !== checksum(copiedBytes)'));
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(pkg.scripts.postbuild, 'node scripts/stage-onnx-runtime.mjs');
});


test('manual SQL monitor refresh bypasses both silent client throttle and Worker cache without storage calls',()=>{
 const start=backend.indexOf("if (url.pathname === '/api/admin/cloudflare-usage'");
 const end=backend.indexOf("if (url.pathname === '/api/catalog/item'",start);
 const route=backend.slice(start,end);
 assert.match(route,/readCloudflareUsage\(env, new Date\(\), url\.searchParams\.get\('fresh'\) === '1'\)/);
 assert.doesNotMatch(route,/googleStore\(|GOOGLE_ACCOUNTS|\.storage\./);
 assert.match(panel,/fetch\('\/api\/admin\/cloudflare-usage' \+ \(force \? '\?fresh=1' : ''\)/);
 assert.match(panel,/if \(inFlight\.current \|\| \(!force && Date\.now\(\) - lastAttempt\.current < 120_000\)\) return/);
 const usage=readFileSync('worker/cloudflare-usage.ts','utf8');
 assert.match(usage,/if \(!forceRefresh && ephemeralCache\?\.key === cacheKey/);
 assert.doesNotMatch(usage,/\.storage\.|googleStore\(|GOOGLE_ACCOUNTS/);
});
