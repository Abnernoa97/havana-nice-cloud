import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const strip=s=>stripTypeScriptTypes(s.replace(/^import .*$/gm,'').replaceAll('export ',''),{mode:'strip'});
const helper=strip(read('src/features/offline/native-offline-access.ts'));
const etag='"hn-catalog-abc"',sha='a'.repeat(64);
const window={HavanaNativeUploads:{supportsNativeOfflineAccess:()=>true}};
function lab(send){return new Function('window','nativeOfflineAccessMessage',helper+';return {authorizeNativeOfflineAccess,revokeNativeOfflineAccess}')(window,send)}
test('grant requires live guard, exact revision and native ACK',async()=>{
 const good=lab(async req=>{assert.deepEqual(req,{op:'access-authorize',etag});return {allowed:true,etag,sha}});
 assert.equal(await good.authorizeNativeOfflineAccess('abc',()=>true),true);
 assert.equal(await good.authorizeNativeOfflineAccess('abc',()=>false),false);
 assert.equal(await good.authorizeNativeOfflineAccess('wrong revision',()=>true),false);
 for(const reply of [{allowed:false,etag,sha},{allowed:true,etag:'wrong',sha},{allowed:true,etag,sha:'bad'}])
  assert.equal(await lab(async()=>reply).authorizeNativeOfflineAccess('abc',()=>true),false);
});
test('late authorization ACK after revocation cannot admit access',async()=>{
 let resolve;const p=lab(req=>req.op==='access-revoke'?Promise.resolve({ok:true}):new Promise(r=>resolve=r));
 const pending=p.authorizeNativeOfflineAccess('abc',()=>true);
 await p.revokeNativeOfflineAccess();resolve({allowed:true,etag,sha});
 assert.equal(await pending,false);
});
test('offline catalog checks native grant before and after reading, no web fallback',async()=>{
 const src=read('src/features/offline/native-photo-port.ts');
 const code=strip(src.slice(src.indexOf('export async function loadAuthorizedNativePhotoCatalog'),src.indexOf('export async function loadNativeOfflineCatalogVersion')));
 let reads=0;const catalog={data:{items:[]},etag};
 const load=(replies,host=window)=>new Function('window','nativeOfflineAccessMessage','loadNativePhotoCatalog',code+';return loadAuthorizedNativePhotoCatalog')(host,async()=>replies.shift(),async()=>{reads++;return catalog});
 assert.equal(await load([{allowed:false}])(),null);assert.equal(reads,0);
 assert.equal(await load([{allowed:true,etag,sha},{allowed:false}])(),null);
 assert.equal(await load([{allowed:true,etag,sha},{allowed:true,etag,sha:'b'.repeat(64)}])(),null);
 assert.deepEqual(await load([{allowed:true,etag,sha},{allowed:true,etag,sha}])(),catalog);
 assert.deepEqual(await load([], {})(),catalog);
});
test('grant is local, revision-bound, revocation non-destructive and all auth refusals routed',()=>{
 const store=read('android/app/src/main/java/com/havananice/cloud/security/NativeOfflineAccess.kt');
 assert.match(store,/catalog\.etag == etag && catalog\.sha == sha/);
 assert.match(store,/currentBinding == null \|\| currentBinding == binding/);
 assert.match(store,/checkNotNull\(currentBinding\(context\)\)/);
 assert.match(store,/putString\("grant",""\)\.commit\(\)/);
 assert.doesNotMatch(store,/fetch\(|\.delete\(|clearPilot/);
 for(const f of ['src/app/App.tsx','src/app/coordination/useInitialCatalogSession.ts','src/app/coordination/useOfflineReconnect.ts','src/app/coordination/useCatalogReadCoordinator.ts'])
   assert.match(read(f),/revokeNativeOfflineAccess/);
});
test('lazy photo coordinator is single-flight and discards stale admission before starting',()=>{
 const app=read('src/app/App.tsx');
 assert.doesNotMatch(app,/^import \{ runPhotoSync \}/m);
 assert.match(app,/const version=privateDataReadVersionRef.current;\s*const \{runPhotoSync\}=await import\(/);
 assert.match(app,/if\(version!==privateDataReadVersionRef.current\|\|offlineClearTaskRef.current\)return;/);
 assert.match(app,/if \(offlineSyncTaskRef.current\) return;\s*if \(offlineSyncActiveRef.current \|\| offlineClearTaskRef.current\) return;/);
 assert.match(app,/\.\.\.syncAdmissionRef.current/);
});
