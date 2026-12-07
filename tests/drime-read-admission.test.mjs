import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const load=async p=>import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync(p,'utf8'),{mode:'transform'})).toString('base64'));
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


test('authenticated Drime recovery can read only a previously seeded exact derivative when catalog quota fails',async()=>{
 const {seedDrimeEdgeThumbnail,DrimeCachedThumbnailRecovery}=await load('integrations/drime/edge-thumbnail.ts');
 const {drimeRecoveryCacheClaim}=await load('src/services/drime-thumbnail-memory.ts');
 const bytes=new Uint8Array([255,216,12,34,255,217]);
 const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
 const item={key:'drime:1e4cbca8-165f-4780-9cb7-fc4d8f2e4834',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'original',size:2000,mimeType:'image/jpeg',uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:bytes.length,sha256:sha}};
 const origin='https://example.test',entries=new Map();
 let puts=0,reads=0,provider=0,mode='quota';
 const cache={match:async k=>entries.get(k.url)?.clone(),put:async(k,v)=>{puts++;entries.set(k.url,v.clone());}};
 await seedDrimeEdgeThumbnail(cache,origin,item,Buffer.from(bytes).toString('base64'));
 const recovery=new DrimeCachedThumbnailRecovery();
 const live=async()=>{reads++;if(mode==='quota')throw Error('daily quota');if(mode==='other')throw Error('transient');if(mode==='missing')return null;if(mode==='trash')return {...item,trashedAt:'now'};return item;};
 const deliver=async()=>{provider++;return new Response('live');};
 const get=(r=item,now=1000,key=r.key,version=r.uploadedAt,claim=drimeRecoveryCacheClaim(r))=>
  recovery.read(cache,origin,key,version,claim||null,live,deliver,e=>e.message==='daily quota',now);
 let r=await get();assert.equal(r.status,200);assert.equal(r.headers.get('x-hn-drime-edge'),'RECOVERY');assert.equal(r.headers.get('cache-control'),'private, no-store');assert.deepEqual(new Uint8Array(await r.arrayBuffer()),bytes);
 assert.equal(reads,1);assert.equal(provider,0);
 r=await get(item,2000);assert.equal(r.status,200);assert.equal(reads,1);
 assert.equal((await get({...item,remoteHash:'different'},2000)).status,404);
 assert.equal((await get(item,2000,item.key,'v2')).status,400);
 assert.equal((await get(item,2000,'drime:2e4cbca8-165f-4780-9cb7-fc4d8f2e4834')).status,400);
 assert.equal((await get({...item,accountId:'other'},2000)).status,400);
 assert.equal((await get(item,2000,item.key,'v1','malformed')).status,400);
 assert.equal(reads,1);assert.equal(provider,0);assert.equal(puts,1);
 mode='missing';assert.equal((await get(item,62000)).status,404);assert.equal(reads,2);
 mode='trash';assert.equal((await get(item,63000)).status,404);assert.equal(provider,0);
 mode='other';assert.equal((await get(item,64000)).status,503);assert.equal(provider,0);
 mode='live';assert.equal(await (await get(item,65000)).text(),'live');assert.equal(provider,1);
 // No forged/corrupted cached response is accepted, even during outage.
 const [url,old]=[...entries][0];
 entries.set(url,new Response(new Uint8Array([255,216,99,99,255,217]),{headers:old.headers}));
 mode='quota';assert.equal((await get(item,66000)).status,404);assert.equal(provider,1);
 assert.equal(puts,1);
 const worker=readFileSync('worker/index.ts','utf8');
 assert.equal((worker.match(/drimeCachedThumbnailRecovery\.read\(/g)||[]).length,2);
 assert.ok(worker.indexOf('if (!authenticated) {')<worker.indexOf('drimeCachedThumbnailRecovery.read('));
 assert.match(worker,/mediaKey\.startsWith\('drime:'\)&&request\.headers\.has\('x-hn-drime-cache-identity'\)/);
 assert.match(worker,/url\.pathname\.startsWith\(DRIME_EDGE_PREFIX\)/);
});
