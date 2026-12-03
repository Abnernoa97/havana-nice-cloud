import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read=(path)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const load=async(path)=>{
  const js=stripTypeScriptTypes(read(path),{mode:'strip'});
  return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
};
const {thumbnailReadPermission}=await load('src/services/auth-types.ts');
const {runLogin}=await load('src/features/profile/runLogin.ts');
const {runRefreshStorageQuotas}=await load('src/features/drive/refreshStorageQuotas.ts');
const {describeBootstrapFailure,nextCloudQuotaResetUtc}=await load('src/services/catalog-conditional-version.ts');

test('private thumbnail gate denies unauthenticated, unverified and opt-out sessions',()=>{
  const base={authenticated:true,offlineMode:false,offlineEnabled:true,awaitingOnlineSession:false,onlineCatalogVerified:true};
  assert.equal(thumbnailReadPermission({...base,authenticated:false}),null);
  assert.equal(thumbnailReadPermission({...base,offlineEnabled:false}),null);
  assert.equal(thumbnailReadPermission({...base,onlineCatalogVerified:false}),null);
  assert.equal(thumbnailReadPermission({...base,awaitingOnlineSession:true}),'pending');
  assert.equal(thumbnailReadPermission({...base}),'online');
  assert.equal(thumbnailReadPermission({...base,offlineMode:true}),'offline');
  assert.equal(thumbnailReadPermission({...base,offlineMode:true,offlineEnabled:false}),null);
});

test('catalog HTTP failures retain exact stage/reason labels and UTC quota pause',()=>{
  assert.equal(describeBootstrapFailure(500,{error:'bootstrap_storage_read_failed',stage:'media',reason:'daily_quota'}),'Catálogo: HTTP 500 · fallo interno: media · límite diario de Cloudflare');
  assert.equal(describeBootstrapFailure(503,{reason:'overloaded'}),'Catálogo: HTTP 503 · servidor sobrecargado');
  assert.equal(describeBootstrapFailure(507,{reason:'storage_full'}),'Catálogo: HTTP 507 · almacenamiento lleno');
  assert.equal(describeBootstrapFailure(500,{reason:'storage_error'}),'Catálogo: HTTP 500 · error de almacenamiento');
  assert.equal(describeBootstrapFailure(404,{stage:'unknown',error:'bootstrap_storage_read_failed'}),'Catálogo: HTTP 404');
  assert.equal(nextCloudQuotaResetUtc(new Date('2026-12-31T23:59:00.000Z')),Date.parse('2027-01-01T00:00:15.000Z'));
});

test('login retains same-origin POST, errors, optional native token and verified catalog loading',async()=>{
  const previousFetch=globalThis.fetch,previousWindow=globalThis.window;
  const calls=[],errors=[],passwords=[],auths=[];
  const ctx={setLoginError:x=>errors.push(x),setPassword:x=>passwords.push(x),setAuth:x=>auths.push(x),loadPrivateData:async()=>{calls.push('catalog')}};
  try{
    globalThis.window={HavanaNativeUploads:{isAvailable:()=>true},localStorage:{setItem:(k,v)=>calls.push([k,v])}};
    globalThis.fetch=async(url,opts)=>{calls.push([url,opts]);return {ok:true,json:async()=>({deviceToken:'test-token'})}};
    await runLogin('test-only-password',ctx);
    assert.equal(calls[0][0],'/api/auth/login');
    assert.equal(calls[0][1].credentials,'same-origin');
    assert.equal(calls[0][1].method,'POST');
    assert.equal(calls[0][1].body,JSON.stringify({password:'test-only-password'}));
    assert.deepEqual(calls[1],['hn_trusted_device_token','test-token']);
    assert.equal(calls[2],'catalog');
    assert.deepEqual(auths,[{configured:true,authenticated:true}]);
    assert.deepEqual(passwords,['']);
    assert.equal(errors[0],'');
    globalThis.fetch=async()=>({ok:false,json:async()=>({error:'too_many_attempts'})});
    await runLogin('bad',ctx);
    assert.equal(errors.at(-1),'Demasiados intentos. Intenta de nuevo en unos minutos.');
    assert.equal(calls.filter(x=>x==='catalog').length,1,'a refused login must never read private catalog');
    globalThis.fetch=async()=>({ok:false,json:async()=>({error:'wrong_password'})});
    await runLogin('bad',ctx);
    assert.equal(errors.at(-1),'Contraseña incorrecta.');
  }finally{globalThis.fetch=previousFetch;globalThis.window=previousWindow;}
});

test('quotas keep one inflight call, 30s throttle, explicit refresh and same-origin POST',async()=>{
  const previousFetch=globalThis.fetch;
  const calls=[],seen=[];
  const ctx={quotaRefreshInFlightRef:{current:false},quotaLastRefreshRef:{current:0},setGoogleAccounts:items=>seen.push(items)};
  try{
    globalThis.fetch=async(url,opts)=>{calls.push([url,opts]);return {ok:true,json:async()=>({accounts:[{id:'test'}]})}};
    await runRefreshStorageQuotas(false,ctx);
    assert.equal(calls.length,1);
    assert.equal(calls[0][0],'/api/google/accounts/refresh');
    assert.equal(calls[0][1].method,'POST');
    assert.equal(calls[0][1].credentials,'same-origin');
    assert.deepEqual(seen,[[{id:'test'}]]);
    await runRefreshStorageQuotas(false,ctx);
    assert.equal(calls.length,1,'throttle is preserved');
    await runRefreshStorageQuotas(true,ctx);
    assert.equal(calls.length,2,'force bypasses throttle');
    ctx.quotaRefreshInFlightRef.current=true;
    await runRefreshStorageQuotas(true,ctx);
    assert.equal(calls.length,2,'concurrent refresh must not double request');
  }finally{globalThis.fetch=previousFetch;}
});

test('the session watcher and logout keep one owner and no new cache writer',()=>{
  const app=read('src/app/App.tsx');
  const watcher=read('src/features/profile/useOnlineSessionVerification.ts');
  assert.match(app,/useOnlineSessionVerification\(auth\?\.authenticated, onlineCatalogVerified, offlineMode/);
  assert.equal(watcher.split("fetch('/api/auth/status'").length-1,1);
  assert.match(watcher,/Date\.now\(\) - last < 5 \* 60_000/);
  assert.match(watcher,/setInterval\(verify, 60_000\)/);
  assert.match(watcher,/window\.setTimeout\(\(\) => controller\.abort\(\), 9000\)/);
  assert.match(watcher,/document\.removeEventListener\('visibilitychange', verify\)/);
  assert.match(app,/if \(offlineMode\) \{[\s\S]*?Para cerrar sesión con seguridad/);
  assert.match(app,/await offlineSyncTaskRef\.current\?\.catch\(\(\)=>undefined\)/);
  assert.match(app,/await clearPhotoCopiesIncludingNative\(clearAllOfflineData\)\.catch/);
  const cleanup=read('src/features/offline/thumbnails.ts');
  assert.match(cleanup,/clearThumbnailManifest\(\);[\s\S]*?return clearWeb\(\)/);
  assert.match(cleanup,/Promise\.allSettled\(\[clearWeb\(\), import\('\.\/native-photo-port'\)\.then\(port => port\.clearNativePhotoCopies\(\)\)\]\)/);
  assert.match(cleanup,/results\.some\(result => result\.status === 'rejected'\)/);
  const native=read('src/features/offline/native-photo-port.ts');
  assert.match(native,/blocked = true;\s*videoRecovered = false;\s*clearSucceeded = false;\s*const version=\+\+epoch;\s*const reply = await send\(\{op:'clear'\}/);
  assert.match(native,/if \(!reply\?\.ok \|\| version!==epoch\) throw Error\('native_photo_clear_failed'\);\s*clearSucceeded=true;/);
  const nativeMessages=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt');
  assert.match(nativeMessages,/blocked = true\s*videoRecovered=false\s*clearSucceeded=false\s*generation\+\+/);
  assert.match(nativeMessages,/val recover=blocked && clearSucceeded && !clearing && op=="original-sync"/);
  assert.match(nativeMessages,/NativeOriginalAuthorization\(network,true\)[\s\S]*?\.catalog\(NativeOfflineFiles.Kind.VIDEO,binding\)/);
  assert.match(nativeMessages,/if \(busy \|\| blocked \|\| op !in setOf\("read", "import", "repair"\)/);
  assert.doesNotMatch(watcher,/indexedDB|localStorage|caches\.|saveOfflineCatalog|clearAllOfflineData/);
});

test('ordinary status checks preserve offline receipt session binding; renew only near expiry',()=>{
 const worker=read('worker/index.ts');
 const status=worker.slice(worker.indexOf("url.pathname === '/api/auth/status'"),worker.indexOf("url.pathname === '/api/auth/device'"));
 assert.match(status,/if \(authenticated && accessPassword\)/);
 assert.match(status,/expires - Math.floor\(Date.now\(\) \/ 1000\) <= 7 \* 86400/);
 assert.ok(status.indexOf('if (Number.isFinite(expires)')<status.indexOf("headers.append('set-cookie'"));
});
