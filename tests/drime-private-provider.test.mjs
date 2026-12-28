import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { DrimeTransport, PART_BYTES, normalizeDrimeQuota } from '../integrations/drime/transport.mjs';
import { probeStoredThumbnail } from '../integrations/drime/thumbnail-probe.mjs';
import { createDirectProvider } from '../integrations/drime/direct/provider.mjs';
const read = p => readFileSync(p,'utf8');
const main=readWorkerImplementation();
const remote=read('integrations/drime/worker.mjs');
test('Drime is private, independent of Google storage and existing authentication',()=>{
  assert.match(read('wrangler.jsonc'), /"binding": "DRIME_STORAGE", "service": "havana-drime"/);
  const gate=main.indexOf('if (!authenticated) {');
  const start=main.indexOf("if (url.pathname === '/api/storage/drime'");
  const end=main.indexOf("if (url.pathname === '/api/admin/cloudflare-usage'",start);
  assert.ok(gate>=0 && start>gate && end>start);
  const route=main.slice(start,end);
  assert.match(route,/env\.DRIME_STORAGE\.getQuota\(\)/);
  assert.doesNotMatch(route,/googleStore\(|DRIME_API_TOKEN/);
  assert.match(remote,/fetch\(\) \{ return new Response\('Not found', \{ status: 404 \}\); \}/);
  assert.doesNotMatch(remote,/scheduled\(|BRIDGE_API_KEY/);
  assert.match(remote,/redirect: 'manual'/);
});
test('quota is visible inside profile but not counted as upload-ready capacity',()=>{
  const overview=read('src/app/ProfileOverview.tsx');
  const section=read('src/features/drive/DriveAccountsSection.tsx');
  assert.match(overview,/<DriveAccountsSection \{\.\.\.drive\} additionalAccounts=\{<DrimeAccountRow quota=\{drimeQuota\} onQuota=\{onDrimeQuota\} \/>} \/>/);
  assert.doesNotMatch(section,/DrimeAccountRow/);
  assert.match(section,/<div className="galaxyAccountsCard">\s*\{additionalAccounts\}\s*\{googleAccounts\.map/);
  const card=read('src/features/drime/DrimeAccountRow.tsx');
  assert.match(card,/solo consulta/);
  assert.match(card,/<article className="galaxyAccountRow"/);
  assert.doesNotMatch(card,/galaxyProfileSection|galaxyAccountsCard/);
  assert.doesNotMatch(card,/setInterval|setTimeout|localStorage|sessionStorage/);
});

test('quota diagnostics classify actual provider failures without exposing response bodies or credentials',async()=>{
  const logs=[];
  const {canonicalInlineMime}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/delivery.ts'),{mode:'strip'})).toString('base64'));
  const code=remote.replace("import { canonicalInlineMime } from './delivery.ts';","").replace("import { WorkerEntrypoint } from 'cloudflare:workers';","").replace("import { DrimeTransport, PART_BYTES, normalizeDrimeQuota } from './transport.mjs';","").replace("import { probeStoredThumbnail } from './thumbnail-probe.mjs';","").replace("import { runDisplayLiveProbe } from './display-probe.mjs';","").replace("import { createDirectProvider } from './direct/provider.mjs';","").replace('export default class','return class');
  class Base { constructor(env){ this.env=env; } }
  async function run(reply, token='test-token') {
    const calls=[];
    const Cls=new Function('WorkerEntrypoint','fetch','console','DrimeTransport','PART_BYTES','probeStoredThumbnail','normalizeDrimeQuota','createDirectProvider','canonicalInlineMime',code)(Base,async(url,opts)=>{
      calls.push({url,opts});
      if(reply instanceof Error)throw reply;
      return reply;
    },{info:(...args)=>logs.push(args)},DrimeTransport,PART_BYTES,probeStoredThumbnail,normalizeDrimeQuota,createDirectProvider,canonicalInlineMime);
    return {result:await new Cls({DRIME_API_TOKEN:token}).getQuota(),calls};
  }
  const redirected=await run({ok:false,status:302});
  assert.deepEqual(redirected.result,{connected:false,error:'provider_http_error'});
  assert.equal(redirected.calls.length,1);
  assert.equal(redirected.calls[0].opts.redirect,'manual');
  const http=await run({ok:false,status:401});
  assert.deepEqual(http.result,{connected:false,error:'provider_http_error'});
  assert.deepEqual((await run({ok:true,status:200,json:async()=>{throw Error('private body');}})).result,{connected:false,error:'invalid_json'});
  assert.deepEqual((await run({ok:true,status:200,json:async()=>({status:'error'})})).result,{connected:false,error:'unexpected_api_status'});
  assert.deepEqual((await run({ok:true,status:200,json:async()=>({status:'success',used:'1',available:'20'})},' test-token ')).result,{connected:true,usedBytes:1,totalBytes:20,availableBytes:19});
  assert.deepEqual((await run({ok:true,status:200,json:async()=>({status:'success',used:null,available:20})})).result,{connected:false,error:'invalid_quota'});
  assert.deepEqual((await run(Error('secret details'))).result,{connected:false,error:'network_error'});
  const missing=await run(null,' ');assert.equal(missing.calls.length,0);
  assert.doesNotMatch(JSON.stringify(logs),/test-token|private body|secret details/);
});

test('synthetic storage test is POST-only, uses existing auth, and cannot take external IDs',()=>{
  const start=main.indexOf("if (url.pathname === '/api/storage/drime/test'");
  assert.ok(start>main.indexOf('if (!authenticated) {'));
  const route=main.slice(start,main.indexOf("if (url.pathname === '/api/admin/cloudflare-usage'",start));
  assert.match(route,/request.method === 'POST'/);
  assert.match(route,/request.headers.get\('origin'\) !== url.origin/);
  assert.match(route,/env\.DRIME_STORAGE\.testStorage\(\)/);
  assert.doesNotMatch(route,/request.json\(|googleStore\(/);
  assert.match(remote,/async testStorage\(\)/);
  assert.match(remote,/entryIds: \[Number\(entry.remoteId\)\], deleteForever: true/);
  assert.match(remote,/await digest\(downloaded\) !== hash/);
  assert.match(remote,/DRIME_STORAGE_TEST/);
});

test('smoke failure logs only allowlisted categories and never raw provider messages',()=>{
 assert.match(remote,/failureCode/);
 assert.match(remote,/provider_http_\[1-5\]/);
 assert.match(remote,/network_or_runtime_error/);
 assert.doesNotMatch(remote,/console\.(?:info|log|error)\([^\n]*error\.message/);
});

test('only the synthetic smoke test uses the independent small-file upload path',()=>{
 assert.match(remote,/transport\.uploadSmall\(\{ name, size: bytes.length, mime: 'video\/mp4', parentId: null \}, bytes\)/);
 assert.doesNotMatch(remote,/transport\.begin\(/);
 assert.match(read('integrations/drime/transport.mjs'),/d\.acl==='private'/);
});

test('video probe requires a valid byte range before reporting success',()=>{
 assert.match(remote,/partial\.status !== 206/);
 assert.match(remote,/partial\.headers\.get\('Content-Range'\)/);
 assert.match(remote,/await digest\(tail\) !== await digest\(bytes\.slice\(start\)\)/);
 assert.match(remote,/rangeVerified = true;\s*ok = true;/);
 assert.match(remote,/DRIME_VIDEO_TEST/);
});

test('multipart verification requires private metadata and blocked unsigned access before success',()=>{
 assert.match(remote,/!result.privateEntry\|\|!directAccessDenied\|\|!result.anonymousBlocked/);
 assert.match(remote,/result.unsignedStatus===400&&result.invalidSignatureBlocked===true/);
 assert.match(remote,/multipart.ok&&multipart.cleaned/);
 assert.match(remote,/DRIME_MULTIPART_TEST/);
 assert.match(remote,/!completionAttempted/);
});

test('privacy verification uses the successful download location, not a part-upload address',()=>{
 assert.match(remote,/transport\.download\(entry.remoteHash,undefined,url=>\{downloadTarget=url;\}\)/);
 assert.match(remote,/checkUnsignedSyntheticObject\(session,\{url:downloadTarget\}\)/);
 assert.doesNotMatch(remote,/checkUnsignedSyntheticObject\(session,signed\[0\]\)/);
 assert.match(remote,/no_signed_r2_download_observed/);
});


test('provider implementations remain in separate directories and use separate credentials',()=>{
 const row=read('src/features/drime/DrimeAccountRow.tsx');
 const section=read('src/features/drive/DriveAccountsSection.tsx');
 assert.doesNotMatch(section,/from ['"][^'"]*drime\//);
 assert.doesNotMatch(row,/\/api\/google\/|GOOGLE_CLIENT|from ['"][^'"]*drive\//);
 assert.doesNotMatch(remote,/googleapis\.com|GOOGLE_CLIENT|GOOGLE_ACCOUNTS/);
 assert.doesNotMatch(read('integrations/drime/transport.mjs'),/googleapis\.com|GOOGLE_CLIENT|GOOGLE_ACCOUNTS/);
 assert.doesNotMatch(main,/DRIME_API_TOKEN/);
});


test('production Drime read route is private, streaming and isolated from Google',async()=>{
  const source=read('integrations/drime/delivery.ts');
  const {stripTypeScriptTypes}=await import('node:module');
  const {deliverDrimeMedia}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
  const record={storageProvider:'drime',accountId:'drime:primary',remoteId:'9',remoteHash:'abc',size:4,mimeType:'video/mp4',name:'probe.mp4'};
  let calls=0;
  const service={async readMedia(hash,range){calls++;assert.equal(hash,'abc');assert.equal(range,'bytes=1-3');return new Response('bcd',{status:206,headers:{'content-range':'bytes 1-3/4','content-length':'3','set-cookie':'secret','location':'https://example.invalid/private'}});}};
  const result=await deliverDrimeMedia(service,record,'bytes=-3',false);
  assert.equal(result.status,206);assert.equal(await result.text(),'bcd');assert.equal(result.headers.get('content-range'),'bytes 1-3/4');assert.equal(result.headers.get('cache-control'),'private, no-store, no-transform');assert.equal(result.headers.get('set-cookie'),null);assert.equal(result.headers.get('location'),null);
  for(const range of ['bytes=4-','bytes=0-1,2-3','bytes=-0','bytes=3-2'])assert.equal((await deliverDrimeMedia(service,record,range,false)).status,416);
  assert.equal((await deliverDrimeMedia(service,{...record,accountId:'drime:secondary'},null,false)).status,502);
  assert.equal((await deliverDrimeMedia(service,{...record,storageProvider:undefined},null,false)).status,502);
  assert.equal(calls,1);
  const full={async readMedia(h,r){return new Response('abcd',{headers:{'content-length':'4'}});}};
  const attachment=await deliverDrimeMedia(full,{...record,mimeType:'text/html',name:'bad.html'},null,false);
  assert.equal(attachment.headers.get('content-type'),'application/octet-stream');assert.match(attachment.headers.get('content-disposition'),/^attachment/);
  assert.equal(await attachment.text(),'abcd');
  assert.equal((await deliverDrimeMedia(full,record,'bytes=0-1',false)).status,502);
  assert.equal((await deliverDrimeMedia(undefined,record,null,false)).status,503);
  const start=main.indexOf('const mediaContentMatch');const branch=main.indexOf("return await admitDrimeDelivery(env,'media',()=>deliverDrimeMedia(",start);
  assert.ok(branch>start&&branch<main.indexOf('account = await store.getGoogleDeliveryAccount(media.accountId);',start));
  assert.ok(main.indexOf('if (!authenticated) {')<start);
  assert.match(remote,/async readMedia\(remoteHash, range\)/);assert.match(main,/deliverDrimeThumbnail\(this\.env\.DRIME_STORAGE,\s*media\)/);assert.match(main,/return this\.readDrimeDerivative\(media,false\)/);assert.match(main,/drime_thumbnail_identity_unverified/);
});


test('Drime local restore stays independent and irreversible deletion remains gated',()=>{
 const start=main.indexOf("if (url.pathname === '/api/trash/restore'");
 const end=main.indexOf("if (url.pathname === '/api/trash/delete'",start);
 const restore=main.slice(start,end);
 const branch=restore.indexOf("if (media.storageProvider === 'drime'");
 assert.ok(branch>=0&&branch<restore.indexOf('getStoredGoogleAccount(media.accountId)'));
 assert.match(restore.slice(branch,restore.indexOf('if (!media.trashedAt)',branch)),/drime_restore_identity_unverified/);
 assert.match(restore.slice(branch,restore.indexOf('if (!media.trashedAt)',branch)),/store\.restoreDrimeMedia\(key\)/);
 assert.match(main,/await tx\.get\(DRIME_DELETE_PREFIX\+key\)/);
 const deletion=main.slice(end,main.indexOf("if (url.pathname === '/api/media/duplicates'",end));
 assert.ok(deletion.indexOf('store.deleteDrimeMedia(key)')>=0&&deletion.indexOf('store.deleteDrimeMedia(key)')<deletion.indexOf('getStoredGoogleAccount(media.accountId)'));
 assert.doesNotMatch(main,/\.deleteVerifiedEntry\(/);
 assert.match(remote,/transport\.deleteVerifiedEntry\(identity\)/);
 const deleteMethod=main.slice(main.indexOf('async deleteDrimeMedia('),main.indexOf('async beginDrimeUpload('));
 assert.match(deleteMethod,/let firstOriginal=claim\.first/);
 assert.match(deleteMethod,/let firstThumbnail=claim\.first/);
 assert.match(deleteMethod,/firstThumbnail\?await service\.deleteCatalogEntry\(thumb\):await service\.confirmCatalogAbsence\(thumb\)/);
 assert.match(deleteMethod,/firstOriginal=false;firstThumbnail=false/);
 assert.ok(deleteMethod.indexOf('displayDone:true')<deleteMethod.indexOf('firstThumbnail=Boolean(claim.intent.thumbnail)'));
 assert.match(deleteMethod,/if\(!removed\.deleted\)return/);
 assert.match(deleteMethod,/if\(!current\|\|current\.originalStarted/);
 assert.match(deleteMethod,/await tx\.put\(DRIME_DELETE_PREFIX\+key,\{\.\.\.current,originalStarted:true\}\)/);
 assert.match(deleteMethod,/firstOriginal\?await service\.deleteCatalogEntry\(claim\.intent\.identity\):await service\.confirmCatalogAbsence\(claim\.intent\.identity\)/);
 assert.ok(deleteMethod.indexOf('await service.deleteCatalogEntry(thumb)')<deleteMethod.indexOf('await service.deleteCatalogEntry(claim.intent.identity)'));
 assert.ok(deleteMethod.indexOf('if(!result.deleted)return')<deleteMethod.indexOf('await tx.delete([MEDIA_PREFIX+key'));
 assert.match(main,/this\.env\.DRIME_WRITE_ENABLED!==\x271\x27/);
});


test('Drime thumbnails bypass Google cache and return only safe private image headers',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {deliverDrimeThumbnail}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/delivery.ts'),{mode:'strip'})).toString('base64'));
 const record={storageProvider:'drime',accountId:'drime:primary',remoteId:'9',remoteHash:'abc',size:82};
 let calls=0;
 const service={async readThumbnail(i){calls++;assert.deepEqual(i,{remoteId:'9',remoteHash:'abc',size:82});return new Response('abc',{headers:{'content-type':'image/jpeg','content-length':'3','location':'https://example.invalid/signed','set-cookie':'secret'}});}};
 const r=await deliverDrimeThumbnail(service,record);assert.equal(r.status,200);assert.equal(await r.text(),'abc');assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(r.headers.get('location'),null);assert.equal(r.headers.get('set-cookie'),null);
 assert.equal((await deliverDrimeThumbnail(service,{...record,accountId:'drime:secondary'})).status,502);assert.equal(calls,1);
 const start=main.indexOf('const mediaThumbnailMatch');
 const branch=main.indexOf("mediaKey.startsWith('drime:')",start);
 assert.ok(branch>start&&branch<main.indexOf('thumbnailCache.match',start));
 assert.match(remote,/async readThumbnail\(identity\)/);
});


test('Drime upload journal fixes provider identity, reserves capacity, resumes identical parts and refuses ambiguous finalization',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const spec={id:'1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',name:'video.mp4',size:c.DRIME_PART_BYTES+64,mime:'video/mp4',sha256:'a'.repeat(64),folderKey:'album',eventName:'Event'};
 assert.equal(c.validDrimeSpec(spec),true);
 assert.equal(c.validDrimeSpec({...spec,sha256:'bad'}),false);
 assert.equal(c.chooseDrimeForUpload(false,10,20,0,0),false);
 assert.equal(c.chooseDrimeForUpload(true,10,20,11,0),false);
 assert.equal(c.chooseDrimeForUpload(true,10,20,0,20),false);
 assert.equal(c.chooseDrimeForUpload(true,10,20,0,19),true);
 let j=c.newDrimeJournal(spec,0);assert.equal(j.stage,'creating');
 assert.equal(c.publicDrimeJournal(j).session,undefined);
 j={...j,stage:'parts',session:{key:'private',uploadId:'private'}};
 const attempt=spec.id,hash='b'.repeat(64);
 let claim=c.claimDrimePart(j,1,c.DRIME_PART_BYTES,hash,attempt,10);assert.equal(claim.kind,'send');
 j=claim.journal;assert.equal(c.claimDrimePart(j,1,c.DRIME_PART_BYTES,hash,attempt,20).kind,'busy');
 assert.equal(c.claimDrimePart(j,1,c.DRIME_PART_BYTES,'c'.repeat(64),attempt,100000).kind,'reject');
 claim=c.claimDrimePart(j,1,c.DRIME_PART_BYTES,hash,'2e4cbca8-165f-4780-9cb7-fc4d8f2e4834',100000);
 assert.equal(claim.kind,'send');assert.equal(c.ackDrimePart(claim.journal,attempt,1,'"one"',100001),null);
 j=c.ackDrimePart(claim.journal,claim.journal.pending.attempt,1,'"one"',100001);assert.equal(j.nextPart,2);
 assert.equal(c.claimDrimePart(j,1,c.DRIME_PART_BYTES,hash,attempt,100002).kind,'already');
 assert.equal(c.claimDrimePart(j,1,c.DRIME_PART_BYTES,'c'.repeat(64),attempt,100002).kind,'reject');
 claim=c.claimDrimePart(j,2,64,hash,attempt,100002);j=c.ackDrimePart(claim.journal,attempt,2,'"two"',100003);
 const parts=[{PartNumber:1,Size:c.DRIME_PART_BYTES,ETag:'"one"'},{PartNumber:2,Size:64,ETag:'"two"'}];
 assert.equal(c.completeDrimeParts(j,parts),true);assert.equal(c.completeDrimeParts(j,parts.slice(0,1)),false);
 assert.deepEqual(c.confirmedDrimeParts(j),parts);
 assert.equal(c.confirmedDrimeParts({...j,acknowledgedParts:undefined}),null);
 assert.equal(c.confirmedDrimeParts({...j,acknowledgedParts:parts.slice(1)}),null);
 assert.equal(c.completeDrimeParts(j,[parts[0],{...parts[1],ETag:'"wrong"'}]),false);
 assert.equal(c.completeDrimeParts({...j,stage:'completing'},parts),false);
 const remote={remoteId:'99',remoteHash:'abc',name:spec.name,mimeType:spec.mime,size:spec.size,privateEntry:true};
 assert.equal(c.safeDrimeRemote(j,remote),true);assert.equal(c.safeDrimeRemote(j,{...remote,name:'foreign'}),false);
 assert.throws(()=>c.projectDrimeMedia({...j,stage:'verified',remote:{...remote,privateEntry:false}},true,'2026-12-02'),/drime_not_verified/);
 assert.throws(()=>c.projectDrimeMedia({...j,stage:'remote_saved',remote},true,'2026-12-02'),/drime_not_verified/);
 const item=c.projectDrimeMedia({...j,stage:'verified',remote},false,'2026-12-02');
 assert.equal(item.key,'drime:'+spec.id);assert.equal(item.accountId,'drime:primary');assert.equal(item.trashedAt,'2026-12-02');assert.equal(item.folderKey,null);assert.equal(item.sha256Checksum,spec.sha256);
 assert.equal(c.sameIdentity(c.catalogDrimeIdentity(item),remote),true);
 assert.equal(c.catalogDrimeIdentity({...item,key:'legacy'}),null);
 assert.match(main,/DRIME_WRITE_ENABLED\?: string/);
 assert.match(main,/stage:'completing'/);
 assert.match(main,/stage:'registering'/);
 assert.match(main,/await tx\.put\(remoteIndex,record\.key\)/);
 assert.match(main,/await tx\.put\(DRIME_RESERVATION_KEY,reserved-record\.size-thumbnailSize\)/);
 const route=main.slice(main.indexOf("if (url.pathname === '/api/drime/upload/capability'"),main.indexOf("if (url.pathname === '/api/media/register'"));
 assert.match(route,/env\.DRIME_WRITE_ENABLED!==\x271\x27/);
 assert.doesNotMatch(route,/refreshGoogleAccessToken|initiateDriveUpload|registerUploadSession/);
});

test('remote receipts are saved before verification and a definite aborted ACL rejection releases reservation',()=>{
 assert.match(remote,/return transport\.register\(session,sha256\)/);
 assert.match(remote,/return transport\.uploadSmall\(file,new Uint8Array\(buffer\)\)/);
 assert.match(remote,/await transport\.verifyPrivateEntry\(identity\)/);
 assert.match(main,/stage:'remote_saved',remote/);
 assert.match(main,/stage:'verified',remote:\{\.\.\.current.remote!,privateEntry:true\}/);
 assert.match(main,/drime_private_acl_unconfirmed/);
 assert.match(main,/reserved-current\.spec\.size/);
});


test('Drime streaming SHA-256 agrees with Node across block and large-file boundaries',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {createHash}=await import('node:crypto');
 const {IncrementalSha256}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('src/features/drime/sha256.ts'),{mode:'strip'})).toString('base64'));
 for(const size of [0,1,55,56,63,64,65,127,128,1025,1024*1024+3]){
  const bytes=Buffer.alloc(size);for(let i=0;i<size;i++)bytes[i]=(i*31+7)%251;
  const hash=new IncrementalSha256();
  for(let i=0;i<size;i+=37)hash.update(bytes.subarray(i,i+37));
  assert.equal(hash.digest(),createHash('sha256').update(bytes).digest('hex'),'size '+size);
  assert.throws(()=>hash.update(bytes),/sha256_finished/);
 }
 const ui=read('src/features/drime/upload.ts');
 assert.match(ui,/hn-drime-upload:v1:/);
 assert.match(ui,/new Worker\(new URL\('\.\/sha256.worker.ts'/);
 assert.match(ui,/if\(begin.selected===false&&!hadPending\)\{release\(\);return null;}/);
 assert.doesNotMatch(ui,/\/api\/google\//);
 assert.match(ui,/j.item.sha256Checksum!==sha256/);
 const batch=read('src/features/media/runWebUploadBatch.ts');
 assert.ok(batch.indexOf('if(alternate)')<batch.indexOf("fetch('/api/google/upload/session'"));
 const overview=read('src/app/ProfileOverview.tsx');
 assert.match(overview,/unifiedStorage\(storage,drimeQuota\)/);
 const row=read('src/features/drime/DrimeAccountRow.tsx');
 // Diagnostic must also work when Drime is already writable; it is not
 // an admission control for personal files. Only a connected account
 // renders the explicit button, and it never runs on mount.
 assert.match(row,/\{quota\?\.connected && \([\s\S]*?onClick=\{\(\) => void runTest\(\)\}/);
 assert.match(row,/disabled=\{testResult !== null\}/);
 assert.match(row,/if \(testBusy.current \|\| testResult !== null\) return;/);
 assert.match(row,/fetch\('\/api\/storage\/drime\/test', \{ method: 'POST', credentials: 'same-origin'/);
 assert.doesNotMatch(row,/!quota.writeReady && <button/);
 assert.equal((row.match(/runTest\(\)/g)||[]).length,1);
});


test('pending Drime file never falls back when provider is disabled or its receipt conflicts',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {createHash}=await import('node:crypto');
 const source=stripTypeScriptTypes(read('src/features/drime/upload.ts'),{mode:'strip'});
 const {createDrimeBatchUploader}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const file={name:'private.jpg',size:12,type:'image/jpeg'};
 const key='hn-drime-upload:v1:'+createHash('sha256').update(JSON.stringify([file.name,file.size,file.type,null,'RAÍZ'])).digest('hex');
 const data=new Map();
 const previousWindow=globalThis.window,previousFetch=globalThis.fetch;
 let calls=[];
 try{
  globalThis.window={localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}};
  globalThis.fetch=async(url)=>{calls.push(url);return Response.json({enabled:false});};
  assert.equal(await createDrimeBatchUploader(null,'RAÍZ')(file,()=>{}),null);
  data.set(key,JSON.stringify({id:'1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',sha256:'a'.repeat(64)}));
  await assert.rejects(createDrimeBatchUploader(null,'RAÍZ')(file,()=>{}),/subida pendiente/);
  assert.equal(data.has(key),true);
  globalThis.fetch=async(url)=>{calls.push(url);throw Error('network');};
  await assert.rejects(createDrimeBatchUploader(null,'RAÍZ')(file,()=>{}),/subida pendiente/);
  assert.equal(data.has(key),true);
  assert.ok(calls.every(url=>url==='/api/drime/upload/capability'));
 }finally{globalThis.window=previousWindow;globalThis.fetch=previousFetch;}
});

test('Drime uploader loads only for an upload, outside the startup bundle',()=>{
 const app=readAppImplementation();
 assert.doesNotMatch(app,/from ['"]\.\.\/features\/drime\/upload['"]/);
 const start=app.indexOf('async function uploadFiles(');
 assert.ok(app.indexOf("import('../features/drime/upload')",start)>start);
 assert.match(app,/tryAlternativeUpload:async \(file,progress\)=>\(await alternative\)\(file,progress\)/);
});

test('real readiness probe accepts no caller bytes and cleans only its synthetic identity',()=>{
 const start=remote.indexOf('async testReadiness()');
 const probe=remote.slice(start,remote.indexOf('async testStorage()',start));
 assert.ok(start>=0);
 assert.match(probe,/HAVANA-DRIME-TEST-/);
 assert.match(probe,/await transport\.verifyCatalogEntry\(entry\)/);
 assert.match(probe,/await transport\.verifyContent\(entry,hash\)/);
 assert.match(probe,/await transport\.readThumbnail\(entry\)/);
 assert.match(probe,/entry\?\.name===name/);
 assert.match(probe,/await transport\.deleteVerifiedEntry\(entry\)/);
 assert.match(probe,/this\.env\.DRIME_R2_PRIVATE_SCOPE/);
 assert.match(probe,/result\.multipartPolicyReady=probe\.ready===true/);
 assert.doesNotMatch(probe,/request\.json|request\.body|console\.log\(entry/);
});

test('authenticated existing smoke button invokes readiness without repeating a large transfer',()=>{
 const start=remote.indexOf('async testStorage()');
 const wrapper=remote.slice(start,remote.indexOf('async testTransfer()',start));
 assert.match(wrapper,/await this\.testReadiness\(\)/);
 assert.doesNotMatch(wrapper,/uploadSmall|testSyntheticMultipart|testTransfer\(/);
 assert.match(wrapper,/result\.cleaned===true&&result\.multipartAborted===true/);
 const jpeg=remote.match(/const bytes=Uint8Array\.from\(atob\('(\/9j\/[^']+)'\),c=>c\.charCodeAt\(0\)\);/);
 assert.ok(jpeg);const bytes=Buffer.from(jpeg[1],'base64');
 assert.equal(bytes.length,383);assert.equal(bytes.readUInt16BE(0),0xffd8);assert.equal(bytes.readUInt16BE(bytes.length-2),0xffd9);
});


test('synthetic thumbnail fallback remains diagnostic and cannot relax personal upload admission',()=>{
 const start=remote.indexOf('async testReadiness()');
 const probe=remote.slice(start,remote.indexOf('async testStorage()',start));
 assert.match(probe,/if\(!result\.thumbnail&&result\.privateEntry&&result\.integrity\)/);
 assert.match(probe,/await probeStoredThumbnail\(transport,entry,bytes\)/);
 assert.match(probe,/result\.thumbnailReady=result\.thumbnail===true\|\|\(result\.storedThumbnail\?\.verified===true&&result\.storedThumbnail\.cleaned===true\)/);
 assert.match(probe,/result\.ok=.*result\.thumbnailReady&&result\.cleaned&&result\.multipartPolicyReady===true/);
 assert.match(remote,/result\.storedThumbnail\?\.cleaned!==false/);
});

test('Drime sidecars remain bound to a verified original and cannot become gallery items',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const spec={id:'1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',name:'original.jpg',size:123,mime:'image/jpeg',sha256:'a'.repeat(64),folderKey:null,eventName:'Test'};
 const remote={remoteId:'9',remoteHash:'original',name:spec.name,mimeType:spec.mime,size:spec.size,privateEntry:true};
 const thumb={remoteId:'10',remoteHash:'thumb',name:'HAVANA-DRIME-THUMB-9.jpg',size:6,mimeType:'image/jpeg'};
 const j={...c.newDrimeJournal(spec,0),stage:'verified',remote,thumbnail:{stage:'verified',size:6,sha256:'b'.repeat(64),remote:thumb}};
 assert.equal(c.validDrimeThumbnailBytes(Uint8Array.from([255,216,1,2,255,217])),true);
 assert.equal(c.validDrimeThumbnailBytes(new Uint8Array(128*1024+1)),false);
 assert.equal(c.safeDrimeThumbnail(j,thumb),true);
 assert.equal(c.safeDrimeThumbnail(j,{...thumb,remoteId:'9'}),false);
 assert.equal(c.safeDrimeThumbnail(j,{...thumb,name:'HAVANA-DRIME-THUMB-8.jpg'}),false);
 const item=c.projectDrimeMedia(j,true,'2026-12-02');
 assert.deepEqual(c.catalogDrimeThumbnail(item),{remoteId:'10',remoteHash:'thumb',size:6,sha256:'b'.repeat(64)});
 assert.equal(c.catalogDrimeThumbnail({...item,storageProvider:'google-drive'}),null);
 assert.equal(c.catalogDrimeThumbnail({...item,drimeThumbnail:{...item.drimeThumbnail,remoteHash:'original'}}),null);
 const delivery=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/delivery.ts'),{mode:'strip'})).toString('base64'));
 const response=await delivery.deliverDrimeThumbnail({async readThumbnail(){throw Error('wrong route');},async readStoredThumbnail(original,thumbnail){assert.equal(original.remoteId,'9');assert.equal(thumbnail.remoteId,'10');return new Response('abc',{headers:{'content-type':'image/jpeg','content-length':'3'}});}},item);
 assert.equal(response.status,200);
 assert.match(main,/stage:'creating',size:bytes.length,sha256/);
 assert.match(main,/drime_thumbnail_reconciliation_required/);
 assert.match(main,/service\.confirmCatalogAbsence\(thumb\)/);
 assert.match(main,/originalStarted:true/);
 assert.match(main,/reserved-record\.size-thumbnailSize/);
});


test('null ACL R2 policy is tied to a verified storage scope and can be revoked',()=>{
 const transport=read('integrations/drime/transport.mjs');
 assert.match(transport,/d\.acl===null&&typeof verifiedR2Scope/);
 assert.match(transport,/await this\.r2PartScope\(upload,signed\)===verifiedR2Scope/);
 assert.match(transport,/s\.r2Scope===verifiedR2Scope/);
 assert.match(remote,/scopes\.every\(v=>v===downloadScope\)/);
 assert.match(remote,/if\(result\.ok&&result\.cleaned&&privateScope\)result\.privateScope=privateScope/);
 assert.match(remote,/beginPrivateMultipart\(file,this\.env\.DRIME_R2_PRIVATE_SCOPE\)/);
 assert.match(main,/DRIME_WRITE_ENABLED/);
});


test('profile exposes confirmed independent quota totals without counting used bytes twice',async()=>{
 const overview=read('src/app/ProfileOverview.tsx');
 assert.match(read('src/features/profile/unifiedStorage.ts'),/connectedBytes:google\.connectedBytes\+connected\.totalBytes/);
 assert.match(overview,/providerSummary=/);
 assert.match(main,/if\(!validQuota\(quota\)\)return \{selected:false\}/);
 const {stripTypeScriptTypes}=await import('node:module');
 const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
 const coordinator=url(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'}));
 const source=stripTypeScriptTypes(read('integrations/drime/upload-admission.ts'),{mode:'strip'}).replace("'./coordinator'","'"+coordinator+"'");
 const {validQuota}=await import(url(source));
 const valid={connected:true,totalBytes:100,usedBytes:20,availableBytes:80};
 assert.equal(validQuota(valid),true);
 for(const bad of [null,{...valid,connected:false},{...valid,availableBytes:81},{...valid,usedBytes:-1},{...valid,totalBytes:100.5},{...valid,availableBytes:"80"}])assert.equal(validQuota(bad),false);
 assert.equal(validQuota({...valid,usedBytes:120,availableBytes:0}),true);
 assert.match(read('src/features/drime/DrimeAccountRow.tsx'),/formatStorage\(quota\.totalBytes\)/);
});


test('unified total includes every confirmed connected quota regardless of write authorization',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const sourceUrl=source=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64');
 const quotaUrl=sourceUrl(read('src/services/drime-types.ts'));
 const {unifiedStorage}=await import(sourceUrl(read('src/features/profile/unifiedStorage.ts').replace('../../services/drime-types',quotaUrl)));
 const GiB=1024**3;
 const google={connectedBytes:260*GiB,usedBytes:130*GiB,availableBytes:130*GiB};
 for(const writeReady of [true,false,undefined]){
  const d={connected:true,totalBytes:20*GiB,usedBytes:2*GiB,availableBytes:18*GiB,writeReady};
  assert.deepEqual(unifiedStorage(google,d),{connectedDrime:d,complete:true,totals:{connectedBytes:280*GiB,usedBytes:132*GiB,availableBytes:148*GiB}});
  const upgraded={...d,totalBytes:2000*GiB,availableBytes:1998*GiB};
  assert.equal(unifiedStorage(google,upgraded).totals.connectedBytes,2260*GiB);
 }
 for(const bad of [null,{connected:false},{connected:true,totalBytes:20,usedBytes:5,availableBytes:20},{connected:true,usedBytes:0,availableBytes:20}]){
  assert.deepEqual(unifiedStorage(google,bad),{connectedDrime:null,complete:false,totals:google});
 }
 const over={connected:true,totalBytes:10,usedBytes:15,availableBytes:0};
 assert.equal(unifiedStorage(google,over).totals.availableBytes,google.availableBytes);
 assert.match(read('src/features/profile/ProfileStorageCard.tsx'),/TOTAL PARCIAL/);
});


test('private diagnostic reports confirmed parts and uncertain stages without identifying files or mutating storage',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const spec={id:'1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',name:'private.mp4',size:2*c.DRIME_PART_BYTES+12,mime:'video/mp4',sha256:'a'.repeat(64),folderKey:null,eventName:'private folder'};
 const j={...c.newDrimeJournal(spec,10),stage:'parts',nextPart:3,pending:{part:3,sha256:'b'.repeat(64),attempt:'secret attempt',until:99}};
 const row=c.inspectDrimeJournal(j);
 assert.deepEqual(row,{stage:'parts',size:spec.size,type:'video',updatedAt:10,totalParts:3,confirmedParts:2,confirmedBytes:2*c.DRIME_PART_BYTES,pendingPart:3,receipt:false,thumbnailStage:null,catalogued:false});
 assert.doesNotMatch(JSON.stringify(row),/private|secret|1e4cbca8|aaaa|bbbb/);
 assert.equal(c.inspectDrimeJournal({...j,stage:'remote_saved',remote:{remoteId:'private'}}).confirmedBytes,spec.size);
 const method=main.slice(main.indexOf('async inspectDrimeUploads(cursor:'),main.indexOf('async getDrimeUpload(id:string)'));
 assert.match(method,/storage\.list<DrimeUploadJournal>/);
 assert.match(method,/limit:51/);
 assert.match(method,/startAfter:cursor/);
 assert.match(method,/pageCount:rows.length/);
 assert.doesNotMatch(method,/getParts\(|fetch\(/);
 assert.doesNotMatch(method,/\.put\(|\.delete\(|\.transaction\(|\.abortMultipart\(/);
 assert.equal((main.match(/inspectDrimeUploads\(/g)||[]).length,2);
});


test('complete multipart journal can close using durable PUT receipts, legacy listing remains read-only and fail closed',()=>{
 assert.match(main,/const parts=confirmedDrimeParts\(j\)\?\?await service\.getParts\(j\.session\)/);
 assert.match(main,/if\(!current\|\|!completeDrimeParts\(current,parts\)\)return null/);
 assert.match(remote,/DRIME_PART_LIST_RESULT/);
 assert.match(remote,/invalid_uploaded_parts\|invalid_uploaded_part/);
});


test('verified Drime upload joins the incremental catalog exactly once without scanning media',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const js=stripTypeScriptTypes('class Store {\n'+main.slice(main.indexOf('  async finishDrimeUpload('),main.indexOf('  async abortDrimeUpload('))+'\n}',{mode:'strip'});
 const Store=new Function('DRIME_UPLOAD_PREFIX','DRIME_RESERVATION_KEY','FOLDER_PREFIX','MEDIA_PREFIX','CATALOG_REVISION_KEY','projectDrimeMedia','publicDrimeJournal','remoteMediaIndexKey','DRIME_THUMB_MAX','validDrimeThumbnailBytes',js+'\nreturn Store;')('upload:','reservation','folder:','media:','revision',c.projectDrimeMedia,c.publicDrimeJournal,(a,r)=>a+':'+r,c.DRIME_THUMB_MAX,c.validDrimeThumbnailBytes);
 const id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834';
 const spec={id,name:'photo.jpg',size:20,mime:'image/jpeg',sha256:'a'.repeat(64),folderKey:null,eventName:'Root'};
 const journal={...c.newDrimeJournal(spec,0),stage:'verified',remote:{remoteId:'99',remoteHash:'abc',name:spec.name,mimeType:spec.mime,size:spec.size,privateEntry:true}};
 const rows=new Map([['upload:'+id,journal],['reservation',20],['revision','old']]);
 let notifications=0,txWrites=0,transactions=0;
 const edges=[];
 const store=new Store();
 store.env={DRIME_WRITE_ENABLED:'1',DRIME_STORAGE:{}};
 const get=async k=>rows.get(k);
 const tx={get,put:async(k,v)=>{txWrites++;rows.set(k,v);}};
 store.ctx={storage:{get,transaction:async fn=>{transactions++;return fn(tx);}}};
 const invalidated=[];store.driveRunCache={clearForAccount(account){invalidated.push(account);}};
 store.catalogRevisionJournal={record:(...args)=>edges.push(args)};
 store.notifyCatalogChanged=()=>{notifications++;};
 const result=await store.finishDrimeUpload(id);
 assert.equal(result.journal.stage,'catalogued');
 assert.equal(result.journal.item.key,'drime:'+id);
 assert.equal(rows.get('reservation'),0);
 assert.deepEqual(edges,[['old',rows.get('revision'),{media:['drime:'+id],accounts:[]}]]);
 assert.equal(notifications,1);assert.equal(txWrites,5);assert.deepEqual(invalidated,['drime:primary']);
 assert.deepEqual(await store.finishDrimeUpload(id),result);
 assert.equal(transactions,1);assert.equal(txWrites,5);assert.equal(notifications,1);
 // A verified original must register even when no optional thumbnail can
 // be admitted. No remote creation, reservation inflation or original retry.
 const id2='1e4cbca8-165f-4780-9cb7-fc4d8f2e4835';
 rows.set('upload:'+id2,{...journal,spec:{...spec,id:id2},remote:{...journal.remote,remoteId:'100'}});
 rows.set('reservation',20);
 let thumbnailWrites=0;
 store.env.DRIME_STORAGE={getQuota:async()=>({connected:true,availableBytes:20}),storeSmall:async()=>{thumbnailWrites++;throw Error('must not create');}};
 const second=await store.finishDrimeUpload(id2,Buffer.from([255,216,1,2,255,217]).toString('base64'));
 assert.equal(second.journal.stage,'catalogued');assert.equal(second.journal.item.drimeThumbnail,undefined);
 assert.equal(thumbnailWrites,0);assert.equal(rows.get('reservation'),0);assert.equal(notifications,2);
 assert.equal(txWrites,10);assert.equal(transactions,3);
 assert.deepEqual(await store.finishDrimeUpload(id2),second);
 assert.equal(txWrites,10);
});


test('Drime serializes metadata collisions, independently checks bytes, and preserves legacy pending receipts',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {createHash}=await import('node:crypto');
 // The module is imported via data: URL in Node, not Vite. Supply the
 // real fixture's file base only for the mocked Worker constructor.
 const raw=read('src/features/drime/upload.ts');
 const workerUrl="new URL('./sha256.worker.ts',import.meta.url)";
 assert.ok(raw.includes(workerUrl));
 const source=stripTypeScriptTypes(raw.replace(workerUrl,"new URL('file:///fixture/sha256.worker.ts')"),{mode:'strip'});
 const {createDrimeBatchUploader}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const digest=b=>createHash('sha256').update(typeof b==='string'?b:Buffer.from(b)).digest('hex');
 const file=bytes=>({name:'same.jpg',size:bytes.length,type:'image/jpeg',bytes, slice:(a,b)=>({arrayBuffer:async()=>Uint8Array.from(bytes.slice(a,b)).buffer})});
 const one=file([1,2,3]),two=file([4,5,6]);
 const key='hn-drime-upload:v1:'+digest(JSON.stringify([one.name,one.size,one.type,null,'RAÍZ']));
 const data=new Map(),specs=new Map(),begins=[];
 const old={window:globalThis.window,fetch:globalThis.fetch,Worker:globalThis.Worker};
 let pending=false;
 try{
  globalThis.window={localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}};
  globalThis.Worker=class{constructor(url){assert.equal(url.href,'file:///fixture/sha256.worker.ts');}postMessage(f){queueMicrotask(()=>this.onmessage({data:{hash:digest(f.bytes)}}));}terminate(){}};
  globalThis.fetch=async(url,options)=>{
   if(url.endsWith('/capability'))return Response.json({enabled:true});
   if(url.endsWith('/begin')){
    const s=JSON.parse(options.body);begins.push(s);specs.set(s.id,s);
    if(pending)throw Error('network');
    return Response.json({selected:true,journal:{id:s.id,stage:'catalogued',nextPart:2,chunkSize:5*1024*1024,item:{key:'drime:'+s.id,storageProvider:'drime',sha256Checksum:s.sha256}}});
   }
   throw Error('unexpected request '+url);
  };
  const upload=createDrimeBatchUploader(null,'RAÍZ');
  const [a,b]=await Promise.all([upload(one,()=>{}),upload(two,()=>{})]);
  assert.notEqual(a.key,b.key);
  assert.equal(a.sha256Checksum,digest(one.bytes));assert.equal(b.sha256Checksum,digest(two.bytes));
  assert.equal(begins.length,2);assert.equal(data.has(key),false);
  await assert.rejects(upload(one,()=>{}),/archivo idéntico ya confirmado/);
  assert.equal(begins.length,2);
  const id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834';
  const legacy=JSON.stringify({id,sha256:digest(one.bytes)});
  data.set(key,legacy);
  const resume=createDrimeBatchUploader(null,'RAÍZ');
  await assert.rejects(resume(two,()=>{}),/subida pendiente/);
  assert.equal(data.get(key),legacy);assert.equal(begins.length,2);
  const recovered=await resume(one,()=>{});
  assert.equal(recovered.key,'drime:'+id);assert.equal(data.has(key),false);
  pending=true;
  const interrupted=createDrimeBatchUploader(null,'RAÍZ');
  const [failed,blocked]=await Promise.allSettled([interrupted(one,()=>{}),interrupted(two,()=>{})]);
  assert.equal(failed.status,'rejected');assert.equal(blocked.status,'rejected');
  assert.equal(begins.length,4);
  // Metadata digests complete asynchronously: either file may acquire the slot first.
  const admitted=begins[3];
  const original=[one,two].find(file=>digest(file.bytes)===admitted.sha256);
  assert.ok(original);
  assert.deepEqual(JSON.parse(data.get(key)),{id:admitted.id,sha256:admitted.sha256});
  const other=original===one?two:one;
  pending=false;
  await assert.rejects(interrupted(other,()=>{}),/subida pendiente/);
  assert.equal(begins.length,4);
  const retried=await interrupted(original,()=>{});
  assert.equal(retried.key,'drime:'+begins[3].id);
  assert.equal(data.has(key),false);
 }finally{globalThis.window=old.window;globalThis.fetch=old.fetch;globalThis.Worker=old.Worker;}
});


test('Drime internal diagnostic pages at most fifty rows without contacting provider or mutating storage',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const method=main.slice(main.indexOf('  async inspectDrimeUploads(cursor:'),main.indexOf('  async getDrimeUpload(id:string)'));
 const js=stripTypeScriptTypes('class Store {\n'+method+'\n}',{mode:'strip'});
 const cleanup=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/cleanup.ts'),{mode:'strip'})).toString('base64'));
 const Store=new Function('DRIME_UPLOAD_PREFIX','DRIME_RESERVATION_KEY','inspectDrimeJournal','confirmedDrimeParts','DRIME_CLEANUP_AGE_MS','isStaleIncompleteDrimeUpload','DRIME_DIRECT_V2_PREFIX',js+';return Store;')(c.DRIME_UPLOAD_PREFIX,c.DRIME_RESERVATION_KEY,c.inspectDrimeJournal,c.confirmedDrimeParts,cleanup.DRIME_CLEANUP_AGE_MS,cleanup.isStaleIncompleteDrimeUpload,'drime-direct-v2:');
 const store=new Store();
 const journals=new Map(Array.from({length:52},(_,i)=>{
  const id='1e4cbca8-165f-4780-9cb7-'+String(i).padStart(12,'0');
  const spec={id,name:'private.mp4',size:1024,mime:'video/mp4',sha256:'a'.repeat(64),folderKey:null,eventName:'ROOT'};
  return [c.DRIME_UPLOAD_PREFIX+id,c.newDrimeJournal(spec,i)];
 }));
 const calls=[];
 store.ctx={storage:{list:async opts=>{calls.push(opts);return new Map([...journals].filter(([k])=>!opts.startAfter||k>opts.startAfter).slice(0,opts.limit));},get:async()=>1234}};
 const scanned=[];store.auditScan=(scope,operation,entries,bounded)=>scanned.push({scope,operation,records:entries.size,bounded});
 const first=await store.inspectDrimeUploads();
 assert.equal(first.pageCount,50);assert.equal(first.cleanupEligible,50);assert.equal(first.rows.length,50);assert.equal(first.reservedBytes,1234);
 assert.equal(first.stages.small,50);assert.ok(first.nextCursor);assert.equal(calls[0].limit,51);
 const second=await store.inspectDrimeUploads(first.nextCursor);
 assert.equal(second.pageCount,2);assert.equal(second.nextCursor,null);assert.equal(calls[1].startAfter,first.nextCursor);
 assert.equal(calls.length,2);
 await assert.rejects(store.inspectDrimeUploads('invalid'),/invalid_drime_diagnostic_cursor/);
 assert.equal(calls.length,2);
 assert.deepEqual(scanned,[{scope:'drime',operation:'upload-diagnostics',records:51,bounded:true},{scope:'drime',operation:'upload-diagnostics',records:2,bounded:true}]);
 assert.doesNotMatch(JSON.stringify(first.rows),/private.mp4|aaaa|ROOT|1e4cbca8/);
});


test('Drime pending diagnostics have isolated ownership and return aggregate data only',async()=>{
 const start=main.indexOf("if (url.pathname === '/api/storage/drime/diagnostics'");
 const end=main.indexOf("// Existing private session;",start);
 assert.ok(start>main.indexOf('if (!authenticated) {')&&end>start);
 const route=main.slice(start,end);
 assert.match(route,/request.method === 'POST'/);
 assert.match(route,/handleDrimeDiagnostics\(request,url.origin,cursor=>googleStore\(env\).inspectDrimeUploads\(cursor\)\)/);
 const source=read('integrations/drime/diagnostics.ts');
 assert.doesNotMatch(source,/\.put\(|\.delete\(|\.transaction\(|abortDrimeUpload|finishDrimeUpload|DRIME_STORAGE|fetch\(/);
 const {stripTypeScriptTypes}=await import('node:module');
 const {handleDrimeDiagnostics}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
 const origin='https://example.invalid',url=origin+'/api/storage/drime/diagnostics';
 let calls=0;
 const readPage=async cursor=>{calls++;if(cursor===null)return {pageCount:2,cleanupEligible:0,nextCursor:'private-id',reservedBytes:100,rows:[{stage:'parts',size:100,confirmedBytes:50},{stage:'catalogued',size:200,confirmedBytes:200}],stages:{parts:1,catalogued:1},localChecks:[]};assert.equal(cursor,'private-id');return {pageCount:1,cleanupEligible:0,nextCursor:null,reservedBytes:100,rows:[{stage:'registering',size:30,confirmedBytes:30}],stages:{registering:1},localChecks:[]};};
 const invalid=await handleDrimeDiagnostics(new Request(url,{method:'POST',headers:{origin:'https://wrong.invalid'}}),origin,readPage);
 assert.equal(invalid.status,403);assert.equal(calls,0);
 const result=await handleDrimeDiagnostics(new Request(url,{method:'POST',headers:{origin}}),origin,readPage);
 assert.equal(calls,2);assert.equal(result.status,200);assert.equal(result.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(await result.json(),{pageCount:3,pagesReviewed:2,reservationChanged:false,cleanupEligible:0,hasMore:false,reservedBytes:100,pendingCount:2,pendingBytes:130,confirmedBytes:80,stages:{parts:1,catalogued:1,registering:1},pendingStages:[{stage:'parts',count:1,bytes:100,confirmedBytes:50,olderThan24h:0},{stage:'registering',count:1,bytes:30,confirmedBytes:30,olderThan24h:0}],fullyAcknowledged:0});
 let cap=0;
 const partial=await handleDrimeDiagnostics(new Request(url,{method:'POST',headers:{origin}}),origin,async()=>({pageCount:50,cleanupEligible:0,nextCursor:'private-'+(++cap),reservedBytes:100+cap,rows:[],stages:{},localChecks:[]}));
 const summary=await partial.json();assert.equal(cap,10);assert.equal(summary.pageCount,500);assert.equal(summary.hasMore,true);assert.equal(summary.reservationChanged,true);assert.ok(!JSON.stringify(summary).includes('private-'));
 const repeated=await handleDrimeDiagnostics(new Request(url,{method:'POST',headers:{origin}}),origin,async()=>({pageCount:1,cleanupEligible:0,nextCursor:'repeat',reservedBytes:100,rows:[],stages:{},localChecks:[]}));
 assert.equal(repeated.status,503);
 const row=read('src/features/drime/DrimeAccountRow.tsx'),component=read('src/features/drime/DrimePendingDiagnostics.tsx');
 assert.match(row,/<DrimePendingDiagnostics \/>/);
 assert.doesNotMatch(row,/\/diagnostics|inspectPending/);
 assert.equal((component.match(/fetch\('\/api\/storage\/drime\/diagnostics'/g)||[]).length,1);
 assert.match(component,/onClick=\{\(\)=>void inspectPending\(\)\}/);
 assert.doesNotMatch(component,/useEffect|setInterval|localStorage|sessionStorage/);
});


test('Drime transfer timing is sampled, private and cannot change upload outcomes',async()=>{
 const {observeDrimePart}=await import('../integrations/drime/performance.mjs');
 let now=100;
 const records=[];
 const options={clock:()=>now,emit:r=>records.push(r)};
 const receipt={PartNumber:1,ETag:'"private-tag"'};
 const result=await observeDrimePart(1,20,5242880,async timing=>{now+=200;timing.signed();now+=800;return receipt;},options);
 assert.equal(result,receipt);
 assert.deepEqual(records,[{bytes:5242880,signMs:200,putMs:800,totalMs:1000,outcome:'confirmed'}]);
 await observeDrimePart(2,20,5242880,async timing=>{timing.signed();return receipt;},options);
 assert.equal(records.length,1);
 const error=Error('private signed URL');
 await assert.rejects(observeDrimePart(16,20,5242880,async()=>{now+=400;throw error;},options),e=>e===error);
 assert.deepEqual(records[1],{bytes:5242880,signMs:null,putMs:null,totalMs:400,outcome:'failed'});
 assert.doesNotMatch(JSON.stringify(records),/private|ETag|https/);
 assert.equal(await observeDrimePart(20,20,64,async timing=>{timing.signed();return receipt;},{clock:()=>now,emit:()=>{throw Error('logger');}}),receipt);
});


test('old Drime cleanup protects catalogued, uncertain, active and recently fully uploaded sessions',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {isStaleIncompleteDrimeUpload}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/cleanup.ts'),{mode:'strip'})).toString('base64'));
 const j={stage:'parts',updatedAt:10,spec:{size:20*1024*1024},nextPart:2,session:{kind:'multipart'}};
 const cutoff=100;
 assert.equal(isStaleIncompleteDrimeUpload(j,cutoff),true);
 assert.equal(isStaleIncompleteDrimeUpload({...j,pending:{until:99}},cutoff),true);
 for(const other of [{updatedAt:101},{pending:{until:101}},{stage:'creating'},{stage:'completing'},{stage:'registering'},{stage:'small_pending'},{stage:'remote_saved'},{stage:'verified'},{stage:'catalogued'},{stage:'aborting'},{stage:'aborted'},{nextPart:5},{session:undefined},{remote:{}},{item:{}},{thumbnail:{}}]){
  assert.equal(isStaleIncompleteDrimeUpload({...j,...other},cutoff),false,JSON.stringify(other));
 }
 const method=main.slice(main.indexOf('  async cleanupStaleDrimeUploads(){'),main.indexOf('  async getMedia(key:'));
 assert.match(method,/limit:51/);
 assert.match(method,/candidates.length>DRIME_CLEANUP_LIMIT/);
 assert.match(method,/this.abortDrimeUpload\(j.spec.id,\{updatedAt:j.updatedAt,cutoff\}\)/);
 assert.doesNotMatch(method,/\.put\(|\.delete\(|finishDrimeUpload|deleteCatalogEntry/);
 const abort=main.slice(main.indexOf('  async abortDrimeUpload('),main.indexOf('  async cleanupStaleDrimeUploads(){'));
 assert.match(abort,/j.updatedAt!==guard.updatedAt\|\|!isStaleIncompleteDrimeUpload/);
 assert.ok(abort.indexOf('await service.abortMultipart')<abort.indexOf('reserved-j.spec.size'));
 const route=main.slice(main.indexOf("if(url.pathname==='/api/storage/drime/cleanup'"),main.indexOf('// Authenticated above. Drime owns'));
 assert.ok(main.indexOf("if(url.pathname==='/api/storage/drime/cleanup'")>main.indexOf('if (!authenticated) {'));
 assert.match(route,/request.headers.get\('origin'\)!==url.origin/);
 assert.match(route,/confirm!=='cancel-stale-incomplete'/);
 const ui=read('src/features/drime/DrimePendingDiagnostics.tsx');
 assert.match(ui,/onClick=\{\(\)=>void cleanup\(\)\}/);
 assert.doesNotMatch(ui,/useEffect|setInterval/);
});


test('cleanup reports protected sessions instead of claiming all pending work is resolved',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const cleanup=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/cleanup.ts'),{mode:'strip'})).toString('base64'));
 const method=main.slice(main.indexOf('  async cleanupStaleDrimeUploads(){'),main.indexOf('  async getMedia(key:'));
 const js=stripTypeScriptTypes('class Store {\n'+method+'\n}',{mode:'strip'});
 const Store=new Function('DRIME_CLEANUP_AGE_MS','DRIME_CLEANUP_LIMIT','DRIME_UPLOAD_PREFIX','isStaleIncompleteDrimeUpload',js+';return Store;')(cleanup.DRIME_CLEANUP_AGE_MS,cleanup.DRIME_CLEANUP_LIMIT,'drime-upload:',cleanup.isStaleIncompleteDrimeUpload);
 const store=new Store(),j={stage:'parts',updatedAt:1,spec:{id:'fixture',size:20*1024*1024},nextPart:2,session:{kind:'multipart'}};
 store.ctx={storage:{list:async()=>new Map([['a',j],['b',{...j,stage:'aborting'}],['c',{...j,stage:'catalogued'}]])}};
 let calls=0;store.abortDrimeUpload=async()=>{calls++;return {aborted:true}};
 const scanned=[];store.auditScan=(scope,operation,entries,bounded)=>scanned.push({scope,operation,records:entries.size,bounded});
 assert.deepEqual(await store.cleanupStaleDrimeUploads(),{cancelled:1,releasedBytes:20*1024*1024,requiresReview:true});
 assert.equal(calls,1);
 store.ctx.storage.list=async()=>new Map([['b',{...j,stage:'aborting'}]]);
 assert.deepEqual(await store.cleanupStaleDrimeUploads(),{cancelled:0,releasedBytes:0,requiresReview:true});
 assert.equal(calls,1);
 assert.deepEqual(scanned,[{scope:'drime',operation:'upload-cleanup',records:3,bounded:true},{scope:'drime',operation:'upload-cleanup',records:1,bounded:true}]);
});


test('explicit cancellation of fully sent stale multipart releases quota only after confirmed provider abort',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {isStaleIncompleteDrimeUpload}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/cleanup.ts'),{mode:'strip'})).toString('base64'));
 const now=Date.now(),cutoff=now-1800000,id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',size=20*1024*1024;
 const j={stage:'parts',updatedAt:now-25*3600000,spec:{id,size},nextPart:5,session:{kind:'multipart'}};
 assert.equal(isStaleIncompleteDrimeUpload(j,cutoff),true);
 for(const patch of [{updatedAt:now-3600000},{pending:{until:now-25*3600000}},{stage:'completing'},{stage:'bytes_complete'},{stage:'registering'},{remote:{}},{item:{}},{thumbnail:{}},{nextPart:6}])assert.equal(isStaleIncompleteDrimeUpload({...j,...patch},cutoff),false);
 const method=main.slice(main.indexOf('  async abortDrimeUpload('),main.indexOf('  /** Explicit owner action only;'));
 const js=stripTypeScriptTypes('class Store {\n'+method+'\n}',{mode:'strip'});
 const Store=new Function('DRIME_UPLOAD_PREFIX','DRIME_RESERVATION_KEY','isStaleIncompleteDrimeUpload',js+';return Store;')('drime-upload:','reserved',isStaleIncompleteDrimeUpload);
 const key='drime-upload:'+id;
 for(const confirmed of [false,true]){
   const kv=new Map([[key,j],['reserved',size]]);let calls=0;
   const store=new Store();
   store.ctx={storage:{transaction:async fn=>fn({get:async k=>kv.get(k),put:async(k,v)=>kv.set(k,v)})}};
   store.env={DRIME_WRITE_ENABLED:'1',DRIME_STORAGE:{abortMultipart:async session=>{calls++;assert.equal(session,j.session);assert.equal(kv.get(key).stage,'aborting');assert.equal(kv.get('reserved'),size);return {aborted:confirmed};}}};
   assert.deepEqual(await store.abortDrimeUpload(id,{updatedAt:j.updatedAt,cutoff}),{aborted:confirmed});
   assert.equal(calls,1);
   assert.equal(kv.get('reserved'),confirmed?0:size);
   assert.equal(kv.get(key).stage,confirmed?'aborted':'aborting');
   assert.deepEqual(await store.abortDrimeUpload(id,{updatedAt:j.updatedAt,cutoff}),{aborted:false});
   assert.equal(calls,1);
 }
});


test('20 GB Drime delivery opens and seeks using bounded ranges, not full-file buffering',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {deliverDrimeMedia}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/delivery.ts'),{mode:'strip'})).toString('base64'));
 const size=20_000_000_000,record={storageProvider:'drime',accountId:'drime:primary',remoteId:'9',remoteHash:'fixture',size,mimeType:'video/mp4',name:'large.mp4'};
 const calls=[];
 const service={async readMedia(hash,range){
   assert.equal(hash,'fixture');calls.push(range);
   const match=/^bytes=(\d+)-(\d+)$/.exec(range);assert.ok(match);
   const start=Number(match[1]),end=Number(match[2]),length=end-start+1;
   assert.ok(length<=1024*1024);
   return new Response(new Uint8Array(length),{status:206,headers:{'content-range':'bytes '+start+'-'+end+'/'+size,'content-length':String(length)}});
 }};
 for(const [request,expected,length] of [['bytes=0-65535','bytes=0-65535',65536],['bytes=10000000000-10000065535','bytes=10000000000-10000065535',65536],['bytes=-65536','bytes=19999934464-19999999999',65536]]){
   const r=await deliverDrimeMedia(service,record,request,false);
   assert.equal(r.status,206);assert.equal(r.headers.get('accept-ranges'),'bytes');
   assert.equal(Number(r.headers.get('content-length')),length);
   assert.equal((await r.arrayBuffer()).byteLength,length);
   assert.equal(calls.at(-1),expected);
 }
 assert.equal((await deliverDrimeMedia(service,record,'bytes=20000000000-',false)).status,416);
 assert.equal(calls.length,3);
});

test('Drime journal write amplification is measured from the real coordinator without media or SQL access',async t=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',sha256='a'.repeat(64),partHash='b'.repeat(64);
 const bytes=v=>Buffer.byteLength(JSON.stringify(v));
 for(const size of [256*1024*1024,512*1024*1024,20_000_000_000]){
  const spec={id,size,name:'fixture.mp4',mime:'video/mp4',sha256,folderKey:null,eventName:'ROOT'};
  const session={kind:'multipart',key:'uploads/'+id+'/'+id,uploadId:'synthetic',partBytes:c.DRIME_PART_BYTES,file:{filename:spec.name,size,mime:spec.mime,extension:'mp4',workspaceId:0}};
  let j={...c.newDrimeJournal(spec,0),stage:'parts',session};
  let receiptBytes=0,writeBytes=0,largestWrite=0,writes=0;
  const count=Math.ceil(size/c.DRIME_PART_BYTES);
  function account(value,checkpoint){
   const length=bytes({...value,acknowledgedParts:[]})+receiptBytes+Math.max(0,value.acknowledgedParts.length-1);
   if(checkpoint)assert.equal(length,bytes(value));
   writeBytes+=length;largestWrite=Math.max(largestWrite,length);writes++;
  }
  for(let n=1;n<=count;n++){
   const claim=c.claimDrimePart(j,n,c.expectedDrimePartSize(j,n),partHash,id,n*1000);
   assert.equal(claim.kind,'send');
   const checkpoint=n===1||n===count||n%512===0;
   account(claim.journal,checkpoint);
   j=c.ackDrimePart(claim.journal,id,n,'"'+String(n).padStart(32,'a')+'"',n*1000+1);
   assert.ok(j);
   receiptBytes+=bytes(j.acknowledgedParts.at(-1));
   account(j,checkpoint);
  }
  assert.equal(writes,2*count);
  assert.equal(c.confirmedDrimeParts(j).length,count);
  assert.equal(c.inspectDrimeJournal(j).confirmedBytes,size);
  const finalBytes=bytes(j);
  assert.ok(largestWrite>=finalBytes);
  assert.ok(writeBytes>largestWrite);
  if(size===20_000_000_000)assert.ok(writeBytes>100*1024*1024);
  t.diagnostic(JSON.stringify({scenarioBytes:size,partCount:count,journalGetCalls:2*count,journalPutCalls:writes,cumulativeJsonWriteBytes:writeBytes,largestJsonWriteBytes:largestWrite,finalJsonBytes:finalBytes}));
 }
});

test('isolated segmented receipt model bounds journal writes without changing part confirmation rules',async t=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',retry='2e4cbca8-165f-4780-9cb7-fc4d8f2e4834',hash='a'.repeat(64),partHash='b'.repeat(64);
 const bytes=v=>Buffer.byteLength(JSON.stringify(v));
 // Model only. Production still uses the inline ledger. No storage calls here.
 // Completed segments are immutable; one transaction must seal a segment and advance its head.
 for(const [size,baseline] of [[256*1024*1024,294394],[512*1024*1024,998289],[20_000_000_000,1177537443]]){
  const spec={id,size,name:'fixture.mp4',mime:'video/mp4',sha256:hash,folderKey:null,eventName:'ROOT'};
  const session={kind:'multipart',key:'uploads/'+id+'/'+id,uploadId:'synthetic',partBytes:c.DRIME_PART_BYTES,file:{filename:spec.name,size,mime:spec.mime,extension:'mp4',workspaceId:0}};
  for(const segmentSize of [16,32,64]){
   let head={...c.newDrimeJournal(spec,0),stage:'parts',session};
   delete head.acknowledgedParts;
   let active=[],sealedCount=0,writeBytes=0,putCalls=0,maxWrite=0;
   const segments=new Map();
   const count=Math.ceil(size/c.DRIME_PART_BYTES);
   const durableHead=()=>({journal:head,segmentSize,sealedCount,active});
   function write(value){const n=bytes(value);writeBytes+=n;putCalls++;maxWrite=Math.max(n,maxWrite);}
   for(let n=1;n<=count;n++){
    const now=n*1000;
    let claim=c.claimDrimePart(head,n,c.expectedDrimePartSize(head,n),partHash,id,now);
    assert.equal(claim.kind,'send');
    head=claim.journal;write(durableHead());
    if(n===Math.min(segmentSize,count)){
     // Lost response and process restart immediately before a segment seal.
     const restored=JSON.parse(JSON.stringify(durableHead()));
     head=restored.journal;active=restored.active;sealedCount=restored.sealedCount;
     assert.equal(c.claimDrimePart(head,n,c.expectedDrimePartSize(head,n),partHash,retry,now+89999).kind,'busy');
     claim=c.claimDrimePart(head,n,c.expectedDrimePartSize(head,n),partHash,retry,now+90001);
     assert.equal(claim.kind,'send');
     assert.equal(c.ackDrimePart(claim.journal,id,n,'"stale"',now+90002),null);
     // This extra retry is checked but not charged in the no-retry comparison.
     assert.ok(c.ackDrimePart(claim.journal,retry,n,'"'+String(n).padStart(32,'a')+'"',now+90003));
    }
    const next=c.ackDrimePart(head,id,n,'"'+String(n).padStart(32,'a')+'"',now+1);
    assert.ok(next);delete next.acknowledgedParts;
    const part={PartNumber:n,ETag:next.lastPart.etag,Size:c.expectedDrimePartSize(head,n)};
    assert.equal(n,sealedCount*segmentSize+active.length+1);
    active=[...active,part];head=next;
    if(active.length===segmentSize){
     assert.equal(segments.has(sealedCount),false);
     segments.set(sealedCount,active);write(active);sealedCount++;active=[];
    }
    write(durableHead());
    assert.equal(c.claimDrimePart(head,n,part.Size,partHash,id,now+2).kind,'already');
   }
   const recover=(map)=>{
    const result=[];
    for(let k=0;k<sealedCount;k++){
     const segment=map.get(k);
     if(!Array.isArray(segment)||segment.length!==segmentSize)return null;
     // Reject out-of-order blocks, even if sorting would make them complete.
     if(segment.some((p,i)=>p.PartNumber!==k*segmentSize+i+1))return null;
     result.push(...segment);
    }
    if(active.some((p,i)=>p.PartNumber!==sealedCount*segmentSize+i+1))return null;
    result.push(...active);
    return c.completeDrimeParts(head,result)?result:null;
   };
   const receipts=recover(segments);
   assert.equal(receipts?.length,count);
   assert.equal(receipts.reduce((sum,p)=>sum+p.Size,0),size);
   if(sealedCount){
    const missing=new Map(segments);missing.delete(0);assert.equal(recover(missing),null);
    const reordered=new Map(segments);reordered.set(0,[...segments.get(0)].reverse());assert.equal(recover(reordered),null);
   }
   assert.equal(putCalls,2*count+Math.floor(count/segmentSize));
   assert.ok(maxWrite<16*1024);
   if(size===20_000_000_000)assert.ok(writeBytes<baseline*0.05);
   t.diagnostic(JSON.stringify({scenarioBytes:size,segmentSize,partCount:count,logicalPutCalls:putCalls,extraSegmentPuts:sealedCount,cumulativeJsonWriteBytes:writeBytes,largestJsonWriteBytes:maxWrite,baselineJsonBytes:baseline,estimatedReduction:1-writeBytes/baseline}));
  }
 }
});

test('segmented journal transaction model rolls back head and seal together, and preserves retries',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',retry='2e4cbca8-165f-4780-9cb7-fc4d8f2e4834',hash='a'.repeat(64);
 const partBytes=c.DRIME_PART_BYTES,segmentSize=32,size=65*partBytes;
 const spec={id,size,name:'fixture.mp4',mime:'video/mp4',sha256:hash,folderKey:null,eventName:'ROOT'};
 const session={kind:'multipart',key:'uploads/'+id+'/'+id,uploadId:'synthetic',partBytes,file:{filename:spec.name,size,mime:spec.mime,extension:'mp4',workspaceId:0}};
 const headKey='drime-upload:'+id,segmentKey=i=>'drime-receipts:'+id+':'+i;
 const j={...c.newDrimeJournal(spec,0),stage:'parts',session};delete j.acknowledgedParts;
 let durable=new Map([[headKey,{journal:j,version:2,segmentSize,sealedCount:0,active:[]}]]);
 // This fixture models atomic storage, not actual Cloudflare transactions.
 async function transaction(fn,failCommit=false){
  const draft=new Map(structuredClone([...durable]));
  const result=await fn({get:async key=>structuredClone(draft.get(key)),put:async(key,value)=>{draft.set(key,structuredClone(value));}});
  if(failCommit)throw Error('simulated_commit_failure');
  durable=draft;return result;
 }
 async function claim(n,attempt,now){
  return transaction(async tx=>{
   const h=await tx.get(headKey);
   const result=c.claimDrimePart(h.journal,n,c.expectedDrimePartSize(h.journal,n),hash,attempt,now);
   if(result.kind==='send')await tx.put(headKey,{...h,journal:result.journal});
   return result.kind;
  });
 }
 async function ack(n,attempt,now,{failCommit=false,failAfterSeal=false}={}){
  return transaction(async tx=>{
   const h=await tx.get(headKey);
   if(h.version!==2||h.segmentSize!==segmentSize||h.sealedCount*segmentSize+h.active.length!==n-1)return false;
   const next=c.ackDrimePart(h.journal,attempt,n,'"etag-'+n+'"',now);
   if(!next)return false;
   delete next.acknowledgedParts;
   const active=[...h.active,{PartNumber:n,ETag:next.lastPart.etag,Size:c.expectedDrimePartSize(h.journal,n)}];
   let sealedCount=h.sealedCount;
   if(active.length===segmentSize){
    const key=segmentKey(sealedCount);
    if(await tx.get(key))throw Error('segment_already_exists');
    await tx.put(key,active);
    if(failAfterSeal)throw Error('simulated_after_seal');
    sealedCount++;
   }
   await tx.put(headKey,{...h,journal:next,sealedCount,active:active.length===segmentSize?[]:active});
   return true;
  },failCommit);
 }
 for(let n=1;n<=65;n++){
  const now=n*200000;
  assert.equal(await claim(n,id,now),'send');
  if(n===32||n===64){
   const snapshot=structuredClone([...durable]);
   await assert.rejects(ack(n,id,now+1,{failAfterSeal:true}),/simulated_after_seal/);
   assert.deepEqual([...durable],snapshot);
   await assert.rejects(ack(n,id,now+1,{failCommit:true}),/simulated_commit_failure/);
   assert.deepEqual([...durable],snapshot);
   assert.equal(durable.has(segmentKey(n/segmentSize-1)),false);
   assert.equal(await claim(n,retry,now+89999),'busy');
   assert.equal(await claim(n,retry,now+90001),'send');
   assert.equal(await ack(n,id,now+90002),false);
   assert.equal(await ack(n,retry,now+90003),true);
  }else assert.equal(await ack(n,id,now+1),true);
  // The client may lose the successful response, then retry the same part.
  assert.equal(await claim(n,retry,now+100000),'already');
  assert.equal(await ack(n,id,now+100001),false);
 }
 const h=durable.get(headKey);
 assert.equal(h.sealedCount,2);
 assert.equal(h.active.length,1);
 assert.equal(h.journal.nextPart,66);
 assert.equal(durable.size,3);
 const parts=[...durable.get(segmentKey(0)),...durable.get(segmentKey(1)),...h.active];
 assert.equal(c.completeDrimeParts(h.journal,parts),true);
 assert.equal(c.completeDrimeParts(h.journal,parts.slice(1)),false);
 assert.equal(parts.reduce((sum,p)=>sum+p.Size,0),size);
 const legacy={...c.newDrimeJournal(spec,0),stage:'parts',session};
 const sent=c.claimDrimePart(legacy,1,partBytes,hash,id,0);
 assert.equal(c.ackDrimePart(sent.journal,id,1,'"legacy"',1).acknowledgedParts.length,1);
});

test('isolated segmented receipt module uses exact keys and atomic acknowledgement with no legacy mutation',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const {createSegmentedReceipts,SEGMENT_SIZE}=await import('./fixtures/drime-segmented-receipts.mjs');
 const id='1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',other='2e4cbca8-165f-4780-9cb7-fc4d8f2e4834',hash='a'.repeat(64);
 const size=65*c.DRIME_PART_BYTES,partBytes=c.DRIME_PART_BYTES;
 const spec={id,size,name:'fixture.mp4',mime:'video/mp4',sha256:hash,folderKey:null,eventName:'ROOT'};
 const session={kind:'multipart',key:'fixture',uploadId:'synthetic',partBytes,file:{filename:spec.name,size,mime:spec.mime,extension:'mp4',workspaceId:0}};
 const initial={...c.newDrimeJournal(spec,0),stage:'parts',session};
 const headKey='drime-upload:'+id,legacyKey='drime-upload:'+other,segmentKey=i=>'drime-receipts:'+id+':'+i;
 const legacy={...initial,spec:{...spec,id:other}};
 let durable=new Map([[legacyKey,structuredClone(legacy)]]);
 let failKey=null,failCommit=false,readKeys=[];
 const storage={async transaction(fn){
  const draft=new Map(structuredClone([...durable]));
  const out=await fn({get:async key=>{readKeys.push(key);return structuredClone(draft.get(key));},put:async(key,val)=>{draft.set(key,structuredClone(val));if(key===failKey)throw Error('injected_write_failure');}});
  if(failCommit)throw Error('injected_commit_failure');
  durable=draft;return out;
 }};
 let ledger=createSegmentedReceipts(c,storage);
 assert.equal(SEGMENT_SIZE,32);
 const head=ledger.createHead(initial);
 assert.equal(initial.acknowledgedParts.length,0);
 durable.set(headKey,head);
 assert.throws(()=>ledger.createHead({...initial,nextPart:2}),/segmented_new_session_only/);
 assert.throws(()=>ledger.createHead({...initial,session:{...session,partBytes:1}}),/invalid_segmented_head/);
 assert.equal(await ledger.claim(other,1,partBytes,hash,id,1),'reject');
 assert.equal(await ledger.acknowledge(other,1,id,'"wrong"',2),false);
 assert.deepEqual(durable.get(legacyKey),legacy);
 for(let n=1;n<=65;n++){
  const now=n*200000,etag='"etag-'+n+'"';
  assert.equal(await ledger.claim(id,n,partBytes,hash,id,now),'send');
  if(n===32||n===64){
   const snapshot=structuredClone([...durable]);
   failKey=segmentKey(n/32-1);
   await assert.rejects(ledger.acknowledge(id,n,id,etag,now+1),/injected_write_failure/);
   failKey=null;assert.deepEqual([...durable],snapshot);
   failCommit=true;
   await assert.rejects(ledger.acknowledge(id,n,id,etag,now+2),/injected_commit_failure/);
   failCommit=false;assert.deepEqual([...durable],snapshot);
   ledger=createSegmentedReceipts(c,storage);
   assert.equal(await ledger.claim(id,n,partBytes,hash,other,now+89999),'busy');
   assert.equal(await ledger.claim(id,n,partBytes,hash,other,now+90001),'send');
   assert.equal(await ledger.acknowledge(id,n,id,etag,now+90002),false);
   assert.equal(await ledger.acknowledge(id,n,other,etag,now+90003),true);
  }else assert.equal(await ledger.acknowledge(id,n,id,etag,now+1),true);
  assert.equal(await ledger.claim(id,n,partBytes,hash,id,now+100000),'already');
 }
 readKeys=[];
 const parts=await ledger.readComplete(id);
 assert.equal(parts.length,65);
 assert.equal(parts.reduce((sum,p)=>sum+p.Size,0),size);
 assert.deepEqual(readKeys,[headKey,segmentKey(0),segmentKey(1)]);
 const saved=structuredClone(durable.get(segmentKey(0)));
 for(const corrupt of [undefined,{...saved,id:other},{...saved,index:1},{...saved,parts:saved.parts.slice(1)},{...saved,parts:[...saved.parts].reverse()},{...saved,parts:saved.parts.map((p,i)=>i===0?{...p,Size:1}:p)}]){
  if(corrupt===undefined)durable.delete(segmentKey(0));else durable.set(segmentKey(0),corrupt);
  assert.equal(await ledger.readComplete(id),null);
 }
 durable.set(segmentKey(0),saved);
 assert.equal((await ledger.readComplete(id)).length,65);
 assert.deepEqual(durable.get(legacyKey),legacy);
});

test('Drime prefetch reads one next local part but sends strictly after acknowledgement',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {createHash}=await import('node:crypto');
 const source=stripTypeScriptTypes(read('src/features/drime/upload.ts').replace("new URL('./sha256.worker.ts',import.meta.url)","new URL('file:///fixture/sha256.worker.ts')"),{mode:'strip'});
 const {createDrimeBatchUploader}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const hash=b=>createHash('sha256').update(new Uint8Array(b)).digest('hex');
 const PART=5*1024*1024,bytes=new Uint8Array(2*PART+7);
 bytes.fill(1,0,PART);bytes.fill(2,PART,2*PART);bytes.fill(3,2*PART);
 const reads=[],sent=[],progress=[],data=new Map();
 const file={name:'prefetch.mp4',type:'video/mp4',size:bytes.length,slice:(a,b)=>({arrayBuffer:async()=>{reads.push(a/PART+1);return bytes.slice(a,b).buffer;}})};
 const old={window:globalThis.window,fetch:globalThis.fetch,Worker:globalThis.Worker};
 let spec,next=1,fail=false,statusMode='creating',statusCalls=0;
 try{
  globalThis.window={setTimeout:fn=>{queueMicrotask(fn);return 1;},localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}};
  globalThis.Worker=class{postMessage(){queueMicrotask(()=>this.onmessage({data:{hash:hash(bytes.buffer)}}));}terminate(){}};
  globalThis.fetch=async(url,o)=>{
   if(url.endsWith('/capability'))return Response.json({enabled:true});
   const journal=()=>({id:spec.id,stage:'parts',nextPart:next,chunkSize:PART});
   if(url.endsWith('/begin')){spec=JSON.parse(o.body);return Response.json({selected:true,journal:journal()});}
   if(url.endsWith('/part')){
    const n=Number(o.headers['x-drime-part']);sent.push(n);assert.equal(n,next);
    assert.equal(o.headers['x-drime-sha256'],hash(o.body));
    assert.equal(hash(o.body),hash(bytes.slice((n-1)*PART,Math.min(bytes.length,n*PART)).buffer));
    assert.ok(reads.includes(n));if(n<3)assert.ok(reads.includes(n+1));
    assert.ok(!reads.includes(n+2));
    if(fail)return Response.json({error:'interrupted'},{status:503});
    next++;return Response.json({journal:journal()});
   }
   if(url.endsWith('/status')){statusCalls++;if(statusMode==='unavailable'||statusMode==='lost_after_wait'&&statusCalls===2)throw Error('offline');return Response.json({journal:{...journal(),stage:statusMode==='creating'?'creating':'parts'}});}
   if(url.endsWith('/finish'))return Response.json({journal:{...journal(),stage:'catalogued',item:{key:'drime:'+spec.id,storageProvider:'drime',sha256Checksum:spec.sha256}}});
   throw Error('unexpected '+url);
  };
  const item=await createDrimeBatchUploader(null,'ROOT')(file,n=>progress.push(n));
  assert.equal(item.sha256Checksum,hash(bytes.buffer));assert.deepEqual(sent,[1,2,3]);assert.deepEqual(reads,[1,2,3]);
  assert.equal(progress.at(-1),bytes.length);assert.equal(data.size,0);
  reads.length=sent.length=0;next=1;fail=true;
  await assert.rejects(createDrimeBatchUploader(null,'ROOT')(file,()=>{}),/subida pendiente/);
  assert.deepEqual(sent,[1]);assert.deepEqual(reads,[1,2]);assert.equal(data.size,1);
  for(const mode of ['unavailable','lost_after_wait']){
   sent.length=reads.length=0;next=1;statusCalls=0;statusMode=mode;
   await assert.rejects(createDrimeBatchUploader(null,'ROOT')(file,()=>{}),/subida pendiente/);
   assert.deepEqual(sent,[1]);assert.equal(statusCalls,mode==='unavailable'?1:2);assert.equal(data.size,1);
  }
 }finally{globalThis.window=old.window;globalThis.fetch=old.fetch;globalThis.Worker=old.Worker;}
});


test('lost multipart registration receipt requires exact object UUID and independent verified identity, never a second registration',async()=>{
 const sha='a'.repeat(64),uuid='12345678-1234-1234-1234-123456789abc';
 const session={key:'uploads/'+uuid+'/'+uuid,uploadId:'fixture',file:{filename:'fixture.mp4',mime:'video/mp4',size:70000000,workspaceId:0}};
 const entry={id:99,file_hash:sha,name:session.file.filename,file_size:session.file.size,workspace_id:0,deleted_at:null,is_deleted:false};
 const model={...entry,file_name:uuid,mime:session.file.mime,public:false,hash:'fixture_hash'};
 const exercise=async({hit=entry,remoteModel=model,integrity={verified:true,serverHash:sha},known}={})=>{
  const requests=[];
  const transport=new DrimeTransport('fixture',async(url,init)=>{
   const path=new URL(url).pathname;requests.push(path);
   assert.ok(!path.endsWith('/s3/entries'));
   if(path.endsWith('/hash/check'))return Response.json({status:'success',exists:!!hit,entry:hit});
   if(path.endsWith('/model'))return Response.json({status:'success',fileEntry:remoteModel});
   if(path.endsWith('/verify-integrity'))return Response.json({status:'success',...integrity});
   assert.fail('unexpected provider operation');
  });
  return {result:await transport.findRegisteredMultipart(session,sha,known),requests};
 };
 const good=await exercise();
 assert.equal(good.result.remoteId,'99');assert.equal(good.result.privateEntry,true);assert.equal(good.requests.length,3);
 const known={remoteId:'99',remoteHash:'fixture_hash',size:session.file.size,name:session.file.filename,mimeType:session.file.mime};
 const pinned=await exercise({known,hit:{...entry,id:100}});
 assert.equal(pinned.result.remoteId,'99');assert.equal(pinned.requests.length,2);
 assert.ok(pinned.requests.every(p=>!p.endsWith('/hash/check')));
 const partial={...model,is_deleted:undefined};
 const fallback=await exercise({known,remoteModel:partial});
 assert.equal(fallback.result.remoteId,'99');assert.equal(fallback.requests.length,3);
 for(const variant of [{remoteModel:{...model,hash:'different'}},{remoteModel:{...model,file_name:'other'}},{remoteModel:{...model,public:true}},{remoteModel:{...model,is_deleted:true}},{remoteModel:{...model,file_hash:'b'.repeat(64)}},{remoteModel:partial,hit:{...entry,id:100}},{integrity:{verified:false,serverHash:sha}}]){
  assert.equal((await exercise({known,...variant})).result,null);
 }
 for(const variant of [{hit:null},{hit:{...entry,file_hash:'b'.repeat(64)}},{remoteModel:{...model,file_name:'other'}},{remoteModel:{...model,public:true}},{remoteModel:{...model,deleted_at:'deleted'}},{remoteModel:{...model,workspace_id:1}},{integrity:{verified:false,serverHash:sha}}]){
  assert.equal((await exercise(variant)).result,null);
 }
 const recovery=main.slice(main.indexOf('  private async recoverDrimeRegistration('),main.indexOf('  async beginDrimeUpload('));
 assert.match(recovery,/previous.stage==='registering'/);
 assert.match(recovery,/registrationRecovery\?\.attempts\?\?0\)<2/);
 assert.match(recovery,/Date.now\(\)-previous.updatedAt>=300000/);
 assert.match(recovery,/Date.now\(\)-\(previous.registrationRecovery\?\.lastAt\?\?0\)>=900000/);
 assert.match(recovery,/current.session\?\.key!==claimed.session\?\.key/);
 assert.match(recovery,/stage:'verified',remote:found/);
 assert.doesNotMatch(recovery,/\.registerMultipart\(|\.sendPart\(|\.abortMultipart\(/);
});


test('Drime read delivery preserves bounded provider errors without confusing app login or returning private headers',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const d=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/delivery.ts'),{mode:'strip'})).toString('base64'));
 const record={storageProvider:'drime',accountId:'drime:primary',key:'drime:fixture',remoteId:'9',remoteHash:'abc',size:82,mimeType:'image/jpeg',name:'fixture.jpg'};
 for(const status of [401,403,404,408,500,502,503,504]){
  const make=()=>new Response('private upstream body',{status,headers:{'location':'https://example.invalid/private','set-cookie':'secret'}});
  for(const response of [await d.deliverDrimeMedia({readMedia:async()=>make()},record,null,false),await d.deliverDrimeThumbnail({readThumbnail:async()=>make()},record)]){
   assert.equal(response.status,[401,403].includes(status)?502:status);
   assert.equal(response.headers.get('x-hn-drime-upstream-status'),String(status));
   assert.equal(response.headers.get('location'),null);assert.equal(response.headers.get('set-cookie'),null);
   assert.doesNotMatch(await response.text(),/private upstream body/);
  }
 }
 const edgeUrl='data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/edge-thumbnail.ts'),{mode:'transform'})).toString('base64');
 const admissionSource=read('integrations/drime/read-admission.ts').replace("from './edge-thumbnail'",'from '+JSON.stringify(edgeUrl));
 const {DrimeThumbnailMemory}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(admissionSource,{mode:'transform'})).toString('base64'));
 const memory=new DrimeThumbnailMemory();
 const verified={...record,drimeThumbnail:{remoteId:'10',remoteHash:'xyz',size:6,sha256:'a'.repeat(64)}};
 let calls=0;
 const load=async()=>{calls++;return new Response(null,{status:502,headers:{'x-hn-drime-upstream-status':'403'}});};
 const pair=await Promise.all([memory.read(verified,load),memory.read(verified,load)]);
 assert.equal(calls,1);for(const r of pair){assert.equal(r.status,502);assert.equal(r.headers.get('x-hn-drime-upstream-status'),'403');}
 assert.match(remote,/provider_http_\(401\|403\|404\|408\|500\|502\|503\|504\)/);
 const resume=main.slice(main.indexOf('async beginDrimeUpload('),main.indexOf('async inspectDrimeUploads('));
 assert.ok(resume.indexOf('return {selected:true,journal:publicDrimeJournal(resumed)}')<resume.indexOf('this.listStoredGoogleAccounts()'));
 assert.match(main,/const result=resumeOnly\?await store\.beginDrimeUpload\(spec,true,true\):preferDrime\?await store\.beginDrimeUpload\(spec,true\):await store\.beginDrimeUpload\(spec\)/);
 assert.ok(resume.indexOf("if(resumeOnly)return {selected:true,error:'legacy_session_missing'}")<resume.indexOf('service.getQuota()'));
});


test('Drime registration recovery is shared by explicit finish and resume, read-only remotely, with durable budget',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const begin=main.indexOf('  private async recoverDrimeRegistration('),end=main.indexOf('  async beginDrimeUpload(',begin);
 assert.ok(begin>=0&&end>begin);
 const method=main.slice(begin,end).replace('private async','async');
 const js=stripTypeScriptTypes('class Store {\n'+method+'\n}',{mode:'strip'});
 const Store=new Function('safeDrimeRemote','sameDrimeSpec',js+'\nreturn Store;')((j,r)=>r.size===j.spec.size&&r.name===j.spec.name,(a,b)=>JSON.stringify(a)===JSON.stringify(b));
 const now=Date.now(),key='upload:fixture',spec={id:'fixture',name:'photo.jpg',size:70000000,mime:'image/jpeg',sha256:'a'.repeat(64),folderKey:null,eventName:'Root'};
 let record={stage:'registering',spec,session:{key:'object'},updatedAt:now-3600000};
 const initial=record;
 let probes=0;let found=null;
 const store=new Store();
 store.env={DRIME_STORAGE:{findRegisteredMultipart:async(s,sha)=>{assert.equal(s.key,'object');assert.equal(sha,spec.sha256);probes++;return found;},registerMultipart:async()=>{throw Error('duplicate forbidden');}}};
 const tx={get:async k=>{assert.equal(k,key);return record;},put:async(k,v)=>{assert.equal(k,key);record=v;}};
 store.ctx={storage:{get:tx.get,transaction:async fn=>fn(tx)}};
 const first=await store.recoverDrimeRegistration(key,initial);
 assert.equal(first.stage,'registering');assert.equal(record.registrationRecovery.attempts,1);
 await store.recoverDrimeRegistration(key,record);assert.equal(probes,1);
 record={...record,registrationRecovery:{attempts:1,lastAt:now-901000}};
 found={remoteId:'9',remoteHash:'hash',name:spec.name,size:spec.size,privateEntry:true};
 const result=await store.recoverDrimeRegistration(key,record);
 assert.equal(result.stage,'verified');assert.equal(probes,2);assert.deepEqual(result.remote,found);
 await store.recoverDrimeRegistration(key,result);assert.equal(probes,2);
 record={...initial,registrationRecovery:{attempts:2,lastAt:now-901000}};
 await store.recoverDrimeRegistration(key,record);assert.equal(probes,2);
 assert.match(main,/if\(j.stage==='registering'\)j=await this.recoverDrimeRegistration\(key,j\)/);
 assert.match(main,/const resumed=await this.recoverDrimeRegistration\(key,previous\)/);
 const client=read('src/features/drime/upload.ts');
 assert.match(client,/\['parts','remote_saved','verified','bytes_complete','registering'\]/);
 assert.match(client,/throw pendingError\(error\)/);
});


test('direct Drime original delivery never needs SQL, uses provider metadata and preserves byte ranges',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {deliverDrimeDirectOriginal}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/delivery.ts'),{mode:'strip'})).toString('base64'));
 const params=new URLSearchParams('drimeId=9&drimeHash=abc&drimeSize=4');let resolved=0,reads=0;
 const service={resolveOriginal:async identity=>{resolved++;assert.deepEqual(identity,{remoteId:'9',remoteHash:'abc',size:4});return Response.json({name:'actual.jpg',mimeType:'image/jpeg'});},readMedia:async(hash,range)=>{reads++;assert.equal(hash,'abc');assert.equal(range,'bytes=1-3');return new Response('bcd',{status:206,headers:{'content-length':'3','content-range':'bytes 1-3/4'}});}};
 const reply=await deliverDrimeDirectOriginal(service,params,'bytes=-3',true);assert.equal(reply.status,206);assert.equal(await reply.text(),'bcd');assert.equal(reply.headers.get('content-type'),'image/jpeg');assert.match(reply.headers.get('content-disposition'),/actual.jpg/);
 assert.equal(resolved,1);assert.equal(reads,1);
 for(const invalid of ['drimeId=9&drimeHash=abc&drimeSize=0','drimeId=9&drimeId=10&drimeHash=abc&drimeSize=4','drimeId=9&drimeHash=bad%2Fhash&drimeSize=4'])assert.equal((await deliverDrimeDirectOriginal(service,new URLSearchParams(invalid),null,false)).status,400);
 assert.equal(resolved,1);assert.equal(reads,1);
 for(const status of [404,429,503]){const r=await deliverDrimeDirectOriginal({...service,resolveOriginal:async()=>new Response(null,{status,headers:{'retry-after':'12'}})},params,null,false);assert.equal(r.status,status);}
 assert.equal(reads,1);
 assert.equal((await deliverDrimeDirectOriginal({...service,resolveOriginal:async()=>Response.json({name:'HAVANA-DRIME-THUMB-9.jpg',mimeType:'image/jpeg'})},params,null,false)).status,404);assert.equal(reads,1);
});

test('explicit Drime Trash reads only current authenticated catalog records and blocks deletion intents',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const start=main.indexOf('  async getDrimeTrashReadableMedia('),end=main.indexOf('  async restoreDrimeMedia(',start);
 assert.ok(start>0&&end>start);
 const js=stripTypeScriptTypes('class Store {\n'+main.slice(start,end)+'\n}',{mode:'strip'});
 const Store=new Function('MEDIA_PREFIX','DRIME_DELETE_PREFIX','catalogDrimeIdentity',js+'\nreturn Store;')('media:','delete:',r=>r.storageProvider==='drime');
 const store=new Store(),item={key:'drime:a',storageProvider:'drime',trashedAt:'now'},rows=new Map([['media:drime:a',item]]);
 store.ctx={storage:{transaction:fn=>fn({get:async k=>rows.get(k),put:()=>{throw Error('read only')},delete:()=>{throw Error('read only')}})}};
 assert.equal(await store.getDrimeTrashReadableMedia('drime:a'),item);
 rows.set('delete:drime:a',{});assert.equal(await store.getDrimeTrashReadableMedia('drime:a'),null);
 rows.delete('delete:drime:a');rows.set('media:drime:a',{...item,trashedAt:null});assert.equal(await store.getDrimeTrashReadableMedia('drime:a'),null);
 rows.set('media:drime:a',{...item,driveTrashed:true});assert.equal(await store.getDrimeTrashReadableMedia('drime:a'),null);
 rows.set('media:drime:a',{...item,storageProvider:'google'});assert.equal(await store.getDrimeTrashReadableMedia('drime:a'),null);
 assert.equal(await store.getDrimeTrashReadableMedia('drime:missing'),null);
 assert.equal((main.match(/url\.searchParams\.get\('trash'\)==='1'/g)||[]).length,2);
 assert.match(read('src/features/gallery/GalleryThumbnail.tsx'),/thumbnail\?trash=1/);
 assert.match(read('src/features/trash/TrashViewer.tsx'),/\?trash=1/);
});

test('F4 legacy diagnostic explicitly separates global reservation from reviewed sessions',()=>{
 const ui=read('src/features/drime/DrimePendingDiagnostics.tsx');
 assert.match(ui,/sesiones legacy revisadas/);
 assert.match(ui,/revisión legacy completa/);
 assert.match(ui,/Reserva global \(incluye Direct V2\)/);
 assert.match(ui,/Direct V2 no está incluido en este listado/);
 assert.match(ui,/no demuestra espacio liberable/);
 assert.doesNotMatch(ui,/Cancelables con seguridad/);
});

test('F4 Direct V2 diagnostic is bounded, locally evidenced, non-mutating and scoped',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const load=async p=>import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read(p),{mode:'strip'})).toString('base64'));
 const {inspectDirectJournal,inspectDirectDiagnosticPage}=await load('integrations/drime/direct/diagnostics.ts');
 const {handleDrimeDiagnostics}=await load('integrations/drime/diagnostics.ts');
 const size=11,base={version:2,stage:'parts',spec:{size,mime:'video/mp4'},geometry:{size,partBytes:5,count:3},updatedAt:1,parts:{1:{phase:'confirmed',size:5,etag:'"private"'},2:{phase:'issued',size:5}}};
 assert.equal(inspectDirectJournal(base).confirmedBytes,5);
 assert.equal(inspectDirectJournal({...base,stage:'catalogued',item:{},directThumbnail:{stage:'creating',size:4096}}).thumbnailPendingBytes,4096);
 assert.equal(inspectDirectJournal({...base,directThumbnail:{stage:'verified',size:4096}}).thumbnailPendingBytes,0);
 assert.throws(()=>inspectDirectJournal({...base,directThumbnail:{stage:'saved',size:131073}}));
 assert.equal(inspectDirectJournal({...base,stage:'creating',geometry:undefined,parts:undefined}).confirmedBytes,0);
 assert.throws(()=>inspectDirectJournal({...base,parts:{1:{phase:'confirmed',size:6,etag:'"private"'}}}));
 const prefix='drime-direct-v2:',rows=new Map(Array.from({length:52},(_,i)=>[prefix+'11111111-1111-4111-8111-'+String(i).padStart(12,'0'),base]));
 rows.set([...rows.keys()][51],{...base,directThumbnail:{stage:'saved',size:4096}});
 const calls=[];const store={list:async opts=>{calls.push(opts);assert.equal(opts.prefix,prefix);assert.equal(opts.limit,51);return new Map([...rows].filter(([k])=>!opts.startAfter||k>opts.startAfter).slice(0,opts.limit));},get:async()=>572};
 const origin='https://example.invalid',request=new Request(origin+'/api/storage/drime/diagnostics?scope=direct',{method:'POST',headers:{origin}});
 const response=await handleDrimeDiagnostics(request,origin,cursor=>inspectDirectDiagnosticPage(store,cursor,'reserved',()=>{}));
 const summary=await response.json();assert.equal(response.status,200);assert.equal(summary.scope,'direct');assert.equal(summary.pageCount,52);assert.equal(summary.confirmedBytes,260);assert.equal(summary.pendingThumbnails,1);assert.equal(summary.pendingThumbnailBytes,4096);assert.equal(summary.cleanupEligible,0);assert.equal(summary.hasMore,false);assert.equal(calls.length,2);assert.doesNotMatch(JSON.stringify(summary),/private|11111111/);
 assert.match(read('src/features/drime/DrimePendingDiagnostics.tsx'),/diagnostic.scope!=='direct'&&!diagnostic.hasMore/);
});


test('F5 legacy begin preserves pinned sessions and rejects missing resume without touching quota or creating another session',async()=>{
 const c=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'})).toString('base64'));
 const {eligibleDriveUploadAccounts}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/upload-request-projections.ts'),{mode:'strip'})).toString('base64'));
 const start=main.indexOf('  async beginDrimeUpload('),end=main.indexOf('  /** Internal-only, bounded read-only diagnostic.',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes('class Store {\n'+main.slice(start,end)+'\n}',{mode:'strip'});
 const Store=new Function('validDrimeSpec','sameDrimeSpec','DRIME_UPLOAD_PREFIX','DRIME_DIRECT_V2_PREFIX','DRIME_RESERVATION_KEY','publicDrimeJournal','validQuota','chooseDrimeForUpload','newDrimeJournal','eligibleDriveUploadAccounts',js+';return Store;')(c.validDrimeSpec,c.sameDrimeSpec,c.DRIME_UPLOAD_PREFIX,'drime-direct-v2:',c.DRIME_RESERVATION_KEY,c.publicDrimeJournal,()=>true,c.chooseDrimeForUpload,c.newDrimeJournal,eligibleDriveUploadAccounts);
 const spec={id:'00000000-0000-4000-8000-000000000001',name:'fixture.jpg',size:1024,mime:'image/jpeg',sha256:'a'.repeat(64),folderKey:null,eventName:'Root'};
 const key=c.DRIME_UPLOAD_PREFIX+spec.id,directKey='drime-direct-v2:'+spec.id;
 const rows=new Map();
 const calls={quota:0,transaction:0,put:0,recovery:0,create:0};
 const storage={get:async k=>rows.get(k),put:async(k,v)=>{calls.put++;rows.set(k,v);},transaction:async fn=>{calls.transaction++;return fn(storage);}};
 const store=new Store();
 store.ctx={storage};
 store.env={DRIME_WRITE_ENABLED:'1',DRIME_STORAGE:{getQuota:async()=>{calls.quota++;return {availableBytes:100000};},startMultipart:async()=>{calls.create++;throw Error('unexpected remote create');}}};
 store.recoverDrimeRegistration=async(k,j)=>{assert.equal(k,key);calls.recovery++;return j;};
 store.listStoredGoogleAccounts=async()=>{throw Error('native resume must not inspect Google');};
 assert.deepEqual(await store.beginDrimeUpload(spec,true,true),{selected:true,error:'legacy_session_missing'});
 assert.deepEqual(calls,{quota:0,transaction:0,put:0,recovery:0,create:0});
 const journal=c.newDrimeJournal(spec,1);
 rows.set(key,journal);
 rows.set(c.DRIME_RESERVATION_KEY,spec.size);
 const resumed=await store.beginDrimeUpload(spec,true,true);
 assert.deepEqual(resumed,{selected:true,journal:c.publicDrimeJournal(journal)});
 assert.deepEqual(await store.beginDrimeUpload({...spec,sha256:'b'.repeat(64)},true,true),{selected:true,error:'drime_upload_identity_mismatch'});
 assert.deepEqual(calls,{quota:0,transaction:0,put:0,recovery:1,create:0});
 assert.deepEqual(rows.get(key),journal);
 assert.equal(rows.get(c.DRIME_RESERVATION_KEY),spec.size);
 rows.delete(key);
 const pinned={version:2,spec,stage:'creating'};
 rows.set(directKey,pinned);
 assert.deepEqual(await store.beginDrimeUpload(spec,true,true),{selected:true,error:'legacy_session_missing'});
 assert.deepEqual(await store.beginDrimeUpload(spec,true,false),{selected:true,error:'direct_v2_upload_exists'});
 assert.deepEqual(rows.get(directKey),pinned);
 assert.equal(rows.get(c.DRIME_RESERVATION_KEY),spec.size);
 assert.equal(calls.put,0);assert.equal(calls.create,0);
 // An older admitted client may still create a distinct small legacy journal.
 rows.delete(directKey);rows.set(c.DRIME_RESERVATION_KEY,0);
 const old=await store.beginDrimeUpload(spec,true,false);
 assert.equal(old.selected,true);assert.equal(old.journal.stage,'small');
 assert.equal(rows.get(c.DRIME_RESERVATION_KEY),spec.size);
 assert.equal(calls.create,0);
});
