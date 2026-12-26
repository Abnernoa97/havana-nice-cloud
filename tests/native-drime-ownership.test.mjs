import { readWorkerImplementation } from './helpers/worker-source.mjs';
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
 const worker=readWorkerImplementation(),queue=read(root+'uploads/QueueItem.kt'),store=read(root+'uploads/UploadStore.kt'),native=read(root+'uploads/UploadWorker.kt'),provider=read(root+'providers/drime/NativeDrimeUpload.kt'),api=read(root+'providers/drime/NativeDrimeApi.kt'),source=read(root+'providers/drime/NativeDrimeSource.kt');
 assert.match(worker,/nativeEnabled:enabled&&env\.DRIME_NATIVE_WRITE_ENABLED==='1'/);
 assert.match(worker,/const nativeRequest=request\.headers\.get\('x-havana-native-drime'\)==='1'/);
 assert.match(worker,/const nativePilotAllowsNew=nativeDrimeAllowsNew\(env\.DRIME_NATIVE_WRITE_ENABLED,env\.DRIME_NATIVE_PILOT_MIB,spec.size\)/);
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
 const worker=readWorkerImplementation();
 const start=worker.indexOf("        const nativeRequest=request.headers.get('x-havana-native-drime')");
 const end=worker.indexOf('        const preferDrime=nativeRequest',start);
 assert.ok(start>0&&end>start);
 const {stripTypeScriptTypes}=await import('node:module');
 const {nativeDrimeAllowsNew}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/native-admission.ts'),{mode:'strip'})).toString('base64'));
 const gate=new Function('nativeDrimeAllowsNew','request','env','spec','store','json','headers','return (async()=>{'+worker.slice(start,end)+'return {admitted:true};})()');
 const MiB=1024*1024;
 async function check(native,enabled,size,existing,config){
  let reads=0;
  const result=await gate(nativeDrimeAllowsNew,{headers:{get:()=>native?'1':null}},{DRIME_NATIVE_WRITE_ENABLED:enabled?'1':undefined,DRIME_NATIVE_PILOT_MIB:config},{id:'fixture',size},{getDrimeUpload:async()=>{reads++;return existing?{}:null;}},body=>body,{});
  return {result,reads};
 }
 assert.deepEqual(await check(true,false,1,false),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,true,128*MiB,false),{result:{admitted:true},reads:0});
 assert.deepEqual(await check(true,true,128*MiB+1,false),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,false,512*MiB,true),{result:{admitted:true},reads:1});
 assert.deepEqual(await check(true,true,512*MiB,true),{result:{admitted:true},reads:1});
 assert.deepEqual(await check(false,false,512*MiB,false),{result:{admitted:true},reads:0});
 assert.deepEqual(await check(true,true,256*MiB,false,'256'),{result:{admitted:true},reads:0});
 assert.deepEqual(await check(true,true,256*MiB+1,false,'256'),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,true,256*MiB,true,'128'),{result:{admitted:true},reads:1});
 assert.deepEqual(await check(true,true,128*MiB+1,false,'20480'),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,true,20_000_000_000,false,'20000mb'),{result:{admitted:true},reads:0});
 assert.deepEqual(await check(true,true,20_000_000_001,false,'20000mb'),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,false,20_000_000_000,false,'20000mb'),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,false,256*MiB,false,'256'),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,true,512*MiB,false,'512'),{result:{admitted:true},reads:0});
 assert.deepEqual(await check(true,true,512*MiB+1,false,'512'),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,true,512*MiB,true,'256'),{result:{admitted:true},reads:1});
 assert.deepEqual(await check(true,true,512*MiB,false,'256'),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,false,512*MiB,false,'512'),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,true,2_200_000_000,false,'4096'),{result:{admitted:true},reads:0});
 assert.deepEqual(await check(true,true,4096*MiB,false,'4096'),{result:{admitted:true},reads:0});
 assert.deepEqual(await check(true,true,4096*MiB+1,false,'4096'),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,false,2_200_000_000,false,'4096'),{result:{selected:false},reads:1});
 assert.deepEqual(await check(true,true,2_200_000_000,true,'256'),{result:{admitted:true},reads:1});
 assert.doesNotMatch(read('wrangler.jsonc'),/DRIME_NATIVE_WRITE_ENABLED/);
 assert.match(read('wrangler.jsonc'),/"DRIME_NATIVE_PILOT_MIB": "4096"/);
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


test('native reconnect preserves acknowledged bytes and retries only the interrupted part',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834', retry='2e4cbca8-165f-4780-9cb7-fc4d8f2e4834';
 const size=94*1024*1024,hash='a'.repeat(64),partHash='b'.repeat(64),part=c.DRIME_PART_BYTES;
 const spec={id,name:'reconnect.mp4',size,mime:'video/mp4',sha256:hash,folderKey:null,eventName:'ROOT'};
 let j={...c.newDrimeJournal(spec,0),stage:'parts',session:{kind:'multipart'}};
 for(let n=1;n<=10;n++){
  const claim=c.claimDrimePart(j,n,part,partHash,id,n*1000);
  assert.equal(claim.kind,'send');
  j=c.ackDrimePart(claim.journal,id,n,'"etag-'+n+'"',n*1000+1);
  assert.ok(j);
 }
 const lost=c.claimDrimePart(j,11,part,partHash,id,11000).journal;
 const restored=JSON.parse(JSON.stringify(lost));
 assert.equal(c.publicDrimeJournal(restored).nextPart,11);
 assert.equal(c.inspectDrimeJournal(restored).confirmedBytes,50*1024*1024);
 assert.equal(c.claimDrimePart(restored,11,part,partHash,retry,100999).kind,'busy');
 assert.equal(c.claimDrimePart(restored,11,part,'c'.repeat(64),retry,101001).kind,'reject');
 assert.equal(c.claimDrimePart(restored,1,part,partHash,retry,101001).kind,'reject');
 const resumed=c.claimDrimePart(restored,11,part,partHash,retry,101001);
 assert.equal(resumed.kind,'send');
 assert.equal(c.ackDrimePart(resumed.journal,id,11,'"stale"',101002),null);
 const acknowledged=c.ackDrimePart(resumed.journal,retry,11,'"etag-11"',101003);
 assert.equal(c.publicDrimeJournal(acknowledged).nextPart,12);
 assert.equal(c.inspectDrimeJournal(acknowledged).confirmedBytes,55*1024*1024);
 assert.equal(c.claimDrimePart(acknowledged,11,part,partHash,retry,101004).kind,'already');
 assert.equal(c.publicDrimeJournal(JSON.parse(JSON.stringify(acknowledged))).nextPart,12);
 const scheduler=read(root+'uploads/UploadScheduler.kt'),worker=read(root+'uploads/UploadWorker.kt'),native=read(root+'providers/drime/NativeDrimeUpload.kt');
 assert.match(scheduler,/setRequiredNetworkType\(NetworkType.CONNECTED\)/);
 assert.match(scheduler,/setBackoffCriteria\(BackoffPolicy.LINEAR, 10L, TimeUnit.SECONDS\)/);
 assert.match(worker,/if \(drained\) Result.success\(\) else Result.retry\(\)/);
 assert.match(native,/for \(n in j.optInt\("nextPart"\)\.\.count\)/);
 assert.match(native,/if \(bytes < item.uploadedBytes\) pending\(\)/);
});


test('256 MiB pilot preserves all 52 receipts, reconnect position and exact final geometry',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',size=256*1024*1024,sha256='a'.repeat(64),part=c.DRIME_PART_BYTES;
 const spec={id,size,name:'pilot.mp4',mime:'video/mp4',sha256,folderKey:null,eventName:'ROOT'};
 let j={...c.newDrimeJournal(spec,0),stage:'parts',session:{kind:'multipart'}};
 assert.equal(Math.ceil(size/part),52);assert.equal(c.expectedDrimePartSize(j,52),1024*1024);
 assert.equal(c.chooseDrimeForUpload(true,size,size+100,99,101),false);
 for(let n=1;n<=52;n++){
  if(n===27){j=JSON.parse(JSON.stringify(j));assert.equal(c.publicDrimeJournal(j).nextPart,27);assert.equal(c.inspectDrimeJournal(j).confirmedBytes,130*1024*1024);}
  const claim=c.claimDrimePart(j,n,c.expectedDrimePartSize(j,n),sha256,id,n*1000);
  assert.equal(claim.kind,'send');
  j=c.ackDrimePart(claim.journal,id,n,'"etag-'+n+'"',n*1000+1);
  assert.ok(j);
 }
 assert.equal(c.confirmedDrimeParts(j).length,52);
 assert.equal(c.inspectDrimeJournal(j).confirmedBytes,size);
 assert.equal(c.publicDrimeJournal(j).nextPart,53);
});


test('512 MiB and 20 GB individual video geometry preserves ordered receipts without storing media bytes in the journal',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',retry='2e4cbca8-165f-4780-9cb7-fc4d8f2e4834',hash='a'.repeat(64),partHash='b'.repeat(64);
 for(const [size,count] of [[512*1024*1024,103],[20_000_000_000,3815]]){
  const spec={id,size,name:'large.mp4',mime:'video/mp4',sha256:hash,folderKey:null,eventName:'ROOT'};
  assert.equal(c.validDrimeSpec(spec),true);
  assert.equal(Math.ceil(size/c.DRIME_PART_BYTES),count);
  assert.equal(c.expectedDrimePartSize({...c.newDrimeJournal(spec,0),stage:'parts'},count),size-(count-1)*c.DRIME_PART_BYTES);
  assert.equal(c.chooseDrimeForUpload(true,size,size+100,101,0),false);
  assert.equal(c.chooseDrimeForUpload(true,size,size+100,100,0),true);
  let j={...c.newDrimeJournal(spec,0),stage:'parts',session:{kind:'multipart'}},sum=0;
  for(let n=1;n<=count;n++){
   const bytes=c.expectedDrimePartSize(j,n),now=n*1000;
   let claim=c.claimDrimePart(j,n,bytes,partHash,id,now);
   assert.equal(claim.kind,'send');
   if(n===Math.floor(count/2)){
    const restored=JSON.parse(JSON.stringify(claim.journal));
    assert.equal(c.inspectDrimeJournal(restored).confirmedBytes,sum);
    assert.equal(c.claimDrimePart(restored,n,bytes,partHash,retry,now+89999).kind,'busy');
    claim=c.claimDrimePart(restored,n,bytes,partHash,retry,now+90001);
    assert.equal(claim.kind,'send');
    assert.equal(c.ackDrimePart(claim.journal,id,n,'"stale"',now+90002),null);
    j=c.ackDrimePart(claim.journal,retry,n,'"'+String(n).padStart(128,'a')+'"',now+90003);
   }else j=c.ackDrimePart(claim.journal,id,n,'"'+String(n).padStart(128,'a')+'"',now+1);
   assert.ok(j);sum+=bytes;
  }
  assert.equal(sum,size);
  assert.equal(c.confirmedDrimeParts(j).length,count);
  assert.equal(c.inspectDrimeJournal(j).confirmedBytes,size);
  assert.equal(c.publicDrimeJournal(j).nextPart,count+1);
  // JSON estimate only, not a claim about actual structured-clone encoding or SQLite I/O.
  assert.ok(Buffer.byteLength(JSON.stringify(j))<1024*1024);
  assert.equal(c.validDrimeSpec({...spec,size:20_000_000_001}),false);
 }
});

test('native capacity recovery checks live quota without mutations and rechecks the real reservation',async()=>{
 const worker=readWorkerImplementation();
 const start=worker.indexOf('  async checkDrimeRecovery('),end=worker.indexOf('  async getDrimeUpload(',start);
 assert.ok(start>0&&end>start);
 const {stripTypeScriptTypes}=await import('node:module');
 const source=read('integrations/drime/upload-admission.ts');
 const js=stripTypeScriptTypes(source,{mode:'strip'}).replace(/^import[^\n]+\n/,'').replaceAll('export ','');
 const helper=new Function('validDrimeSpec','DRIME_UPLOAD_PREFIX','DRIME_RESERVATION_KEY',js+'\nreturn checkLegacyDrimeRecovery;')(()=>true,'upload:','reserved');
 const method=stripTypeScriptTypes('class Store {\n'+worker.slice(start,end)+'\n}',{mode:'strip'});
 const Store=new Function('checkLegacyDrimeRecovery','FOLDER_PREFIX',method+'\nreturn Store;')(helper,'folder:');
 const spec={id:'a',size:2_200_000_000,folderKey:'f'};
 const store=new Store();
 let values=new Map([['folder:f',{}],['reserved',100]]);
 store.ctx={storage:{get:async key=>values.get(key),put:async()=>{throw Error('unexpected write')},delete:async()=>{throw Error('unexpected delete')}}};
 let quota={connected:true,totalBytes:2_000_000_000_000,usedBytes:100,availableBytes:1_999_999_999_900};
 store.env={DRIME_WRITE_ENABLED:'1',DRIME_STORAGE:{getQuota:async()=>quota}};
 assert.deepEqual(await store.checkDrimeRecovery(spec),{ready:true,reason:'ready'});
 values.set('reserved',1_999_999_000_000);
 assert.deepEqual(await store.checkDrimeRecovery(spec),{ready:false,reason:'insufficient_space'});
 values.set('reserved',0);values.delete('folder:f');
 assert.deepEqual(await store.checkDrimeRecovery(spec),{ready:false,reason:'folder_missing'});
 values.set('folder:f',{});values.set('upload:a',{stage:'parts'});
 assert.deepEqual(await store.checkDrimeRecovery(spec),{ready:false,reason:'existing_journal'});
 values.delete('upload:a');values.set('drime-direct-v2:a',{stage:'creating'});
 assert.deepEqual(await store.checkDrimeRecovery(spec),{ready:false,reason:'existing_journal'});
 values.delete('drime-direct-v2:a');quota={...quota,availableBytes:1};
 assert.deepEqual(await store.checkDrimeRecovery(spec),{ready:false,reason:'quota_unverified'});
 assert.match(worker,/const accounts=preferDrime\?\[\]:await this.listStoredGoogleAccounts\(\)/);
 assert.match(worker,/chooseDrimeForUpload\(true,spec.size,quota.availableBytes!,reserved,bestGoogleFree\)/);
 const api=read(root+'providers/drime/NativeDrimeApi.kt'),native=read(root+'providers/drime/NativeDrimeUpload.kt');
 assert.match(api,/post\("recovery-check", payload\)/);
 assert.ok(native.indexOf('api.directAdmission(original, capacityRecovery)')<native.lastIndexOf('return direct.upload(original, cookie, persist, progress, stopped)'));
 assert.match(api,/recovery-check\?direct=primary/);
 assert.match(api,/optBoolean\("primary", false\)/);
});


test('Plan 92 primary native admission does not compare Google quota and old clients retain their route',()=>{
 const worker=readWorkerImplementation(),native=read(root+'providers/drime/NativeDrimeUpload.kt'),api=read(root+'providers/drime/NativeDrimeApi.kt');
 const branch=worker.slice(worker.indexOf("if(mode==='primary')"),worker.indexOf('if(mode)return json('));
 assert.match(branch,/checkDrimeRecovery\(spec,false\)/);assert.match(branch,/primary:true/);
 assert.match(worker,/checkDrimeRecovery\(spec,mode!=='recovery'\)/);
 const first=native.slice(native.indexOf('if (original.storageProvider == "auto")'),native.indexOf('// Legacy recovery ONLY'));
 assert.match(first,/directAdmission\(original, capacityRecovery\)/);assert.match(first,/return direct\.upload/);assert.doesNotMatch(first,/api\.post\("begin"|requireRecoveryAdmission/);
 assert.match(api,/if \(!recovery && mayFallbackPrimary\(reason\)\) return false/);
 assert.match(api,/reason == "insufficient_space" \|\| reason == "disabled"/);
 assert.match(api,/header\("x-havana-drime-resume-only", "1"\)/);
 const legacy=worker.slice(worker.indexOf('async beginDrimeUpload('),worker.indexOf('async inspectDrimeUploads('));
 assert.ok(legacy.indexOf('if(resumeOnly)return')>legacy.indexOf('if(previous)'));
 assert.ok(legacy.indexOf('if(resumeOnly)return')<legacy.indexOf('await service.getQuota()'));
 assert.match(worker,/resumeOnly\?await store\.beginDrimeUpload\(spec,true,true\)/);
});
test('Plan 92 direct clients reuse connections without sharing bearer identity or enabling blind retries',()=>{
 for(const name of ['NativeDrimeDirectApi.kt','NativeDrimeDirectTransport.kt']){
  const s=read(root+'providers/drime/direct/'+name);
  assert.match(s,/private val client get\(\) = sharedClient/);assert.match(s,/private val sharedClient = OkHttpClient\.Builder\(\)/);
  assert.match(s,/CookieJar.NO_COOKIES/);assert.match(s,/retryOnConnectionFailure\(false\)/);assert.match(s,/followRedirects\(false\)/);
 }
});
