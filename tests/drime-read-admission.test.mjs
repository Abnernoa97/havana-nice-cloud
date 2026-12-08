import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const moduleUrl=source=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64');
const edgeUrl=moduleUrl(readFileSync('integrations/drime/edge-thumbnail.ts','utf8'));
const load=async p=>import(moduleUrl(readFileSync(p,'utf8').replace("from './edge-thumbnail'",'from '+JSON.stringify(edgeUrl))));
test('Drime read admission is bounded across clients and preserves a separate original path',async()=>{
 const {DrimeReadAdmission}=await load('integrations/drime/read-admission.ts');const a=new DrimeReadAdmission();
 assert.equal(a.admit('thumbnail',1000),0);assert.equal(a.admit('thumbnail',1000),0);assert.equal(a.admit('thumbnail',1000),0);assert.equal(a.admit('thumbnail',1000),1);
 assert.equal(a.admit('media',1000),0);assert.equal(a.admit('thumbnail',1700),0);a.cooldown(60,2000);
 assert.equal(a.admit('media',2001),60);assert.equal(a.admit('thumbnail',2001),60);assert.equal(a.admit('media',62000),0);
});
test('read delivery preserves provider rate-limit status and Retry-After',async()=>{
 const {deliverDrimeMedia,deliverDrimeThumbnail}=await load('integrations/drime/delivery.ts');
 const record={storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'hash',size:4,mimeType:'image/jpeg',name:'test.jpg'};
 const limited=()=>new Response(null,{status:429,headers:{'retry-after':'47'}});
 const service={readMedia:async()=>limited(),readThumbnail:async()=>limited()};
 for(const r of [await deliverDrimeMedia(service,record,null,false),await deliverDrimeThumbnail(service,record)]){assert.equal(r.status,429);assert.equal(r.headers.get('retry-after'),'47');assert.match(r.headers.get('cache-control'),/no-store/);}
});

test('adaptive budget increases only after clean observations and backs off on 429',async()=>{
 const {DrimeReadAdmission}=await load('integrations/drime/read-admission.ts');const a=new DrimeReadAdmission();
 for(let i=0;i<24;i++)a.success(30000+i);for(let i=0;i<24;i++)a.success(61000+i);
 for(let i=0;i<3;i++)assert.equal(a.admit('thumbnail',62000),0);
 assert.equal(a.admit('thumbnail',62500),0);a.cooldown(60,63000);assert.equal(a.admit('thumbnail',63001),60);
 assert.equal(a.admit('thumbnail',123000),0);assert.equal(a.admit('thumbnail',123500),1);
});
test('verified sidecar memory coalesces, expires and rejects changed identities',async()=>{
 const {DrimeThumbnailMemory}=await load('integrations/drime/read-admission.ts');const m=new DrimeThumbnailMemory(1024,4,1000);let calls=0;
 const record={key:'drime:1',accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'hash',size:123,mimeType:'image/jpeg',uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:4,sha256:'a'.repeat(64)}};
 const loadImage=async()=>{calls++;return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg','content-length':'4'}})};
 const rs=await Promise.all([m.read(record,loadImage,100),m.read(record,loadImage,100)]);assert.equal(calls,1);assert.deepEqual(rs.map(r=>r.headers.get('x-hn-drime-memory')),['MISS','COALESCED']);
 assert.equal((await m.read(record,loadImage,500)).headers.get('x-hn-drime-memory'),'HIT');assert.equal(calls,1);
 await m.read({...record,uploadedAt:'v2'},loadImage,500);assert.equal(calls,2);
 await m.read(record,loadImage,1200);assert.equal(calls,3);
 await m.read({...record,drimeThumbnail:undefined},loadImage,1300);assert.equal(calls,4);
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
 assert.equal(m.get(proof,1100),null);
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
 const worker=readFileSync('worker/index.ts','utf8');assert.ok(worker.indexOf("if (!authenticated) {")<worker.indexOf('return await deliverDrimeEdgeThumbnail'));assert.match(worker,/url\.pathname\.startsWith\(DRIME_EDGE_PREFIX\)/);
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
 const w=readFileSync('worker/index.ts','utf8');assert.ok(w.indexOf('if (!authenticated) {')<w.indexOf('const drimeDisplayMatch'));assert.match(w,/readDrimeDisplay\(media\),task=>ctx.waitUntil\(task\),true/);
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
 const w=readFileSync('worker/index.ts','utf8');
 assert.ok(w.indexOf('if (!authenticated) {')<w.indexOf('getDrimeReadableMedia(mediaKey)'));
 assert.equal((w.match(/getDrimeReadableMedia\(mediaKey\)/g)||[]).length,4);
 assert.equal((w.match(/const endReadMutation=this.drimeReadCatalog.begin\((?:key|'drime:'\+id)\)/g)||[]).length,4);
 const reg=w.slice(w.indexOf('  async registerMedia(record:'),w.indexOf('  /** Internal maintenance RPC only.'));
 assert.match(reg,/record.key.startsWith\('drime:'\)\?this.drimeReadCatalog.begin\(record.key\):null/);
 assert.match(reg,/finally \{endDrimeOverwrite\?\.\(\);\}/);
 assert.doesNotMatch(w,/x-hn-drime-cache-identity/);
});

test('Plan 71 cache-first: verified session derivative precedes local lookup and remote queue; no R2 migration UI; private index enabled',()=>{
 const g=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8'),v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 assert.match(g,/useDrimeSessionImage\(proof,isDrime\)/);
 assert.match(v,/useDrimeSessionImage\(verifiedDerivative,isDrime&&prepareLocal&&!offlineMode\)/);
 const hook=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 assert.match(hook,/const blob=memory.get\(\{key,size\}\)/);
 assert.match(hook,/return\(\)=>URL.revokeObjectURL\(url\)/);
 assert.match(g,/if \(!canReadLocal \|\| sessionUrl\) return/);
 assert.match(g,/sessionUrl \|\| \(!canReadLocal \? remoteSrc/);
 assert.match(g,/rootMargin:'500px'/);
 assert.match(v,/isDrime&&localMode==='online'&&!sessionUrl\?window.setTimeout/);
 assert.match(v,/cancelled \|\| previewExpired/);
 const row=readFileSync('src/features/drime/DrimeAccountRow.tsx','utf8'),w=readFileSync('worker/index.ts','utf8'),config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
 assert.doesNotMatch(row,/MIGRAR CATÁLOGO R2|PROBAR CATÁLOGO R2/);
 assert.doesNotMatch(w,/persistent-catalog|persistent-read-runtime|DRIME_READ_INDEX_MODE/);
 assert.equal(config.vars.DRIME_READ_INDEX_ENABLED,'1');
 assert.deepEqual(config.r2_buckets,[{binding:'DRIME_READ_INDEX',bucket_name:'havana-cloud-drime-read-index'}]);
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
 assert.deepEqual(await read(1000),{record:null,unavailable:false});assert.deepEqual(await read(1001),{record:null,unavailable:false});assert.equal(calls,1);
 await read(6000);assert.equal(calls,2);m.begin(key)();await read(6001);assert.equal(calls,3);
});


test('private persistent Drime read index: exact identity, conditional mutation fence and restart recovery',async()=>{
 const {DrimePersistentReadIndex}=await load('integrations/drime/read-catalog-memory.ts');
 const objects=new Map();let version=0,reads=0,writes=0;
 const bucket={get:async k=>{reads++;const o=objects.get(k);return o?{etag:o.etag,size:Buffer.byteLength(o.value),json:async()=>JSON.parse(o.value)}:null;},put:async(k,value,options)=>{writes++;const prior=objects.get(k);const cond=options.onlyIf;if('etagMatches'in cond?prior?.etag!==cond.etagMatches:!!prior)return null;const o={etag:String(++version),value};objects.set(k,o);return o;}};
 const index=new DrimePersistentReadIndex(bucket),key='drime:1';
 const record={key,storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100,mimeType:'image/jpeg',uploadedAt:'v1'};
 const initial=await index.observe(key);assert.deepEqual(initial,{etag:null,record:null,blocked:false});
 assert.equal(await index.publish(key,record,initial.etag),true);
 const warm=await new DrimePersistentReadIndex(bucket).observe(key);assert.deepEqual(warm.record,record);assert.equal(warm.blocked,false);
 assert.equal(await index.fence(key,warm.etag),true);
 assert.equal(await index.publish(key,record,warm.etag),false,'stale reader may not restore a fenced row');
 const blocked=await new DrimePersistentReadIndex(bucket).observe(key);assert.equal(blocked.record,null);assert.equal(blocked.blocked,true);
 assert.equal(await index.publish(key,{...record,trashedAt:'now'},blocked.etag),false);
 assert.equal(await index.publish(key,{...record,uploadedAt:'v2'},blocked.etag),true);
 assert.equal((await index.observe(key)).record.uploadedAt,'v2');
 assert.equal(await index.publish('google:1',record,null),false);
 assert.equal((await index.observe('google:1')).blocked,true);
 assert.equal(objects.size,1);assert.ok(reads>0&&writes>0);
});


test('persistent read-through survives SQL exhaustion and restart; a mutation fence cannot authorize stale bytes',async()=>{
 const {DrimeReadCatalogMemory,DrimePersistentReadIndex}=await load('integrations/drime/read-catalog-memory.ts');
 const objects=new Map();let serial=0,sql=0;
 const bucket={get:async k=>{const o=objects.get(k);return o?{etag:o.etag,size:Buffer.byteLength(o.value),json:async()=>JSON.parse(o.value)}:null;},put:async(k,value,{onlyIf})=>{const old=objects.get(k);if('etagMatches'in onlyIf?old?.etag!==onlyIf.etagMatches:!!old)return null;const o={etag:String(++serial),value};objects.set(k,o);return o;}};
 const index=new DrimePersistentReadIndex(bucket),key='drime:1';
 const item={key,storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100,mimeType:'image/jpeg',uploadedAt:'v1'};
 const warm=new DrimeReadCatalogMemory();warm.seed([item],1,warm.stamp,()=>true,1000);
 const quota=async()=>{sql++;throw Error('quota');};
 assert.deepEqual((await warm.read(key,1,()=>true,quota,()=>true,1001,index)).record,item);assert.equal(sql,0);
 const cold=new DrimeReadCatalogMemory();assert.equal((await cold.read('drime:missing',1,()=>true,quota,()=>true,2000,index)).unavailable,true);assert.equal(sql,1);
 assert.deepEqual((await cold.read(key,1,()=>true,quota,()=>true,2001,index)).record,item);assert.equal(sql,1);
 const end=cold.begin(key);await index.block(key);
 assert.equal((await cold.read(key,1,()=>true,quota,()=>true,2002,index)).unavailable,true);end();
 assert.equal((await new DrimeReadCatalogMemory().read(key,1,()=>true,quota,()=>true,2003,index)).unavailable,true);assert.equal(sql,2);
 const restored={...item,uploadedAt:'v2'};
 assert.deepEqual((await new DrimeReadCatalogMemory().read(key,1,()=>true,async()=>restored,()=>false,3000,index)).record,restored);
 assert.deepEqual((await index.observe(key)).record,restored);
});


test('isolated persistent index is gated and fences Drime mutations before catalog writes',()=>{
 const w=readFileSync('worker/index.ts','utf8');
 assert.match(w,/DRIME_READ_INDEX_ENABLED==='1'&&this.env.DRIME_READ_INDEX/);
 assert.match(w,/if\(key.startsWith\('drime:'\)\)await this.getDrimeReadIndex\(\)\?\.block\(key\)/);
 for(const [name,key] of [['restoreDrimeMedia','key'],['deleteDrimeMedia','key'],['finishDrimeDisplayPreview','key'],['recoverDrimeDisplayPreview',"'drime:'+id"],['registerMedia','record.key'],['updateMedia','record.key'],['deleteMedia','key'],['trashMediaFast','key'],['moveMedia','key'],['finishDrimeUpload',"'drime:'+id"]]){
  const start=w.indexOf('  async '+name+'('),end=w.indexOf('\n  }',start);assert.ok(start>=0&&end>start,name);
  const code=w.slice(start,end),fence=code.indexOf('await this.fenceDrimeReadIndex('+key+')');assert.ok(fence>=0,name+' missing fence');
  const mediaWrite=code.indexOf('await tx.put(MEDIA_PREFIX');if(mediaWrite>=0)assert.ok(fence<mediaWrite,name+' writes before fence');
 }
 assert.match(w,/this.getMedia\(key\),error=>classifyBootstrapStorageFailure\(error\)==='daily_quota',Date.now\(\),this.getDrimeReadIndex\(\)/);
});


test('initial certified Drime snapshot writes once, survives restart, and per-file fences always take priority',async()=>{
 const {DrimePersistentReadIndex,DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const objects=new Map();let writes=0,serial=0,sql=0;
 const bucket={get:async k=>{const o=objects.get(k);return o?{etag:o.etag,size:Buffer.byteLength(o.value),json:async()=>JSON.parse(o.value)}:null;},put:async(k,value,{onlyIf})=>{const old=objects.get(k);if('etagMatches'in onlyIf?old?.etag!==onlyIf.etagMatches:!!old)return null;writes++;const o={etag:String(++serial),value};objects.set(k,o);return o;}};
 const items=Array.from({length:100},(_,i)=>({key:'drime:'+i,storageProvider:'drime',accountId:'drime:primary',remoteId:String(i+1),remoteHash:'abc'+i,size:1024,mimeType:'image/jpeg',uploadedAt:'v1'}));
 const index=new DrimePersistentReadIndex(bucket);
 assert.equal(await index.seedInitial(items,()=>false),false);assert.equal(writes,0);
 assert.deepEqual(await Promise.all([index.seedInitial(items,()=>true),index.seedInitial(items,()=>true)]),[true,true]);assert.equal(writes,1);
 const restarted=new DrimePersistentReadIndex(bucket),memory=new DrimeReadCatalogMemory();
 const noSql=async()=>{sql++;throw Error('quota');};
 assert.deepEqual((await memory.read(items[99].key,1,()=>true,noSql,()=>true,1000,restarted)).record,items[99]);assert.equal(sql,0);
 const end=memory.begin(items[99].key);await restarted.block(items[99].key);end();
 const cold=new DrimePersistentReadIndex(bucket);
 assert.equal((await cold.lookup(items[99].key)).record,null);assert.equal((await cold.lookup(items[99].key)).blocked,true);
 assert.equal((await new DrimeReadCatalogMemory().read(items[99].key,1,()=>true,noSql,()=>true,1001,cold)).unavailable,true);assert.equal(sql,1);
 assert.deepEqual((await cold.lookup(items[98].key)).record,items[98]);
 const observed=await cold.observe(items[99].key);assert.equal(await cold.publish(items[99].key,{...items[99],uploadedAt:'v2'},observed.etag),true);
 assert.equal((await new DrimePersistentReadIndex(bucket).lookup(items[99].key)).record.uploadedAt,'v2');
 assert.equal(await cold.seedInitial(items,()=>true),true);assert.equal(writes,3);
});


test('R2 index misses are item scoped, so SQL quota does not pause indexed neighbors',async()=>{
 const {DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const m=new DrimeReadCatalogMemory();let reads=0;
 const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100,mimeType:'image/jpeg',uploadedAt:'v1'};
 const index={lookup:async key=>({etag:null,record:key===item.key?item:null,blocked:false})};
 const quota=async()=>{reads++;throw Error('quota');};
 assert.deepEqual(await m.read('drime:missing',1,()=>true,quota,()=>true,1000,index),{record:null,unavailable:true,scope:'item'});
 assert.deepEqual(await m.read('drime:missing2',1,()=>true,quota,()=>true,1001,index),{record:null,unavailable:true,scope:'item'});
 assert.equal(reads,1);
 assert.deepEqual(await m.read(item.key,1,()=>true,quota,()=>true,1002,index),{record:item,unavailable:false});
 assert.equal(reads,1);
});

test('Drime original path resolves the private index before SQL while Google path is unchanged',()=>{
 const w=readFileSync('worker/index.ts','utf8');
 const start=w.indexOf('const mediaContentMatch'),end=w.indexOf('const accessToken = await refreshGoogleAccessToken',start);
 const route=w.slice(start,end);assert.match(route,/if\(mediaKey.startsWith\('drime:'\)&&env.DRIME_READ_INDEX_ENABLED==='1'\)/);
 assert.match(route,/const resolved=await store.getDrimeReadableMedia\(mediaKey\)/);
 assert.match(route,/if\(resolved.unavailable\)return drimeCatalogUnavailableResponse\(resolved\)/);
 assert.match(route,/media=resolved.record\?\?await store.getMedia\(mediaKey\)/);
 assert.match(route,/else media = await store.getMedia\(mediaKey\)/);
 const repair=w.slice(w.indexOf('async listMedia()'),w.indexOf('async listTrashedMedia()'));
 assert.ok(repair.indexOf('await this.fenceDrimeReadIndex(record.key)')<repair.indexOf('await this.ctx.storage.put(Object.fromEntries(batch))'));
});
