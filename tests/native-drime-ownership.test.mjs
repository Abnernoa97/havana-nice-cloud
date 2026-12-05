import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const root='android/app/src/main/java/com/havananice/cloud/';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('native modules have physical homes and original JVM component identities',()=>{
 const dirs=readdirSync(new URL('../'+root,import.meta.url),{withFileTypes:true});
 assert.equal(dirs.filter(x=>x.isFile()&&x.name.endsWith('.kt')).length,0);
 for(const dir of ['app','video','offline','photos','uploads','bridges','security','diagnostics','providers'])assert.ok(dirs.some(x=>x.isDirectory()&&x.name===dir));
 const files=readdirSync(new URL('../'+root,import.meta.url),{recursive:true}).filter(x=>typeof x==='string'&&x.endsWith('.kt'));
 assert.equal(new Set(files.map(x=>x.split('/').at(-1))).size,files.length);
 for(const file of files)assert.match(read(root+file),/^package com\.havananice\.cloud\s/m);
});
test('Drime native is isolated, gated and uses the same durable journal protocol',()=>{
 const worker=read('worker/index.ts'),queue=read(root+'uploads/QueueItem.kt'),store=read(root+'uploads/UploadStore.kt'),native=read(root+'uploads/UploadWorker.kt'),provider=read(root+'providers/drime/NativeDrimeUpload.kt'),api=read(root+'providers/drime/NativeDrimeApi.kt'),source=read(root+'providers/drime/NativeDrimeSource.kt');
 assert.match(worker,/nativeEnabled:enabled&&env\.DRIME_NATIVE_WRITE_ENABLED==='1'/);
 assert.match(worker,/const nativeRequest=request\.headers\.get\('x-havana-native-drime'\)==='1'/);
 assert.match(worker,/const nativePilotAllowsNew=env\.DRIME_NATIVE_WRITE_ENABLED==='1'&&spec\.size<=128\*1024\*1024/);
 assert.match(worker,/if\(nativeRequest&&!nativePilotAllowsNew&&!await store\.getDrimeUpload\(spec\.id\)\)return json\(\{selected:false\},\{headers\}\)/);
 assert.match(queue,/json\.optString\("storageProvider", "google"\)/);
 assert.match(store,/prior\.storageProvider != updated\.storageProvider \|\| prior\.drimeSha256 != updated\.drimeSha256/);
 assert.match(store,/item\.storageProvider != "drime"/);
 const googleUpload=read(root+'providers/google/NativeGoogleUpload.kt');
 assert.ok(native.indexOf('drime.upload(item, cookie')<native.indexOf('googleUpload.upload(item, cookie'));
 assert.match(native,/item = item.copy\(storageProvider = "google", drimeSha256 = null\)/);
 assert.match(googleUpload,/google.registerMedia\(item, cookie\)/);
 assert.doesNotMatch(googleUpload,/NativeDrimeUpload|\/api\/drime\//);
 assert.ok(provider.indexOf('persist(item)')<provider.indexOf('api.post("begin"'));
 assert.match(provider,/api\.post\("status", key\)/);
 assert.match(provider,/NativeDrimePolicy\.validReceipt/);
 assert.match(api,/override fun isOneShot\(\) = true/);
 assert.match(api,/header\("x-havana-native-drime", "1"\)/);
 assert.match(source,/MessageDigest\.getInstance\("SHA-256"\)/);
 assert.doesNotMatch(api,/DRIME_API_TOKEN|googleapis\.com/);
 assert.doesNotMatch(read(root+'providers/google/GoogleDriveUploadApi.kt'),/\/api\/drime\//);
});


test('native pilot bounds only new admissions, never blocks existing journals or changes PWA admission',async()=>{
 const worker=read('worker/index.ts');
 const start=worker.indexOf("        const nativeRequest=request.headers.get('x-havana-native-drime')");
 const end=worker.indexOf('        const accounts=await store.listStoredGoogleAccounts()',start);
 assert.ok(start>0&&end>start);
 const gate=new Function('request','env','spec','store','json','headers','return (async()=>{'+worker.slice(start,end)+'return {admitted:true};})()');
 const MiB=1024*1024;
 async function check(native,enabled,size,existing){
  let reads=0;
  const result=await gate({headers:{get:()=>native?'1':null}},{DRIME_NATIVE_WRITE_ENABLED:enabled?'1':undefined},{id:'fixture',size},{getDrimeUpload:async()=>{reads++;return existing?{}:null;}},body=>body,{});
  return {result,reads};
 }
 assert.deepEqual(await check(true,false,1,false),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,true,128*MiB,false),{result:{admitted:true},reads:0});
 assert.deepEqual(await check(true,true,128*MiB+1,false),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,false,512*MiB,true),{result:{admitted:true},reads:1});
 assert.deepEqual(await check(true,true,512*MiB,true),{result:{admitted:true},reads:1});
 assert.deepEqual(await check(false,false,512*MiB,false),{result:{admitted:true},reads:0});
 assert.doesNotMatch(read('wrangler.jsonc'),/DRIME_NATIVE_WRITE_ENABLED/);
});


test('native 128 MiB pilot uses exact server part geometry and an immutable verified receipt',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const source=stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'});
 const c=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const policy=read(root+'providers/drime/NativeDrimePolicy.kt');
 assert.match(policy,/PART_BYTES = 5 \* 1024 \* 1024/);
 const size=128*1024*1024,id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',sha256='a'.repeat(64);
 const spec={id,name:'pilot.mp4',size,mime:'video/mp4',sha256,folderKey:null,eventName:'ROOT'};
 assert.equal(c.validDrimeSpec(spec),true);
 assert.equal(Math.ceil(size/c.DRIME_PART_BYTES),26);
 assert.equal(c.chooseDrimeForUpload(true,size,size+100,100,0),true);
 assert.equal(c.chooseDrimeForUpload(true,size,size+99,100,0),false);
 assert.equal(c.chooseDrimeForUpload(true,size,size+100,100,size),false);
 let j={...c.newDrimeJournal(spec,0),stage:'parts',session:{kind:'multipart'}};
 assert.equal(c.expectedDrimePartSize(j,26),3*1024*1024);
 assert.equal(c.expectedDrimePartSize(j,27),0);
 for(let n=1;n<=26;n++){
  const bytes=c.expectedDrimePartSize(j,n);
  const claimed=c.claimDrimePart(j,n,bytes,sha256,id,n*1000);
  assert.equal(claimed.kind,'send');
  assert.equal(c.claimDrimePart(claimed.journal,n,bytes,sha256,id,n*1000+1).kind,'busy');
  j=c.ackDrimePart(claimed.journal,id,n,'"etag-'+n+'"',n*1000+2);
  assert.ok(j);
  assert.equal(c.claimDrimePart(j,n,bytes,sha256,id,n*1000+3).kind,'already');
 }
 assert.equal(c.confirmedDrimeParts(j).length,26);
 assert.equal(c.publicDrimeJournal(j).nextPart,27);
 assert.equal(c.inspectDrimeJournal(j).confirmedBytes,size);
 const remote={remoteId:'123',remoteHash:'fixture',size,name:spec.name,mimeType:spec.mime,privateEntry:true};
 assert.throws(()=>c.projectDrimeMedia({...j,stage:'remote_saved',remote},true,'2026-12-05T00:00:00Z'),/drime_not_verified/);
 const verified={...j,stage:'verified',remote};
 const receipt=c.projectDrimeMedia(verified,true,'2026-12-05T00:00:00Z');
 assert.equal(receipt.key,'drime:'+id);
 assert.equal(receipt.storageProvider,'drime');
 assert.equal(receipt.accountId,'drime:primary');
 assert.equal(receipt.sha256Checksum,sha256);
 assert.equal(receipt.size,size);
 assert.equal(receipt.remoteId,'123');
 assert.equal(c.publicDrimeJournal({...verified,stage:'catalogued',item:receipt}).item,receipt);
});
