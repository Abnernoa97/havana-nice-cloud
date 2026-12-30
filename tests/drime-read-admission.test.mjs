import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const moduleUrl=source=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64');
const edgeUrl=moduleUrl(readFileSync('integrations/drime/edge-thumbnail.ts','utf8'));
const originalMediaUrl=moduleUrl(readFileSync('src/services/original-media-url.ts','utf8'));
const load=async p=>import(moduleUrl(readFileSync(p,'utf8').replace("from './edge-thumbnail'",'from '+JSON.stringify(edgeUrl)).replace("from './original-media-url'",'from '+JSON.stringify(originalMediaUrl))));
test('Drime admission imposes no artificial rate ceiling before actual provider 429',async()=>{
 const {DrimeReadAdmission}=await load('integrations/drime/read-admission.ts');const a=new DrimeReadAdmission();
 for(let i=0;i<100;i++){assert.equal(a.admit('thumbnail',1000),0);assert.equal(a.admit('media',1000),0);}
 a.cooldown(60,2000);
 assert.equal(a.admit('media',2001),60);assert.equal(a.admit('thumbnail',2001),60);
 assert.equal(a.admit('thumbnail',61999),1);assert.equal(a.admit('media',62000),0);
 for(let i=0;i<100;i++)assert.equal(a.admit('thumbnail',62000),0);
});
test('read delivery preserves provider rate-limit status and Retry-After',async()=>{
 const {deliverDrimeMedia,deliverDrimeThumbnail}=await load('integrations/drime/delivery.ts');
 const record={storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'hash',size:4,mimeType:'image/jpeg',name:'test.jpg'};
 const limited=()=>new Response(null,{status:429,headers:{'retry-after':'47'}});
 const service={readMedia:async()=>limited(),readThumbnail:async()=>limited()};
 for(const r of [await deliverDrimeMedia(service,record,null,false),await deliverDrimeThumbnail(service,record)]){assert.equal(r.status,429);assert.equal(r.headers.get('retry-after'),'47');assert.match(r.headers.get('cache-control'),/no-store/);}
});

test('actual provider cooldown survives concurrent success and shorter overlapping cooldown',async()=>{
 const {DrimeReadAdmission}=await load('integrations/drime/read-admission.ts');const a=new DrimeReadAdmission();
 a.cooldown(60,63000);a.success(63001);a.cooldown(1,64000);
 assert.equal(a.admit('thumbnail',64001),59);
 assert.equal(a.admit('media',122999),1);
 assert.equal(a.admit('thumbnail',123000),0);
 a.cooldown(10,123000);a.cooldown(30,124000);
 assert.equal(a.admit('media',133000),21);
 assert.equal(a.admit('thumbnail',154000),0);
});
test('verified thumbnail memory coalesces without age expiry and rejects changed identities',async()=>{
 const {DrimeThumbnailMemory}=await load('integrations/drime/read-admission.ts');const m=new DrimeThumbnailMemory(1024,4,1000);let calls=0;
 const record={key:'drime:1',accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'hash',size:123,mimeType:'image/jpeg',uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:'a'.repeat(64)}};
 const loadImage=async()=>{calls++;return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg','content-length':'4'}})};
 const rs=await Promise.all([m.read(record,loadImage,100),m.read(record,loadImage,100)]);assert.equal(calls,1);assert.deepEqual(rs.map(r=>r.headers.get('x-hn-drime-memory')),['MISS','COALESCED']);
 assert.equal((await m.read(record,loadImage,500)).headers.get('x-hn-drime-memory'),'HIT');assert.equal(calls,1);
 await m.read({...record,uploadedAt:'v2'},loadImage,500);assert.equal(calls,2);
 assert.equal((await m.read(record,loadImage,365*86400000)).headers.get('x-hn-drime-memory'),'HIT');assert.equal(calls,2);
 await m.read({...record,drimeThumbnail:undefined},loadImage,365*86400000+1);assert.equal(calls,3);
 const limited=await m.read({...record,key:'drime:3'},async()=>new Response(null,{status:429,headers:{'retry-after':'2','x-hn-drime-admission':'local'}}),1300);assert.equal(limited.status,429);assert.equal(limited.headers.get('x-hn-drime-admission'),'local');
});

test('device memory reuses exact live Drime derivative across gallery and viewer, not across revocation',async()=>{
 const {drimeThumbnailProof,DrimeSessionThumbnailMemory}=await load('src/services/drime-thumbnail-memory.ts');
 const item={key:'drime:1',accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'abc',size:100,mimeType:'image/jpeg',uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:'a'.repeat(64)}};
 const proof=drimeThumbnailProof(item,item,null);assert.ok(proof);
 for(const mode of ['offline','pending'])assert.equal(drimeThumbnailProof(item,item,mode),null);
 assert.equal(drimeThumbnailProof(item,undefined,null),null);
 assert.equal(drimeThumbnailProof(item,{...item,trashedAt:'today'},null),null);
 assert.equal(drimeThumbnailProof(item,{...item,drimeThumbnail:{...item.drimeThumbnail,sha256:'b'.repeat(64)}},null),null);
 const m=new DrimeSessionThumbnailMemory(8,2,1000);const blob=new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'});
 const gen=m.generation;m.put(proof,blob,gen,100);assert.equal(m.get(proof,500),blob);
 assert.equal(m.get(proof,365*86400000),blob,'unchanged thumbnail has no age limit');
 const hd={key:'display:'+proof.key,size:proof.size};m.put(hd,blob,gen,100);assert.equal(m.get(hd,1100),null,'HD policy unchanged');
 m.put(proof,blob,gen,1200);m.clear();m.put(proof,blob,gen,1300);assert.equal(m.get(proof,1301),null);
 m.put(proof,blob,m.generation,1400);assert.equal(m.get(proof,1500),blob);
});

test('Drime edge cache uses a separate immutable identity and never leaks cache-control to clients',async()=>{
 const {deliverDrimeEdgeThumbnail,seedDrimeEdgeThumbnail,DRIME_EDGE_PREFIX}=await load('integrations/drime/edge-thumbnail.ts');
 const data=new Uint8Array([255,216,255,217]);const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
 const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100,uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'b',size:4,sha256:sha}};
 const entries=new Map(),tasks=[];const cache={match:async k=>entries.get(k.url)?.clone(),put:async(k,v)=>{entries.set(k.url,v.clone());}};
 let calls=0;const provider=async()=>{calls++;return new Response(data,{headers:{'content-type':'image/jpeg','content-length':'4'}});};
 const read=(record=item)=>deliverDrimeEdgeThumbnail(cache,'https://example.test',record,provider,p=>tasks.push(p));
 const first=await read();await Promise.all(tasks);assert.equal(first.headers.get('x-hn-drime-edge'),'MISS');assert.equal(first.headers.get('cache-control'),'private, no-store');
 assert.equal((await read()).headers.get('x-hn-drime-edge'),'HIT');assert.equal(calls,1);assert.ok([...entries.keys()][0].includes(DRIME_EDGE_PREFIX));
 await read({...item,uploadedAt:'v2'});assert.equal(calls,2);await read({...item,trashedAt:'today'});assert.equal(calls,3);
 const other={...item,key:'drime:2'};await seedDrimeEdgeThumbnail(cache,'https://example.test',other,'bad');assert.equal(entries.size,2);
 await seedDrimeEdgeThumbnail(cache,'https://example.test',other,Buffer.from(data).toString('base64'));
 assert.equal((await read(other)).headers.get('x-hn-drime-edge'),'HIT');assert.equal(calls,3);
 const corrupt={...item,key:'drime:3'};const invalid=await deliverDrimeEdgeThumbnail(cache,'https://example.test',corrupt,async()=>new Response(new Uint8Array([255,216,1,217]),{headers:{'content-type':'image/jpeg','content-length':'4'}}),p=>tasks.push(p));assert.equal(invalid.status,502);
 const worker=readWorkerImplementation();assert.ok(worker.indexOf("if (!authenticated) {")<worker.indexOf('return await deliverDrimeEdgeThumbnail'));assert.match(worker,/url\.pathname\.startsWith\(DRIME_EDGE_PREFIX\)/);
});

test('HD edge delivery is distinct from gallery thumbnail, retains live proof and does not fall back to original',async()=>{
 const {deliverDrimeEdgeThumbnail}=await load('integrations/drime/edge-thumbnail.ts');
 const {DrimeSessionThumbnailMemory}=await load('src/services/drime-thumbnail-memory.ts');
 const {drimeDisplayProof}=await load('src/services/drime-display-proof.ts');
 const data=new Uint8Array([255,216,255,217]);const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
 const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'original',size:1000,mimeType:'image/jpeg',sha256Checksum:'a'.repeat(64),uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:sha},drimeDisplayPreview:{remoteId:'3',remoteHash:'display',size:4,sha256:sha,width:12,height:8}};
 const entries=new Map(),tasks=[];const cache={match:async k=>entries.get(k.url)?.clone(),put:async(k,v)=>entries.set(k.url,v.clone())};let calls=0;
 const provider=async()=>{calls++;return new Response(data,{headers:{'content-type':'image/jpeg','content-length':'4'}})};
 const read=(r,hd)=>deliverDrimeEdgeThumbnail(cache,'https://example.test',r,provider,p=>tasks.push(p),hd);
 await read(item,false);await read(item,true);await Promise.all(tasks);
 assert.equal(entries.size,2);assert.equal((await read(item,true)).headers.get('x-hn-drime-edge'),'HIT');assert.equal(calls,2);
 assert.equal((await read({...item,trashedAt:'now'},true)).status,404);assert.equal(calls,2);
 const proof=drimeDisplayProof(item,item,null);assert.ok(proof.key.startsWith('display:'));
 assert.equal(drimeDisplayProof(item,item,'pending'),null);assert.equal(drimeDisplayProof(item,item,'offline'),null);assert.equal(drimeDisplayProof(item,{...item,sha256Checksum:'b'.repeat(64)},null),null);
 const m=new DrimeSessionThumbnailMemory();const blob=new Blob([data],{type:'image/jpeg'});m.put(proof,blob,m.generation);assert.equal(m.get(proof),blob);m.clear();assert.equal(m.get(proof),null);
 const w=readWorkerImplementation();assert.ok(w.indexOf('if (!authenticated) {')<w.indexOf('const drimeDisplayMatch'));assert.match(w,/readDrimeDisplay\(media\),task=>ctx.waitUntil\(task\),true/);
});

test('server-owned Drime descriptor cache-first: zero SQL hits, expiry, generation and overwrite revocation',async()=>{
 const {DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100,mimeType:'image/jpeg',uploadedAt:'v1'};
 const mirror=new DrimeReadCatalogMemory(2,100000);let generation=1,stable=true,reads=0,mode='quota';
 const live=async()=>{reads++;if(mode==='quota')throw Error('quota');if(mode==='other')throw Error('other');if(mode==='trash')return {...item,trashedAt:'now'};return item;};
 const read=(key=item.key,now=1000)=>mirror.read(key,generation,()=>stable,live,e=>e.message==='quota',now);
 mirror.seed([item],generation,mirror.stamp,()=>stable,0);
 for(let i=0;i<100;i++)assert.deepEqual((await read(item.key,1000+i)).record,item);
 assert.equal(reads,0,'warm descriptors must never call SQL');
 assert.equal((await read('drime:unknown',2000)).unavailable,true);assert.equal(reads,1);
 assert.deepEqual((await read(item.key,2001)).record,item);assert.equal(reads,1);
 generation++;assert.equal((await read(item.key,2002)).unavailable,true);
 mirror.seed([item],generation,mirror.stamp,()=>stable,3000);
 const done=mirror.begin();assert.equal((await read(item.key,4000)).unavailable,true);done();
 assert.equal((await read(item.key,5000)).unavailable,true);
 mirror.seed([item],generation,mirror.stamp,()=>stable,6000);
 const staleStamp=mirror.stamp,overwrite=mirror.begin();overwrite();
 mode='trash';mirror.seed([item],generation,staleStamp,()=>stable,6500);
 assert.deepEqual(await read(item.key,7000),{record:null,unavailable:false});
 mirror.seed([item],generation,mirror.stamp,()=>stable,9000);
 mode='other';assert.deepEqual((await read(item.key,10000)).record,item);
 assert.equal((await read(item.key,109000)).unavailable,true,'hits never extend TTL');
 mode='quota';assert.equal((await read(item.key,110000)).unavailable,true);
 const fresh=new DrimeReadCatalogMemory();assert.equal((await fresh.read(item.key,generation,()=>true,live,()=>true,1000)).unavailable,true);
 // A read overlapping an overwrite cannot repopulate the previous record.
 const raced=new DrimeReadCatalogMemory();let finish;
 const pending=raced.read(item.key,1,()=>true,()=>new Promise(resolve=>{finish=resolve}),()=>false,1000);
 const invalidate=raced.begin();invalidate();finish(item);
 assert.equal((await pending).unavailable,true);
 assert.equal((await raced.read(item.key,1,()=>true,async()=>null,()=>false,2000)).record,null);
 const w=readWorkerImplementation();
 assert.ok(w.indexOf('if (!authenticated) {')<w.indexOf('getDrimeReadableMedia(mediaKey)'));
 assert.equal((w.match(/getDrimeReadableMedia\(mediaKey\)/g)||[]).length,4);
 assert.equal((w.match(/const endReadMutation=this.drimeReadCatalog.begin\((?:key|'drime:'\+id)\)/g)||[]).length,4);
 const reg=w.slice(w.indexOf('  async registerMedia(record:'),w.indexOf('  /** Internal maintenance RPC only.'));
 assert.match(reg,/record.key.startsWith\('drime:'\)\?this.drimeReadCatalog.begin\(record.key\):null/);
 assert.match(reg,/finally \{endDrimeOverwrite\?\.\(\);\}/);
 assert.doesNotMatch(w,/x-hn-drime-cache-identity/);
});

test('Plan 71 cache-first: verified session derivative precedes local lookup and remote queue; no R2 migration UI or binding',()=>{
 const g=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8'),v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 assert.match(g,/useDrimeSessionImage\(proof,isDrime && \(priority \|\| nearby \|\| ready\)\)/);
 assert.match(v,/useDrimeSessionImage\(verifiedDerivative,isDrime&&prepareLocal&&!offlineMode\)/);
 const hook=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 assert.match(hook,/const blob=memory.get\(\{key,size\}\)/);
 assert.match(hook,/return\(\)=>URL.revokeObjectURL\(url\)/);
 assert.match(g,/if \(!canReadLocal \|\| sessionCandidateUrl\) return/);
 assert.match(g,/sessionCandidateUrl \|\| \(!canReadLocal \? remoteSrc/);
 assert.match(g,/rootMargin:'500px'/);
 assert.match(v,/isDrime&&\(localMode==='online'\|\|canRecoverDirect\)&&!sessionUrl\?window.setTimeout/);
 assert.match(v,/cancelled \|\| previewExpired/);
 const row=readFileSync('src/features/drime/DrimeAccountRow.tsx','utf8'),w=readWorkerImplementation(),config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
 assert.doesNotMatch(row,/MIGRAR CATÁLOGO R2|PROBAR CATÁLOGO R2/);
 assert.doesNotMatch(w,/persistent-catalog|persistent-read-runtime|DRIME_READ_INDEX_MODE/);
 assert.ok(!(config.r2_buckets||[]).some(b=>b.binding==='DRIME_READ_INDEX'));
 assert.match(w,/service as DisplayMutationPort,DRIME_DISPLAY_PILOT/);
});

// A cold descriptor lookup is shared across concurrently opened derivatives.
test('Drime descriptor misses coalesce without sharing across mutation or generation',async()=>{
 const {DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100,mimeType:'image/jpeg',uploadedAt:'v1'};
 const mirror=new DrimeReadCatalogMemory();let reads=0,finish;
 const loadRow=()=>{reads++;return new Promise(resolve=>{finish=resolve;});};
 const read=(generation=1,loader=loadRow)=>mirror.read(item.key,generation,()=>true,loader,()=>false,1000);
 const a=read(),b=read(),c=read();assert.equal(reads,1);finish(item);
 const rows=await Promise.all([a,b,c]);assert.deepEqual(rows.map(r=>r.record),[item,item,item]);assert.notEqual(rows[0].record,rows[1].record);
 const raced=new DrimeReadCatalogMemory();let oldDone,newDone;
 const old=raced.read(item.key,1,()=>true,()=>new Promise(resolve=>{oldDone=resolve}),()=>false,1000);
 const end=raced.begin(item.key);end();
 const newer={...item,uploadedAt:'v2'};
 const fresh=raced.read(item.key,1,()=>true,()=>new Promise(resolve=>{newDone=resolve}),()=>false,1001);
 oldDone(item);assert.equal((await old).unavailable,true);
 newDone(newer);assert.deepEqual((await fresh).record,newer);
 let genDone;const oldGen=raced.read('drime:2',1,()=>true,()=>new Promise(resolve=>{genDone=resolve}),()=>false,1002);
 const next={...newer,key:'drime:2',remoteId:'2'};
 assert.deepEqual((await raced.read('drime:2',2,()=>true,async()=>next,()=>false,1003)).record,next);
 genDone({...item,key:'drime:2',remoteId:'2'});assert.equal((await oldGen).unavailable,true);
});


test('HD derivatives share the same bounded server admission cache without aliasing thumbnails',async()=>{
 const {DrimeThumbnailMemory}=await load('integrations/drime/read-admission.ts');
 const m=new DrimeThumbnailMemory(1024,4,1000);let calls=0;
 const record={key:'drime:1',accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'master',size:123,mimeType:'image/jpeg',uploadedAt:'v1',sha256Checksum:'c'.repeat(64),drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:'a'.repeat(64)},drimeDisplayPreview:{remoteId:'3',remoteHash:'hd',size:4,sha256:'b'.repeat(64),width:100,height:100}};
 const loader=async()=>{calls++;return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg','content-length':'4'}});};
 await m.read(record,loader,100);const both=await Promise.all([m.read(record,loader,101,true),m.read(record,loader,101,true)]);
 assert.equal(calls,2);assert.deepEqual(both.map(r=>r.headers.get('x-hn-drime-memory')),['MISS','COALESCED']);
 assert.equal((await m.read(record,loader,102,true)).headers.get('x-hn-drime-memory'),'HIT');
 assert.equal(calls,2);await m.read({...record,uploadedAt:'v2'},loader,103,true);assert.equal(calls,3);
});
test('a scoped Drime mutation identifies item-only unavailability',async()=>{
 const {DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const m=new DrimeReadCatalogMemory();const end=m.begin('drime:1');
 assert.deepEqual(await m.read('drime:1',1,()=>true,()=>{throw Error('unexpected read')},()=>false),{record:null,unavailable:true,scope:'item'});end();
 const global=m.begin();assert.deepEqual(await m.read('drime:1',1,()=>true,async()=>null,()=>false),{record:null,unavailable:true});global();
});


test('server edge and admission use one descriptor and one private reply policy',async()=>{
 const {drimeDerivativeDescriptor,drimeDerivativeReply}=await load('integrations/drime/edge-thumbnail.ts');
 const {DrimeThumbnailMemory}=await load('integrations/drime/read-admission.ts');
 const record={key:'drime:1',accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'master',size:123,mimeType:'image/jpeg',uploadedAt:'v1',sha256Checksum:'c'.repeat(64),drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:'a'.repeat(64)},drimeDisplayPreview:{remoteId:'3',remoteHash:'hd',size:4,sha256:'b'.repeat(64),width:100,height:100}};
 const data=new Uint8Array([255,216,255,217]);
 const thumb=drimeDerivativeDescriptor(record),hd=drimeDerivativeDescriptor(record,true);
 assert.notEqual(thumb.identity,hd.identity);assert.equal(thumb.identity,JSON.stringify(['drime:1','drime:primary','1','master',123,'v1','2','thumb',4,'a'.repeat(64)]));
 for(const invalid of [{...record,trashedAt:'now'},{...record,driveTrashed:true},{...record,accountId:'other'},{...record,drimeThumbnail:{...record.drimeThumbnail,remoteId:record.remoteId}}])assert.equal(drimeDerivativeDescriptor(invalid),null);
 assert.equal(drimeDerivativeDescriptor({...record,drimeDisplayPreview:{...record.drimeDisplayPreview,width:1.5}},true),null);
 const memory=new DrimeThumbnailMemory();let reads=0;const loadBytes=async()=>{reads++;return new Response(data,{headers:{'content-type':'image/jpeg','content-length':'4'}});};
 await memory.read(record,loadBytes,100);const warm=await memory.read(record,loadBytes,101);assert.equal(reads,1);
 const edge=drimeDerivativeReply(data.buffer,'HIT',true);
 for(const k of ['content-type','content-length','cache-control','content-security-policy','x-content-type-options','x-hn-drime-memory'])assert.equal(warm.headers.get(k),edge.headers.get(k));
 assert.equal(warm.headers.get('cache-control'),'private, no-store');assert.equal(warm.headers.get('x-hn-drime-edge'),null);
});


test('private HTTP derivative revalidation uses exact live identity, never provider or edge body on matching ETag',async()=>{
 const {deliverDrimeEdgeThumbnail}=await load('integrations/drime/edge-thumbnail.ts');
 const data=new Uint8Array([255,216,255,217]);const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
 const record={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'original',size:100,mimeType:'image/jpeg',uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:sha}};
 const entries=new Map(),tasks=[];let edgeReads=0,providerReads=0;
 const cache={match:async k=>{edgeReads++;return entries.get(k.url)?.clone();},put:async(k,v)=>{entries.set(k.url,v.clone());}};
 const provider=async()=>{providerReads++;return new Response(data,{headers:{'content-type':'image/jpeg','content-length':'4'}});};
 const read=(r,headers)=>deliverDrimeEdgeThumbnail(cache,'https://example.test',r,provider,p=>tasks.push(p),false,new Request('https://example.test/api/media/drime%3A1/thumbnail',{headers}));
 const first=await read(record,{'x-hn-drime-revalidate':'1'});await Promise.all(tasks);
 const tag=first.headers.get('etag');assert.ok(tag);assert.match(first.headers.get('cache-control'),/^private, no-cache, max-age=0, must-revalidate$/);assert.match(first.headers.get('vary'),/Cookie/);
 const matching=await read(record,{'x-hn-drime-revalidate':'1','if-none-match':tag});assert.equal(matching.status,304);assert.equal(await matching.text(),'');assert.equal(edgeReads,1);assert.equal(providerReads,1);
 const newer=await read({...record,uploadedAt:'v2'},{'x-hn-drime-revalidate':'1','if-none-match':tag});assert.equal(newer.status,200);assert.notEqual(newer.headers.get('etag'),tag);
 for(const headers of [{'if-none-match':tag},{'x-hn-drime-revalidate':'1','x-hn-offline-sync':'1','if-none-match':tag}]){const r=await read(record,headers);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');}
 const denied=await deliverDrimeEdgeThumbnail(cache,'https://example.test',{...record,trashedAt:'now'},async()=>new Response(null,{status:404}),()=>{},false,new Request('https://example.test',{headers:{'x-hn-drime-revalidate':'1','if-none-match':tag}}));assert.equal(denied.status,404);
});

test('definitive missing descriptor coalesces for five seconds and invalidates on mutation',async()=>{
 const {DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const m=new DrimeReadCatalogMemory();let calls=0;const key='drime:missing';const read=now=>m.read(key,1,()=>true,async()=>{calls++;return null;},()=>false,now);
 assert.deepEqual(await read(1000),{record:null,unavailable:false,missing:true});assert.deepEqual(await read(1001),{record:null,unavailable:false,missing:true});assert.equal(calls,1);
 await read(6000);assert.equal(calls,2);m.begin(key)();await read(6001);assert.equal(calls,3);
});


test('quota snapshot fallback retrieves exact existing immutable thumbnail, never provider, original or foreign key',async()=>{
 const {drimeCachedSnapshotHint,readDrimeCachedSnapshot,seedDrimeEdgeThumbnail}=await load('integrations/drime/edge-thumbnail.ts');
 const bytes=new Uint8Array([255,216,255,217]);const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 const record={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100,uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'b',size:4,sha256:sha}};
 const entries=new Map();let reads=0,writes=0;const cache={match:async k=>{reads++;return entries.get(k.url)?.clone();},put:async(k,v)=>{writes++;entries.set(k.url,v.clone());}};
 await seedDrimeEdgeThumbnail(cache,'https://example.test',record,Buffer.from(bytes).toString('base64'));assert.equal(writes,1);
 const req=(item=record,offline=true)=>new Request('https://example.test/api/media/drime%3A1/thumbnail',{headers:{'x-hn-offline-sync':offline?'1':'0','x-hn-drime-snapshot':drimeCachedSnapshotHint(item)}});
 assert.equal(await readDrimeCachedSnapshot(cache,'https://example.test',record.key,req(record,false)),null);assert.equal(reads,0);
 assert.equal(await readDrimeCachedSnapshot(cache,'https://example.test','drime:other',req()),null);assert.equal(reads,0);
 const hit=await readDrimeCachedSnapshot(cache,'https://example.test',record.key,req());assert.equal(hit.headers.get('x-hn-drime-edge'),'SNAPSHOT');assert.equal(hit.headers.get('cache-control'),'private, no-store');assert.deepEqual(new Uint8Array(await hit.arrayBuffer()),bytes);
 assert.equal(await readDrimeCachedSnapshot(cache,'https://example.test',record.key,req({...record,uploadedAt:'v2'})),null);assert.equal(writes,1);
 const [k]=entries.keys();entries.set(k,new Response(new Uint8Array([255,216,1,217]),{headers:{'content-type':'image/jpeg','content-length':'4','x-hn-sidecar-sha256':sha}}));
 assert.equal(await readDrimeCachedSnapshot(cache,'https://example.test',record.key,req()),null);
});


test('original Drime range delivery reuses authorized catalog memory and never accepts historical cache hints',()=>{
 const w=readWorkerImplementation();const start=w.indexOf('const mediaContentMatch'),end=w.indexOf('const accessToken = await refreshGoogleAccessToken',start);const route=w.slice(start,end);
 assert.ok(start>w.indexOf('if (!authenticated) {'));
 assert.match(route,/if\(mediaKey.startsWith\('drime:'\)\)\{/);
 assert.match(route,/const resolved=await store.getDrimeReadableMedia\(mediaKey\)/);
 assert.match(route,/if\(resolved.unavailable\)return drimeCatalogUnavailableResponse\(resolved\)/);
 assert.match(route,/media=resolved.record\?\?await store.getMedia\(mediaKey,'content'\)/);
 assert.match(route,/else media = await store.getMedia\(mediaKey,'content'\)/);
 assert.doesNotMatch(route,/readDrimeCachedSnapshot|x-hn-drime-snapshot/);
 assert.match(route,/request.headers.get\('range'\)/);
});


test('direct source route is after session authentication and before the catalog lookup; Google remains unchanged',()=>{
 const w=readWorkerImplementation();const start=w.indexOf('const mediaContentMatch'),end=w.indexOf('const store = googleStore(env);',start);const route=w.slice(start,end);
 assert.ok(start>w.indexOf('if (!authenticated) {'));
 assert.match(route,/mediaKey.startsWith\('drime:'\)/);
 assert.match(route,/deliverDrimeDirectOriginal\(env.DRIME_STORAGE,url.searchParams,request.headers.get\('range'\)/);
 assert.doesNotMatch(route,/getMedia\(|getDrimeReadableMedia|ctx.storage/);
});


test('direct derivative uses existing immutable edge identity and provider fallback without catalog lookup',async()=>{
 const {drimeSnapshotRecord,drimeCachedSnapshotHint}=await load('integrations/drime/edge-thumbnail.ts');
 const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100,uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'b',size:4,sha256:'a'.repeat(64)}};
 const hint=drimeCachedSnapshotHint(item);assert.deepEqual(drimeSnapshotRecord(item.key,hint).drimeThumbnail,item.drimeThumbnail);assert.equal(drimeSnapshotRecord('drime:other',hint),null);assert.equal(drimeSnapshotRecord(item.key,'invalid'),null);
 const {deliverDrimeDirectThumbnail}=await load('integrations/drime/delivery.ts');let reads=0;const service={resolveOriginal:async()=>Response.json({name:'photo.jpg',mimeType:'image/jpeg'}),readThumbnail:async identity=>{reads++;assert.deepEqual(identity,{remoteId:'1',remoteHash:'a',size:100});return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg','content-length':'4'}});}};
 assert.equal((await deliverDrimeDirectThumbnail(service,new URLSearchParams('drimeId=1&drimeHash=a&drimeSize=100'))).status,200);assert.equal(reads,1);
 const w=readWorkerImplementation();const helper=w.slice(w.indexOf('async function directDrimeDerivative'),w.indexOf('function googleStore(env: Env)'));assert.doesNotMatch(helper,/getMedia\(|getDrimeReadableMedia|ctx.storage/);assert.match(helper,/deliverDrimeEdgeThumbnail/);
 assert.equal((w.match(/const direct=await directDrimeDerivative\(request,url,mediaKey,env,ctx\)/g)||[]).length,2);
});


test('HD and video posters reuse the exact authenticated derivative identity without SQL or original download',async()=>{
 const {drimeSnapshotRecord,drimeCachedSnapshotHint,drimeDerivativeDescriptor,deliverDrimeEdgeThumbnail}=await load('integrations/drime/edge-thumbnail.ts');
 const jpeg=new Uint8Array([255,216,255,217]);
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',jpeg)),x=>x.toString(16).padStart(2,'0')).join('');
 const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'source',size:1000,name:'photo.jpg',mimeType:'image/jpeg',sha256Checksum:'a'.repeat(64),uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:sha},drimeDisplayPreview:{remoteId:'3',remoteHash:'hd',size:4,sha256:sha,width:120,height:80}};
 const hint=drimeCachedSnapshotHint(item,true),thumb=drimeCachedSnapshotHint(item);
 const parsed=drimeSnapshotRecord(item.key,hint,true);
 assert.deepEqual(parsed.drimeDisplayPreview,item.drimeDisplayPreview);
 assert.equal(drimeDerivativeDescriptor(parsed,true).identity,drimeDerivativeDescriptor(item,true).identity);
 assert.equal(drimeSnapshotRecord(item.key,thumb,true),null);
 assert.equal(drimeSnapshotRecord(item.key,hint),null);
 assert.equal(drimeSnapshotRecord('drime:other',hint,true),null);
 for(const [i,val] of [[10,'thumb'],[11,'bad'],[12,1601],[13,0],[6,'1'],[7,'source']]){
   const d=JSON.parse(decodeURIComponent(hint));d[i]=val;
   assert.equal(drimeSnapshotRecord(item.key,encodeURIComponent(JSON.stringify(d)),true),null);
 }
 const cached=new Map(),waits=[];
 const cache={match:async r=>cached.get(r.url)?.clone(),put:async(r,v)=>cached.set(r.url,v.clone())};
 let reads=0;
 const loader=async()=>{reads++;return new Response(jpeg,{headers:{'content-type':'image/jpeg','content-length':'4'}});};
 const first=await deliverDrimeEdgeThumbnail(cache,'https://example.test',parsed,loader,p=>waits.push(p),true);
 assert.equal(first.status,200);await first.arrayBuffer();await Promise.all(waits);
 const second=await deliverDrimeEdgeThumbnail(cache,'https://example.test',item,loader,p=>waits.push(p),true);
 assert.equal(second.headers.get('x-hn-drime-edge'),'HIT');assert.equal(reads,1);
 const originalUrl=moduleUrl(readFileSync('src/services/original-media-url.ts','utf8'));
 const posterSource=readFileSync('src/services/mediaPosterUrl.ts','utf8').replace("from './original-media-url'",'from '+JSON.stringify(originalUrl)).replace("from '../../integrations/drime/edge-thumbnail'",'from '+JSON.stringify(edgeUrl));
 const {mediaPosterUrl}=await import(moduleUrl(posterSource));
 const video={...item,mimeType:'video/mp4',name:'video.mp4'};
 const poster=mediaPosterUrl(video,true);
 const p=new URL(poster,'https://example.test');
 assert.equal(p.pathname,'/api/media/drime%3A1/thumbnail');
 assert.equal(p.searchParams.get('drimePoster'),drimeCachedSnapshotHint(video));
 assert.deepEqual(drimeSnapshotRecord(video.key,p.searchParams.get('drimePoster')).drimeThumbnail,video.drimeThumbnail);
 assert.equal(mediaPosterUrl(video,false),p.pathname);
 assert.equal(mediaPosterUrl({...video,storageProvider:'google-drive'},true),p.pathname);
 assert.equal(mediaPosterUrl({...video,trashedAt:'now'},true),p.pathname);
 assert.equal(new URL(mediaPosterUrl({...video,drimeThumbnail:undefined},true),'https://example.test').searchParams.has('drimePoster'),false);
 const w=readWorkerImplementation();
 const helper=w.slice(w.indexOf('async function directDrimeDerivative'),w.indexOf('function googleStore(env: Env)'));
 assert.match(helper,/directDrimeDerivativeReceipt\(request,url,mediaKey,identity,display\)/);
 const receiptSource=readFileSync('integrations/drime/edge-thumbnail.ts','utf8');
 assert.match(receiptSource,/drimeSnapshotRecord\(mediaKey,hint,display\)/);
 assert.match(helper,/const admission=env.GOOGLE_ACCOUNTS.getByName\('drime-read-admission'\);\s*if\(display\)return admission.readDrimeDisplay\(media\);/);
 assert.match(receiptSource,/url.searchParams.getAll\('drimePoster'\).length!==1/);
 assert.match(receiptSource,/headerHint&&headerHint!==posterHint/);
 assert.doesNotMatch(helper,/getMedia\(|getDrimeReadableMedia|ctx.storage/);
 assert.match(w,/const direct=await directDrimeDerivative\(request,url,mediaKey,env,ctx,true\)/);
 const v=readFileSync('src/features/viewer/ViewerMediaCarousel.tsx','utf8');
 assert.match(v,/const poster=mediaPosterUrl\(item,navigator.onLine!==false\)/);
 assert.match(v,/poster=\{poster\}/);assert.match(v,/src=\{poster\}/);
});


test('direct original accepts known raster MIME aliases after provider verification, rejects active content',async()=>{
 const {deliverDrimeDirectOriginal,deliverDrimeDirectThumbnail}=await load('integrations/drime/delivery.ts');
 const params=new URLSearchParams('drimeId=9&drimeHash=abc&drimeSize=4');
 for(const mime of ['image/jpg','image/pjpeg','image/x-jpeg','image/jfif','IMAGE/JPEG; charset=binary','image/jpeg']){
  let reads=0;
  const service={resolveOriginal:async()=>Response.json({name:'historical.jpg',mimeType:mime}),readMedia:async()=>{reads++;return new Response('abcd',{headers:{'content-length':'4'}});},readThumbnail:async()=>new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg','content-length':'4'}})};
  const original=await deliverDrimeDirectOriginal(service,params,null,false);
  assert.equal(original.status,200);assert.equal(original.headers.get('content-type'),'image/jpeg');assert.equal(await original.text(),'abcd');assert.equal(reads,1);
  assert.equal((await deliverDrimeDirectThumbnail(service,params)).status,200);
 }
 for(const mimeType of ['image/svg+xml','text/html','image/unknown','constructor']){
  const service={resolveOriginal:async()=>Response.json({name:'historical.jpg',mimeType}),readMedia:async()=>{throw Error('must not fetch');},readThumbnail:async()=>{throw Error('must not fetch');}};
  assert.equal((await deliverDrimeDirectOriginal(service,params,null,false)).status,415);
  assert.equal((await deliverDrimeDirectThumbnail(service,params)).status,415);
 }
});

test('online SQL recovery permits Drime thumbnail decode retry without HD sidecar',()=>{
 const g=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 assert.match(g,/const canRecoverDirect=isDrime&&localMode==='offline'&&navigator.onLine!==false/);
 assert.match(g,/if\(\(localMode==='pending'&&!canReadDirect\)\|\|\(localMode==='offline'&&!canRecoverDirect\)\|\|navigator.onLine===false\)return;/);
});
test('direct original streams audio and video byte ranges without a catalog port',async()=>{
 const {deliverDrimeDirectOriginal}=await load('integrations/drime/delivery.ts');
 const params=new URLSearchParams('drimeId=9&drimeHash=abc&drimeSize=8');
 for(const [name,mimeType] of [['track.mp3','audio/mpeg'],['track.m4a','audio/mp4'],['clip.mp4','video/mp4']]){
  const service={resolveOriginal:async identity=>{assert.deepEqual(identity,{remoteId:'9',remoteHash:'abc',size:8});return Response.json({name,mimeType});},readMedia:async(hash,range)=>{assert.equal(hash,'abc');assert.equal(range,'bytes=2-5');return new Response('abcd',{status:206,headers:{'content-length':'4','content-range':'bytes 2-5/8'}});}};
  const response=await deliverDrimeDirectOriginal(service,params,'bytes=2-5',false);
  assert.equal(response.status,206);assert.equal(response.headers.get('content-type'),mimeType);assert.equal(response.headers.get('content-range'),'bytes 2-5/8');assert.equal(await response.text(),'abcd');
 }
});

test('connected Drime image URLs bypass the JavaScript request queue and keep the exact descriptor',()=>{
 const h=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const start=h.indexOf('  const direct=!!src&&navigator.onLine!==false');
 const end=h.indexOf('  // The existing native image loader',start);
 const identityStart=h.indexOf('  const identity=enabled&&src&&!direct?',end);
 const identityEnd=h.indexOf('\n',identityStart);
 assert.ok(start>=0&&end>start&&identityStart>end&&identityEnd>identityStart);
 // Execute the actual pure URL expressions separately from the React
 // subscription. Keep the same direct-lane identity assertion.
 const project=new Function('src','enabled','navigator','snapshotHint','proof','memoryKey','networkOnly','isDirectSource','retainItem','memoryProof',h.slice(start,end)+h.slice(identityStart,identityEnd)+';return {direct,directUrl,identity,canRetainDirect};');
 const base='/api/media/drime%3A1/thumbnail?drimeId=1&drimeHash=abc&drimeSize=4';
 const photo={mimeType:'image/jpeg',drimeThumbnail:{size:4,sha256:'a'.repeat(64)}};
 const call=(src,enabled=true,online=true,hint='receipt',recovery=false,retainItem=undefined,memoryProof=undefined)=>project(src,enabled,{onLine:online},hint,'p','m',recovery,s=>s.includes('?drimeId='),retainItem,memoryProof);
 const direct=call(base);
 assert.equal(direct.identity,'');assert.equal(direct.direct,true);
 assert.equal(new URL(direct.directUrl,'https://example.test').searchParams.get('drimeImage'),'receipt');
 assert.equal(call(base,true,true,'').directUrl,base);
 assert.equal(call(base,false).directUrl,null);
 assert.equal(call(base,true,false).direct,false);
 for(const kind of ['thumbnail','preview','display']){
  const legacy='/api/media/legacy/'+kind+'?v=1';
  assert.equal(call(legacy).direct,true);
  assert.equal(call(legacy).directUrl,legacy);
  assert.equal(call(legacy).identity,'');
  assert.equal(call(legacy,false).directUrl,null);
  assert.equal(call(legacy,true,false).direct,false);
  assert.equal(call(legacy,true,true,'receipt',true).direct,false);
 }
 assert.equal(call('/api/media/legacy/content').direct,false);
 assert.equal(call('/api/auth/status').direct,false);
 assert.equal(call(base,true,true,'receipt',true).direct,true);
 const retained=call(base,true,true,'receipt',false,photo,{key:'m',size:4});
 assert.equal(retained.direct,true);assert.equal(retained.identity,'');
 assert.equal(new URL(retained.directUrl,'https://example.test').searchParams.get('hnRetain'),'1');
 for(const x of [call(base,true,true,'receipt',true,photo,{key:'m',size:4}),call(base,true,true,'receipt',false,photo),call(base,true,true,'receipt',false,{...photo,mimeType:'application/pdf'},{key:'m',size:4}),call(base.replace('/thumbnail','/display'),true,true,'receipt',false,photo,{key:'m',size:4})]){
  assert.equal(x.canRetainDirect,false);assert.equal(new URL(x.directUrl,'https://example.test').searchParams.has('hnRetain'),false);
 }
 const poster=call(base,true,true,'receipt',false,{...photo,mimeType:'video/mp4'},{key:'m',size:4});
 assert.equal(poster.canRetainDirect,true);assert.equal(new URL(poster.directUrl,'https://example.test').searchParams.get('hnRetain'),'1');
 const subscription=h.slice(end,identityStart);
 assert.match(subscription,/subscribeThumbnailRetention\(directUrl,retainItem,memory/);
 const engine=readFileSync('src/features/offline/engine.ts','utf8');
 const owner=engine.slice(engine.indexOf('export function subscribeThumbnailRetention('));
 assert.match(owner,/subscribeRetentionHandoff\(src,item,memory,proof,\(\)=>copyEpoch,offerVerifiedGoogleThumbnail,offerVerifiedDrimeThumbnail,verifyPhotoSource\)/);
 const handoff=readFileSync('src/features/offline/thumbnail-retention-handoff.ts','utf8');
 assert.match(handoff,/navigator\.serviceWorker\.addEventListener\('message',receive\)/);
 assert.match(handoff,/verify\(blob,expected\)/);
 assert.match(handoff,/offerDrime\(item,blob,current\)/);
 assert.doesNotMatch(subscription+handoff,/\bfetch\(/);
 assert.match(h,/if\(!identity\|\|!src\)return;/);
 assert.match(h,/if\(direct\)return \{url:directUrl,status:directUrl\?'ready':'idle'\};/);
 const w=readWorkerImplementation();
 const route=w.slice(w.indexOf('async function directDrimeDerivative'),w.indexOf('function googleStore(env: Env)'));
 const receiptSource=readFileSync('integrations/drime/edge-thumbnail.ts','utf8');
 assert.match(route,/directDrimeDerivativeReceipt\(request,url,mediaKey,identity,display\)/);
 assert.match(receiptSource,/url.searchParams.getAll\('drimeImage'\).length!==1/);
 assert.match(receiptSource,/headerHint&&headerHint!==imageHint/);
 assert.match(receiptSource,/const hint=headerHint\|\|posterHint\|\|imageHint/);
 assert.match(receiptSource,/media.remoteId!==identity.remoteId\|\|media.remoteHash!==identity.remoteHash\|\|media.size!==identity.size/);
 assert.doesNotMatch(route,/getMedia\(|getDrimeReadableMedia|ctx.storage/);
});

test('direct viewer originals use native image source and native load readiness, retaining legacy and Google decode behavior',()=>{
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const expression=v.match(/const queueOriginal = (.*);/)[1];
 const queue=new Function('isDrime','originalUrl','item','fileSessionConfirmed','recoveringCatalog','return '+expression);
 assert.equal(queue(true,'/api/media/drime%3A1/content?drimeId=1',{size:1024}),false);
 assert.equal(queue(true,'/api/media/legacy/content',{size:1024},true,false),false);
 assert.equal(queue(true,'/api/media/legacy/content',{size:1024},true,true),true);
 assert.equal(queue(true,'/api/media/legacy/content',{size:1024},false,false),true);
 assert.equal(queue(false,'/api/media/google/content',{size:1024}),false);
 assert.match(v,/const originalSrc = queueOriginal \? drimeOriginal.url \|\| undefined : originalUrl/);
 assert.equal((v.match(/\(!isDrime \|\| source.startsWith\('blob:'\)\) && node.decode/g)||[]).length,1);
 const hd=readFileSync('src/features/viewer/DrimeDisplayLayer.tsx','utf8');
 assert.match(hd,/if\(source.startsWith\('blob:'\)\)await node.decode\(\)/);
});

test('opening an active Drime photo requires its direct locator and session, not SQL catalog readiness',()=>{
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const expression=v.match(/const canOpenDirect=(.*);/)[1];
 const open=new Function('isDrime','isActive','navigator','previewBase','localMode','fileSessionConfirmed','return '+expression);
 const url='/api/media/drime%3A1/preview?drimeId=1&drimeHash=abc&drimeSize=4';
 const check=(drime=true,active=true,online=true,source=url,mode='pending',session=true)=>open(drime,active,{onLine:online},source,mode,session);
 assert.equal(check(),true);
 assert.equal(check(true,true,true,url,'pending',false),false);
 assert.equal(check(true,true,true,url,'offline',true),true);
 assert.equal(check(true,true,true,url,null,true),true);
 assert.equal(check(false),false);
 assert.equal(check(true,false),false);
 assert.equal(check(true,true,false),false);
 assert.equal(check(true,true,true,'/api/media/legacy/preview'),true);
 assert.equal(check(true,true,true,'/api/media/legacy/preview','pending',false),false);
 assert.equal(check(true,true,true,'/api/media/legacy/preview','online',false),false);
 const candidate=v.slice(v.indexOf('  const candidatePreviewSrc ='),v.indexOf('  // Only an immediate Drime neighbor'));
 const choose=new Function('canOpenDirect','canPrepareDrime','localMode','sessionUrl','localUrl','drimeLocalThumb','remotePreview','canReadLocal',candidate+';return candidatePreviewSrc;');
 assert.equal(choose(true,false,'pending',undefined,undefined,undefined,url,false),url);
 assert.equal(choose(true,false,'offline',undefined,undefined,undefined,url,true),url);
 assert.equal(choose(false,false,'pending',undefined,undefined,undefined,url,false),undefined);
 assert.equal(choose(false,false,'online',undefined,undefined,undefined,url,true),undefined);
 const app=readAppImplementation();
 assert.match(app,/if \(status.authenticated\) \{\s*await restoreOnlineStartupIndex\(\);\s*setOfflineMode\(!navigator.onLine\);\s*setFileSessionConfirmed\(true\);\s*setAuth\(status\);\s*try \{ await loadPrivateData\(\);/);
 assert.match(app,/fileSessionConfirmed=\{auth.authenticated && fileSessionConfirmed\}/);
 assert.match(v,/const canRequestOriginal=canOpenDirect\|\|/);
});

test('startup online index remains independent of offline opt-in, SQL and authorization; signed proof is continuity only',async()=>{
 const app=readAppImplementation();
 const engine=readFileSync('src/features/offline/engine.ts','utf8');
 const storage=engine.slice(engine.indexOf('const ONLINE_STARTUP_CATALOG_KEY'),engine.indexOf('/** Last genuinely verified device inventory'));
 assert.match(storage,/ONLINE_STARTUP_CATALOG_KEY = 'online-startup-catalog-v1'/);
 assert.doesNotMatch(storage,/offlineSettings\(|serializeOfflineWrite\(|fetch\(|saveOfflineCatalog\(/);
 assert.match(storage,/setRecord\('meta', \{ id: ONLINE_STARTUP_CATALOG_KEY, data: snapshot, etag, snapshotProof:startupCatalogProof\(proof,etag\) \}/);
 assert.match(storage,/removeRecord\('meta', ONLINE_STARTUP_CATALOG_KEY\)/);
 const start=app.indexOf('      const restoreOnlineStartupIndex=async()=>{');
 const end=app.indexOf('      try {\n        const sessionCheck',start);
 assert.ok(start>=0&&end>start);
 const body=app.slice(start,end);
 const execute=new Function('onlineIndexRead','previous','hasVerifiedBootstrapCatalog','navigator','liveCatalogRef','onlineStartupIndexRef','onlineStartupSavedEtagRef','catalogProofRef','setAwaitingOnlineSession','setCatalogRecovery','setOfflineMode','setGoogleStatus','setGoogleAccounts','setFolders','setMediaItems',body+';return restoreOnlineStartupIndex();');
 const index={etag:'"hn-catalog-test"',data:{google:{configured:true},accounts:[{id:'a'}],folders:[{key:'f'}],items:[{key:'m'}]}};
 const simulate=async(saved,previous,online)=>{
  const changes=[],live={current:null},startup={current:false},etag={current:null},proof={current:null};
  await execute(Promise.resolve(saved),previous,(data,tag)=>data===index.data&&tag===index.etag,{onLine:online},live,startup,etag,proof,...Array.from({length:7},(_,i)=>x=>changes.push([i,x])));
  return {changes,live,startup,etag,proof};
 };
 const ready=await simulate(index,null,true);
 assert.equal(ready.live.current,index);
 assert.equal(ready.startup.current,true);
 assert.equal(ready.proof.current,null);
 const signed={...index,snapshotProof:'c1.'+'a'.repeat(64)};
 const restored=await simulate(signed,null,true);
 assert.equal(restored.proof.current.data,signed.data);
 assert.equal(restored.proof.current.etag,signed.etag);
 assert.equal(restored.proof.current.proof,signed.snapshotProof);
 assert.equal((await simulate(null,signed,true)).proof.current,null);
 assert.equal((await simulate(signed,null,false)).proof.current,null);
 assert.deepEqual(ready.changes.at(-1),[6,index.data.items]);
 assert.equal((await simulate(null,index,true)).live.current,index);
 assert.equal((await simulate(index,null,false)).live.current,null);
 assert.equal((await simulate({data:{},etag:'bad'},null,true)).live.current,null);
 assert.doesNotMatch(body,/loadPrivateData\(|setOnlineCatalogVerified\(|confirmedOnlineCatalogRef.current=true/);
 assert.match(app,/setCatalogRecovery\(true\);\s*if\(!navigator.onLine\)setOfflineMode\(true\);[\s\S]*?if\(navigator.onLine && onlineStartupIndexRef.current\)return;/);
 assert.match(app,/if \(status.authenticated\) \{\s*await restoreOnlineStartupIndex\(\);/);
 assert.match(app,/then\(clearOnlineStartupCatalog\)/);
});

test('catalog failure cannot declare network offline; auth recovery runs independently of SQL quota',async()=>{
 const app=readAppImplementation();
 const start=app.indexOf('    const restoreOfflineView = async'),end=app.indexOf('    // Pause expensive reads',start);
 const body=app.slice(start,end);
 assert.match(body,/if\(!navigator.onLine\)setOfflineMode\(true\)/);
 assert.equal((body.match(/if\(!navigator.onLine\)setOfflineMode\(true\)/g)||[]).length,2);
 assert.doesNotMatch(body.replaceAll('if(!navigator.onLine)setOfflineMode(true)',''),/setOfflineMode\(true\)/);
 const prefix=body.slice(body.indexOf('      if (!isLatestRead())'),body.indexOf('      const cached = await'));
 const run=new Function('isLatestRead','setCatalogRecovery','navigator','setOfflineMode','confirmedOnlineCatalogRef','onlineStartupIndexRef',prefix);
 for(const online of [true,false]){
  const changes=[];
  run(()=>true,v=>changes.push(['catalog',v]),{onLine:online},v=>changes.push(['network',v]),{current:true},{current:true});
  assert.deepEqual(changes,online?[['catalog',true]]:[['catalog',true],['network',true]]);
 }
 assert.match(app,/const catalogReadOnly=offlineMode\|\|catalogRecovery/);
 assert.match(app,/if \(!catalogReadOnly\) return false;/);
 const probe=app.slice(app.indexOf('    const reconnect = () => {'),app.indexOf('    // Resume and connectivity events'));
 assert.ok(probe.indexOf("fetch('/api/auth/status'")>0);
 assert.ok(probe.indexOf('cloudQuotaUntilRef.current')>probe.indexOf("fetch('/api/auth/status'"));
 assert.match(probe,/setFileSessionConfirmed\(true\);\s*setOfflineMode\(false\);[\s\S]*?if\(Date.now\(\)<cloudQuotaUntilRef.current\)/);
 assert.match(probe,/if\(!authReachable\)\{setOfflineMode\(true\);setFileSessionConfirmed\(false\);\}/);
 assert.match(app,/addEventListener\('offline',disconnected\)/);
 const banner=readFileSync('src/features/offline/OfflineConnectionBanner.tsx','utf8');
 assert.match(banner,/if \(!offlineMode && catalogRecovery\).*Conexión disponible/);
});

test('catalog pending blocks local receipts but not a confirmed direct Drime thumbnail',()=>{
 const g=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 const start=g.indexOf('  const canReadDirect = isDrime');
 const end=g.indexOf('  const recoveringCatalog =',start);
 assert.ok(start>=0&&end>start);
 const choose=new Function('isDrime','fileSessionConfirmed','navigator','thumbnailBase','localMode','remoteSrc','sessionCandidateUrl','canReadLocal','localUrl',g.slice(start,end)+';return normalCandidateSrc;');
 const direct='/api/media/drime%3A1/thumbnail?drimeId=1&drimeHash=abc&drimeSize=4';
 const select=(drime=true,session=true,online=true,url=direct,mode='pending',local=undefined)=>choose(drime,session,{onLine:online},url,mode,url,undefined,true,local);
 assert.equal(select(),direct);
 assert.equal(select(true,false),undefined);
 assert.equal(select(true,true,false),undefined);
 assert.equal(select(true,true,true,'/api/media/legacy/thumbnail'),undefined);
 assert.equal(select(false),undefined);
 assert.equal(select(true,true,true,direct,'offline','blob:verified'), 'blob:verified');
 assert.equal(select(true,true,true,direct,'offline',null),direct);
 assert.match(g,/\(localMode !== 'pending' \|\| canReadDirect\)/);
 assert.match(g,/useLocalPhotoReadAccess\(\{\s*item, localMode, authenticatedItem, identity, rejectVideo: false/);
 const app=readAppImplementation();
 assert.match(app,/<GalleryFileSession.Provider value=\{fileSessionConfirmed\}>/);
 assert.ok(app.indexOf('if (!auth || !auth.configured || !auth.authenticated)')<app.indexOf('<GalleryFileSession.Provider'));
});

 test('immediate Drime neighbors use confirmed online session rather than catalog proof; no distant prefetch',()=>{
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const expression=v.match(/const canPrepareDrime=(.*);/)[1];
 const decide=new Function('isDrime','prepareLocal','navigator','item','fileSessionConfirmed','localMode','previewBase','verifiedDerivative','offlineMode','return '+expression);
 const url='/api/media/drime%3A1/preview?drimeId=1&drimeHash=abc&drimeSize=4';
 const check=(near=true,online=true,session=true,mode='pending',source=url,item={},proof=false,offline=false,drime=true)=>decide(drime,near,{onLine:online},item,session,mode,source,proof,offline);
 assert.equal(check(),true);assert.equal(check(false),false);assert.equal(check(true,false),false);assert.equal(check(true,true,false),false);
 assert.equal(check(true,true,true,'offline'),true);assert.equal(check(true,true,true,'offline','/api/media/legacy/preview'),false);
 assert.equal(check(true,true,true,'pending','/api/media/legacy/preview'),true);
 assert.equal(check(true,true,true,'pending',url,{trashedAt:'now'}),false);
 assert.equal(check(true,true,true,'pending',url,{driveTrashed:true}),false);
 assert.equal(check(true,true,true,'pending',url,{},false,false,false),false);
 assert.match(v,/fetchPriority=\{isActive \? 'high' : 'low'\}/);
 const carousel=readFileSync('src/features/viewer/ViewerMediaCarousel.tsx','utf8');
 assert.match(carousel,/prepareLocal=\{Math.abs\(slideIndex - index\) <= 1\}/);
 });

test('native authenticated immutable derivative revalidates without a catalog or provider call on verified edge hit',async()=>{
 const {deliverDrimeEdgeThumbnail,drimeCachedSnapshotHint}=await load('integrations/drime/edge-thumbnail.ts');
 const data=new Uint8Array([255,216,255,217]);const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
 const record={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'original',size:100,mimeType:'image/jpeg',uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:sha}};
 const entries=new Map(),tasks=[];let calls=0,denied=false;
 const cache={match:async k=>entries.get(k.url)?.clone(),put:async(k,v)=>entries.set(k.url,v.clone())};
 const provider=async()=>{calls++;return denied?new Response(null,{status:403}):new Response(data,{headers:{'content-type':'image/jpeg','content-length':'4'}});};
 const url=new URL('https://example.test/api/media/drime%3A1/thumbnail');
 for(const [k,v] of Object.entries({drimeImage:drimeCachedSnapshotHint(record),drimeId:record.remoteId,drimeHash:record.remoteHash,drimeSize:String(record.size)}))url.searchParams.set(k,v);
 const read=(headers={},source=url)=>deliverDrimeEdgeThumbnail(cache,url.origin,record,provider,p=>tasks.push(p),false,new Request(source,{headers}));
 const first=await read();await Promise.all(tasks);
 const tag=first.headers.get('etag');assert.ok(tag);assert.match(first.headers.get('cache-control'),/^private, no-cache/);assert.match(first.headers.get('vary'),/Cookie/);
 const warm=await read({'if-none-match':tag});assert.equal(warm.status,304);assert.equal(await warm.text(),'');assert.equal(calls,1);
 const sync=await read({'if-none-match':tag,'x-hn-offline-sync':'1'});assert.equal(sync.status,200);assert.equal(sync.headers.get('cache-control'),'private, no-store');
 const wrong=new URL(url);wrong.searchParams.set('drimeHash','different');const legacy=await read({'if-none-match':tag},wrong);assert.equal(legacy.status,200);assert.equal(legacy.headers.get('cache-control'),'private, no-store');
 entries.clear();denied=true;const miss=await read({'if-none-match':tag});assert.equal(miss.status,403);assert.equal(calls,2);
});

test('decoded gallery pixels survive catalog recovery transition with unchanged source',()=>{
 const g=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 const reset=g.slice(g.indexOf('    setAttempt(0);'),g.indexOf('  }, [identity]);'));
 assert.doesNotMatch(reset,/setDecodedSrc\(|setReady\(/);
 const condition=g.match(/\$\{(displayedSrc && decodedSrc===displayedSrc) \? 'is-ready' : 'is-pending'\}/)[1];
 const visible=new Function('displayedSrc','decodedSrc','return Boolean('+condition+')');
 const url='/api/media/drime%3A1/thumbnail?v=1';
 assert.equal(visible(url,url),true);
 assert.equal(visible(undefined,url),false);
 assert.equal(visible('/api/media/drime%3A1/thumbnail?v=2',url),false);
 assert.equal(visible('/api/media/drime%3A2/thumbnail?v=1',url),false);
 assert.equal(visible(url,null),false);
 assert.match(g,/if\(node.complete&&node.naturalWidth>0\)\{\s*const decoded=node.getAttribute\('src'\);\s*setDecodedSrc\(decoded\);/);
 assert.match(g,/setDecodedSrc\(null\);/);
});

 test('locator audit counts loaded visible Drime records with the exact production URL predicate',async()=>{
 const source=moduleUrl(readFileSync('src/services/original-media-url.ts','utf8'));
 const audit=readFileSync('src/features/profile/drime-read-locator-audit.ts','utf8').replace("'../../services/original-media-url'",JSON.stringify(source));
 const {countDrimeReadLocators}=await import(moduleUrl(audit));
 const base={key:'drime:one',name:'a.jpg',accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'hash',size:10,mimeType:'image/jpeg'};
 const records=[base,{...base,key:'drime:two',drimeThumbnail:{}},{...base,key:'drime:three',remoteHash:undefined},{...base,key:'drime:four',size:0,mimeType:'video/mp4'},{...base,key:'drime:five',storageProvider:undefined,mimeType:'audio/mpeg'},{...base,trashedAt:'now'},{...base,driveTrashed:true},{...base,key:'google:one',storageProvider:'google-drive',accountId:'google'}];
 const before=JSON.stringify(records);
 assert.deepEqual(countDrimeReadLocators(records),{total:5,direct:2,missing:3,directWithoutThumbnail:1,images:1,videos:1,other:1,identityFields:1,remoteIds:0,hashes:1,sizes:1});
 assert.equal(JSON.stringify(records),before);
 assert.doesNotMatch(audit,/fetch\(|localStorage|indexedDB/);
 });

test('base viewer image paints on native load for both providers without waiting for another decode',()=>{
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const begin=v.indexOf('// Both providers paint the complete base image');
 const end=v.indexOf('onError=',begin);
 assert.ok(begin>=0&&end>begin);
 const handler=v.slice(begin,end);
 assert.doesNotMatch(handler,/await|node\.decode\(/);
 assert.match(handler,/node\.currentSrc===node\.src/);
 assert.match(handler,/setDecodedPreview\(node\.getAttribute\('src'\)\)/);
 assert.match(v,/const visibleDisplay=!!previewSrc&&decodedPreview===previewSrc/);
 assert.match(v,/useLayoutEffect\(\(\)=>\{\s*const node=displayRef.current/);
 const reset=v.slice(v.indexOf('// A catalog version'),v.indexOf('  // Leaving the small preload window'));
 assert.doesNotMatch(reset,/setDecodedPreview\(/);
});

test('SQL audit separates scopes and records only anonymous bounded counts',async()=>{
 const {SqlAudit,auditRoute,storageAuditScope,mediaScanComposition}=await load('worker/sql-audit.ts');
 assert.equal(storageAuditScope('opfs-video-secondary','drive'),'opfs');
 assert.equal(storageAuditScope('primary','drime'),'drime');
 assert.equal(storageAuditScope(undefined,'drive'),'unknown');
 assert.deepEqual(auditRoute('/api/media/drime%3Asecret/preview','GET'),{scope:'drime',operation:'media-preview'});
 assert.deepEqual(auditRoute('/api/media/duplicates','POST'),{scope:'shared',operation:'duplicates-upload'});
 assert.deepEqual(auditRoute('/api/opfs/video/private/content','GET'),{scope:'opfs',operation:'opfs-content'});
 assert.equal(auditRoute('/api/auth/login','POST'),null);
 const events=[],audit=new SqlAudit((label,value)=>events.push({label,value}));
 const data=new Map([['secret-key',{key:'drime:private',accountId:'drime:primary',name:'private.jpg'}],['other',{accountId:'google-account'}]]);
 assert.deepEqual(mediaScanComposition(data.values()),{driveRecords:1,drimeRecords:1,unknownRecords:0});
 audit.scan('shared','catalog-media-list',data,false,true);
 const u=new URL('https://private.example/api/media/drime%3Asecret/preview?token=SECRET');
 audit.request(u,'GET',false,1000);audit.request(u,'GET',false,2000);audit.request(u,'GET',true,3000);
 audit.point('opfs','video-by-source','readKeys');audit.flush();
 const http=events.find(e=>e.value.operation==='media-preview').value;
 assert.equal(http.requests,3);assert.equal(http.repeatedGet,1);
 assert.equal(events.find(e=>e.value.operation==='video-by-source').value.readKeys,1);
 assert.equal(events[0].value.records,2);
 assert.doesNotMatch(JSON.stringify(events),/secret|private|SECRET|token|google-account/i);
 assert.doesNotMatch(readFileSync('worker/sql-audit.ts','utf8'),/\.storage\.|\bfetch\(|setInterval\(|setTimeout\(/);
});

 test('new directly addressable photos have a first-render original and visible grid fallback without a derivative',()=>{
  const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
  const direct=new Function('isDrime','isActive','canRequestOriginal','originalUrl','item','return '+v.match(/const directPrimary=(.*);/)[1]);
  const url='/api/media/drime%3A1/content?drimeId=1';
  assert.equal(direct(true,true,true,url,{}),true);
  for(const [a,b,c,d,e] of [[false,true,true,url,{}],[true,false,true,url,{}],[true,true,false,url,{}],[true,true,true,'/content',{}],[true,true,true,url,{drimeThumbnail:{}}],[true,true,true,url,{drimeDisplayPreview:{}}]])assert.equal(direct(a,b,c,d,e),false);
  assert.match(v,/isActive && requestOriginalNow && canRequestOriginal/);
  assert.match(v,/const requestOriginalNow=loadOriginal\|\|directPrimary/);
  assert.match(v,/\}, \[originalIdentity\]\);/);
  const g=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
  const expr=g.match(/const repairKey=([\s\S]*?);/)[1];
  const choose=new Function('canReadDirect','normalCandidateSrc','remoteSrc','nearby','priority','ready','failedPreview','identity','item','unavailableHd','fallbackKey','continuityKey','recoveredRoute','return '+expr);
  const run=({auth=true,src='/thumb',near=true,failed='',item={},live='live',unavailable='',recovered=false}={})=>choose(auth,src,'/thumb',near,false,false,failed,'id',item,unavailable,'hd',live,recovered);
  assert.equal(run(),'','ordinary vendor thumbnail must render first');
  assert.equal(run({item:{mimeType:'video/mp4'}}),'');
  for(const args of [{auth:false},{near:false},{live:''},{src:'blob:session'},{src:'blob:device'},{src:null},{item:{drimeThumbnail:{}}},{item:{drimeDisplayPreview:{}}},{item:{drimeThumbnail:{}},failed:'old'}])assert.equal(run(args),'');
  assert.equal(run({item:{drimeThumbnail:{}},failed:'id'}),'live');
  assert.equal(run({item:{drimeThumbnail:{}},recovered:true}),'live');
  for(const args of [{auth:false},{near:false},{live:''},{src:'blob:session'},{src:'blob:device'}])assert.equal(run({...args,recovered:true}),'');
  assert.equal(run({item:{drimeDisplayPreview:{}},unavailable:'hd'}),'');
  assert.equal(run({item:{mimeType:'video/mp4'},failed:'id'}),'live');
  assert.doesNotMatch(g,/setDirectFallbackIdentity|setVendorFallbackIdentity|mediaSourceUrl\(item,'content'/);
  assert.match(g,/const candidateSrc=repairKey\?undefined:normalCandidateSrc/);
  assert.match(g,/const src=useGoogleThumbnailRetention\(item,authenticatedItem,srcBase,localMode==='online'&&fileSessionConfirmed&&!useOriginal&&srcBase===remoteSrc\)/);
  assert.match(readFileSync('src/features/offline/engine.ts','utf8'),/item\.storageProvider!=='google-drive'/);
  assert.match(readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8'),/url=proof&&src\?src\+'&hnRetain=1':src/);
 });

test('Drime grid retries a stored derivative separately, samples only on missing vendor images and never on denials or throttling',async()=>{
 const recovery=readFileSync('src/services/drime-grid-recovery.ts','utf8');
 const sampleUrl=moduleUrl(readFileSync('src/services/drime-grid-media.ts','utf8'));
 const {recover}=await import(moduleUrl("import {GridRateLimit,readGridBytes} from '"+sampleUrl+"';import {mediaSourceUrl} from '"+originalMediaUrl+"';import {drimeCachedSnapshotHint} from '"+edgeUrl+"';\n"+
   'const decode=async()=>new Blob([new Uint8Array([255,216,255,217])],{type:"image/jpeg"});const readGridSample=()=>{throw Error("sample")};\n'+recovery.slice(recovery.indexOf('type Outcome'),recovery.indexOf('/** Each tile'))+'\nexport {recover};'));
 const item={key:'drime:qa',accountId:'drime:primary',storageProvider:'drime',remoteId:'123',remoteHash:'hash',mimeType:'image/jpeg',size:10,uploadedAt:'2026-12-15T00:00:00Z'};
 const saved=globalThis.fetch,signal=new AbortController().signal;
 let calls=[],status=404,headers={};
 globalThis.fetch=async url=>{calls.push(url);return new Response(null,{status,headers})};
 try {
  for(const change of [{trashedAt:'now'},{driveTrashed:true},{accountId:'other'},{remoteHash:''},{storageProvider:'google-drive'}])assert.deepEqual(await recover({...item,...change},signal),{});
  assert.deepEqual(calls,[]);
  for(status of [400,401,403,409,415,429,503,504]) {
   calls=[];const result=await recover(item,signal);assert.equal(calls.length,1);
   assert.equal(!!result.wait,[429,503,504].includes(status));
   if(status===429)assert.deepEqual(result,{limited:true,wait:60000});
  }
  status=429;headers={'retry-after':'47','x-hn-drime-admission':'local'};calls=[];
  assert.deepEqual(await recover(item,signal),{limited:false,wait:47000});assert.equal(calls.length,1);
  status=502;headers={'x-hn-drime-upstream-status':'403'};assert.deepEqual(await recover(item,signal),{});
  status=404;headers={'x-hn-drime-upstream-status':'404'};calls=[];
  await assert.rejects(recover({...item,drimeThumbnail:{remoteId:'234',remoteHash:'thumb',size:100,sha256:'a'.repeat(64)}},signal),/sample/);
  assert.equal(calls.length,2);assert.match(calls[0],/drimeImage=/);assert.doesNotMatch(calls[1],/drimeImage=/);assert.match(calls[1],/retry=vendor/);
  const official=new Blob([new Uint8Array([255,216,1,2,255,217])],{type:'image/jpeg'});
  const linked={...item,drimeThumbnail:{remoteId:'234',remoteHash:'thumb',size:official.size,sha256:'a'.repeat(64)}};
  const response=()=>new Response(official,{headers:{'content-type':'image/jpeg','content-length':String(official.size)}});
  calls=[];globalThis.fetch=async url=>{calls.push(url);return response();};
  let out=await recover(linked,signal);assert.equal(calls.length,1);assert.match(calls[0],/drimeImage=/);
  assert.equal(out.image.size,4);assert.deepEqual(await out.storedCandidate.arrayBuffer(),await official.arrayBuffer());assert.equal(out.generated,undefined);
  out=await recover({...linked,mimeType:'video/mp4'},signal);assert.deepEqual(await out.storedCandidate.arrayBuffer(),await official.arrayBuffer());assert.equal(out.generated,undefined);
  out=await recover({...linked,drimeThumbnail:{...linked.drimeThumbnail,size:5}},signal);assert.equal(out.storedCandidate,undefined);
  out=await recover(item,signal);assert.equal(out.storedCandidate,undefined);assert.equal(out.generated,true,'decoded vendor pixels are eligible for private display-only retention');
  calls=[];globalThis.fetch=async url=>{calls.push(url);return url.includes('drimeImage=')?new Response(null,{status:404}):response();};
  out=await recover(linked,signal);assert.equal(calls.length,2);assert.ok(out.image);assert.equal(out.storedCandidate,undefined);assert.equal(out.generated,true);
  assert.match(recovery,/key:'grid:'\+key/);
  assert.doesNotMatch(recovery,/offerVerifiedDrimeThumbnail|localStorage|indexedDB|\.play\(/);
 } finally {globalThis.fetch=saved;}
});

test('Drime grid accepts bounded thumbnail streams without Content-Length and normalized image MIME, preserving exact-size guards',async()=>{
 const source=readFileSync('src/services/drime-grid-recovery.ts','utf8');
 const sample=moduleUrl(readFileSync('src/services/drime-grid-media.ts','utf8'));
 const {checkThumbnail}=await import(moduleUrl('import {GridRateLimit,readGridBytes} from '+JSON.stringify(sample)+';\n'+source.slice(source.indexOf('type Outcome'),source.indexOf('async function recover('))+'\nexport {checkThumbnail};'));
 const saved=globalThis.fetch,signal=new AbortController().signal,bytes=new Uint8Array([255,216,255,217]);
 let cancelled=0,seen=0;
 const response=(parts,headers,status=200)=>new Response(new ReadableStream({start(c){for(const p of parts)c.enqueue(p);c.close();},cancel(){cancelled++;}}),{status,headers});
 const check=()=>checkThumbnail('/api/media/drime%3Aqa/thumbnail',signal,n=>seen+=n);
 try {
  for(const mime of ['image/jpeg','Image/JPEG; charset=binary',' image/jpeg ; foo=bar']){
   globalThis.fetch=async()=>response([bytes.slice(0,2),bytes.slice(2)],{'content-type':mime});
   const result=await check();assert.equal(result.image.type,'image/jpeg');assert.deepEqual(new Uint8Array(await result.image.arrayBuffer()),bytes);
  }
  assert.equal(seen,12);
  globalThis.fetch=async()=>response([new Uint8Array(1048577)],{'content-type':'image/jpeg'});
  await assert.rejects(check(),/oversized_slice/);
  globalThis.fetch=async()=>response([],{'content-type':'image/jpeg'});
  await assert.rejects(check(),/incomplete_slice/);
  for(const length of ['3','5']){
   globalThis.fetch=async()=>response([bytes],{'content-type':'image/jpeg','content-length':length});
   await assert.rejects(check(),/oversized_slice|incomplete_slice/);
  }
  for(const headers of [{'content-type':'text/html'},{'content-type':'image/svg+xml'},{'content-type':'image/jpeg','content-length':'1048577'},{'content-type':'image/jpeg','content-length':'invalid'}]){
   globalThis.fetch=async()=>response([bytes],headers);assert.deepEqual(await check(),{});
  }
  for(const status of [401,403]){globalThis.fetch=async()=>response([bytes],{'content-type':'image/jpeg'},status);assert.deepEqual(await check(),{});}
  assert.ok(cancelled>=6);
 }finally{globalThis.fetch=saved;}
});

test('Drime grid bounds MP4 tail reads, checks original size, status, MIME and ranges, and rejects unrelated paths',async()=>{
 const {readGridSample}=await load('src/services/drime-grid-media.ts');
 const saved=globalThis.fetch,signal=new AbortController().signal;
 const bytes=Buffer.alloc(3*1024*1024+8),size=bytes.length,tail=size-8,prefix=1536*1024;
 bytes.writeUInt32BE(8,0);bytes.write('ftyp',4);bytes.writeUInt32BE(tail-8,8);bytes.write('mdat',12);
 bytes.writeUInt32BE(8,tail);bytes.write('moov',tail+4);
 const url='/api/media/drime%3Aqa/content?drimeId=123&drimeHash=hash&drimeSize='+size;
 const source={mime:'video/mp4',url,size};
 let calls=[],status=206,override={};
 globalThis.fetch=async(u,init)=>{
  assert.equal(u,url);assert.equal(init.mode,'same-origin');assert.equal(init.redirect,'error');
  const range=init.headers.Range;calls.push(range);
  const [,a,b]=range.match(/^bytes=(\d+)-(\d+)$/).map(Number);
  return new Response(bytes.subarray(a,b+1),{status,headers:{'content-type':source.mime,'content-range':'bytes '+a+'-'+b+'/'+size,...override}});
 };
 try {
  for(const bad of [{url:'/api/media/google/content'},{size:1},{size:size+1},{mime:'text/html'},{url:'https://other.example'+url}])assert.equal(await readGridSample({...source,...bad},signal),undefined);
  assert.deepEqual(calls,[]);
  const probe=256*1024;
  const first=await readGridSample(source,signal,async blob=>blob);
  assert.equal(first.size,probe+8);
  assert.deepEqual(calls,['bytes=0-'+(probe-1),'bytes='+tail+'-'+(size-1)]);
  calls=[];
  const sample=await readGridSample(source,signal,async blob=>{
    if(blob.size===probe+8)throw Error('preview_decode');
    return blob;
  });
  assert.deepEqual(calls,['bytes=0-'+(probe-1),'bytes='+tail+'-'+(size-1),'bytes='+probe+'-'+(prefix-1)]);
  const small=Buffer.from(await sample.arrayBuffer());assert.equal(small.length,prefix+8);
  assert.equal(small.readUInt32BE(8),prefix-8);assert.equal(small.toString('ascii',prefix+4),'moov');assert.equal(bytes.readUInt32BE(8),tail-8);
  for(status of [200,401,403,409,416])await assert.rejects(readGridSample(source,signal),/unexpected_slice/);
  status=429;override={'retry-after':'47'};await assert.rejects(readGridSample(source,signal),{message:'grid_rate_limit',wait:47000,local:false});
  override={'retry-after':'47','x-hn-drime-admission':'local'};await assert.rejects(readGridSample(source,signal),{message:'grid_rate_limit',wait:47000,local:true});
  status=206;
  for(override of [{'content-range':'bytes 0-1/2'},{'content-type':'text/html'},{'content-length':'3'}])await assert.rejects(readGridSample(source,signal),/unexpected_slice/);
  await assert.rejects(readGridSample(source,AbortSignal.abort()),/invalid_slice/);
 } finally {globalThis.fetch=saved;}
});

test('Drime grid keeps flowing responses past 20s, aborts idle ones and never repeats a partial download',async t=>{
 const sample=moduleUrl(readFileSync('src/services/drime-grid-media.ts','utf8'));
 const memory=moduleUrl(readFileSync('src/services/drime-thumbnail-memory.ts','utf8').replace("'./original-media-url'",JSON.stringify(originalMediaUrl)));
 let code=readFileSync('src/services/drime-grid-recovery.ts','utf8');
 for(const [path,uri] of [['./drime-thumbnail-memory',memory],['./original-media-url',originalMediaUrl],['./drime-grid-media',sample],['../../integrations/drime/edge-thumbnail',edgeUrl]])code=code.replace("'"+path+"'",JSON.stringify(uri));
 // Keep the production reader and queue. Only replace the DOM decoder here;
 // the Chromium gallery suite exercises real JPEG and video decoding.
 code=code.slice(0,code.indexOf('async function decode('))+'async function decode(blob){return blob;}\n'+code.slice(code.indexOf('type Outcome'));
 const {watchGridPreview}=await import(moduleUrl('const window=globalThis,document=new EventTarget(),navigator={onLine:true};\n'+code));
 const {drimeSessionThumbnailMemory:repairedMemory}=await import(memory);
 const item={key:'drime:qa',accountId:'drime:primary',storageProvider:'drime',remoteId:'123',remoteHash:'hash',mimeType:'image/jpeg',size:8,uploadedAt:'2026-12-15T00:00:00Z'};
 const saved=globalThis.fetch, controllers=[];
 const tick=async ms=>{t.mock.timers.tick(ms);await new Promise(resolve=>setImmediate(resolve));};
 t.mock.timers.enable({apis:['setTimeout','Date'],now:100000});
 let reads=0,thumbnail=0,completed=0,stream,signal;
 globalThis.fetch=async (url,req)=>{
   if(url.includes('/thumbnail?')){thumbnail++;return new Response(null,{status:404});}
   signal=req.signal;reads++;
   const body=new ReadableStream({start(c){stream=c;signal.addEventListener('abort',()=>c.error(signal.reason),{once:true});}});
   return new Response(body,{status:206,headers:{'content-range':'bytes 0-7/8','content-type':'image/jpeg'}});
 };
 const start=k=>{
   const c=new AbortController();controllers.push(c);
   watchGridPreview(k,{...item,key:'drime:'+k},{isConnected:true},c.signal,()=>completed++,'route:'+k);
   return c;
 };
 try{
   const first=start('slow');await tick(250);
   for(let i=0;i<4;i++){
     await tick(9000);assert.equal(signal.aborted,false);stream.enqueue(new Uint8Array(2));await tick(0);
   }
   stream.close();await tick(0);
   assert.equal(completed,1);assert.ok(repairedMemory.gridProof('slow','route:slow'));
   assert.equal(repairedMemory.gridProof('slow','route:new'),null);first.abort();start('slow');await tick(300);
   assert.equal(completed,2);assert.equal(reads,1);
   start('stalled');await tick(250);stream.enqueue(new Uint8Array(1));await tick(0);
   await tick(20001);assert.equal(signal.aborted,true);await tick(3000);
   assert.equal(reads,2);assert.equal(thumbnail,2);assert.equal(completed,2);
   const gone=start('gone');await tick(250);gone.abort();await tick(0);
   assert.equal(signal.aborted,true);await tick(30000);assert.equal(reads,3);
 }finally{controllers.forEach(c=>c.abort());globalThis.fetch=saved;t.mock.timers.reset();}
});

test('Drime grid isolates local deferrals and honors global vendor cooldown across visible tiles',async t=>{
 const sample=moduleUrl(readFileSync('src/services/drime-grid-media.ts','utf8'));
 const memory=moduleUrl(readFileSync('src/services/drime-thumbnail-memory.ts','utf8').replace("'./original-media-url'",JSON.stringify(originalMediaUrl)));
 let code=readFileSync('src/services/drime-grid-recovery.ts','utf8');
 for(const [path,uri] of [['./drime-thumbnail-memory',memory],['./original-media-url',originalMediaUrl],['./drime-grid-media',sample],['../../integrations/drime/edge-thumbnail',edgeUrl]])code=code.replace("'"+path+"'",JSON.stringify(uri));
 const saved=globalThis.fetch;
 const tick=async ms=>{t.mock.timers.tick(ms);await new Promise(resolve=>setImmediate(resolve));};
 t.mock.timers.enable({apis:['setTimeout','Date'],now:100000});
 try{
  for(const local of [true,false])for(const ranged of [false,true]){
   const {watchGridPreview,doc}=await import(moduleUrl('const window=globalThis,document=new EventTarget(),navigator={onLine:true};export const doc=document;\n'+code+'\n// scenario '+local+ranged));
   const calls=[],controllers=[];
   let deferred=false;
   globalThis.fetch=async url=>{
    const id=new URL(url,'https://test.invalid').searchParams.get('drimeId');
    const range=url.includes('/content?');
    calls.push({id,range,t:Date.now()});
    if(id==='123'&&!deferred){
     if(ranged&&!range)return new Response(null,{status:404});
     deferred=true;
     return new Response(null,{status:429,headers:{'retry-after':'2',...(local?{'x-hn-drime-admission':'local'}:{})}});
    }
    return new Response(null,{status:403});
   };
   const watch=id=>{
    const c=new AbortController();controllers.push(c);
    watchGridPreview('proof'+id,{key:'drime:'+id,accountId:'drime:primary',storageProvider:'drime',remoteId:id,remoteHash:'hash',mimeType:'image/jpeg',size:8,uploadedAt:'2026-12-15T00:00:00Z'},{isConnected:true},c.signal,()=>assert.fail('unexpected pixels'));
   };
   try{
    watch('123');watch('456');await tick(250);
    const first=calls[0].t;
    assert.equal(calls.some(c=>c.id==='456'),local);
    doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));await tick(200);
    doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));await tick(250);
    assert.equal(calls.filter(c=>c.id==='123'&&!c.range).length,1);
    await tick(1900);await tick(250);
    assert.equal(calls.filter(c=>c.id==='123'&&!c.range).length,2);
    assert.ok(calls.filter(c=>c.id==='123'&&!c.range)[1].t-first>=2000);
    assert.ok(calls.some(c=>c.id==='456'));
    assert.equal(calls.filter(c=>c.range).length,ranged?1:0);
   }finally{controllers.forEach(c=>c.abort());await tick(0);}
  }
 }finally{globalThis.fetch=saved;t.mock.timers.reset();}
});

test('Drime grid hands the existing writer only original private JPEG bytes after successful decode',async t=>{
 const sample=moduleUrl(readFileSync('src/services/drime-grid-media.ts','utf8'));
 const memory=moduleUrl(readFileSync('src/services/drime-thumbnail-memory.ts','utf8').replace("'./original-media-url'",JSON.stringify(originalMediaUrl)));
 let code=readFileSync('src/services/drime-grid-recovery.ts','utf8');
 for(const [path,uri] of [['./drime-thumbnail-memory',memory],['./original-media-url',originalMediaUrl],['./drime-grid-media',sample],['../../integrations/drime/edge-thumbnail',edgeUrl]])code=code.replace("'"+path+"'",JSON.stringify(uri));
 code=code.slice(0,code.indexOf('async function decode('))+'async function decode(blob){return new Blob([new Uint8Array([255,216,255,217])],{type:"image/jpeg"});}\n'+code.slice(code.indexOf('type Outcome'));
 const {watchGridPreview}=await import(moduleUrl('const window=globalThis,document=new EventTarget(),navigator={onLine:true};\n'+code));
 const {drimeSessionThumbnailMemory:mem}=await import(memory);
 const official=new Blob([new Uint8Array([255,216,1,2,255,217])],{type:'image/jpeg'});
 const item={key:'drime:qa',accountId:'drime:primary',storageProvider:'drime',remoteId:'123',remoteHash:'hash',mimeType:'image/jpeg',size:8,uploadedAt:'2026-12-15T00:00:00Z',drimeThumbnail:{remoteId:'234',remoteHash:'thumb',size:official.size,sha256:'a'.repeat(64)}};
 const saved=globalThis.fetch,controllers=[],received=[],retained=[],calls=[];
 t.mock.timers.enable({apis:['setTimeout','Date'],now:100000});
 try{
  globalThis.fetch=async url=>{calls.push(url);return new Response(official,{headers:{'content-type':'image/jpeg','content-length':String(official.size)}});};
  const start=(key,record)=>{
   const c=new AbortController();controllers.push(c);
   watchGridPreview(key,record,{isConnected:true},c.signal,url=>received.push(url),key,(blob,generation)=>retained.push({blob,generation}));
  };
  start('exact',item);t.mock.timers.tick(250);for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));
  assert.equal(calls.length,1);assert.equal(received.length,1);assert.equal(retained.length,1);
  assert.equal(retained[0].generation,mem.generation);
  assert.deepEqual(await retained[0].blob.arrayBuffer(),await official.arrayBuffer());
  assert.equal(mem.get(mem.gridProof('exact')).size,4);
  start('legacy',{...item,drimeThumbnail:undefined});t.mock.timers.tick(250);for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));
  assert.equal(calls.length,2);assert.equal(received.length,2);assert.equal(retained.length,1);
 }finally{controllers.forEach(c=>c.abort());globalThis.fetch=saved;t.mock.timers.reset();}
});

test('Drime grid restores a generated local preview before network and offers fresh samples only on a miss',async t=>{
 const sample=moduleUrl(readFileSync('src/services/drime-grid-media.ts','utf8'));
 const memory=moduleUrl(readFileSync('src/services/drime-thumbnail-memory.ts','utf8').replace("'./original-media-url'",JSON.stringify(originalMediaUrl)));
 let code=readFileSync('src/services/drime-grid-recovery.ts','utf8');
 for(const [path,uri] of [['./drime-thumbnail-memory',memory],['./original-media-url',originalMediaUrl],['./drime-grid-media',sample],['../../integrations/drime/edge-thumbnail',edgeUrl]])code=code.replace("'"+path+"'",JSON.stringify(uri));
 code=code.slice(0,code.indexOf('async function decode('))+'async function decode(blob){return new Blob([new Uint8Array([255,216,255,217])],{type:"image/jpeg"});}\n'+code.slice(code.indexOf('type Outcome'));
 const {watchGridPreview}=await import(moduleUrl('const window=globalThis,document=new EventTarget(),navigator={onLine:true};\n'+code+'\n// generated local'));
 const blob=new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'});
 const saved=globalThis.fetch, controllers=[],calls=[],received=[],retained=[];
 const item={key:'drime:local',accountId:'drime:primary',storageProvider:'drime',remoteId:'123',remoteHash:'hash',mimeType:'image/jpeg',size:4,uploadedAt:'2026-12-15T00:00:00Z'};
 t.mock.timers.enable({apis:['setTimeout','Date'],now:100000});
 const tick=async ms=>{await Promise.resolve();await Promise.resolve();t.mock.timers.tick(ms);for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));};
 try{
  globalThis.fetch=async url=>{
   calls.push(url);
   return url.includes('/thumbnail?')?new Response(null,{status:404}):new Response(blob,{status:206,headers:{'content-type':'image/jpeg','content-range':'bytes 0-3/4'}});
  };
  const start=(key,restore)=>{
   const c=new AbortController();controllers.push(c);
   watchGridPreview(key,item,{isConnected:true},c.signal,url=>received.push(url),key,undefined,{restore,retain:value=>retained.push(value)});
  };
  start('local-hit',async current=>{assert.ok(current());return blob;});await tick(250);
  assert.equal(received.length,1);assert.equal(retained.length,0);assert.equal(calls.length,0);
  start('local-miss',async()=>null);await tick(250);assert.equal(received.length,2);assert.equal(retained.length,1);assert.equal(calls.length,2);
  start('local-stalled',()=>new Promise(()=>{}));await tick(250);assert.equal(received.length,3);assert.equal(retained.length,2);assert.equal(calls.length,4);
  globalThis.fetch=async url=>{calls.push(url);return new Response(blob,{headers:{'content-type':'image/jpeg','content-length':String(blob.size)}});};
  start('vendor-success',async()=>null);await tick(250);
  assert.equal(received.length,4);assert.equal(retained.length,3);assert.equal(calls.length,5);
  start('vendor-reopened',async()=>retained.at(-1));await tick(250);
  assert.equal(received.length,5);assert.equal(retained.length,3);assert.equal(calls.length,5,'reopening saved vendor thumbnail must not fetch');
 }finally{controllers.forEach(c=>c.abort());globalThis.fetch=saved;t.mock.timers.reset();}
});

test('GAL-N01 viewer retains decoded photo pixels only while the original identity and session remain current',async()=>{
 const sample=moduleUrl(readFileSync('src/services/drime-grid-media.ts','utf8'));
 const memory=moduleUrl(readFileSync('src/services/drime-thumbnail-memory.ts','utf8').replace("'./original-media-url'",JSON.stringify(originalMediaUrl)));
 let code=readFileSync('src/services/drime-grid-recovery.ts','utf8');
 for(const [path,uri] of [['./drime-thumbnail-memory',memory],['./original-media-url',originalMediaUrl],['./drime-grid-media',sample],['../../integrations/drime/edge-thumbnail',edgeUrl]])code=code.replace("'"+path+"'",JSON.stringify(uri));
 const mock='class HTMLVideoElement{};let encodeDone;const document={createElement:()=>({getContext:()=>({drawImage(){}}),toBlob:fn=>{encodeDone=fn}})};export function completeEncode(blob){encodeDone(blob)};\n';
 const {fromViewer,completeEncode}=await import(moduleUrl(mock+code));
 const {drimeSessionThumbnailMemory:mem}=await import(memory);
 const blob=new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'});
 let src='/original',retained=[];
 const node={complete:true,isConnected:true,naturalWidth:100,naturalHeight:100,getAttribute:()=>src};
 const retain=(value,generation)=>retained.push({value,generation});
 const ok=fromViewer('n01-viewer',node,src,mem.generation,retain);completeEncode(blob);await ok;
 assert.equal(retained.length,1);assert.equal(retained[0].value,blob);
 assert.equal(mem.get(mem.gridProof('n01-viewer')),blob);
 const duplicate=fromViewer('n01-viewer',node,src,mem.generation,retain);await duplicate;assert.equal(retained.length,1);
 const stale=fromViewer('n01-stale',node,src,mem.generation,retain);src='/other';completeEncode(blob);await stale;
 assert.equal(retained.length,1);assert.equal(mem.gridProof('n01-stale'),null);
 const revoked=fromViewer('n01-revoked',node,src,mem.generation,retain);mem.clear();completeEncode(blob);await revoked;
 assert.equal(retained.length,1);assert.equal(mem.gridProof('n01-revoked'),null);
});

test('Drime grid follows only bounded EXIF IFD1 entries, and keeps repaired pixels separate from offline receipts and other sessions',async()=>{
 const {embeddedJpeg}=await load('src/services/drime-grid-media.ts');
 const data=Buffer.alloc(60);
 data.writeUInt16BE(0xffd8,0);data.writeUInt16BE(0xffe1,2);data.writeUInt16BE(56,4);data.write('Exif',6);
 const t=data.subarray(12);
 t.write('II');t.writeUInt16LE(42,2);t.writeUInt32LE(8,4);t.writeUInt32LE(14,10);t.writeUInt16LE(2,14);
 for(const [p,id,value] of [[16,0x201,44],[28,0x202,4]]){
  t.writeUInt16LE(id,p);t.writeUInt16LE(4,p+2);t.writeUInt32LE(1,p+4);t.writeUInt32LE(value,p+8);
 }
 t.writeUInt32BE(0xffd8ffd9,44);
 const blob=embeddedJpeg(data);assert.equal(blob.size,4);assert.equal(blob.type,'image/jpeg');
 for(const [p,n] of [[24,48],[36,100],[4,0xffffffff],[10,0xffffffff]]){
  const bad=Buffer.from(data);bad.writeUInt32LE(n,12+p);assert.equal(embeddedJpeg(bad),undefined);
 }
 const {DrimeSessionThumbnailMemory}=await load('src/services/drime-thumbnail-memory.ts');
 const mem=new DrimeSessionThumbnailMemory(),proof={key:'grid:id',size:4},gen=mem.generation;
 mem.put(proof,blob,gen);assert.equal(mem.get(mem.gridProof('id')),blob);
 assert.equal(mem.gridProof('id','route-a'),null);
 mem.markGridRoute('id','route-a',blob,gen);
 assert.deepEqual(mem.gridProof('id','route-a'),proof);
 assert.equal(mem.gridProof('id','route-b'),null);
 mem.markGridRoute('id','route-b',new Blob([data.subarray(0,4)],{type:'image/jpeg'}),gen);
 assert.equal(mem.gridProof('id','route-b'),null);
 mem.put(proof,blob,gen);assert.equal(mem.gridProof('id','route-a'),null);
 assert.equal(mem.gridProof('other'),null);assert.equal(mem.get({key:'id',size:4}),null);
 mem.clear();mem.put(proof,blob,gen);assert.equal(mem.gridProof('id'),null);
});

test('C5 retains a decoded native image during a derivative-only catalog gap without crossing identity or authorization',async()=>{
 const source=moduleUrl(readFileSync('src/services/original-media-url.ts','utf8'));
 const {drimePaintContinuityKey,retainPaintedNetworkSource}=await import(moduleUrl(readFileSync('src/services/drime-thumbnail-memory.ts','utf8').replace("'./original-media-url'",JSON.stringify(source))));
 const item={key:'drime:a',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'hash',size:100,mimeType:'image/jpeg',uploadedAt:'2026-12-11',sha256Checksum:'a'.repeat(64)};
 const key=drimePaintContinuityKey(item,item,'online',true,true);
 assert.ok(key);
 assert.equal(drimePaintContinuityKey({...item,drimeThumbnail:{sha256:'new'}},item,'online',true,true),key);
 for(const changed of [{remoteId:'2'},{remoteHash:'other'},{size:101},{accountId:'other'},{key:'drime:b'},{driveModifiedAt:'changed'},{sha256Checksum:'b'.repeat(64)},{trashedAt:'now'},{driveTrashed:true},{mimeType:'video/mp4'}]){
  assert.equal(drimePaintContinuityKey({...item,...changed},item,'online',true,true),'');
 }
 for(const [live,mode,auth,online] of [[undefined,'online',true,true],[item,'pending',true,true],[item,'offline',true,true],[item,'online',false,true],[item,'online',true,false]])assert.equal(drimePaintContinuityKey(item,live,mode,auth,online),'');
 const url='/api/media/drime%3Aa/thumbnail?drimeId=1';
 const painted=key;
 assert.equal(retainPaintedNetworkSource(undefined,painted,key,url),url);
 assert.equal(retainPaintedNetworkSource('/new',painted,key,url),url);
 assert.equal(retainPaintedNetworkSource('blob:new-local',painted,key,url),url);
 assert.equal(retainPaintedNetworkSource('/new',painted,'other',url),'/new');
 assert.equal(retainPaintedNetworkSource(undefined,painted,'',url),undefined);
 assert.equal(retainPaintedNetworkSource(undefined,painted,'other',url),undefined);
 assert.equal(retainPaintedNetworkSource(undefined,painted,key,null),undefined);
 for(const bad of ['blob:x','https://example.com/a'])assert.equal(retainPaintedNetworkSource(undefined,key,key,bad),undefined);
 const g=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 assert.match(g,/src=\{displayedSrc\}/);
 assert.match(g,/if\(displayedSrc!==src\)\{paintedKey.current='';setDecodedSrc\(null\);return;\}/);
});

test('D4 first-render Drime original retains its request when the optional derivative arrives, with once-per-visit timing',()=>{
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const begin=v.indexOf('  // Keep a first-render original requested'),end=v.indexOf('  const drimeOriginal =',begin);
 assert.ok(begin>=0&&end>begin);
 const execute=new Function('useEffect','directPrimary','originalRequestedRef','originalIdentity','recordCloudActivity','setLoadOriginal',v.slice(begin,end));
 const ref={current:false},events=[];
 let loaded=false;
 const run=primary=>execute(fn=>fn(),primary,ref,'original',x=>events.push(x),x=>{loaded=x;});
 run(false);assert.equal(loaded,false);
 run(true);assert.equal(loaded,true);assert.equal(ref.current,true);
 run(true);run(false);assert.deepEqual(events,['galleryOriginalOnDemand']);
 assert.match(v,/const requestOriginalNow=loadOriginal\|\|directPrimary/);
 assert.match(v,/setLoadOriginal\(false\);[\s\S]*?\}, \[originalIdentity\]\);/);
 assert.match(v,/layerStart.current=isActive\?performance.now\(\):null;\},\[isActive,originalIdentity\]/);
 assert.match(v,/originalStart.current=isActive&&requestOriginalNow\?performance.now\(\):null;\},\[isActive,requestOriginalNow,originalIdentity\]/);
 const gestures=readFileSync('src/features/viewer/usePhotoGestures.ts','utf8');
 assert.match(gestures,/setLoadOriginal\(false\);\s*originalRequestedRef.current = false;/);
});

test('D3 executes authenticated direct content and derivative route fragments with catalog SQL unavailable',async()=>{
 const w=readWorkerImplementation();
 const {deliverDrimeDirectOriginal,deliverDrimeDirectThumbnail,drimeDirectIdentity,drimeCatalogOriginal,deliverDrimeMedia}=await load('integrations/drime/delivery.ts');
 const {drimeSnapshotRecord,drimeCachedSnapshotHint,deliverDrimeEdgeThumbnail,matchingDrimeThumbnail,directDrimeDerivativeReceipt}=await load('integrations/drime/edge-thumbnail.ts');
 const json=(body,init)=>Response.json(body,init);
 const auth=w.slice(w.indexOf('if (!authenticated) {'),w.indexOf('    httpSqlAudit.request'));
 const begin=w.indexOf('const mediaContentMatch'),end=w.indexOf('const store = googleStore(env);',begin);
 assert.ok(auth.startsWith('if (!authenticated) {')&&begin>0&&end>begin);
 const route=async(request,authenticated,env,googleStore)=>new Function('request','url','authenticated','env','googleStore','json','admitDrimeDelivery','deliverDrimeDirectOriginal','drimeDirectIdentity','drimeCatalogOriginal','deliverDrimeMedia','return (async()=>{'+auth+w.slice(begin,end)+'return googleStore(env); }})();')(request,new URL(request.url),authenticated,env,googleStore,json,async(_env,_kind,run)=>run(),deliverDrimeDirectOriginal,drimeDirectIdentity,drimeCatalogOriginal,deliverDrimeMedia);
 const start=w.indexOf('async function directDrimeDerivative'),stop=w.indexOf('function googleStore(env: Env)',start);
 assert.ok(start>=0&&stop>start);
 const helper=new Function('json','drimeDirectIdentity','directDrimeDerivativeReceipt','deliverDrimeEdgeThumbnail','admitDrimeDelivery','deliverDrimeDirectThumbnail','caches','googleStore','matchingDrimeThumbnail',stripTypeScriptTypes(w.slice(start,stop),{mode:'strip'})+';return directDrimeDerivative;');
 const jpeg=new Uint8Array([255,216,255,217]),sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',jpeg)),x=>x.toString(16).padStart(2,'0')).join('');
 const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'source',size:4,name:'photo.jpg',mimeType:'image/jpeg',uploadedAt:'v1',sha256Checksum:'a'.repeat(64),drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:sha},drimeDisplayPreview:{remoteId:'3',remoteHash:'hd',size:4,sha256:sha,width:120,height:80}};
 const calls={sql:0,identity:0,original:0,vendor:0,stored:0,hd:0};
 let cachedRecord=null, memoryReads=0, fastStored=0;
 const sql=()=>{calls.sql++;throw Error('synthetic SQL quota exhausted');};
 const memory=()=>({getCachedDrimeReadableMedia:async key=>{memoryReads++;assert.equal(key,item.key);return cachedRecord;},getMedia:sql,getDrimeReadableMedia:sql});
 const image=()=>new Response(jpeg,{headers:{'content-type':'image/jpeg','content-length':'4'}});
 let status=200;
 const env={DRIME_STORAGE:{
  resolveOriginal:async id=>{calls.identity++;assert.deepEqual(id,{remoteId:'1',remoteHash:'source',size:4});return status===200?Response.json({name:'photo.jpg',mimeType:'image/jpeg'}):new Response(null,{status});},
  readMedia:async(hash,range)=>{calls.original++;assert.equal(hash,'source');return range?new Response(jpeg.slice(1,3),{status:206,headers:{'content-length':'2','content-range':'bytes 1-2/4'}}):image();},
  readThumbnail:async()=>{calls.vendor++;return image();}
 },GOOGLE_ACCOUNTS:{getByName:name=>{if(name!=='drime-read-admission')return sql();return {readDrimeThumbnail:async(record,trusted)=>{calls.stored++;if(trusted){fastStored++;assert.deepEqual(record,item);}return image();},readDrimeDisplay:async()=>{calls.hd++;return image();}};}}};
 const locator='?drimeId=1&drimeHash=source&drimeSize=4',base='https://example.test/api/media/drime%3A1/';
 const original=new Request(base+'content'+locator);
 assert.equal((await route(original,false,env,memory)).status,401);assert.equal(calls.identity,0);
 const full=await route(original,true,env,memory);assert.equal(full.status,200);assert.deepEqual(new Uint8Array(await full.arrayBuffer()),jpeg);
 const range=await route(new Request(original,{headers:{range:'bytes=1-2'}}),true,env,memory);assert.equal(range.status,206);assert.equal(range.headers.get('content-range'),'bytes 1-2/4');await range.arrayBuffer();
 const cache={match:async()=>undefined,put:async()=>{}},waits=[],ctx={waitUntil:p=>waits.push(p)};
 const derivative=helper(json,drimeDirectIdentity,directDrimeDerivativeReceipt,deliverDrimeEdgeThumbnail,async(_env,_kind,run)=>run(),deliverDrimeDirectThumbnail,{default:cache},memory,matchingDrimeThumbnail);
 const read=async(kind,hint,display=false)=>{const url=new URL(base+kind+locator);if(hint)url.searchParams.set('drimeImage',hint);return derivative(new Request(url),url,item.key,env,ctx,display);};
 for(const [kind,hint,hd] of [['thumbnail',undefined,false],['thumbnail',drimeCachedSnapshotHint(item),false],['preview',drimeCachedSnapshotHint(item),false],['display',drimeCachedSnapshotHint(item,true),true]]){
  const r=await read(kind,hint,hd);assert.equal(r.status,200);await r.arrayBuffer();
 }
 await Promise.all(waits);
 assert.deepEqual(calls,{sql:0,identity:3,original:2,vendor:1,stored:2,hd:1});
 assert.equal((await read('display',undefined,true)).status,400);
 const malformed=new URL(base+'thumbnail'+locator+'&drimeImage=invalid');
 assert.equal((await derivative(new Request(malformed),malformed,item.key,env,ctx)).status,400);
 const conflicting=new URL(base+'thumbnail'+locator+'&drimePoster='+encodeURIComponent(drimeCachedSnapshotHint(item))+'&drimeImage='+encodeURIComponent(drimeCachedSnapshotHint(item)));
 assert.equal((await derivative(new Request(conflicting),conflicting,item.key,env,ctx)).status,400);
 status=404;assert.equal((await route(original,true,env,memory)).status,404);assert.equal((await read('thumbnail')).status,404);
 assert.equal(calls.original,2);assert.equal(calls.vendor,1);assert.equal(calls.sql,0);
 // Missing locators and Google must not enter the Drime shortcut.
 await assert.rejects(route(new Request(base+'content'),true,env,sql),/SQL quota/);
 await assert.rejects(route(new Request('https://example.test/api/media/google-id/content'+locator),true,env,sql),/SQL quota/);
 assert.equal(calls.sql,2);
 // A verified server catalog receipt bypasses a broken model endpoint.
 const beforeIdentity=calls.identity, beforeMemory=memoryReads;
 cachedRecord=item;
 assert.equal((await route(original,true,env,memory)).status,200);
 assert.equal((await route(new Request(original.url+'&download=1'),true,env,memory)).status,200);
 assert.equal(calls.identity,beforeIdentity);
 assert.equal((await read('thumbnail',drimeCachedSnapshotHint(item))).status,200);
 assert.equal(fastStored,1);assert.equal(memoryReads,beforeMemory+3);
 cachedRecord={...item,remoteHash:'other'};
 assert.equal((await route(original,true,env,memory)).status,404);
 assert.equal((await read('thumbnail',drimeCachedSnapshotHint(item))).status,200);
 assert.equal(fastStored,1);
 // A failed memory RPC must not block the prior authenticated provider route.
 status=200;
 assert.equal((await route(original,true,env,()=>{throw Error('memory RPC unavailable');})).status,200);
 assert.equal(calls.sql,2);
});

test('D3 combined bridge thumbnail is one RPC; old bridge metadata response retains safe legacy behavior',async()=>{
 const {deliverDrimeDirectThumbnail}=await load('integrations/drime/delivery.ts');
 const params=new URLSearchParams('drimeId=9&drimeHash=abc&drimeSize=4');
 const bytes=new Uint8Array([255,216,255,217]);
 const image=(marked=false)=>new Response(bytes,{headers:{'content-type':'image/jpeg','content-length':'4',...(marked?{'x-hn-drime-direct-thumbnail':'1'}:{})}});
 for(const mode of ['new','old','missing','unsupported','rate','invalid']){
  let models=0,legacy=0;
  const service={resolveOriginal:async(id,requested)=>{models++;assert.equal(requested,'thumbnail');assert.equal(id.remoteId,'9');
   return mode==='new'?image(true):mode==='old'?Response.json({name:'photo.jpg',mimeType:'image/jpeg'}):mode==='missing'?new Response(null,{status:404}):mode==='unsupported'?new Response(null,{status:415}):mode==='rate'?new Response(null,{status:429,headers:{'retry-after':'7'}}):new Response(bytes,{headers:{'x-hn-drime-direct-thumbnail':'1','content-type':'text/html','content-length':'4'}});
  },readThumbnail:async()=>{legacy++;return image();}};
  const r=await deliverDrimeDirectThumbnail(service,params);
  assert.equal(r.status,({new:200,old:200,missing:404,unsupported:415,rate:429,invalid:502})[mode]);
  assert.equal(models,1);assert.equal(legacy,mode==='old'?1:0);
  assert.equal(r.headers.get('x-hn-drime-direct-thumbnail'),null);
  if(mode==='rate')assert.equal(r.headers.get('retry-after'),'7');
  await r.body?.cancel();
 }
 const bridge=readFileSync('integrations/drime/worker.mjs','utf8');
 assert.match(bridge,/readDirectThumbnail\(identity,canonicalInlineMime\)/);
 assert.match(bridge,/mode==='thumbnail'/);
});

test('D2 definitive absence avoids a second legacy SQL lookup; invalid existing records and quota remain distinct',async()=>{
 const {DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const m=new DrimeReadCatalogMemory();let reads=0;
 const key='drime:missing',read=(at,fn)=>m.read(key,1,()=>true,async()=>{reads++;return fn();},e=>e.message==='quota',at);
 assert.deepEqual(await read(1000,()=>null),{record:null,unavailable:false,missing:true});
 assert.deepEqual(await read(2000,()=>{throw Error('must not read');}),{record:null,unavailable:false,missing:true});
 assert.equal(reads,1);
 assert.deepEqual(await read(7000,()=>({key,storageProvider:'drime',accountId:'drime:primary',remoteId:'1',size:4})),{record:null,unavailable:false});
 assert.equal(reads,2);
 const unavailable=await read(8000,()=>{throw Error('quota');});
 assert.equal(unavailable.unavailable,true);assert.equal(unavailable.missing,undefined);
 const w=readWorkerImplementation();
 const start=w.indexOf('const mediaContentMatch'),end=w.indexOf('const accessToken = await refreshGoogleAccessToken',start);
 const route=w.slice(start,end);
 assert.ok(route.indexOf('if(resolved.unavailable)')<route.indexOf('if(resolved.missing)'));
 assert.ok(route.indexOf('if(resolved.missing)')<route.indexOf("media=resolved.record??await store.getMedia(mediaKey,'content')"));
 assert.match(route,/if\(resolved.missing\)return json\(\{error:'media_not_found'\},\{status:404,headers:\{'cache-control':'private, no-store'\}\}\)/);
 assert.match(route,/else media = await store.getMedia\(mediaKey,'content'\)/);
});

test('E4 Drime OPFS playback requires exact existing provenance and never overwrites unverified copies',async()=>{
 const source=readFileSync('src/features/offline/opfs-video-local.ts','utf8');
 const identity=await load('src/services/video-source-identity.ts');
 const original={key:'drime:synthetic',accountId:'drime:primary',remoteId:'123',mimeType:'video/mp4',size:1000,uploadedAt:'2026-12-01'};
 const proof=identity.videoSourceProof(original);
 const start=source.indexOf('export async function findPlayableOpfsVideo('),end=source.indexOf('export async function patchQueuedOpfsVideo(',start);
 const code=stripTypeScriptTypes(source.slice(start,end),{mode:'strip'}).replace('export async function','async function');
 let entry={sourceKey:original.key,sourceProof:proof,mimeType:'video/webm',compressedSize:5},reads=0;
 const file=new Blob([new Uint8Array([0x1a,0x45,0xdf,0xa3,0x01])],{type:'video/webm'});
 const folder={getFileHandle:async()=>{reads++;return {getFile:async()=>file}}};
 const navigator={storage:{getDirectory:async()=>({getDirectoryHandle:async()=>folder})}};
 const lookup=new Function('navigator','isOpfsAvailable','validKey','DIR','readIndex','fileName',code+';return findPlayableOpfsVideo;')(navigator,()=>true,()=>true,'synthetic',async()=>({[original.key]:entry}),()=>original.key);
 assert.equal(await lookup(original.key,proof),file);
 assert.equal(await lookup(original.key,identity.videoSourceProof({...original,driveModifiedAt:'new'})),null);
 assert.equal(await lookup(original.key,null),null);
 assert.equal(reads,1);
 entry={...entry,sourceProof:undefined};
 assert.equal(await lookup(original.key,proof),null);
 assert.equal(reads,1);
 // Existing callers without a proof preserve legacy behavior.
 assert.equal(await lookup(original.key),file);
 entry={...entry,sourceKey:'another'};
 assert.equal(await lookup(original.key,proof),null);
 const hook=readFileSync('src/features/offline/useOpfsGalleryPlayback.ts','utf8');
 assert.match(hook,/findPlayableOpfsVideo\(key,proof\)/);
 assert.match(hook,/resolved\?\.key === activeVideoKey && resolved.proof===proof/);
 assert.match(hook,/\[activeVideoKey, offline, proof\]/);
 assert.match(hook,/URL.revokeObjectURL\(objectUrl\)/);
 assert.doesNotMatch(hook,/\.delete\(|removeEntry\(|fetch\(/);
});


test('P2 uses a newly confirmed catalog sidecar on an older album row without requesting catalog or original',async()=>{
 const source=moduleUrl(readFileSync('src/services/original-media-url.ts','utf8'));
 const {liveDrimeDerivatives,acceptLateDrimeThumbnail}=await import(moduleUrl(readFileSync('src/services/drime-thumbnail-memory.ts','utf8').replace("'./original-media-url'",JSON.stringify(source))));
 const item={key:'drime:one',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'hash',size:100,mimeType:'image/jpeg',uploadedAt:'2026-12-12',sha256Checksum:'a'.repeat(64)};
 const thumb={remoteId:'2',remoteHash:'thumbnail',size:80,sha256:'b'.repeat(64)};
 const live={...item,drimeThumbnail:thumb};
 const projected=liveDrimeDerivatives(item,live,'online',true,true);
 assert.equal(projected.drimeThumbnail,thumb);assert.equal(item.drimeThumbnail,undefined);
 assert.equal(liveDrimeDerivatives(projected,item,'online',true,true).drimeThumbnail,undefined);
 for(const other of [{...live,remoteId:'3'},{...live,remoteHash:'x'},{...live,uploadedAt:'different'},{...live,trashedAt:'now'},{...live,driveTrashed:true},{...live,accountId:'other'}])assert.equal(liveDrimeDerivatives(item,other,'online',true,true),item);
 for(const [mode,auth,net] of [['pending',true,true],['offline',true,true],['online',false,true],['online',true,false]])assert.equal(liveDrimeDerivatives(item,live,mode,auth,net),item);
 assert.equal(acceptLateDrimeThumbnail(true,'online',true,true,true,false),true);
 for(const args of [[false,'online',true,true,true,false],[true,'offline',true,true,true,false],[true,'pending',true,true,true,false],[true,'online',false,true,true,false],[true,'online',true,false,true,false],[true,'online',true,true,false,false],[true,'online',true,true,true,true]])assert.equal(acceptLateDrimeThumbnail(...args),false);
 const g=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 assert.match(g,/const item=liveDrimeDerivatives\(sourceItem,authenticatedItem,localMode,fileSessionConfirmed,navigator.onLine!==false\)/);
 assert.match(g,/if \(cancelled \|\| expired && !acceptLateDrimeThumbnail/);
 assert.match(g,/if \(result.status === 'hit'\) URL.revokeObjectURL\(result.url\)/);
 assert.match(g,/sessionCandidateUrl,canRecoverDirect,fileSessionConfirmed\]\)/);
});


test('P3 native HD readiness requires the exact network URL; previous and blob layers cannot promote',async()=>{
 const layer=readFileSync('src/features/viewer/DrimeDisplayLayer.tsx','utf8');
 const start=layer.indexOf('function readyNativeDisplaySource('),end=layer.indexOf('/** Optional screen layer.',start);
 assert.ok(start>=0&&end>start);
 const {readyNativeDisplaySource}=await import(moduleUrl('export '+layer.slice(start,end)));
 const url='/api/media/drime%3A1/display?drimeId=1&drimeHash=hash&drimeSize=100',absolute='https://example.test'+url;
 const node={complete:true,naturalWidth:1600,src:absolute,currentSrc:absolute,getAttribute:()=>url};
 assert.equal(readyNativeDisplaySource(node,url),true);
 for(const other of [{...node,complete:false},{...node,naturalWidth:0},{...node,currentSrc:'https://example.test/old'},{...node,getAttribute:()=>'/api/media/other/display'},null])assert.equal(readyNativeDisplaySource(other,url),false);
 assert.equal(readyNativeDisplaySource(node,null),false);assert.equal(readyNativeDisplaySource({...node,getAttribute:()=> 'blob:old'},'blob:old'),false);
 const h=readFileSync('src/features/viewer/DrimeDisplayLayer.tsx','utf8');
 assert.match(h,/canRead&&readyNativeDisplaySource\(imageRef.current,imageUrl\)/);
 assert.match(h,/if\(source.startsWith\('blob:'\)\)await node.decode\(\)/);
 assert.match(h,/fetchPriority=\{isActive\?'auto':'low'\}/);
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 // The original local-receipt contract and existing timing buckets stay intact.
 assert.match(v,/\}, \[previewIdentity, canReadLocal, prepareLocal, readLocalPhoto,isDrime,localMode,sessionUrl,canRecoverDirect\]\);/);
});


test('thumbnail retention is identity-bound and capacity-bounded, not age-bound; server HD unchanged',async()=>{
 const {DrimeThumbnailMemory}=await load('integrations/drime/read-admission.ts');
 const {DrimeSessionThumbnailMemory}=await load('src/services/drime-thumbnail-memory.ts');
 const m=new DrimeThumbnailMemory(8,2,1000),d=new DrimeSessionThumbnailMemory(8,2,1000);
 const bytes=new Uint8Array([255,216,255,217]),blob=new Blob([bytes],{type:'image/jpeg'});
 let loads=0;const loader=async()=>{loads++;return new Response(bytes,{headers:{'content-type':'image/jpeg','content-length':'4'}});};
 const r={key:'drime:1',accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'hash',size:123,mimeType:'image/jpeg',uploadedAt:'v1',sha256Checksum:'b'.repeat(64),drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:'a'.repeat(64)},drimeDisplayPreview:{remoteId:'3',remoteHash:'display',size:4,sha256:'a'.repeat(64),width:12,height:8}};
 const t=365*86400000;
 await m.read(r,loader,100);await m.read(r,loader,100,true);assert.equal(loads,2);
 assert.equal((await m.read(r,loader,t)).headers.get('x-hn-drime-memory'),'HIT');
 assert.equal((await m.read(r,loader,t,true)).headers.get('x-hn-drime-memory'),'MISS');assert.equal(loads,3);
 await m.read({...r,key:'drime:2'},loader,t+1);assert.equal(loads,4);
 await m.read(r,loader,t+2);assert.equal(loads,5,'bounded LRU can evict, independent of age');
 const a={key:'a',size:4},b={key:'b',size:4},c={key:'c',size:4};
 d.put(a,blob,d.generation,100);d.put(b,blob,d.generation,100);assert.equal(d.get(a,t),blob);
 d.put(c,blob,d.generation,t);assert.equal(d.get(b,t),null);assert.equal(d.get(a,t),blob);
 d.clear();assert.equal(d.get(a,t),null);
});


test('GEN01: unrelated scoped mutations preserve all in-flight reads, while own-key and global barriers reject stale results',async()=>{
 const {DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const item=(id,version='v1')=>({key:'drime:'+id,storageProvider:'drime',accountId:'drime:primary',remoteId:String(id),remoteHash:'hash',size:100,mimeType:'image/jpeg',uploadedAt:version});
 const m=new DrimeReadCatalogMemory();let reads=0;const finish=[];
 const read=(id)=>m.read('drime:'+id,1,()=>true,()=>{reads++;return new Promise(resolve=>finish.push(()=>resolve(item(id))));},()=>false,1000);
 const jobs=Array.from({length:64},(_,i)=>read(i+1));
 for(let i=0;i<400;i++)m.begin('drime:upload-'+i)();
 const joined=read(1);assert.equal(reads,64,'unchanged key joins existing SQL read during other uploads');
 for(const done of finish)done();
 const results=await Promise.all([...jobs,joined]);assert.equal(results.filter(x=>x.unavailable).length,0);
 for(let i=1;i<=64;i++)assert.deepEqual((await read(i)).record,item(i));assert.equal(reads,64,'no additional SQL reads after unrelated commits');
 const n=new DrimeReadCatalogMemory();let a,b;const first=n.read('drime:1',1,()=>true,()=>new Promise(r=>a=r),()=>false,0);
 const same=n.begin('drime:1');same();const next=n.read('drime:1',1,()=>true,()=>new Promise(r=>b=r),()=>false,1);
 b(item(1,'v2'));assert.equal((await next).record.uploadedAt,'v2');a(item(1));assert.deepEqual(await first,{record:null,unavailable:true,scope:'item'});
 const old=await n.read('drime:1',1,()=>true,()=>{throw Error('must not reload')},()=>false,2);assert.equal(old.record.uploadedAt,'v2');
 const x=new DrimeReadCatalogMemory();let done;const p=x.read('drime:1',1,()=>true,()=>new Promise(r=>done=r),()=>false,0);x.begin()();done(item(1));assert.deepEqual(await p,{record:null,unavailable:true});
 const limit=new DrimeReadCatalogMemory();const resolvers=[];const pending=[];for(let i=0;i<64;i++){pending.push(limit.read('drime:1',1,()=>true,()=>new Promise(r=>resolvers.push(r)),()=>false,0));limit.begin('drime:1')();}
 assert.deepEqual(await limit.read('drime:1',1,()=>true,()=>{throw Error('limit exceeded')},()=>false,1),{record:null,unavailable:true,scope:'item'});
 resolvers.forEach(r=>r(null));await Promise.all(pending);assert.equal((await limit.read('drime:1',1,()=>true,async()=>item(1),()=>false,2)).record.key,'drime:1');
});


test('GEN01 shared flight remains invalidatable between consumer continuations',async()=>{
 const {DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const cache=new DrimeReadCatalogMemory();
 const item={key:'drime:race',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'old',size:100};
 let finish;const loadRow=new Promise(resolve=>{finish=resolve;});
 const read=()=>cache.read(item.key,1,()=>true,()=>loadRow,()=>false,1000);
 const owner=read();
 const mutation=loadRow.then(()=>cache.begin(item.key)());
 const follower=read();finish(item);
 assert.deepEqual((await owner).record,item);
 await mutation;
 assert.deepEqual(await follower,{record:null,unavailable:true,scope:'item'});
 const fresh={...item,remoteHash:'new'};
 assert.deepEqual((await cache.read(item.key,1,()=>true,async()=>fresh,()=>false,1001)).record,fresh);
});


test('GAL02C session thumbnail lookup follows the existing gallery visibility gate without dropping painted tiles',()=>{
 const grid=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 const match=grid.match(/useDrimeSessionImage\(proof,(isDrime && \(priority \|\| nearby \|\| ready\))\)/);
 assert.ok(match);
 const eligible=new Function('isDrime','priority','nearby','ready','return '+match[1]);
 assert.equal(eligible(true,false,false,false),false);
 assert.equal(eligible(true,false,true,false),true);
 assert.equal(eligible(true,true,false,false),true);
 assert.equal(eligible(true,false,false,true),true,'painted tile remains enabled outside the viewport');
 assert.equal(eligible(false,true,true,true),false);
 const viewer=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 assert.match(viewer,/useDrimeSessionImage\(verifiedDerivative,isDrime&&prepareLocal&&!offlineMode\)/);
 assert.match(grid,/const proof=drimeThumbnailProof\(item,authenticatedItem,localMode\)/);
 assert.match(grid,/sessionCandidateUrl \|\| \(!canReadLocal \? remoteSrc/);
 assert.match(grid,/if \(!canReadLocal \|\| sessionCandidateUrl\) return/);
});




test('DR-R05: trusted catalog fast path never loads SQL and refuses expired, invalidated or foreign records',async()=>{
 const {DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const {drimeCatalogOriginal,deliverDrimeMedia,deliverDrimeDirectOriginal}=await load('integrations/drime/delivery.ts');
 const row={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'original',size:4,mimeType:'image/jpeg',name:'test.jpg'};
 const mirror=new DrimeReadCatalogMemory(4,1000);let generation=1,stable=true;
 mirror.seed([row],generation,mirror.stamp,()=>stable,100);
 const identity={remoteId:'1',remoteHash:'original',size:4};
 const cached=mirror.peek(row.key,generation,()=>stable,101);
 assert.deepEqual(drimeCatalogOriginal(cached,identity),row);
 assert.equal(drimeCatalogOriginal(cached,{...identity,remoteHash:'different'}),null);
 assert.equal(drimeCatalogOriginal({...cached,accountId:'foreign'},identity),null);
 assert.equal(drimeCatalogOriginal({...cached,trashedAt:'today'},identity),null);
 assert.equal(mirror.peek('drime:unknown',generation,()=>stable,101),null);
 stable=false;assert.equal(mirror.peek(row.key,generation,()=>stable,101),null);stable=true;
 let models=0,reads=0;
 const service={resolveOriginal:async()=>{models++;return new Response(null,{status:404});},readMedia:async(hash)=>{assert.equal(hash,'original');reads++;return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-length':'4'}});}};
 for(const download of [false,true]){
  const r=await deliverDrimeMedia(service,drimeCatalogOriginal(cached,identity),null,download);
  assert.equal(r.status,200);assert.equal(!!r.headers.get('content-disposition'),download);
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()),new Uint8Array([255,216,255,217]));
 }
 assert.equal(models,0);assert.equal(reads,2);
 const direct=await deliverDrimeDirectOriginal(service,new URLSearchParams('drimeId=1&drimeHash=original&drimeSize=4'),null,false);
 assert.equal(direct.status,404);assert.equal(models,1);assert.equal(reads,2);
 assert.equal(mirror.peek(row.key,generation,()=>stable,1100),null);
 mirror.seed([row],generation,mirror.stamp,()=>stable,1200);const end=mirror.begin(row.key);
 assert.equal(mirror.peek(row.key,generation,()=>stable,1201),null);end();
 assert.equal(mirror.peek(row.key,generation,()=>stable,1201),null);
 mirror.seed([row],generation,mirror.stamp,()=>stable,1300);
 assert.equal(mirror.peek(row.key,++generation,()=>stable,1301),null);
});

test('DR-R05: trusted thumbnail receipt reads one authenticated hash, retains digest, bounds and genuine 429',async()=>{
 const {deliverDrimeCatalogThumbnail}=await load('integrations/drime/delivery.ts');
 const png=new Uint8Array([255,216,255,217]);
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',png)),v=>v.toString(16).padStart(2,'0')).join('');
 const row={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'original',size:500,mimeType:'image/jpeg',name:'test.jpg',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:sha}};
 let calls=0,models=0;let reply=()=>new Response(png,{headers:{'content-type':'application/octet-stream'}});
 const service={readMedia:async(hash)=>{calls++;assert.equal(hash,'thumb');return reply();},resolveOriginal:async()=>{models++;throw Error('must not query model');},readStoredThumbnail:async()=>{models++;throw Error('must not query model');}};
 const ok=await deliverDrimeCatalogThumbnail(service,row);
 assert.equal(ok.status,200);assert.equal(ok.headers.get('content-type'),'image/jpeg');assert.equal(ok.headers.get('content-length'),'4');
 assert.deepEqual(new Uint8Array(await ok.arrayBuffer()),png);assert.equal(calls,1);assert.equal(models,0);
 reply=()=>new Response(new Uint8Array([255,216,1,217]),{headers:{'content-type':'image/jpeg'}});
 assert.equal((await deliverDrimeCatalogThumbnail(service,row)).status,502);
 reply=()=>new Response(new Uint8Array([255,216,255,217,0]),{headers:{'content-type':'image/jpeg'}});
 assert.equal((await deliverDrimeCatalogThumbnail(service,row)).status,502);
 reply=()=>new Response(null,{status:429,headers:{'retry-after':'3'}});
 const limited=await deliverDrimeCatalogThumbnail(service,row);assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'3');
 reply=()=>new Response(null,{status:404});
 assert.equal((await deliverDrimeCatalogThumbnail(service,row)).status,404);
 assert.equal((await deliverDrimeCatalogThumbnail(service,{...row,trashedAt:'today'})).status,502);
 assert.equal(calls,5);assert.equal(models,0);
});

test('SN-04E4 native legacy grid witness is emitted only for combined verified private locator, no legacy fallback',async()=>{
 const {deliverDrimeDirectThumbnail,drimeDirectIdentity}=await load('integrations/drime/delivery.ts');
 const {directDrimeDerivativeReceipt,deliverDrimeEdgeThumbnail,matchingDrimeThumbnail}=await load('integrations/drime/edge-thumbnail.ts');
 const params=new URLSearchParams('drimeId=9&drimeHash=abc&drimeSize=4');
 const image=()=>new Response(Uint8Array.of(255,216,255,217),{headers:{'content-type':'image/jpeg','content-length':'4','x-hn-drime-direct-thumbnail':'1'}});
 let calls=0,mode='combined';
 const service={resolveOriginal:async(id,requestMode)=>{calls++;assert.deepEqual(id,{remoteId:'9',remoteHash:'abc',size:4});assert.equal(requestMode,'thumbnail');
   return mode==='combined'?image():mode==='old'?Response.json({name:'photo.jpg',mimeType:'image/jpeg'}):new Response(null,{status:429,headers:{'retry-after':'7'}});
 },readThumbnail:async()=>assert.fail('native grid never runs old metadata fallback'),readMedia:async()=>assert.fail('no original')};
 const w=readFileSync('worker/media/delivery-routes.ts','utf8');
 const start=w.indexOf('async function directDrimeDerivative'),stop=w.indexOf('// endregion media-helpers',start);
 const helper=new Function('json','drimeDirectIdentity','directDrimeDerivativeReceipt','deliverDrimeEdgeThumbnail','admitDrimeDelivery','deliverDrimeDirectThumbnail','caches','googleStore','matchingDrimeThumbnail',stripTypeScriptTypes(w.slice(start,stop),{mode:'strip'})+';return directDrimeDerivative;');
 const json=(v,o)=>Response.json(v,o);
 const route=helper(json,drimeDirectIdentity,directDrimeDerivativeReceipt,deliverDrimeEdgeThumbnail,async(_env,kind,run)=>{assert.equal(kind,'thumbnail');return run()},deliverDrimeDirectThumbnail,{},()=>assert.fail('no SQL catalog'),matchingDrimeThumbnail);
 const read=async(kind,query=params)=>{const url=new URL('https://example.test/api/media/drime%3A9/'+kind+'?'+query);return route(new Request(url,{headers:{'x-hn-drime-native-grid':'1'}}),url,'drime:9',{DRIME_STORAGE:service},{},kind==='display')};
 let response=await read('thumbnail');
 assert.equal(response.status,200);assert.equal(response.headers.get('x-hn-drime-native-grid'),encodeURIComponent(JSON.stringify(['9','abc',4])));
 assert.equal(calls,1);await response.body.cancel();
 mode='old';response=await read('thumbnail');assert.equal(response.status,412);assert.equal(response.headers.get('x-hn-drime-native-grid'),null);
 mode='limited';response=await read('thumbnail');assert.equal(response.status,429);assert.equal(response.headers.get('x-hn-drime-native-grid'),null);
 assert.equal((await read('preview')).status,400);assert.equal((await read('thumbnail',new URLSearchParams())).status,400);assert.equal(calls,3);
 mode='combined';response=await deliverDrimeDirectThumbnail(service,params);
 assert.equal(response.status,200);assert.equal(response.headers.get('x-hn-drime-native-grid'),null);await response.body.cancel();
});
