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
