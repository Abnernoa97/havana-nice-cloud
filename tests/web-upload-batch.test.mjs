import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  clampUploadChunkSize, nextUploadChunkSize, selectUploadConcurrency,
  calculateUploadNumbers, MIB, MIN_CHUNK, MAX_CHUNK, webGoogleChunkCeiling,
} from '../src/web-upload-math-test-build.mjs';
import { runWebUploadBatch } from '../src/web-upload-batch-test-build.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('chunk bounds, adaptation and concurrency preserve original exact values',()=>{
  assert.equal(MIB,1048576);assert.equal(MIN_CHUNK,MIB);assert.equal(MAX_CHUNK,8*MIB);
  for(const [suggested,wanted] of [[0,4*MIB],[1,MIB],[MIB, MIB],[5*MIB,5*MIB],[40*MIB,8*MIB],[-1,MIB]])
    assert.equal(clampUploadChunkSize(suggested),wanted);
  assert.equal(nextUploadChunkSize(4*MIB,1,1799),8*MIB);
  assert.equal(nextUploadChunkSize(4*MIB,1,1800),4*MIB);
  assert.equal(nextUploadChunkSize(4*MIB,1,7001),2*MIB);
  assert.equal(nextUploadChunkSize(4*MIB,2,20),2*MIB);
  assert.equal(nextUploadChunkSize(MIB,2,9999),MIB);
  assert.equal(nextUploadChunkSize(8*MIB,1,200),8*MIB);
  for(const [types,expected] of [[[],0],[['image/jpeg'],1],[['image/jpeg','image/png','image/heic'],3],[['image/jpeg','image/png','image/heic','image/webp'],3],[['image/jpeg','video/mp4','image/png'],2],[['video/mp4','video/mp4','video/mp4'],2]])
    assert.equal(selectUploadConcurrency(types.map(type=>({type}))),expected);
});

test('aggregate progress remains bytes-weighted and does not mutate request map',()=>{
  const files=[{size:10},{size:30}];const progress=new Map([[0,9],[1,15]]);
  assert.deepEqual(calculateUploadNumbers(files,progress,40),{sentBytes:24,totalPercent:60});
  assert.deepEqual([...progress],[[0,9],[1,15]]);
  assert.deepEqual(calculateUploadNumbers([{size:0}],new Map([[0,0]]),0),{sentBytes:0,totalPercent:0});
});

const respond=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const makeFile=(name,size,type='image/jpeg')=>({name,size,type,slice:(a,b)=>({start:a,end:b,name})});
const context=(entries)=>{
 let messages=[],uploading=[],records=[],accounts=[],catalogLoads=0;
 return {state:{get messages(){return messages;},get uploading(){return uploading;},get records(){return records;},get accounts(){return accounts;},get catalogLoads(){return catalogLoads;}},context:{
 currentFolderKey:'album',folderName:'Event',
 setUploading:v=>uploading.push(v),setUploadMessage:v=>messages.push(v),
 setMediaItems:fn=>{records=typeof fn==='function'?fn(records):fn;},
 setGoogleAccounts:fn=>{accounts=typeof fn==='function'?fn(accounts):fn;},
 hidePlusMenuWithoutNavigation:()=>entries.push({kind:'closePlus'}),
 loadPrivateData:async()=>{catalogLoads++;},
 }};
};
const withNetwork=async(handler,fn)=>{
 const originalFetch=globalThis.fetch,originalWindow=globalThis.window;
 globalThis.window={localStorage:{getItem:()=>null,setItem:()=>{}},setTimeout:(callback,delay)=>{
  if(delay===4000||delay===60000)return 1;return setTimeout(callback,0);
 },clearTimeout:()=>{}};
 globalThis.fetch=handler;
 try{return await fn();}finally{globalThis.fetch=originalFetch;globalThis.window=originalWindow;}
};

test('whole photo upload keeps session/chunk/remote record/quota/verified catalog order, no duplicate registration',async()=>{
 const calls=[];const {state,context:ctx}=context(calls);
 const item={key:'new-photo',remoteId:'google-id',name:'photo.jpg',folderKey:'album'};
 await withNetwork(async(url,options)=>{
  calls.push({url,options});
  if(url==='/api/google/upload/session')return respond({uploadKey:'only-key',chunkSize:1024,account:{id:'acct',email:'test@example.com',displayName:'Test'}});
  if(url==='/api/google/upload/chunk')return respond({complete:true,file:{id:'google-id'},item});
  if(url==='/api/google/accounts/refresh')return respond({accounts:[{id:'acct',email:'test@example.com'}]});
  throw Error('unexpected endpoint '+url);
 },async()=>{
  await runWebUploadBatch([makeFile('photo.jpg',150)],ctx);
  await Promise.resolve();
 });
 assert.deepEqual(calls.filter(x=>x.url).map(x=>x.url),['/api/google/upload/session','/api/google/upload/chunk','/api/google/accounts/refresh']);
 const post=calls.filter(x=>x.url);
 assert.equal(post[0].options.credentials,'same-origin');assert.equal(post[0].options.method,'POST');
 assert.deepEqual(JSON.parse(post[0].options.body),{name:'photo.jpg',size:150,type:'image/jpeg',folderKey:'album',eventName:'Event'});
 assert.equal(post[1].options.headers['x-upload-key'],'only-key');
 assert.equal(post[1].options.headers['x-upload-start'],'0');
 assert.equal(post[1].options.credentials,'same-origin');
 assert.deepEqual(state.uploading,[true,false]);
 assert.equal(state.records.length,1);assert.deepEqual(state.records[0],item);
 assert.equal(state.catalogLoads,1);
 assert.ok(state.messages.some(m=>m.includes('Subiendo 1 de 1')));
 assert.equal(state.messages.at(-1),'1 archivo subido a Google Drive.');
});

test('registration retries once, safely avoids double insertion and retains the original fallback',async()=>{
 const calls=[];let registers=0;const {state,context:ctx}=context(calls);
 await withNetwork(async(url,opts)=>{
  calls.push({url,opts});
  if(url==='/api/google/upload/session')return respond({uploadKey:'k',chunkSize:MIB,account:{id:'acct',email:'test@example.com'}});
  if(url==='/api/google/upload/chunk')return respond({complete:true,file:{id:'remote',size:'34'}});
  if(url==='/api/media/register')return ++registers===1?respond({error:'temporary'},503):respond({item:{key:'registered',name:'rec.jpg',folderKey:'album'}});
  if(url==='/api/google/accounts/refresh')return respond({accounts:[]});
  throw Error('unexpected '+url);
 },async()=>{await runWebUploadBatch([makeFile('rec.jpg',34)],ctx);await Promise.resolve();});
 assert.equal(registers,2);assert.equal(state.records.length,1);assert.equal(state.records[0].key,'registered');
 assert.equal(state.catalogLoads,1);assert.ok(state.messages.some(m=>m.startsWith('Reintentando ·')));
 assert.equal(state.messages.at(-1),'1 archivo subido a Google Drive.');
});

test('HTTP 413 prevents registration and catalog refresh and always releases uploading state',async()=>{
 const calls=[];const {state,context:ctx}=context(calls);
 await withNetwork(async(url)=>{calls.push(url);return respond({error:'quota'},413);},async()=>runWebUploadBatch([makeFile('too-big.mp4',64,'video/mp4')],ctx));
 assert.deepEqual(calls.filter(x=>typeof x==='string'),['/api/google/upload/session']);
 assert.deepEqual(state.uploading,[true,false]);
 assert.equal(state.records.length,0);assert.equal(state.catalogLoads,0);
 assert.equal(state.messages.at(-1),'No hay suficiente espacio libre en las cuentas conectadas.');
});

test('App keeps account/Offline/duplicate-click gates; upload lives in one feature and Android remains untouched',()=>{
 const app=readAppImplementation(),batch=read('src/features/media/runWebUploadBatch.ts'),math=read('src/features/media/upload-math.ts');
 assert.match(app,/async function uploadFiles\(files: File\[\]\)/);
 assert.match(app,/if \(!files\.length \|\| uploading\) return/);
 assert.match(app,/if \(!googleAccounts\.length\)/);
 assert.match(app,/if \(denyOfflineWrite\(\)\) return/);
 assert.match(app,/await runWebUploadBatch\(files, \{/);
 assert.doesNotMatch(app,/fetch\('\/api\/google\/upload\/(?:session|chunk)'/);
 assert.equal((batch.match(/fetch\('\/api\/google\/upload\/session'/g)||[]).length,1);
 assert.equal((batch.match(/fetch\('\/api\/google\/upload\/chunk'/g)||[]).length,1);
 assert.equal((batch.match(/fetch\('\/api\/media\/register'/g)||[]).length,1);
 assert.match(batch,/new AbortController\(\)/);
 assert.match(batch,/controller\.abort\(\), 60_000/);
 assert.equal((batch.match(/for \(let attempt = 0; attempt < 4; attempt \+= 1\)/g)||[]).length,2);
 assert.doesNotMatch(math,/\bfetch\(|\blocalStorage\b|\bindexedDB\b/);
 assert.doesNotMatch(batch,/\bindexedDB\b|\blocalStorage\b|\bcaches\./);
});


test('expired upload session HTTP 401 fails closed, without chunk, register or catalog write',async()=>{
 const calls=[];const {state,context:ctx}=context(calls);
 await withNetwork(async(url)=>{calls.push(url);return respond({error:'unauthorized'},401);},async()=>runWebUploadBatch([makeFile('private.jpg',300)],ctx));
 assert.deepEqual(calls.filter(x=>typeof x==='string'),['/api/google/upload/session']);
 assert.equal(state.catalogLoads,0);
 assert.equal(state.records.length,0);
 assert.deepEqual(state.uploading,[true,false]);
 assert.equal(state.messages.at(-1),'No se pudo preparar la subida.');
});

test('failed chunk retries the same offset, then resumes from confirmed nextOffset without duplicate registration',async()=>{
 const calls=[];let chunks=0;const {state,context:ctx}=context(calls);
 await withNetwork(async(url,opts)=>{
  calls.push({url,opts});
  if(url==='/api/google/upload/session')return respond({uploadKey:'multi',chunkSize:MIB,account:{id:'acct',email:'x'}});
  if(url==='/api/google/upload/chunk'){
   chunks++;
   if(chunks===1)return respond({error:'unavailable'},503);
   if(chunks===2)return respond({complete:false,nextOffset:MIB});
   return respond({complete:true,file:{id:'remote'},item:{key:'ok',name:'large.jpg',folderKey:'album'}});
  }
  if(url==='/api/google/accounts/refresh')return respond({accounts:[]});
  throw Error('unexpected endpoint '+url);
 },async()=>runWebUploadBatch([makeFile('large.jpg',MIB+4)],ctx));
 assert.equal(chunks,3);
 assert.deepEqual(calls.filter(x=>x.url==='/api/google/upload/chunk').map(x=>x.opts.headers['x-upload-start']),['0','0',String(MIB)]);
 assert.equal(calls.filter(x=>x.url==='/api/media/register').length,0);
 assert.equal(state.records.length,1);
 assert.equal(state.catalogLoads,1);
 assert.ok(state.messages.some(m=>m.startsWith('Reintentando ·')));
 assert.equal(state.messages.at(-1),'1 archivo subido a Google Drive.');
});

test('exhausted registration leaves remote file recoverable without claiming success',async()=>{
 const calls=[];let attempts=0;const {state,context:ctx}=context(calls);
 await withNetwork(async(url)=>{
  calls.push(url);
  if(url==='/api/google/upload/session')return respond({uploadKey:'k',chunkSize:MIB,account:{id:'acct',email:'x'}});
  if(url==='/api/google/upload/chunk')return respond({complete:true,file:{id:'remote'}});
  if(url==='/api/media/register'){attempts++;return respond({error:'temporarily unavailable'},503);}
  throw Error('unexpected '+url);
 },async()=>runWebUploadBatch([makeFile('unregistered.jpg',15)],ctx));
 assert.equal(attempts,4);
 assert.equal(state.records.length,0);
 assert.equal(state.catalogLoads,0);
 assert.deepEqual(state.uploading,[true,false]);
 assert.ok(state.messages.at(-1).includes('ya está guardado; HAVANA NICE CLOUD conservará la sesión'));
 assert.equal(calls.filter(x=>x==='/api/google/accounts/refresh').length,0);
});


test('selected or ambiguous alternative never calls Google upload endpoints',async()=>{
 const calls=[];const {state,context:ctx}=context(calls);
 const item={key:'drime:example',storageProvider:'drime'};
 ctx.tryAlternativeUpload=async()=>item;
 await withNetwork(async(url)=>{calls.push(url);throw Error('unexpected Google call');},async()=>runWebUploadBatch([makeFile('private.jpg',300)],ctx));
 assert.deepEqual(calls.filter(x=>typeof x==='string'),[]);
 assert.equal(state.records[0].key,item.key);
 assert.equal(state.messages.at(-1),'1 archivo subido a Drime Cloud.');
 const other=[];const second=context(other);
 second.context.tryAlternativeUpload=async()=>{throw Error('Drime: subida pendiente');};
 await withNetwork(async(url)=>{other.push(url);throw Error('unexpected Google call');},async()=>runWebUploadBatch([makeFile('private.jpg',300)],second.context));
 assert.deepEqual(other.filter(x=>typeof x==='string'),[]);
 assert.equal(second.state.records.length,0);
 assert.match(second.state.messages.at(-1),/subida pendiente/);
});


test('seven-file batch keeps lock until every worker settles and isolates a pending legacy Drime file',async()=>{
 const calls=[];const {state,context:ctx}=context(calls);let active=0,peak=0;const attempted=[];
 ctx.tryAlternativeUpload=async file=>{
  attempted.push(file.name);active++;peak=Math.max(peak,active);
  try{
   if(file.name==='old.mp4')throw Error('Drime: subida pendiente');
   await new Promise(resolve=>setTimeout(resolve,2));
   assert.equal(state.uploading.at(-1),true);
   return {key:'drime:'+file.name,storageProvider:'drime'};
  }finally{active--;}
 };
 const files=['old.mp4','one.mp4','two.mp4','three.mp4','four.mp4','five.mp4','six.mp4'].map(name=>makeFile(name,100,'video/mp4'));
 await withNetwork(async(url)=>{throw Error('unexpected Google call '+url);},async()=>runWebUploadBatch(files,ctx));
 assert.equal(attempted.length,7);assert.equal(peak,2);assert.equal(active,0);
 assert.equal(state.records.length,6);assert.deepEqual(state.uploading,[true,false]);assert.equal(state.catalogLoads,1);
 assert.match(state.messages.at(-1),/6 de 7 archivos subidos · 1 sin confirmar · Drime: 6 · Google Drive: 0/);
});


test('opt-in multiple confirmed Google files share one targeted quota refresh after the batch',async()=>{
 const calls=[];const {state,context:ctx}=context(calls);
 ctx.batchGoogleQuotaRefresh=true;
 let sequence=0,completed=0;
 await withNetwork(async(url,opts)=>{
   calls.push({url,opts});
   if(url==='/api/google/upload/session'){
     const n=++sequence;
     return respond({uploadKey:'k'+n,chunkSize:MIB,account:{id:n%2?'acct-a':'acct-b',email:'x'}});
   }
   if(url==='/api/google/upload/chunk'){
     const k=opts.headers['x-upload-key'];completed++;
     return respond({complete:true,file:{id:'remote-'+k},item:{key:k}});
   }
   if(url==='/api/google/accounts/refresh'){
     assert.equal(completed,6);
     assert.deepEqual(new Set(JSON.parse(opts.body).ids),new Set(['acct-a','acct-b']));
     return respond({accounts:[]});
   }
   throw Error('unexpected endpoint '+url);
 },async()=>runWebUploadBatch(Array.from({length:6},(_,i)=>makeFile(i+'.jpg',20)),ctx));
 assert.equal(calls.filter(x=>x.url==='/api/google/accounts/refresh').length,1);
 assert.equal(state.records.length,6);
 assert.equal(state.catalogLoads,1);
});

test('opt-in partial mixed-provider batch refreshes confirmed Google only, after all workers settle',async()=>{
 const calls=[];const {state,context:ctx}=context(calls);
 ctx.batchGoogleQuotaRefresh=true;
 let alternatives=0;
 ctx.tryAlternativeUpload=async file=>{
   alternatives++;
   if(file.name==='drime.jpg')return {key:'drime',storageProvider:'drime'};
   if(file.name==='failed.jpg')throw Error('not confirmed');
   return null;
 };
 await withNetwork(async(url,opts)=>{
   calls.push({url,opts});
   if(url==='/api/google/upload/session')return respond({uploadKey:'google',chunkSize:MIB,account:{id:'acct',email:'x'}});
   if(url==='/api/google/upload/chunk')return respond({complete:true,file:{id:'remote'},item:{key:'google'}});
   if(url==='/api/google/accounts/refresh'){
     assert.equal(alternatives,4);
     assert.deepEqual(JSON.parse(opts.body),{id:'acct'});
     return respond({accounts:[]});
   }
   throw Error('unexpected '+url);
 },async()=>runWebUploadBatch(['one.jpg','two.jpg','drime.jpg','failed.jpg'].map(n=>makeFile(n,20)),ctx));
 assert.equal(calls.filter(x=>x.url==='/api/google/accounts/refresh').length,1);
 assert.match(state.messages.at(-1),/3 de 4 archivos subidos/);
});


test('production default refreshes each confirmed Google file, excluding Drime and failures',async()=>{
 const calls=[];const {state,context:ctx}=context(calls);let sequence=0;
 ctx.tryAlternativeUpload=async file=>{
   if(file.name==='drime.jpg')return {key:'drime',storageProvider:'drime'};
   if(file.name==='failed.jpg')throw Error('not confirmed');
   return null;
 };
 await withNetwork(async(url,opts)=>{
   calls.push({url,opts});
   if(url==='/api/google/upload/session'){
     const n=++sequence;
     return respond({uploadKey:'k'+n,chunkSize:MIB,account:{id:'acct-'+n,email:'x'}});
   }
   if(url==='/api/google/upload/chunk'){
     const key=opts.headers['x-upload-key'];return respond({complete:true,file:{id:'remote-'+key},item:{key}});
   }
   if(url==='/api/google/accounts/refresh')return respond({accounts:[]});
   throw Error('unexpected '+url);
 },async()=>runWebUploadBatch(['one.jpg','two.jpg','drime.jpg','failed.jpg'].map(n=>makeFile(n,20)),ctx));
 assert.deepEqual(calls.filter(x=>x.url==='/api/google/accounts/refresh').map(x=>JSON.parse(x.opts.body).id).sort(),['acct-1','acct-2']);
 assert.equal(state.records.length,3);
 assert.equal(state.catalogLoads,1);
});


test('mixed albums of 1, 5 and 20 files use the Drime adapter, retain pending receipts and never duplicate confirmed entries',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const {createHash}=await import('node:crypto');
 const source=stripTypeScriptTypes(read('src/features/drime/upload.ts').replace("new URL('./sha256.worker.ts',import.meta.url)","new URL('file:///fixture/sha256.worker.ts')"),{mode:'strip'});
 const {createDrimeBatchUploader}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const digest=b=>createHash('sha256').update(Buffer.from(b)).digest('hex');
 const originalWorker=globalThis.Worker;
 try{
  globalThis.Worker=class{postMessage(file){queueMicrotask(()=>this.onmessage({data:{hash:digest(file.bytes)}}));}terminate(){}};
  for(const count of [1,5,20]){
   const data=new Map(),begins=[],calls=[],confirmed=new Map();
   let active=0,peak=0;
   const {state,context:ctx}=context(calls);
   const upload=createDrimeBatchUploader('album','Event');
   ctx.tryAlternativeUpload=async(file,progress)=>{
    active++;peak=Math.max(peak,active);
    try{return await upload(file,progress);}finally{active--;}
   };
   const make=(i,name)=>({name:name??(i%2?'photo-'+i+'.jpg':'video-'+i+'.mp4'),size:3,type:i%2?'image/jpeg':'video/mp4',bytes:[i,5,7]});
   const files=Array.from({length:count},(_,i)=>make(i));
   if(count===20){
    files[11]=make(11,'same.jpg');files[13]=make(13,'same.jpg');files[15]=files[11];
   }
   await withNetwork(async(url,opts)=>{
    if(url.endsWith('/capability'))return respond({enabled:true});
    assert.equal(url,'/api/drime/upload/begin');
    const spec=JSON.parse(opts.body);begins.push(spec);
    await new Promise(resolve=>setTimeout(resolve,2));
    assert.equal(state.uploading.at(-1),true);
    if(count===20&&spec.name==='video-6.mp4')throw Error('interrupted');
    const item={key:'drime:'+spec.id,storageProvider:'drime',sha256Checksum:spec.sha256,name:spec.name,size:spec.size,mimeType:spec.mime};
    confirmed.set(spec.id,item);
    return respond({selected:true,journal:{id:spec.id,stage:'catalogued',nextPart:2,chunkSize:5*MIB,item}});
   },async()=>{
    window.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
    await runWebUploadBatch(files,ctx);
   });
   const successes=count===20?18:count;
   assert.equal(peak,Math.min(count,2));assert.equal(active,0);
   assert.equal(state.records.length,successes);assert.equal(confirmed.size,successes);
   assert.equal(new Set(state.records.map(x=>x.key)).size,successes);
   assert.equal(begins.length,count===20?19:count);
   assert.equal(data.size,count===20?1:0);
   assert.equal(state.catalogLoads,1);
   assert.deepEqual(state.uploading,[true,false]);
   for(const record of state.records)assert.ok(files.some(file=>file.name===record.name&&file.size===record.size&&digest(file.bytes)===record.sha256Checksum));
   if(count===20){
    const same=state.records.filter(x=>x.name==='same.jpg');
    assert.equal(same.length,2);assert.notEqual(same[0].sha256Checksum,same[1].sha256Checksum);
    assert.match(state.messages.at(-1),/18 de 20 archivos subidos · 2 sin confirmar · Drime: 18 · Google Drive: 0/);
   }else assert.match(state.messages.at(-1),/subidos? a Drime Cloud/);
  }
 }finally{globalThis.Worker=originalWorker;}
});

test('Google large single-video fast path grows to 16 MiB only after quick acknowledgements',()=>{
 const video={type:'video/mp4',size:64*MIB};
 assert.equal(webGoogleChunkCeiling([video]),16*MIB);
 assert.equal(webGoogleChunkCeiling([{...video,size:64*MIB-1}]),8*MIB);
 assert.equal(webGoogleChunkCeiling([video,video]),8*MIB);
 assert.equal(webGoogleChunkCeiling([{type:'image/jpeg',size:64*MIB}]),8*MIB);
 assert.equal(nextUploadChunkSize(8*MIB,1,1799,16*MIB),16*MIB);
 assert.equal(nextUploadChunkSize(16*MIB,1,1799,16*MIB),16*MIB);
 assert.equal(nextUploadChunkSize(16*MIB,2,100,16*MIB),8*MIB);
 assert.equal(nextUploadChunkSize(16*MIB,1,7001,16*MIB),8*MIB);
 assert.equal(nextUploadChunkSize(8*MIB,1,1800,16*MIB),8*MIB);
});

test('Google no-progress or inconsistent acknowledgement stops without repeating chunks or claiming success',async()=>{
 for(const nextOffset of [undefined,0,-1,MIB+1,2*MIB,0.5]){
  const calls=[];const {state,context:ctx}=context(calls);
  await withNetwork(async(url,o)=>{
   calls.push({url,o});
   if(url.endsWith('/session'))return respond({uploadKey:'k',chunkSize:MIB,account:{id:'acct',email:'x'}});
   if(url.endsWith('/chunk'))return respond({complete:false,nextOffset});
   throw Error('unexpected '+url);
  },async()=>runWebUploadBatch([makeFile('stalled.mp4',2*MIB,'video/mp4')],ctx));
  assert.deepEqual(calls.filter(x=>x.url).map(x=>x.url),['/api/google/upload/session','/api/google/upload/chunk']);
  assert.equal(state.records.length,0);assert.equal(state.catalogLoads,0);
  assert.deepEqual(state.uploading,[true,false]);
  assert.match(state.messages.at(-1),/no confirmó el avance/);
 }
});

test('Google partial acknowledgement resumes exact confirmed offset and shrinks chunk',async()=>{
 const calls=[];const {state,context:ctx}=context(calls);
 const size=6*MIB;
 await withNetwork(async(url,o)=>{
  calls.push({url,o});
  if(url.endsWith('/session'))return respond({uploadKey:'k',chunkSize:4*MIB,account:{id:'acct',email:'x'}});
  if(url.endsWith('/chunk')){
   const start=Number(o.headers['x-upload-start']);
   if(start===0)return respond({complete:false,nextOffset:2*MIB});
   if(start===2*MIB){assert.equal(o.body.end-o.body.start,2*MIB);return respond({complete:false,nextOffset:4*MIB});}
   assert.equal(start,4*MIB);
   return respond({complete:true,file:{id:'remote'},item:{key:'ok'}});
  }
  if(url.endsWith('/refresh'))return respond({accounts:[]});
  throw Error('unexpected '+url);
 },async()=>runWebUploadBatch([makeFile('partial.mp4',size,'video/mp4')],ctx));
 assert.deepEqual(calls.filter(x=>x.url?.endsWith('/chunk')).map(x=>Number(x.o.headers['x-upload-start'])),[0,2*MIB,4*MIB]);
 assert.equal(state.records.length,1);
 assert.equal(state.catalogLoads,1);
});

test('browser upload code is deferred, but duplicate entry is reserved before the import',()=>{
 const app=readAppImplementation();
 const start=app.indexOf('async function uploadFiles(');
 const end=app.indexOf('const viewModeClass',start);
 const flow=app.slice(start,end);
 assert.match(flow,/if \(webUploadLoadingRef.current\) return/);
 assert.ok(flow.indexOf('webUploadLoadingRef.current=true')<flow.indexOf("await import('../features/media/runWebUploadBatch')"));
 assert.match(flow,/finally \{\s*webUploadLoadingRef.current=false;\s*setUploading\(false\)/);
});
