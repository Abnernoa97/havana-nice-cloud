import { readAppImplementation } from './helpers/app-source.mjs';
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
  const app=readAppImplementation();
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
  assert.match(cleanup,/Promise\.allSettled\(\[clearWeb\(\), import\('\.\/native-photo-port'\)\.then\(port => port\.clearNativePhotoCopies\(release\)\)\]\)/);
  assert.match(cleanup,/results\.some\(result => result\.status === 'rejected'\)/);
  const native=read('src/features/offline/native-photo-port.ts');
  assert.match(native,/blocked = true;\s*videoRecovered = false;\s*clearSucceeded = false;\s*const version=\+\+epoch;[\s\S]*?const reply = await send\(\{op:'clear',release\}/);
  assert.match(native,/if \(!reply\?\.ok \|\| version!==epoch\) throw Error\('native_photo_clear_failed'\);\s*if \(!release\) return;/);
  const nativeMessages=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt');
  assert.match(nativeMessages,/blocked = true\s*videoRecovered=false\s*clearSucceeded=false\s*generation\+\+/);
  assert.match(nativeMessages,/val recover=blocked && clearSucceeded && !clearing && op=="original-sync"/);
  assert.match(nativeMessages,/NativeOriginalAuthorization\(network,true\)[\s\S]*?\.catalog\(NativeOfflineFiles.Kind.VIDEO,binding\)/);
  assert.match(nativeMessages,/if \(busy \|\| blocked \|\| op !in setOf\("read", "import", "repair"\)/);
  assert.doesNotMatch(watcher,/indexedDB|localStorage|caches\.|saveOfflineCatalog|clearAllOfflineData/);
});

test('ordinary status checks preserve offline receipt session binding; renew only near expiry',()=>{
 const worker=read('worker/index.ts');
 const routes=read('worker/auth/routes.ts');
 const status=routes.slice(routes.indexOf("url.pathname === '/api/auth/status'"),routes.indexOf("url.pathname === '/api/auth/device'"));
 assert.ok(worker.indexOf('await handleAuthRequest(')>0);
 assert.ok(worker.indexOf('if (authResponse) return authResponse;')<worker.indexOf('if (!authenticated) {'));
 assert.match(status,/if \(authenticated && accessPassword\)/);
 assert.match(status,/expires - Math.floor\(Date.now\(\) \/ 1000\) <= 7 \* 86400/);
 assert.ok(status.indexOf('if (Number.isFinite(expires)')<status.indexOf("headers.append('set-cookie'"));
});

const moduleUrl=path=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read(path),{mode:'strip'})).toString('base64');
const session=await import(moduleUrl('worker/auth/session.ts'));
const routeJs=stripTypeScriptTypes(read('worker/auth/routes.ts'),{mode:'strip'})
  .replace("'./session'",JSON.stringify(moduleUrl('worker/auth/session.ts')))
  .replace("'../http/response'",JSON.stringify(moduleUrl('worker/http/response.ts')));
const {handleAuthRequest}=await import('data:text/javascript;base64,'+Buffer.from(routeJs).toString('base64'));

test('server auth owner preserves private cookie, token and rate-limit contracts',async()=>{
  const secret='test-only-secret',env={APP_ACCESS_PASSWORD:secret};
  let reads=0,failures=0,clears=0,blocked=0;
  const getStore=()=>({canAttemptLogin:async()=>{reads++;return blocked},recordLoginFailure:async()=>{failures++},clearLoginFailures:async()=>{clears++}});
  const invoke=async(path,body,cookie)=>{
    const url=new URL(path,'https://example.test');
    const request=new Request(url,{method:body===undefined?'GET':'POST',headers:cookie?{cookie}:{},body:body===undefined?undefined:JSON.stringify(body)});
    return handleAuthRequest(request,url,secret,await session.isAuthenticated(request,env),getStore);
  };
  assert.equal((await invoke('/api/health')).status,200);
  assert.equal(await invoke('/api/media'),null);
  assert.equal(reads,0);
  assert.equal((await invoke('/api/auth/login',{password:'incorrect'})).status,401);
  assert.equal(failures,1);
  blocked=1001;
  const limited=await invoke('/api/auth/login',{password:secret});
  assert.equal(limited.status,429);
  assert.equal((await limited.json()).retryAfterSeconds,2);
  blocked=0;
  const signed=await invoke('/api/auth/login',{password:secret});
  assert.equal(signed.status,200);
  assert.equal(clears,1);
  const cookieHeader=signed.headers.get('set-cookie');
  assert.match(cookieHeader,/HttpOnly; Secure; SameSite=Lax/);
  const cookie=cookieHeader.split(';')[0];
  const req=new Request('https://example.test',{headers:{cookie}});
  assert.equal(await session.isAuthenticated(req,env),true);
  assert.equal(await session.isAuthenticated(req,{APP_ACCESS_PASSWORD:'different'}),false);
  const status=await invoke('/api/auth/status',undefined,cookie);
  assert.deepEqual(await status.json(),{configured:true,authenticated:true});
  assert.equal(status.headers.get('set-cookie'),null);
  const token=(await signed.json()).deviceToken;
  assert.equal(await session.deviceTokenMatches(token,secret),true);
  assert.equal(await session.deviceTokenMatches(token+'.bad',secret),false);
  assert.equal((await invoke('/api/auth/device',{token})).status,200);
  assert.equal((await invoke('/api/auth/device',{token:'invalid'})).status,401);
  assert.match((await invoke('/api/auth/logout',{})).headers.get('set-cookie'),/Max-Age=0/);
  assert.equal(reads,3,'only login accesses the rate-limit store');
});

test('Google transport preserves token reuse and resumable request geometry without real network',async()=>{
  const google=await import(moduleUrl('worker/google/transport.ts'));
  const originalFetch=globalThis.fetch,calls=[];
  const env={GOOGLE_CLIENT_ID:'test-id',GOOGLE_CLIENT_SECRET:'test-secret'};
  try{
    globalThis.fetch=async(url,options)=>{
      calls.push({url,options});
      if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'test-access',expires_in:3600});
      if(url.includes('generateIds'))return Response.json({ids:['fresh-id']});
      if(url.includes('uploadType=resumable'))return new Response(null,{headers:{location:'https://example.test/upload/session'}});
      return Response.json({id:'remote-id'});
    };
    assert.equal(await google.refreshGoogleAccessToken('test-refresh',env),'test-access');
    assert.equal(await google.refreshGoogleAccessToken('test-refresh',env),'test-access');
    assert.equal(calls.length,1);
    assert.equal(calls[0].options.body.get('grant_type'),'refresh_token');
    assert.equal(await google.generateFreshNativeGoogleId('test-access'),'fresh-id');
    assert.equal(await google.initiateDriveUpload('test-access','photo.jpg','image/jpeg',1048577,'fresh-id'),'https://example.test/upload/session');
    const upload=calls[2].options;
    assert.equal(upload.headers['x-upload-content-length'],'1048577');
    assert.deepEqual(JSON.parse(upload.body),{name:'photo.jpg',mimeType:'image/jpeg',id:'fresh-id'});
    assert.deepEqual(await google.getDriveFileMetadata('test-access','remote-id'),{id:'remote-id'});
    assert.match(calls[3].url,/supportsAllDrives=true/);
    globalThis.fetch=async()=>new Response(null,{status:404});
    await assert.rejects(google.getDriveFileMetadata('test-access','remote-id'),/google_drive_file_metadata_failed_404/);
  }finally{globalThis.fetch=originalFetch;}
});

test('native device exchange gets a real signed media session with no SQL access',async()=>{
  const secret='native-candidate-test-only';
  const env={APP_ACCESS_PASSWORD:secret};
  const token=await session.createDeviceToken(secret);
  const url=new URL('https://example.test/api/auth/device');
  const request=new Request(url,{method:'POST',body:JSON.stringify({token})});
  const response=await handleAuthRequest(request,url,secret,false,()=>assert.fail('device exchange must not open SQL'));
  assert.equal(response.status,200);
  const cookie=response.headers.get('set-cookie').split(';')[0];
  assert.match(cookie,/^hn_cloud_session=v1\.[0-9]+\.[A-Za-z0-9_-]{43}$/);
  assert.equal(await session.isAuthenticated(new Request('https://example.test/api/media',{headers:{cookie}}),env),true);
});

test('native photo protocol is acknowledged only on exact authenticated opt-in, no additional SQL',async()=>{
  const secret='native-candidate-test-only';
  const token=await session.createDeviceToken(secret);
  const url=new URL('https://example.test/api/auth/device');
  const header='x-hn-native-photo-queue';
  const invoke=(value,credential=token)=>handleAuthRequest(
    new Request(url,{method:'POST',headers:value===null?{}:{[header]:value},body:JSON.stringify({token:credential})}),
    url,secret,false,()=>assert.fail('no SQL for native protocol'));
  for(const value of [null,'v2','v1, v1']){
    const legacy=await invoke(value);
    assert.equal(legacy.status,200);
    assert.equal(legacy.headers.get(header),null);
    assert.deepEqual(Object.keys(await legacy.json()).sort(),['deviceToken','ok']);
  }
  const admitted=await invoke('v1');
  assert.equal(admitted.status,200);
  assert.equal(admitted.headers.get(header),'v1');
  assert.match(admitted.headers.get('set-cookie'),/^hn_cloud_session=/);
  const denied=await invoke('v1','invalid');
  assert.equal(denied.status,401);
  assert.equal(denied.headers.get(header),null);
});
