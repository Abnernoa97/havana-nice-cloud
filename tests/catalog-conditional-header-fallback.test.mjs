import { readWorkerImplementation } from './helpers/worker-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const helperSource = readFileSync(new URL('../src/services/catalog-conditional-version.ts', import.meta.url), 'utf8');
const deltaSource=readFileSync(new URL('../src/services/catalog-delta-merge.ts',import.meta.url),'utf8').replace("import { hasVerifiedBootstrapCatalog, validSnapshotCertificate } from './catalog-conditional-version';",'');
const helperJs = stripTypeScriptTypes(helperSource+'\n'+deltaSource, { mode: 'strip' });
const { catalogVersionRequestHeaders, clientHasCurrentCatalogVersion, hasReadableCatalogShape, hasVerifiedBootstrapCatalog } =
  await import('data:text/javascript;base64,' + Buffer.from(helperJs).toString('base64'));
const version = '"hn-catalog-testrevision"';

test('standard conditional header is preserved and a fallback is sent alongside', () => {
  const headers = catalogVersionRequestHeaders(version);
  assert.equal(headers['If-None-Match'], version);
  assert.equal(headers['X-HN-Catalog-Version'], version);
  assert.ok(clientHasCurrentCatalogVersion(new Headers(headers), version));
});

test('unchanged catalog sends no conditional headers if the device has no snapshot', () => {
  assert.deepEqual(catalogVersionRequestHeaders(null), {});
  assert.deepEqual(catalogVersionRequestHeaders(undefined), {});
  assert.equal(clientHasCurrentCatalogVersion(new Headers(), version), false);
});

test('server can return 304 when standard HTTP header is dropped but app fallback survives', () => {
  const headers = new Headers({ 'X-HN-Catalog-Version': version });
  assert.ok(clientHasCurrentCatalogVersion(headers, version));
});

test('standard If-None-Match still works for other clients, old versions and older app builds', () => {
  assert.ok(clientHasCurrentCatalogVersion(new Headers({ 'If-None-Match': version }), version));
  assert.equal(clientHasCurrentCatalogVersion(new Headers({ 'If-None-Match': '"old"' }), version), false);
});

test('version mismatch does not skip reloading the authoritative full catalog', () => {
  const headers = new Headers({ 'If-None-Match': '"old"', 'X-HN-Catalog-Version': '"old"' });
  assert.equal(clientHasCurrentCatalogVersion(headers, version), false);
});

test('fallback changes neither authentication nor user content nor local photo cache', () => {
  const worker = readWorkerImplementation();
  const main = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
  // The same canonical module now also validates certified snapshot shape.
  assert.ok(readFileSync(new URL('../worker/catalog/read-routes.ts', import.meta.url), 'utf8').includes("import { clientHasCurrentCatalogVersion, validSnapshotCertificate } from '../../src/services/catalog-conditional-version';"));
  assert.ok(readFileSync(new URL('../worker/catalog/read-store.ts', import.meta.url), 'utf8').includes("import { hasReadableCatalogShape } from '../../src/services/catalog-conditional-version';"));
  assert.ok(worker.includes('validSnapshotCertificate(snapshotProof)'));
  assert.ok(worker.includes("if (clientHasCurrentCatalogVersion(request.headers, etag)) {"));
  assert.ok(worker.includes('if (!authenticated) {'));
  assert.ok(main.includes("...catalogVersionRequestHeaders(verifiedLocalCatalog?.etag)"));
  assert.ok(main.includes("cache: 'no-store'"));
  assert.ok(worker.includes("return new Response(null, { status: 304, headers: { etag, 'cache-control': 'no-store' } });"));
  assert.ok(!helperSource.includes('localStorage'));
  assert.ok(!helperSource.includes('console.'));
});

const goodCatalog = () => ({
  google: {configured:true},
  accounts: [{id:'account-a'}],
  folders: [{key:'folder-one'}],
  items: [
    {key:'photo-a',accountId:'account-a',mimeType:'image/jpeg',uploadedAt:'2026-11-03T00:00:00Z'},
    {key:'photo-b',accountId:'account-a',mimeType:'image/jpeg',uploadedAt:'2026-11-03T00:01:00Z'},
  ],
  catalogIntegrity: {consistent:true,revision:'revision-a',accounts:1,folders:1,items:2},
});
const goodEtag='"hn-catalog-revision-a"';

test('complete stable bootstrap with exact counts and ETag is admitted', () => {
  assert.equal(hasVerifiedBootstrapCatalog(goodCatalog(),goodEtag),true);
});

test('legacy media lacking descriptive fields still displays with stable server attestation', () => {
  const legacy = goodCatalog();
  delete legacy.items[0].mimeType;
  delete legacy.items[0].uploadedAt;
  delete legacy.items[0].accountId;
  assert.equal(hasReadableCatalogShape(legacy), true);
  assert.equal(hasVerifiedBootstrapCatalog(legacy, goodEtag), true);
});

test('verified 200 without ETag remains readable but cannot authorize a 304 shortcut', () => {
  const catalog = goodCatalog();
  assert.equal(hasVerifiedBootstrapCatalog(catalog, null), true);
  assert.equal(hasVerifiedBootstrapCatalog(catalog, undefined), true);
  assert.equal(hasVerifiedBootstrapCatalog(catalog, 'W/' + goodEtag), true);
  assert.equal(hasVerifiedBootstrapCatalog(catalog, '"other"'), false);
  delete catalog.catalogIntegrity;
  assert.equal(hasVerifiedBootstrapCatalog(catalog, null), false);
});

test('genuinely empty but server-attested full catalog is valid', () => {
  const empty = goodCatalog();
  empty.items = [];
  empty.catalogIntegrity.items = 0;
  assert.equal(hasVerifiedBootstrapCatalog(empty,goodEtag),true);
});

test('HTTP 200 without integrity contract cannot overwrite a prepared snapshot', () => {
  const incomplete = goodCatalog();
  delete incomplete.catalogIntegrity;
  assert.equal(hasVerifiedBootstrapCatalog(incomplete,goodEtag),false);
});

test('counts, stable revision and ETag must all match exactly', () => {
  const missing = goodCatalog();
  missing.items.pop();
  assert.equal(hasVerifiedBootstrapCatalog(missing,goodEtag),false);
  const changed = goodCatalog();
  changed.catalogIntegrity.revision='revision-b';
  assert.equal(hasVerifiedBootstrapCatalog(changed,goodEtag),false);
  const unstable = goodCatalog();
  unstable.catalogIntegrity.consistent=false;
  assert.equal(hasVerifiedBootstrapCatalog(unstable,goodEtag),false);
});

test('duplicate keys and missing account identity reject response', () => {
  const duplicate=goodCatalog();
  duplicate.items[1]={...duplicate.items[0]};
  assert.equal(hasVerifiedBootstrapCatalog(duplicate,goodEtag),false);
  const anonymous=goodCatalog();
  anonymous.items[0].accountId='';
  assert.equal(hasVerifiedBootstrapCatalog(anonymous,goodEtag),false);
});

test('frontend verifies 200 before replacing UI, saved catalog or synced contents', () => {
  const main=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  const bootstrap=main.slice(main.indexOf('if (bootstrapResponse?.ok) {'),
    main.indexOf('// The only failure path is read-only recovery from the existing opted-in'));
  const proof=bootstrap.indexOf('if (!hasVerifiedBootstrapCatalog(payload, responseEtag))');
  const commit=bootstrap.indexOf('setOnlineCatalogVerified(new Map(data.items.map');
  const save=bootstrap.indexOf('saveOfflineCatalog(');
  assert.ok(proof>=0 && commit>proof && save>proof);
  assert.match(bootstrap.slice(proof,commit),/return null;/);
  assert.match(main,/\.\.\.catalogVersionRequestHeaders\(verifiedLocalCatalog\?\.etag\)/);
});

test('backend verifies revision twice and attests completed list reads', () => {
  const worker=readWorkerImplementation();
  const begin=worker.indexOf("if (url.pathname === '/api/bootstrap' && request.method === 'GET')");
  const end=worker.indexOf("if (url.pathname === '/api/oauth/google/status')",begin);
  const flow=worker.slice(begin,end);
  assert.ok(begin>=0 && end>begin);
  assert.match(flow,/const revision = await store\.getCatalogRevision\(\)/);
  assert.match(flow,/await store\.getCatalogRevision\(\) !== revision/);
  assert.match(flow,/bootstrap_catalog_changed_during_read/);
  const policy = readFileSync(new URL('../worker/bootstrap-catalog.ts',import.meta.url),'utf8');
  assert.match(flow,/buildBootstrapCatalogResponse\(\{/);
  assert.match(policy,/catalogIntegrity: buildBootstrapCatalogIntegrity\(etag,/);
  assert.match(policy,/consistent: true as const/);
  assert.match(policy,/revision: etag\.slice\('"hn-catalog-'\.length, -1\)/);
});

test('catalog refresh has one online source and no stitched legacy snapshots', () => {
  const main=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  const begin=main.indexOf('const loadPrivateData = useCallback(async (recoverNativeView = false) => {');
  const end=main.indexOf('}, []);',begin);
  const flow=main.slice(begin,end);
  assert.ok(begin>=0 && end>begin);
  assert.equal((flow.match(/fetch\('\/api\/bootstrap'/g)||[]).length,1);
  for(const route of ['/api/oauth/google/status','/api/google/accounts','/api/folders','/api/media']){
    assert.ok(!flow.includes("fetch('"+route+"'"),'no stitched legacy response from '+route);
  }
  assert.equal((flow.match(/saveOfflineCatalog\(/g)||[]).length,1);
  assert.equal((flow.match(/setOnlineCatalogVerified\(new Map\(data\.items\.map/g)||[]).length,1);
});

test('read-only offline recovery never saves an unverified response as catalog', () => {
  const main=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  const start=main.indexOf('const restoreOfflineView = async (): Promise<void> => {');
  const end=main.indexOf('if (Date.now() < cloudQuotaUntilRef.current) {',start);
  const helper=main.slice(start,end);
  assert.ok(start>=0 && end>start);
  assert.match(helper,/await loadOfflineCatalog</);
  assert.match(helper,/setOnlineCatalogVerified\(null\)/);
  assert.match(helper,/setOfflineMode\(true\)/);
  assert.doesNotMatch(helper,/saveOfflineCatalog|fetch\(|cache\.put|pruneOfflineFiles/);
});

test('401 or 403 is fail-closed before any cached recovery',()=>{
  const main=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  const flow=main.slice(main.indexOf('const loadPrivateData = useCallback(async (recoverNativeView = false) => {'),
    main.indexOf('}, []);',main.indexOf('const loadPrivateData = useCallback(async (recoverNativeView = false) => {')));
  const auth=flow.indexOf('if (bootstrapResponse?.status === 401 || bootstrapResponse?.status === 403) {');
  const recovery=flow.indexOf('// The only failure path is read-only recovery from the existing opted-in');
  assert.ok(auth>0 && recovery>auth);
  const failClosed=flow.slice(auth,flow.indexOf('if (bootstrapResponse && !bootstrapResponse.ok',auth));
  assert.match(failClosed,/setOnlineCatalogVerified\(null\)/);
  assert.match(failClosed,/setMediaItems\(\[\]\)/);
  assert.match(failClosed,/setOfflineMode\(!navigator.onLine\)/);
  assert.match(failClosed,/setFileSessionConfirmed\(false\)/);
  assert.match(failClosed,/setAuth\(current=>current\?\{\.\.\.current,authenticated:false\}:current\)/);
  assert.match(failClosed,/return null;/);
  assert.doesNotMatch(failClosed,/restoreOfflineView\(/);
});

test('304 without a verified local snapshot never becomes an online success',()=>{
  const main=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  const flow=main.slice(main.indexOf('const loadPrivateData = useCallback(async (recoverNativeView = false) => {'),
    main.indexOf('}, []);',main.indexOf('const loadPrivateData = useCallback(async (recoverNativeView = false) => {')));
  assert.match(flow,/if \(bootstrapResponse\?\.status === 304 && verifiedLocalCatalog\)/);
  assert.match(flow,/if \(bootstrapResponse\?\.status === 304 && !verifiedLocalCatalog\)/);
  assert.match(flow,/\.\.\.catalogVersionRequestHeaders\(verifiedLocalCatalog\?\.etag\)/);
  assert.match(flow,/await restoreOfflineView\(\);\n    return null;/);
});

test('superseded 304 and 200 responses cannot supply stale media to offline sync',()=>{
  const main=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  const begin=main.indexOf('const loadPrivateData = useCallback(async (recoverNativeView = false) => {');
  const end=main.indexOf('}, []);',begin);
  const read=main.slice(begin,end);
  assert.ok(begin>=0 && end>begin);
  assert.match(read,/const readVersion = \+\+privateDataReadVersionRef\.current;/);
  assert.match(read,/const isLatestRead = \(\) => readVersion === privateDataReadVersionRef\.current;/);

  const branch304=read.slice(read.indexOf('if (bootstrapResponse?.status === 304 && verifiedLocalCatalog) {'),
    read.indexOf('if (bootstrapResponse?.status === 401 || bootstrapResponse?.status === 403) {'));
  assert.ok(branch304.startsWith('if (bootstrapResponse?.status === 304 && verifiedLocalCatalog) {'));
  assert.ok(branch304.indexOf('if (!isLatestRead()) return null;') <
    branch304.indexOf('setOnlineCatalogVerified('),
    'a late 304 must not update the gallery or return verifiedLocalCatalog.data.items');
  assert.match(branch304,/return verifiedLocalCatalog\.data\.items;/);

  const branch200=read.slice(read.indexOf('if (bootstrapResponse?.ok) {'),
    read.indexOf('// The only failure path is read-only recovery from the existing opted-in'));
  assert.match(branch200,/if \(!isLatestRead\(\)\) return null;/);
  assert.doesNotMatch(branch200,/if \(!isLatestRead\(\)\) return visibleRecords\(data\.items\)/);
  assert.ok(branch200.indexOf('if (!isLatestRead()) return null;') <
    branch200.indexOf('setOnlineCatalogVerified(new Map(data.items.map'),
    'an outdated 200 must not replace the visible catalog');

  const sync=readFileSync(new URL('../src/features/offline/runPhotoSync.ts',import.meta.url),'utf8');
  assert(main.includes('runPhotoSync(automatic, {'), 'App still invokes the sole Offline coordinator');
  assert.ok(sync.indexOf('const liveItems = await loadPrivateData();') <
    sync.indexOf('if (!liveItems) {'));
  assert.ok(sync.indexOf('if (!liveItems) {') <
    sync.indexOf('const result = await runOfflinePhotoSync(liveItems'),
    'sync must reject null rather than prepare or prune from an old response');
});

test('a legacy prepared offline snapshot remains readable without online integrity proof',()=>{
  const legacy=goodCatalog();
  delete legacy.catalogIntegrity;
  assert.equal(hasReadableCatalogShape(legacy),true);
  assert.equal(hasVerifiedBootstrapCatalog(legacy,goodEtag),false);
});

test('corrupted snapshot, duplicate folder or missing account fails admission without deletion',()=>{
  const bad=goodCatalog();
  bad.items=null;
  assert.equal(hasReadableCatalogShape(bad),false);
  const duplicate=goodCatalog();
  duplicate.folders.push({...duplicate.folders[0]});
  assert.equal(hasReadableCatalogShape(duplicate),false);
  const anonymous=goodCatalog();
  anonymous.items[0].accountId='';
  assert.equal(hasReadableCatalogShape(anonymous),false);
  assert.equal(hasReadableCatalogShape(goodCatalog()),true);
});

test('startup and offline failure recovery use the same structural validation',()=>{
  const main=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  assert.match(main,/if \(cached && hasReadableCatalogShape\(cached\)\) \{\s*liveCatalogRef\.current = previous;/);
  assert.match(main,/if \(!cached \|\| !hasReadableCatalogShape\(cached\) \|\| !isLatestRead\(\) \|\| \(navigator.onLine && confirmedOnlineCatalogRef.current\)\) return;/);
  assert.match(main,/if \(cached && hasReadableCatalogShape\(cached\)\) \{\s*setAuth\(\{configured: true, authenticated: true\}\);/);
  const source=readFileSync(new URL('../src/services/catalog-conditional-version.ts',import.meta.url),'utf8');
  assert.ok(source.includes('if (!hasReadableCatalogShape(payload)) return false;'));
  assert.ok(source.includes('const normalizedEtag ='));
  assert.ok(source.includes('proof.consistent !== true'));
});

test('confirmed session denial and logout drop volatile catalog ETag',()=>{
  const main=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  const logout=main.slice(main.indexOf('async function logout()'),
    main.indexOf('if (publicPage) return',main.indexOf('async function logout()')));
  assert.match(logout,/liveCatalogRef\.current = null;/);
  const monitor=readFileSync(new URL('../src/features/profile/useOnlineSessionVerification.ts',import.meta.url),'utf8');
  const appSessionGate=main.slice(main.indexOf('useOnlineSessionVerification('),
    main.indexOf('const {',main.indexOf('useOnlineSessionVerification(')));
  assert.equal((monitor.match(/onSessionDenied\(/g)||[]).length,2,
    'HTTP denial and an unauthenticated success both revoke through the single callback');
  assert.match(appSessionGate,/liveCatalogRef\.current = null;/);
  assert.match(appSessionGate,/clearThumbnailManifest\(\)/);
  const denied=main.slice(main.indexOf('if (bootstrapResponse?.status === 401 || bootstrapResponse?.status === 403)'),
    main.indexOf('if (bootstrapResponse && !bootstrapResponse.ok',main.indexOf('if (bootstrapResponse?.status === 401 || bootstrapResponse?.status === 403)')));
  assert.match(denied,/liveCatalogRef\.current = null;/);
});

test('Android offline reconnection has bounded retry even without another online event', () => {
  const main = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
  const start = main.indexOf("  useEffect(() => {\n    if (!auth?.authenticated || awaitingOnlineSession || !catalogReadOnly) return;");
  const end = main.indexOf('  }, [auth?.authenticated, awaitingOnlineSession, catalogReadOnly, loadPrivateData]);', start);
  assert.ok(start >= 0 && end > start, 'single offline recovery effect must exist');
  const recovery = main.slice(start, end);
  assert.ok(!recovery.includes('lastAttemptAt < 90_000'), 'no 90-second blackout after a failed probe');
  assert.ok(recovery.includes('lastAttemptAt < 2_500'), 'debounce duplicate Android connectivity events');
  assert.ok(recovery.includes('const baseDelay = authReachable ? 45_000 : 4_000;'));
  assert.ok(recovery.includes('const maxDelay = authReachable ? 180_000 : 30_000;'));
  assert.ok(recovery.includes('retryTimer = window.setTimeout(() => {'));
  assert.ok(recovery.includes('reconnect();'), 'retry must run even with no new online event');
  assert.ok(recovery.includes('resolved = items !== null;'), 'only verified catalog success completes recovery');
  assert.ok(recovery.includes('await loadPrivateData()'), 'auth probe never bypasses catalog verification');
  assert.ok(recovery.indexOf('if(Date.now()<cloudQuotaUntilRef.current)')>recovery.indexOf("fetch('/api/auth/status'"), 'SQL backoff applies after independent session probe');
  assert.ok(recovery.includes("window.addEventListener('online', reconnect)"));
  assert.ok(recovery.includes("window.addEventListener('focus', reconnect)"));
  assert.ok(recovery.includes("document.addEventListener('visibilitychange', onVisible)"));
  assert.ok(recovery.includes('if (retryTimer !== null) window.clearTimeout(retryTimer)'), 'cleanup cancels outstanding retries');
});


test('native recovery reconciles nonempty stale gallery on verified 304 and keeps normal optimistic path', () => {
  const app=readFileSync(new URL('../src/app/App.tsx', import.meta.url),'utf8');
  const start=app.indexOf('if (bootstrapResponse?.status === 304 && verifiedLocalCatalog) {');
  const end=app.indexOf('if (bootstrapResponse?.status === 401',start);
  const branch=app.slice(start,end);
  assert.ok(branch.indexOf('if (!isLatestRead()) return null;') < branch.indexOf('if (recoverNativeView)'));
  assert.ok(branch.includes('liveCatalogRef.current = verifiedLocalCatalog;'));
  assert.ok(branch.includes('retainUnchangedCatalogRecords(current, verifiedLocalCatalog.data.folders)'));
  assert.ok(branch.includes('retainUnchangedCatalogRecords(current, visibleRecords(verifiedLocalCatalog.data.items))'));
  assert.ok(branch.includes('} else {'));
  assert.ok(app.includes('? await loadPrivateData(true) : await loadPrivateData();'));
});

test('native activity resume wakes both catalog lifecycles without reloading WebView', () => {
  const app=readFileSync(new URL('../src/app/App.tsx', import.meta.url),'utf8');
  const native=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt',import.meta.url),'utf8');
  const resume=native.slice(native.indexOf('override fun onResume()'),native.indexOf('override fun onDestroy()'));
  assert.ok(resume.includes("if (trustedPage) webView.evaluateJavascript("));
  assert.ok(resume.includes("hn-native-catalog-resume"));
  assert.ok(!resume.includes('reload('));
  assert.ok(!resume.includes('clearCache('));
  assert.ok(app.includes('const onNativeResume=()=>{disconnect();onVisible();};'));
  assert.ok(app.includes("addEventListener('hn-native-catalog-resume',onNativeResume)"));
  assert.ok(app.includes("removeEventListener('hn-native-catalog-resume',onNativeResume)"));
  assert.ok(app.includes("addEventListener('hn-native-catalog-resume', reconnect)"));
  assert.ok(app.includes("removeEventListener('hn-native-catalog-resume', reconnect)"));
});


const { applyCertifiedCatalogDelta } = await import('data:text/javascript;base64,' + Buffer.from(helperJs).toString('base64'));
const certificateA = '11111111-1111-4111-8111-111111111111';
const certificateB = '22222222-2222-4222-8222-222222222222';
const deltaBase = () => {
  const base = goodCatalog();
  base.accounts[0] = {id:'account-a',email:'a@example.invalid',quotaLimit:100,quotaUsage:1};
  base.items.reverse();
  base.items.forEach(item=>item.folderKey=null);
  return base;
};
const deltaPayload = () => ({
  kind:'catalog-delta-v1',baseRevision:'revision-a',revision:'revision-b',snapshotProof:certificateB,
  mediaUpserts:[{key:'photo-c',accountId:'account-a',folderKey:'folder-one',uploadedAt:'2026-11-03T00:02:00Z'}],
  removedMediaKeys:[],accountUpserts:[{id:'account-a',email:'a@example.invalid',quotaLimit:100,quotaUsage:2}],
});
const applyDelta = (base,delta) => applyCertifiedCatalogDelta(base,goodEtag,certificateA,delta,'"hn-catalog-revision-b"');

test('certified partial upload updates only changed media and quota; base remains immutable',()=>{
  const base=deltaBase(),delta=deltaPayload(),before=JSON.stringify(base);
  const result=applyDelta(base,delta);
  assert.ok(result);
  assert.deepEqual(result.data.items.map(item=>item.key),['photo-c','photo-b','photo-a']);
  assert.equal(result.data.accounts[0].quotaUsage,2);
  assert.strictEqual(result.data.folders,base.folders);
  assert.strictEqual(result.data.items[1],base.items[0]);
  assert.equal(result.data.catalogIntegrity.items,3);
  assert.equal(result.snapshotProof,certificateB);
  assert.ok(!JSON.stringify(result.data).includes(certificateB));
  assert.equal(JSON.stringify(base),before);
  assert.equal(hasVerifiedBootstrapCatalog(result.data,result.etag),true);
});

test('delta removes only explicit view keys and does not touch unrelated records',()=>{
  const base=deltaBase(),delta=deltaPayload();
  delta.mediaUpserts=[];delta.accountUpserts=[];delta.removedMediaKeys=['photo-b','already-absent'];
  const result=applyDelta(base,delta);
  assert.deepEqual(result.data.items.map(item=>item.key),['photo-a']);
  assert.equal(base.items.length,2);
});

test('delta rejects wrong revision, absent proof and malformed data',()=>{
  const base=deltaBase();
  for(const bad of [
    {...deltaPayload(),baseRevision:'stale'},
    {...deltaPayload(),snapshotProof:certificateA},
    {...deltaPayload(),kind:'other'},
    {...deltaPayload(),removedMediaKeys:['photo-c']},
    {...deltaPayload(),mediaUpserts:[{...deltaPayload().mediaUpserts[0],folderKey:'missing-folder'}]},
    {...deltaPayload(),accountUpserts:[{...deltaPayload().accountUpserts[0],email:'other@example.invalid'}]},
    {...deltaPayload(),accountUpserts:[{...deltaPayload().accountUpserts[0],refreshToken:'not-a-real-secret'}]},
    {...deltaPayload(),removedMediaKeys:Array.from({length:129},(_,i)=>String(i))},
  ]) assert.equal(applyDelta(base,bad),null);
  assert.equal(applyCertifiedCatalogDelta(base,goodEtag,null,deltaPayload(),'"hn-catalog-revision-b"'),null);
  assert.equal(applyCertifiedCatalogDelta(base,goodEtag,certificateA,deltaPayload(),'"other"'),null);
  assert.equal(applyDelta(goodCatalog(),deltaPayload()),null);
});

test('same-date update keeps existing tie order; inconsistent legacy ties still require full snapshot',()=>{
  const base=deltaBase();
  base.items[1].uploadedAt=base.items[0].uploadedAt;
  const delta=deltaPayload();
  delta.mediaUpserts=[{...base.items[1],name:'updated'}];
  const result=applyDelta(base,delta);
  assert.deepEqual(result.data.items.map(item=>item.key),['photo-b','photo-a']);
  delta.mediaUpserts=[{...deltaPayload().mediaUpserts[0],uploadedAt:base.items[0].uploadedAt}];
  assert.equal(applyDelta(base,delta),null);
});


const { negotiateCatalogBootstrap } = await import('data:text/javascript;base64,' + Buffer.from(helperJs).toString('base64'));
const reply = (payload, etag = '"hn-catalog-revision-b"') => new Response(JSON.stringify(payload),{status:200,headers:{etag}});
test('two clients merge the same certified revision independently without a full request',async()=>{
 const base1=deltaBase(),base2=deltaBase(),calls=[],events=[];
 const run=base=>negotiateCatalogBootstrap({data:base,etag:goodEtag},certificateA,async opt=>{
   calls.push(opt);return reply(deltaPayload());
 },()=>true,event=>events.push(event));
 const [a,b]=await Promise.all([run(base1),run(base2)]);
 assert.deepEqual(calls,[true,true]);assert.deepEqual(events,['deltaAccepted','deltaAccepted']);
 assert.equal(a.usedDelta,true);assert.deepEqual(a.payload,b.payload);
 assert.equal(a.snapshotProof,certificateB);
 assert.equal(base1.items.length,2);
});
test('invalid delta makes at most one unconditional full read and never accepts a repeated delta',async()=>{
 const calls=[],events=[],bad={...deltaPayload(),baseRevision:'wrong'};
 const base=deltaBase();
 const r=await negotiateCatalogBootstrap({data:base,etag:goodEtag},certificateA,async opt=>{
   calls.push(opt);return opt?reply(bad):reply(base,goodEtag);
 },()=>true,event=>events.push(event));
 assert.deepEqual(calls,[true,false]);assert.deepEqual(events,['deltaRejected']);
 assert.equal(r.usedDelta,false);assert.equal(r.snapshotProof,null);
 assert.equal(hasVerifiedBootstrapCatalog(r.payload,goodEtag),true);
 const again=await negotiateCatalogBootstrap({data:base,etag:goodEtag},certificateA,async()=>reply(bad),()=>true,()=>{});
 assert.equal(hasVerifiedBootstrapCatalog(again.payload,again.response.headers.get('etag')),false);
});
test('no unconditional retry on auth denial, 503, 304 or superseded delta',async()=>{
 const base={data:deltaBase(),etag:goodEtag};
 for(const status of [401,403,503,304]){
   const calls=[];
   const r=await negotiateCatalogBootstrap(base,certificateA,async opt=>{calls.push(opt);return new Response(null,{status});},()=>true,()=>{});
   assert.deepEqual(calls,[true]);assert.equal(r.response.status,status);
 }
 const calls=[];
 const r=await negotiateCatalogBootstrap(base,certificateA,async opt=>{
   calls.push(opt);return reply({...deltaPayload(),baseRevision:'wrong'});
 },()=>false,()=>{});
 assert.deepEqual(calls,[true]);assert.equal(r.response,null);
});
test('a full certified response keeps its proof separate from persisted data',async()=>{
 const base=deltaBase();
 const r=await negotiateCatalogBootstrap(null,null,async()=>new Response(JSON.stringify(base),{status:200,headers:{etag:goodEtag,'x-hn-catalog-snapshot-proof':certificateA}}),()=>true,()=>{});
 assert.equal(r.snapshotProof,certificateA);assert.equal(r.usedDelta,false);
 assert.ok(!JSON.stringify(r.payload).includes(certificateA));
});
test('App uses only the exact live base proof, clears it on denial and commits once after validation',()=>{
 const main=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
 assert.match(main,/savedProof\.data === verifiedLocalCatalog\.data && savedProof\.etag === verifiedLocalCatalog\.etag/);
 assert.match(main,/liveCatalogRef\.current = null; catalogProofRef\.current = null;/);
 assert.match(main,/negotiateCatalogBootstrap\(\s*verifiedLocalCatalog, baseProof, requestBootstrap, isLatestRead,/);
 assert.match(main,/catalogProofRef\.current = negotiated\.snapshotProof && responseEtag/);
 assert.match(main,/saveOfflineCatalog\(\s*data, bootstrapResponse\.headers\.get\('etag'\) \?\? undefined/);
});


test('quota recovery never persists a full new day after the UTC reset',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {readFileSync}=await import('node:fs');
 const code=stripTypeScriptTypes(readFileSync('src/services/catalog-conditional-version.ts','utf8'),{mode:'strip'});
 const {nextCloudQuotaProbeUtc}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 for(const [now,expected] of [
 ['2026-12-06T23:55:00Z','2026-12-07T00:00:15Z'],
 ['2026-12-07T00:00:16Z','2026-12-07T00:15:16Z'],
 ['2026-12-07T02:41:00Z','2026-12-07T02:56:00Z']]){
  assert.equal(nextCloudQuotaProbeUtc(new Date(now)),Date.parse(expected));
 }
 const app=readFileSync('src/app/App.tsx','utf8');
 assert.match(app,/stored > Date.now\(\) && stored <= nextCloudQuotaProbeUtc\(new Date\(\)\)/);
 assert.match(app,/const reset = nextCloudQuotaProbeUtc\(new Date\(\)\)/);
 assert.match(app,/if\(Date.now\(\)<cloudQuotaUntilRef.current\)\{[\s\S]*?resolved=true;\s*return;/);
});


test('catalog headers remain bounded at 9s, successful body gets at most 30s total without extra reads',async()=>{
 const app=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
 const start=app.indexOf('    const controller = new AbortController();\n    const deadline = Date.now() + 30_000;');
 const end=app.indexOf('    const { negotiateCatalogBootstrap } = await import(',start);
 assert.ok(start>=0&&end>start);
 const block=app.slice(start,end).replace('let timeout: number | undefined','let timeout').replace('(incremental: boolean)','(incremental)').replace('(error: unknown)','(error)');
 const make=new Function('Date','window','fetch','catalogProofRef','verifiedLocalCatalog','catalogVersionRequestHeaders','recordCloudActivity','isLatestRead','setOfflineConnectionInfo',block+';return {requestBootstrap,controller,cleanup:()=>window.clearTimeout(timeout)};');
 function fixture(){
   let now=0,id=0;const timers=new Map(),calls=[],messages=[];
   const tick=at=>{now=at;for(const [key,t] of [...timers])if(t.at<=now){timers.delete(key);t.fn();}};
   const win={setTimeout(fn,ms){timers.set(++id,{fn,at:now+ms});return id;},clearTimeout(key){timers.delete(key);}};
   const fetch=(_url,init)=>new Promise((resolve,reject)=>{calls.push({init,resolve,reject});init.signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});});
   const api=make({now:()=>now},win,fetch,{current:null},null,()=>({}),()=>{},()=>true,v=>messages.push(v));
   return {...api,tick,calls,timers,messages};
 }
 let f=fixture();let p=f.requestBootstrap(true);f.tick(8999);assert.equal(f.controller.signal.aborted,false);f.tick(9000);assert.equal(await p,null);assert.equal(f.controller.signal.aborted,true);assert.equal(f.calls.length,1);f.cleanup();
 f=fixture();p=f.requestBootstrap(true);f.tick(8000);f.calls[0].resolve(new Response('{}'));assert.ok((await p).ok);
 f.tick(9000);assert.equal(f.controller.signal.aborted,false);
 f.tick(29999);assert.equal(f.controller.signal.aborted,false);f.tick(30000);assert.equal(f.controller.signal.aborted,true);assert.equal(await f.requestBootstrap(false),null);assert.equal(f.calls.length,1);f.cleanup();
 f=fixture();p=f.requestBootstrap(true);f.tick(8000);f.calls[0].resolve(new Response('{}'));await p;
 f.tick(25000);p=f.requestBootstrap(false);assert.equal(f.calls.length,2);f.tick(29999);assert.equal(f.controller.signal.aborted,false);f.tick(30000);assert.equal(await p,null);f.cleanup();
 f=fixture();p=f.requestBootstrap(true);f.tick(8000);f.calls[0].resolve(new Response(null,{status:403}));assert.equal((await p).status,403);f.tick(9000);assert.equal(f.controller.signal.aborted,true);f.cleanup();
 assert.match(app,/finally\(\(\) => window.clearTimeout\(timeout\)\)/);
 assert.match(app,/if \(!hasVerifiedBootstrapCatalog\(payload, responseEtag\)\)/);
 assert.match(app,/Catálogo: descarga agotó el tiempo de espera/);
 assert.match(app,/Catálogo: descarga interrumpida o JSON inválido/);
});



test('D2 superseded disk waits and late quota bodies cannot restart or pause the current catalog',async()=>{
 const app=readFileSync('src/app/App.tsx','utf8');
 const start=app.indexOf('    const localCatalog = liveCatalogRef.current'),end=app.indexOf('    const controller = new AbortController();',start);
 const block=app.slice(start,end);
 assert.ok(block.indexOf('if (!isLatestRead()) return null;')>block.indexOf('loadOfflineCatalogVersion<'));
 const gate=app.match(/if \(!isLatestRead\(\) \|\| controller.signal.aborted \|\| Date.now\(\) >= deadline\) return null;/);
 assert.ok(gate);
 const decide=new Function('isLatestRead','controller','deadline',gate[0]+'return true;');
 assert.equal(decide(()=>false,{signal:{aborted:false}},Date.now()+30000),null);
 assert.equal(decide(()=>true,{signal:{aborted:false}},Date.now()+30000),true);
 const a=app.indexOf('      const detail = await bootstrapResponse.clone().json()'),z=app.indexOf('    if (bootstrapResponse?.ok) {',a);
 const failure=app.slice(a,z);
 assert.ok(failure.indexOf('if (!isLatestRead()) return null;')<failure.indexOf('cloudQuotaUntilRef.current = reset'));
 assert.ok(failure.indexOf('if (!isLatestRead()) return null;')>failure.indexOf('await bootstrapResponse.clone().json()'));
});


test('E5 failed remote invalidation retains fresh intent for the next existing trigger without a retry loop',async()=>{
 const app=readFileSync('src/app/App.tsx','utf8');
 const a=app.indexOf('      const fresh=owner.pendingFresh;'),b=app.indexOf('    const queueRefresh=',a);
 const block=app.slice(a,b);
 assert.match(block,/owner.pending=false;owner.pendingFresh=false;owner.busy=true/);
 assert.match(block,/if\(items===null\)\{owner.pendingFresh \|\|= fresh;return;\}/);
 assert.match(block,/\.catch\(\(\)=>\{owner.pendingFresh \|\|= fresh;\}\)\.finally/);
 assert.match(block,/if\(owner.pending\)owner.request\?\.\(\)/);
 assert.doesNotMatch(block,/setTimeout|setInterval|fetch\(/);
 const restore=new Function('owner','fresh','return function(){owner.pendingFresh ||= fresh;}');
 for(const [initial,fresh,expected] of [[false,true,true],[true,false,true],[false,false,false]]){
   const owner={pendingFresh:initial,pending:false};restore(owner,fresh)();
   assert.equal(owner.pendingFresh,expected);assert.equal(owner.pending,false);
 }
});


test('CAT02D2B client accepts both legacy and signed proof formats without changing snapshot or authorization checks',async()=>{
 const {validSnapshotCertificate,negotiateCatalogBootstrap}=await import('data:text/javascript;base64,'+Buffer.from(helperJs).toString('base64'));
 const a='c1.'+'a'.repeat(64),b='c1.'+'b'.repeat(64),base=deltaBase(),delta={...deltaPayload(),snapshotProof:b};
 assert.equal(validSnapshotCertificate(certificateA),true);
 assert.equal(validSnapshotCertificate(a),true);
 for(const bad of [null,123,'c1.'+'a'.repeat(63),'c1.'+'a'.repeat(65),'c1.'+'A'.repeat(64),'c2.'+'a'.repeat(64),a+'\n','c1.'+'z'.repeat(64)])assert.equal(validSnapshotCertificate(bad),false);
 const merged=applyCertifiedCatalogDelta(base,goodEtag,a,delta,'"hn-catalog-revision-b"');
 assert.ok(merged);assert.equal(merged.snapshotProof,b);assert.ok(!JSON.stringify(merged.data).includes(b));
 assert.equal(applyCertifiedCatalogDelta(base,goodEtag,a,{...delta,snapshotProof:a},'"hn-catalog-revision-b"'),null);
 assert.equal(applyCertifiedCatalogDelta(base,goodEtag,a,delta,'"wrong"'),null);
 const full=()=>new Response(JSON.stringify(base),{status:200,headers:{etag:goodEtag,'x-hn-catalog-snapshot-proof':a}});
 const got=await negotiateCatalogBootstrap(null,null,async()=>full(),()=>true,()=>{});
 assert.equal(got.snapshotProof,a);
 const refused=await negotiateCatalogBootstrap(null,null,async()=>new Response(null,{status:401,headers:{etag:goodEtag,'x-hn-catalog-snapshot-proof':a}}),()=>true,()=>{});
 assert.equal(refused.snapshotProof,null);
});


test('SQL06B restart-safe proof stays in the exact online startup metadata record, not offline photos or auth',async()=>{
 const engine=readFileSync('src/features/offline/engine.ts','utf8');
 const start=engine.indexOf('const ONLINE_STARTUP_CATALOG_KEY');
 const end=engine.indexOf('/** Last genuinely verified device inventory',start);
 const code=stripTypeScriptTypes(engine.slice(start,end),{mode:'strip'}).replace(/export /g,'');
 let disk=null;
 const {saveOnlineStartupCatalog,loadOnlineStartupCatalog,clearOnlineStartupCatalog}=new Function('setRecord','getRecord','removeRecord',code+';return {saveOnlineStartupCatalog,loadOnlineStartupCatalog,clearOnlineStartupCatalog};')(async(store,row)=>{assert.equal(store,'meta');disk=structuredClone(row);},async()=>disk?structuredClone(disk):null,async()=>{disk=null;});
 const data=deltaBase(),proof='c1.'+'a'.repeat(64);
 await saveOnlineStartupCatalog(data,goodEtag,proof);
 assert.deepEqual(await loadOnlineStartupCatalog(),{data,etag:goodEtag,snapshotProof:proof});
 assert.ok(!JSON.stringify(disk.data).includes(proof));
 for(const invalid of ['11111111-1111-4111-8111-111111111111',proof+'\n','c1.'+'A'.repeat(64),undefined]){
  await saveOnlineStartupCatalog(data,goodEtag,invalid);
  assert.equal((await loadOnlineStartupCatalog()).snapshotProof,undefined);
 }
 await saveOnlineStartupCatalog(data,null,proof);assert.equal((await loadOnlineStartupCatalog()).snapshotProof,undefined);
 await clearOnlineStartupCatalog();assert.equal(await loadOnlineStartupCatalog(),null);
 const app=readFileSync('src/app/App.tsx','utf8');
 assert.match(app,/catalogProofRef\.current=verifiedSaved===index&&verifiedSaved\.etag&&verifiedSaved\.snapshotProof/);
 assert.match(app,/if \(status.authenticated\) \{\s*await restoreOnlineStartupIndex\(\)/);
 assert.match(app,/persistStartupIndex\(data,responseEtag,negotiated.snapshotProof\?\?undefined\)/);
 assert.match(app,/persistStartupIndex\(verifiedLocalCatalog.data,verifiedLocalCatalog.etag,baseProof\?\?undefined\)/);
 assert.match(app,/then\(clearOnlineStartupCatalog\)/);
});


test('SQL06B2 simultaneous uploads merge in exact SQLite key order without full read',async()=>{
 const base=deltaBase(),date=base.items[0].uploadedAt;
 const delta=deltaPayload();
 delta.mediaUpserts=['photo-z','photo-A','photo-c','photo-0'].map(key=>({...delta.mediaUpserts[0],key,uploadedAt:date}));
 const before=JSON.stringify(base);
 const merged=applyDelta(base,delta);assert.ok(merged);
 assert.deepEqual(merged.data.items.map(x=>x.key),['photo-0','photo-A','photo-b','photo-c','photo-z','photo-a']);
 assert.equal(JSON.stringify(base),before);
 const fullSource=readFileSync('worker/catalog-views.ts','utf8');
 const {projectVisibleCatalogMedia}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(fullSource,{mode:'strip'})).toString('base64'));
 const storageOrder=[...base.items,...delta.mediaUpserts].sort((a,b)=>Buffer.compare(Buffer.from('media:'+a.key),Buffer.from('media:'+b.key)));
 assert.deepEqual(merged.data.items,projectVisibleCatalogMedia(storageOrder,new Set(['folder-one'])).visible);
 const calls=[];
 const result=await negotiateCatalogBootstrap({data:base,etag:goodEtag},certificateA,async incremental=>{calls.push(incremental);return reply(delta);},()=>true,()=>{});
 assert.equal(result.usedDelta,true);assert.deepEqual(calls,[true]);
 delta.mediaUpserts=[{...delta.mediaUpserts[0],key:'photo-ñ'}];assert.equal(applyDelta(base,delta),null);
 const moved=deltaBase();moved.items[1].uploadedAt=date;
 delta.mediaUpserts=[{...deltaPayload().mediaUpserts[0],key:'photo-d',uploadedAt:date}];
 assert.equal(applyDelta(moved,delta),null,'unproven legacy order remains fail closed');
});


test('SQL06B2A delta merger is loaded on demand, keeping the initial entry budget intact',()=>{
 const main=readFileSync('src/app/App.tsx','utf8');
 assert.match(main,/await import\('\.\.\/services\/catalog-delta-merge'\)/);
 assert.doesNotMatch(helperSource,/function applyCertifiedCatalogDelta|function negotiateCatalogBootstrap/);
 assert.doesNotMatch(main,/^import[^\n]*negotiateCatalogBootstrap/m);
});

test('SQL06B2D weak catalog validators preserve exact revision and conflict rejection',()=>{
  assert.equal(clientHasCurrentCatalogVersion(new Headers({'If-None-Match':'W/'+version}),version),true);
  assert.equal(clientHasCurrentCatalogVersion(new Headers({'If-None-Match':'W/'+version,'X-HN-Catalog-Version':version}),version),true);
  assert.equal(clientHasCurrentCatalogVersion(new Headers({'If-None-Match':'"old"','X-HN-Catalog-Version':version}),version),false);
  for(const tag of ['*','W/"old"',version+', "old"','W/W/'+version]){
    assert.equal(clientHasCurrentCatalogVersion(new Headers({'If-None-Match':tag}),version),false);
  }
  const base=deltaBase(), delta=deltaPayload();
  const strong='"hn-catalog-revision-b"', weak='W/'+strong;
  const result=applyCertifiedCatalogDelta(base,'W/'+goodEtag,certificateA,delta,weak);
  assert.ok(result);
  assert.equal(result.etag,weak);
  assert.equal(result.data.items.length,3);
  assert.equal(applyCertifiedCatalogDelta(base,'W/'+goodEtag,certificateA,delta,'W/"wrong"'),null);
  assert.equal(applyCertifiedCatalogDelta(base,'W/'+goodEtag,'c1.invalid',delta,weak),null);
});

test('SQL07B2 folder-only and mixed delta add folders before resolving media without changing base',()=>{
 const base=deltaBase();base.folders=[{key:'folder-one',name:'Original',parentKey:null,createdAt:'2026-11-03T00:00:00Z',sortOrder:0}];
 const added={key:'folder-new',name:'New',parentKey:null,createdAt:'2026-11-03T00:03:00Z',sortOrder:1};
 const delta={...deltaPayload(),mediaUpserts:[],accountUpserts:[],folderUpserts:[added]};
 const before=JSON.stringify(base);
 const result=applyDelta(base,delta);assert.ok(result);
 assert.deepEqual(result.data.folders,[base.folders[0],added]);assert.equal(result.data.catalogIntegrity.folders,2);
 assert.equal(JSON.stringify(base),before);
 const mixed=applyDelta(base,{...delta,mediaUpserts:[{...deltaPayload().mediaUpserts[0],folderKey:added.key}]});
 assert.ok(mixed);assert.equal(mixed.data.items[0].folderKey,added.key);
 for(const bad of [null,{},[added,added],[{...added,key:'folder-one'}],[{...added,parentKey:'missing'}],[{...added,parentKey:added.key}],[{...added,sortOrder:0,name:'Original'}],[{...added,source:'google-drive'}],[{...added,createdAt:'bad'}]]){
  assert.equal(applyDelta(base,{...delta,folderUpserts:bad}),null);
 }
 assert.equal(applyDelta(base,{...delta,folderUpserts:Array.from({length:129},(_,i)=>({...added,key:'f'+i}))}),null);
});

test('SQL07D2 large response marker allows up to 512 changes; legacy and oversized rejected',()=>{
 const base=deltaBase();const mediaUpserts=Array.from({length:400},(_,i)=>({key:'large-'+i,accountId:'account-a',folderKey:null,uploadedAt:new Date(Date.UTC(2026,0,1)+i*1000).toISOString()}));
 const delta={...deltaPayload(),mediaUpserts,accountUpserts:[]};
 assert.equal(applyDelta(base,delta),null);
 assert.equal(applyDelta(base,{...delta,largeDelta:true}).data.items.length,402);
 assert.equal(applyDelta(base,{...delta,largeDelta:true,mediaUpserts:Array.from({length:513},(_,i)=>({...mediaUpserts[0],key:'too-'+i}))}),null);
});
