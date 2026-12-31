import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const strip=s=>stripTypeScriptTypes(s.replace(/^import .*$/gm,'').replaceAll('export ',''),{mode:'strip'});
const policy=strip(read('src/services/catalog-conditional-version.ts'));
const helper=strip(read('src/features/offline/native-catalog-authority.ts'));
const catalog={accounts:[{id:'a'}],folders:[{key:'folder',name:'Folder'}],items:[{key:'photo',accountId:'a'}],google:{},catalogIntegrity:{consistent:true,revision:'r1',accounts:1,folders:1,items:1}};
const tag='"hn-catalog-r1"';
function lab(saved,ack=true,resetDuringRead=false){
  const saves=[],primes=[];
  let epoch=0;
  const f=new Function('loadAuthorizedNativePhotoCatalog','saveNativePhotoCatalog','nativePhotoReadEpoch','primeNativePhotoManifest','indexNativePhotoManifest',policy+helper+';return {readAuthoritativeNativeCatalog,commitAuthoritativeNativeCatalog};')(
    async()=>{if(resetDuringRead)epoch++;return saved},async(...args)=>{saves.push(args);return ack},
    ()=>epoch,(index,ticket)=>{primes.push({index,ticket});return true},records=>new Map(records.map(record=>[record.key,record])));
  return {...f,saves,primes};
}
test('Android admits the complete verified native catalog, never a mismatched revision or corrupt shape',async()=>{
  assert.deepEqual(await lab({data:catalog,etag:tag}).readAuthoritativeNativeCatalog(),{data:catalog,etag:tag});
  for (const saved of [null,{data:catalog,etag:'"hn-catalog-other"'},{data:{...catalog,items:[]},etag:tag},{data:null,etag:tag}])
    assert.equal(await lab(saved).readAuthoritativeNativeCatalog(),null);
});
test('native local revision retains HTTP provenance for null and weak validators',async()=>{
  for (const http of [null,'W/'+tag,tag,'"wrong"']) {
    const result=await lab({data:{...catalog,nativeCatalogHttpEtag:http},etag:tag}).readAuthoritativeNativeCatalog();
    assert.deepEqual(result,{data:catalog,etag:http===tag||http==='W/'+tag?http:null});
  }
  for (const http of [undefined,'W/'+tag,tag]){
    const host=lab(null);
    await host.commitAuthoritativeNativeCatalog(catalog,http);
    assert.deepEqual(host.saves,[[catalog,tag,http??null]]);
  }
});
test('native commit failure, incomplete catalog and mismatched expected revision never approve browser fallback',async()=>{
  const noAck=lab(null,false);
  await assert.rejects(noAck.commitAuthoritativeNativeCatalog(catalog),/native_catalog_unconfirmed/);
  const invalid=lab(null);
  await assert.rejects(invalid.commitAuthoritativeNativeCatalog({...catalog,items:[]}),/native_catalog_unconfirmed/);
  await assert.rejects(invalid.commitAuthoritativeNativeCatalog(catalog,tag,'"hn-catalog-wrong"'),/native_catalog_unconfirmed/);
  assert.deepEqual(invalid.saves,[]);
});
function engineLab({native=true,enabled=true,mirrorFails=false,nativeRead=null,nativeCommitFails=false}={}){
  const source=read('src/features/offline/engine.ts');
  const code=strip(source.slice(source.indexOf('export async function saveOfflineCatalog('),source.indexOf('export async function loadOfflineCatalog<T')))
    .replaceAll("import('./native-catalog-authority')",'Promise.resolve(owner)')
    .replaceAll("import('./native-photo-port')",'Promise.resolve(legacyPort)');
  let reads=0,writes=0,commits=0,published=0;
  const mirror={data:catalog,etag:tag};
  const funcs=new Function('window','owner','legacyPort','serializeOfflineWrite','offlineSettings','getRecord','setRecord',code+';return {saveOfflineCatalog,loadOfflineCatalogVersion};')(
    native?{HavanaNativeUploads:{supportsNativeCatalogAuthority:()=>true},HavanaNativePhotos:{}}:{},
    {readAuthoritativeNativeCatalog:async()=>nativeRead,commitAuthoritativeNativeCatalog:async()=>{commits++;if(nativeCommitFails)throw Error('native_catalog_unconfirmed')}},
    {},fn=>fn(),async()=>({enabled}),async()=>{reads++;return mirror},async()=>{writes++;if(mirrorFails)throw Error('IDB failure')});
  return {...funcs,counts:()=>({reads,writes,commits,published}),publish:()=>{published++}};
}
test('new host cannot serve a stale WebView catalog after a failed native read; opt-out still wins',async()=>{
  const failed=engineLab();
  assert.equal(await failed.loadOfflineCatalogVersion(),null);
  assert.equal(failed.counts().reads,0);
  const valid=engineLab({nativeRead:{data:catalog,etag:tag}});
  assert.deepEqual(await valid.loadOfflineCatalogVersion(),{data:catalog,etag:tag});
  assert.equal(valid.counts().reads,0);
  const disabled=engineLab({enabled:false,nativeRead:{data:catalog,etag:tag}});
  assert.equal(await disabled.loadOfflineCatalogVersion(),null);
  assert.equal(disabled.counts().reads,0);
});
test('native ACK permits publication even if compatibility mirror fails; failed ACK never publishes',async()=>{
  const success=engineLab({mirrorFails:true});
  await success.saveOfflineCatalog(catalog,tag,success.publish);
  assert.deepEqual(success.counts(),{reads:0,writes:1,commits:1,published:1});
  const failed=engineLab({nativeCommitFails:true});
  await assert.rejects(failed.saveOfflineCatalog(catalog,tag,failed.publish),/native_catalog_unconfirmed/);
  assert.deepEqual(failed.counts(),{reads:0,writes:0,commits:1,published:0});
});
test('PWA maintains browser transaction ownership and existing error semantics',async()=>{
  const web=engineLab({native:false});
  assert.deepEqual(await web.loadOfflineCatalogVersion(),{data:catalog,etag:tag});
  await web.saveOfflineCatalog(catalog,tag,web.publish);
  assert.deepEqual(web.counts(),{reads:1,writes:1,commits:0,published:1});
  const failed=engineLab({native:false,mirrorFails:true});
  await assert.rejects(failed.saveOfflineCatalog(catalog,tag,failed.publish),/IDB failure/);
  assert.equal(failed.counts().published,0);
});
test('authenticated 304 migration is capability and active-catalog gated; no new network request',()=>{
  const coordinator=read('src/app/coordination/useCatalogReadCoordinator.ts');
  const bridge=read('android/app/src/main/java/com/havananice/cloud/bridges/NativeUploadBridge.kt');
  const admission=read('src/features/offline/native-catalog-admission.ts').split('export async function admitNativeCatalogAfterOnlineStartup')[1];
  assert.match(coordinator,/onlineStartupIndexRef.current && window.HavanaNativeUploads\?\.supportsNativeCatalogAuthority\?\.\(\)===true/);
  assert.match(coordinator,/\(\)=>isLatestRead\(\)&&liveCatalogRef.current===verifiedLocalCatalog/);
  assert.match(admission,/!current\(\)\|\|!\(await offlineSettings\(\)\).enabled\|\|!current\(\)/);
  assert.doesNotMatch(admission,/fetch\(/);
  assert.match(bridge,/fun supportsNativeCatalogAuthority\(\): Boolean = activity.isTrustedNativePage\(\)/);
});

test('only an exact admitted catalog primes the reader; reset during bridge read blocks adoption',async()=>{
  const valid=lab({data:catalog,etag:tag});
  await valid.readAuthoritativeNativeCatalog();
  assert.equal(valid.primes.length,1);
  assert.equal(valid.primes[0].index.get('photo'),catalog.items[0]);
  const refused=lab({data:catalog,etag:'\"hn-catalog-other\"'});
  assert.equal(await refused.readAuthoritativeNativeCatalog(),null);
  assert.equal(refused.primes.length,0);
  const reset=lab({data:catalog,etag:tag},true,true);
  await reset.readAuthoritativeNativeCatalog();
  assert.equal(reset.primes.length,0);
});
