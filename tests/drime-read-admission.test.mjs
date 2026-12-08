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

test('server-owned Drime descriptor recovery rejects unknown, expired and invalidated records',async()=>{
 const {DrimeReadCatalogMemory}=await load('integrations/drime/read-catalog-memory.ts');
 const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100,mimeType:'image/jpeg',uploadedAt:'v1'};
 const mirror=new DrimeReadCatalogMemory(2,100000);let generation=1,stable=true,reads=0,mode='quota';
 const live=async()=>{reads++;if(mode==='quota')throw Error('quota');if(mode==='other')throw Error('other');if(mode==='trash')return {...item,trashedAt:'now'};return item;};
 const read=(key=item.key,now=1000)=>mirror.read(key,generation,()=>stable,live,e=>e.message==='quota',now);
 mirror.seed([item],generation,mirror.stamp,()=>stable,0);
 assert.deepEqual((await read()).record,item);assert.equal(reads,1);
 assert.deepEqual((await read(item.key,2000)).record,item);assert.equal(reads,1);
 assert.equal((await read('drime:unknown',2000)).unavailable,true);
 generation++;assert.equal((await read(item.key,2000)).unavailable,true);
 mirror.seed([item],generation,mirror.stamp,()=>stable,3000);
 const done=mirror.begin();assert.equal((await read(item.key,4000)).unavailable,true);done();
 assert.equal((await read(item.key,5000)).unavailable,true);
 mirror.seed([item],generation,mirror.stamp,()=>stable,6000);
 mode='trash';assert.deepEqual(await read(item.key,7000),{record:null,unavailable:false});
 mode='quota';assert.equal((await read(item.key,8000)).unavailable,true);
 mirror.seed([item],generation,mirror.stamp,()=>stable,9000);
 mode='other';assert.equal((await read(item.key,10000)).unavailable,true);
 mode='quota';assert.equal((await read(item.key,110000)).unavailable,true);
 const fresh=new DrimeReadCatalogMemory();assert.equal((await fresh.read(item.key,generation,()=>true,live,()=>true,1000)).unavailable,true);
 const w=readFileSync('worker/index.ts','utf8');
 assert.ok(w.indexOf('if (!authenticated) {')<w.indexOf('getDrimeReadableMedia(mediaKey)'));
 assert.equal((w.match(/getDrimeReadableMedia\(mediaKey\)/g)||[]).length,2);
 assert.equal((w.match(/const endReadMutation=this.drimeReadCatalog.begin\(\)/g)||[]).length,4);
 assert.doesNotMatch(w,/x-hn-drime-cache-identity/);
});

test('persistent Drime index serves verified photo, thumbnail and video range after restart without SQL or cache',async()=>{
 const {DrimePersistentReadIndex}=await load('integrations/drime/persistent-read-index.ts');
 const {deliverDrimeMedia,deliverDrimeThumbnail}=await load('integrations/drime/delivery.ts');
 const entries=new Map();let serial=0,reads=0,writes=0;
 const bucket={
  get:async key=>{reads++;const row=entries.get(key);return row?{httpEtag:row.etag,size:Buffer.byteLength(row.body),text:async()=>row.body}:null;},
  put:async(key,body,options)=>{
   writes++;const prior=entries.get(key);assert.equal(options.httpMetadata.cacheControl,'private, no-store');
   if(options.onlyIf.has('if-match')&&prior?.etag!==options.onlyIf.get('if-match'))return null;
   if(options.onlyIf.get('if-none-match')==='*'&&prior)return null;
   const etag='"'+(++serial)+'"';entries.set(key,{etag,body});return {httpEtag:etag};
  }
 };
 const photo={key:'drime:00000000-0000-4000-8000-000000000001',storageProvider:'drime',accountId:'drime:primary',accountEmail:'ignored',remoteId:'1',remoteHash:'photo',size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07T00:00:00Z',trashedAt:null,driveTrashed:false};
 const video={...photo,key:'drime:00000000-0000-4000-8000-000000000002',remoteId:'2',remoteHash:'video',size:10,mimeType:'video/mp4',name:'video.mp4'};
 const first=new DrimePersistentReadIndex(bucket);
 assert.equal(await first.seedMissing({...photo,refreshToken:'never-persist'}),true);
 assert.equal(await first.seedMissing(video),true);
 assert.equal(await first.seedMissing({...photo,remoteHash:'different'}),false);
 assert.ok([...entries.values()].every(x=>!x.body.includes('never-persist')&&!x.body.includes('ignored')));
 const restarted=new DrimePersistentReadIndex(bucket);
 let providerCalls=0;
 const provider={
  readMedia:async(hash,range)=>{
   providerCalls++;
   if(hash==='photo'){assert.equal(range,undefined);return new Response(Uint8Array.of(1,2,3,4),{headers:{'content-length':'4'}});}
   assert.equal(hash,'video');assert.equal(range,'bytes=3-5');
   return new Response(Uint8Array.of(3,4,5),{status:206,headers:{'content-length':'3','content-range':'bytes 3-5/10'}});
  },
  readThumbnail:async identity=>{providerCalls++;assert.equal(identity.remoteHash,'photo');return new Response(Uint8Array.of(255,216,255,217),{headers:{'content-type':'image/jpeg','content-length':'4'}});}
 };
 const before=writes;
 const p=await restarted.read(photo.key);assert.equal(p.state,'visible');
 const v=await restarted.read(video.key);assert.equal(v.state,'visible');
 const thumb=await deliverDrimeThumbnail(provider,p.record);assert.equal(thumb.status,200);assert.equal((await thumb.arrayBuffer()).byteLength,4);
 const original=await deliverDrimeMedia(provider,p.record,null,false);assert.equal(original.status,200);assert.deepEqual([...new Uint8Array(await original.arrayBuffer())],[1,2,3,4]);
 const range=await deliverDrimeMedia(provider,v.record,'bytes=3-5',false);assert.equal(range.status,206);assert.equal(range.headers.get('content-range'),'bytes 3-5/10');assert.deepEqual([...new Uint8Array(await range.arrayBuffer())],[3,4,5]);
 assert.equal(providerCalls,3);assert.equal(writes,before);
 // Competing mutation reservations cannot both win; the pending record
 // survives process termination and never authorizes a stale original.
 const locks=await Promise.all([first.begin(photo.key),restarted.begin(photo.key)]);
 const token=locks.find(Boolean);assert.equal(locks.filter(Boolean).length,1);
 const cold=new DrimePersistentReadIndex(bucket);
 assert.equal((await cold.read(photo.key)).state,'unavailable');
 assert.equal((await cold.read(video.key)).state,'visible');
 assert.equal(await cold.seedMissing(photo),false);
 assert.equal(await cold.finish(photo.key,crypto.randomUUID(),photo),false);
 assert.equal(await cold.finish(photo.key,token,null),true);
 assert.equal((await cold.read(photo.key)).state,'hidden');
 assert.equal(await cold.seedMissing(photo),false);
 assert.equal(await cold.finish(photo.key,token,photo),false);
 const restore=await cold.begin(photo.key);assert.ok(restore);
 assert.equal(await cold.finish(photo.key,restore,{...photo,trashedAt:'today'}),false);
 assert.equal((await cold.read(photo.key)).state,'unavailable');
 assert.equal(await cold.finish(photo.key,restore,photo),true);
 assert.equal((await cold.read(photo.key)).state,'visible');
 const unknown='drime:00000000-0000-4000-8000-000000000003';
 assert.equal((await cold.read(unknown)).state,'unavailable');
 assert.equal((await cold.read('google:1')).state,'unavailable');
 assert.equal(await cold.seedMissing({...photo,accountId:'google:1'}),false);
 const entry=[...entries.keys()].find(k=>k.endsWith(photo.key));entries.set(entry,{etag:'"corrupt"',body:'{"schema":1}'});
 assert.equal((await cold.read(photo.key)).state,'unavailable');
 assert.ok(reads>0);
});

test('gated Drime runtime routes only authenticated-owner Drime keys and fences canonical mutations',async()=>{
 const indexSrc=stripTypeScriptTypes(readFileSync('integrations/drime/persistent-read-index.ts','utf8'),{mode:'transform'});
 const indexUrl='data:text/javascript;base64,'+Buffer.from(indexSrc).toString('base64');
 const runtimeSrc=stripTypeScriptTypes(readFileSync('integrations/drime/persistent-read-runtime.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(indexUrl)),{mode:'transform'});
 const {withDrimeIndexedMutation,handleIndexedDrimeRead}=await import('data:text/javascript;base64,'+Buffer.from(runtimeSrc).toString('base64'));
 const {DrimePersistentReadIndex}=await import(indexUrl);
 const entries=new Map();let serial=0,storageCalls=0,canonicalReads=0,reported=0;
 const bucket={
  get:async key=>{storageCalls++;const v=entries.get(key);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},
  put:async(key,body,opts)=>{storageCalls++;const v=entries.get(key);
   if(opts.onlyIf.get('if-match')&&opts.onlyIf.get('if-match')!==v?.etag)return null;
   if(opts.onlyIf.get('if-none-match')==='*'&&v)return null;
   const etag='"'+(++serial)+'"';entries.set(key,{etag,body});return {httpEtag:etag};
  }
 };
 const key='drime:00000000-0000-4000-8000-000000000001';
 const item={key,storageProvider:'drime',accountId:'drime:primary',accountEmail:'',remoteId:'1',remoteHash:'photo',size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07T00:00:00Z',trashedAt:null,driveTrashed:false};
 const shadow={DRIME_READ_INDEX_MODE:'shadow',DRIME_READ_INDEX:bucket};
 const active={...shadow,DRIME_READ_INDEX_MODE:'active',DRIME_READ_INDEX_READY:'v1-verified'};
 const canonical=new Map();const read=async k=>{canonicalReads++;return canonical.get(k)??null;};
 const report=()=>{reported++;};
 const index=new DrimePersistentReadIndex(bucket);
 const mutate=(env,keys,action)=>withDrimeIndexedMutation(env,keys,action,read,report);
 assert.equal(await mutate({},[key],async()=>1),1);assert.equal(storageCalls,0);assert.equal(canonicalReads,0);
 assert.equal(await mutate(active,['google:1'],async()=>2),2);assert.equal(storageCalls,0);
 await assert.rejects(()=>mutate({DRIME_READ_INDEX_MODE:'shadow'},[key],async()=>{throw Error('must not run');}),/not_configured/);
 assert.equal(await mutate(shadow,[key],async()=>{assert.equal((await index.read(key)).state,'unavailable');canonical.set(key,item);return 'committed';}),'committed');
 assert.equal((await index.read(key)).state,'visible');assert.equal(canonicalReads,1);
 const delivery={thumbnail:async rec=>new Response(rec.remoteHash),display:async rec=>new Response(rec.drimeDisplayPreview.remoteHash),content:async(rec,range,attach)=>new Response(JSON.stringify({hash:rec.remoteHash,range,attach}))};
 const request=(path,headers={})=>new Request('https://example.test'+path,{headers});
 const route=(env,path,headers={})=>{const req=request(path,headers);return handleIndexedDrimeRead(env,req,new URL(req.url),delivery);};
 assert.equal(await route(shadow,'/api/media/'+key+'/content'),null);
 assert.equal(await route(active,'/api/media/google:1/content'),null);
 assert.equal((await route({...active,DRIME_READ_INDEX_READY:undefined},'/api/media/'+key+'/content')).status,503);
 assert.equal(await (await route(active,'/api/media/'+key+'/thumbnail')).text(),'photo');
 assert.deepEqual(await (await route(active,'/api/media/'+key+'/content?download=1',{range:'bytes=0-2'})).json(),{hash:'photo',range:'bytes=0-2',attach:true});
 assert.equal((await route(active,'/api/media/'+key+'/display')).status,404);
 assert.equal(canonicalReads,1,'zero SQL lookups for active reads');
 let entered=false;
 await mutate(active,[key],async()=>{entered=true;assert.equal((await route(active,'/api/media/'+key+'/preview')).status,503);canonical.set(key,{...item,trashedAt:'today'});});
 assert.ok(entered);assert.equal((await route(active,'/api/media/'+key+'/content')).status,404);
 await mutate(active,[key],async()=>canonical.set(key,item));
 assert.equal((await route(active,'/api/media/'+key+'/thumbnail')).status,200);
 await assert.rejects(()=>mutate(active,[key],async()=>{throw Error('uncertain SQL');}),/uncertain SQL/);
 assert.equal((await route(active,'/api/media/'+key+'/content')).status,503);
 assert.equal(await index.seedMissing(item),false);
 assert.equal(reported,0);
 const worker=readFileSync('worker/index.ts','utf8');
 assert.ok(worker.indexOf('if (!authenticated) {')<worker.indexOf('await handleIndexedDrimeRead('));
 assert.ok(worker.indexOf('await handleIndexedDrimeRead(')<worker.indexOf('const mediaContentMatch'));
 for(const name of ['registerMedia','updateMedia','deleteMedia','trashMediaFast','moveMedia','restoreDrimeMedia','deleteDrimeMedia','finishDrimeDisplayPreview','recoverDrimeDisplayPreview','finishDrimeUpload']){
  const start=worker.indexOf('  async '+name+'(');assert.ok(start>=0,name);
  const next=worker.indexOf('\n  async ',start+1);
  assert.match(worker.slice(start,next===-1?undefined:next),/this\.withDrimeIndexMutation/,name);
 }
});

test('bounded canonical backfill is create-only, counts hidden and malformed rows, and never overwrites a concurrent fence',async()=>{
 const indexUrl='data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('integrations/drime/persistent-read-index.ts','utf8'),{mode:'transform'})).toString('base64');
 const runtime=stripTypeScriptTypes(readFileSync('integrations/drime/persistent-read-runtime.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(indexUrl)),{mode:'transform'});
 const {seedDrimeCanonicalPage}=await import('data:text/javascript;base64,'+Buffer.from(runtime).toString('base64'));
 const {DrimePersistentReadIndex}=await import(indexUrl);
 const entries=new Map();let serial=0,fail=false;
 const bucket={
  get:async key=>{const v=entries.get(key);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},
  put:async(key,body,opts)=>{if(fail)throw Error('storage unavailable');const v=entries.get(key);if(opts.onlyIf.get('if-match')&&opts.onlyIf.get('if-match')!==v?.etag)return null;if(opts.onlyIf.get('if-none-match')==='*'&&v)return null;const etag='"'+(++serial)+'"';entries.set(key,{etag,body});return {httpEtag:etag};}
 };
 const mk=(n,patch={})=>({key:'drime:00000000-0000-4000-8000-'+String(n).padStart(12,'0'),storageProvider:'drime',accountId:'drime:primary',accountEmail:'',remoteId:String(n),remoteHash:'file'+n,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07T00:00:00Z',trashedAt:null,driveTrashed:false,...patch});
 const visible=mk(1),hidden=mk(2,{trashedAt:'today'}),pending=mk(3),malformed=mk(4,{key:'legacy'}),google={key:'google:1',accountId:'google:1'};
 const index=new DrimePersistentReadIndex(bucket);assert.ok(await index.begin(pending.key));
 const rows=[visible,hidden,pending,malformed,google].map(r=>['media:'+r.key,r]);
 const first=await seedDrimeCanonicalPage(index,rows,'media:');
 assert.deepEqual(first.counts,{createdVisible:1,createdHidden:1,verifiedVisible:0,verifiedHidden:0,pending:1,conflict:0,invalid:1,other:1});
 assert.equal(first.processed,5);assert.equal(first.interrupted,false);
 assert.equal((await index.read(hidden.key)).state,'hidden');
 const second=await seedDrimeCanonicalPage(index,rows,'media:');assert.equal(second.counts.verifiedVisible,1);assert.equal(second.counts.verifiedHidden,1);assert.equal(second.counts.pending,1);
 const stale=await seedDrimeCanonicalPage(index,[['media:'+hidden.key,{...hidden,trashedAt:null}]],'media:');
 assert.equal(stale.counts.conflict,1);assert.equal((await index.read(hidden.key)).state,'hidden');
 fail=true;
 const stopped=await seedDrimeCanonicalPage(index,[['media:'+google.key,google],['media:'+visible.key,visible]],'media:');assert.equal(stopped.processed,1);assert.equal(stopped.interrupted,true);assert.equal(stopped.lastCursor,'media:'+google.key);
 await assert.rejects(()=>seedDrimeCanonicalPage(index,Array(51).fill(rows[0]),'media:'),/page_too_large/);
 const worker=readFileSync('worker/index.ts','utf8');const method=worker.slice(worker.indexOf('  async backfillDrimeReadIndex('),worker.indexOf('  // Private account-level RPC for a bounded transfer audit'));
 assert.match(method,/limit:DRIME_BACKFILL_MAX_ROWS\+1/);assert.match(readFileSync('integrations/drime/persistent-backfill-policy.ts','utf8'),/DRIME_BACKFILL_MAX_ROWS=50/);assert.match(method,/startAfter:cursor/);assert.match(method,/DRIME_READ_INDEX_BACKFILL_ENABLED/);
 assert.ok(worker.indexOf('if (!authenticated) {')<worker.indexOf("url.pathname==='/api/storage/drime/read-index/backfill'"));
 const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
 assert.deepEqual(config.r2_buckets,[{binding:'DRIME_READ_INDEX',bucket_name:'havana-cloud-drime-read-index'}]);
 assert.equal(config.vars.DRIME_READ_INDEX_MODE,undefined);assert.equal(config.vars.DRIME_READ_INDEX_READY,undefined);assert.equal(config.vars.DRIME_READ_INDEX_BACKFILL_ENABLED,undefined);
});

test('partial Drime mutation reservation revalidates only owned keys before any canonical write and preserves HD routing',async()=>{
 const indexUrl='data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('integrations/drime/persistent-read-index.ts','utf8'),{mode:'transform'})).toString('base64');
 const runtime=stripTypeScriptTypes(readFileSync('integrations/drime/persistent-read-runtime.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(indexUrl)),{mode:'transform'});
 const {withDrimeIndexedMutation,handleIndexedDrimeRead}=await import('data:text/javascript;base64,'+Buffer.from(runtime).toString('base64'));
 const {DrimePersistentReadIndex}=await import(indexUrl);
 const entries=new Map();let serial=0,reported=0,mutations=0;
 const bucket={
  get:async key=>{const v=entries.get(key);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},
  put:async(key,body,opts)=>{const v=entries.get(key);if(opts.onlyIf.get('if-match')&&opts.onlyIf.get('if-match')!==v?.etag)return null;if(opts.onlyIf.get('if-none-match')==='*'&&v)return null;const etag='"'+(++serial)+'"';entries.set(key,{etag,body});return {httpEtag:etag};}
 };
 const mk=n=>({key:'drime:00000000-0000-4000-8000-'+String(n).padStart(12,'0'),storageProvider:'drime',accountId:'drime:primary',accountEmail:'',remoteId:String(n),remoteHash:'file'+n,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07T00:00:00Z',trashedAt:null,driveTrashed:false});
 const a=mk(1),b=mk(2),c=mk(3);
 const index=new DrimePersistentReadIndex(bucket);
 await index.seedMissing(a);await index.seedMissing(b);
 const other=await index.begin(b.key);assert.ok(other);
 const canonical={...a,folderKey:'new-folder',drimeDisplayPreview:{remoteId:'9',remoteHash:'hd',size:100,sha256:'a'.repeat(64),width:1600,height:1200}};
 const reads=[];
 const env={DRIME_READ_INDEX_MODE:'active',DRIME_READ_INDEX_READY:'v1-verified',DRIME_READ_INDEX:bucket};
 const operation=keys=>withDrimeIndexedMutation(env,keys,async()=>{mutations++;},async key=>{reads.push(key);if(key===a.key)return canonical;if(key===c.key)throw Error('SQL unavailable');throw Error('not our token');},()=>reported++);
 await assert.rejects(()=>operation([a.key,b.key]),/mutation_pending/);
 assert.equal(mutations,0);assert.deepEqual(reads,[a.key]);assert.equal(reported,0);
 const restored=await index.read(a.key);assert.equal(restored.state,'visible');assert.equal(restored.record.folderKey,'new-folder');
 assert.equal((await index.read(b.key)).state,'unavailable');
 const req=new Request('https://example.test/api/media/'+a.key+'/display');
 let hd=0;
 const response=await handleIndexedDrimeRead(env,req,new URL(req.url),{thumbnail:async()=>assert.fail('wrong derivative'),content:async()=>assert.fail('original'),display:async rec=>{hd++;return new Response(rec.drimeDisplayPreview.remoteHash);}});
 assert.equal(await response.text(),'hd');assert.equal(hd,1);assert.deepEqual(reads,[a.key]);
 await assert.rejects(()=>operation([c.key,b.key]),/mutation_pending/);
 assert.equal(reported,1);assert.equal((await index.read(c.key)).state,'unavailable');assert.equal(mutations,0);
 assert.equal(await index.finish(b.key,other,b),true);
 const worker=readFileSync('worker/index.ts','utf8');assert.match(worker,/display:media=>deliverDrimeEdgeThumbnail[^\n]+readDrimeDisplay\(media\)/);
});

test('D16 stages deterministic bounded Drime catalog pages with only referenced shared folders and no Google files',async()=>{
 const indexUrl='data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('integrations/drime/persistent-read-index.ts','utf8'),{mode:'transform'})).toString('base64');
 const code=stripTypeScriptTypes(readFileSync('integrations/drime/persistent-catalog-stage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(indexUrl)),{mode:'transform'});
 const {buildDrimeCatalogStage,stageDrimeCatalogPage,DRIME_CATALOG_PAGE_LIMIT,DRIME_CATALOG_PAGE_BYTES}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const rev='00000000-0000-4000-8000-000000000000';
 const mk=(n,patch={})=>({key:'drime:00000000-0000-4000-8000-'+String(n).padStart(12,'0'),storageProvider:'drime',accountId:'drime:primary',accountEmail:'private',remoteId:String(n),remoteHash:'file'+n,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:'child',uploadedAt:'2026-12-07T00:00:00Z',...patch});
 const root={key:'root',name:'Root',parentKey:null,createdAt:'2026-12-07',sourceAccountId:'google-secret'};
 const child={...root,key:'child',name:'Child',parentKey:'root',sortOrder:2};
 const unused={...root,key:'unused'};
 const records=Array.from({length:1000},(_,i)=>mk(i+1));
 const extra=[mk(1001,{trashedAt:'today'}),mk(1002,{driveTrashed:true}),{key:'google:1',accountId:'g1',storageProvider:'google-drive',name:'never include'}];
 const one=await buildDrimeCatalogStage(rev,[...records,...extra],[root,child,unused]);
 const two=await buildDrimeCatalogStage(rev,[...records].reverse(),[child,root,unused]);
 assert.deepEqual(one,two);
 assert.equal(one.manifest.media,1000);assert.equal(one.manifest.folders,2);
 assert.equal(one.manifest.scope,'drime-referenced-folders');
 assert.ok(one.pages.every(p=>p.rows.length<=DRIME_CATALOG_PAGE_LIMIT));
 assert.ok(one.manifest.pages.every(p=>p.bytes<=DRIME_CATALOG_PAGE_BYTES));
 assert.equal(one.pages.flatMap(p=>p.rows).length,1002);
 assert.doesNotMatch(JSON.stringify(one),/google-secret|never include|accountEmail":"private|"unused"/);
 const entries=new Map();let writes=0,reads=0;
 const bucket={put:async(k,v,o)=>{writes++;assert.equal(o.onlyIf.get('if-none-match'),'*');if(entries.has(k))return null;entries.set(k,v);return {};},get:async k=>{reads++;const v=entries.get(k);return v?{size:Buffer.byteLength(v),text:async()=>v,httpEtag:'"x"'}:null;}};
 assert.equal(await stageDrimeCatalogPage(bucket,one.manifest,one.pages[0]),'created');
 assert.equal(await stageDrimeCatalogPage(bucket,one.manifest,one.pages[0]),'verified');
 assert.equal(writes,2);assert.equal(reads,1);assert.equal(entries.size,1);
 await assert.rejects(()=>stageDrimeCatalogPage(bucket,one.manifest,{...one.pages[0],rows:one.pages[0].rows.slice().reverse()}),/digest/);
 assert.equal(writes,2);
 await assert.rejects(()=>buildDrimeCatalogStage(rev,[mk(1),mk(1)],[root,child]),/duplicate/);
 await assert.rejects(()=>buildDrimeCatalogStage(rev,[mk(1)],[child]),/missing/);
 await assert.rejects(()=>buildDrimeCatalogStage(rev,[mk(1)],[{...root,parentKey:'child'},child]),/chain/);
 await assert.rejects(()=>buildDrimeCatalogStage(rev,[mk(1,{remoteHash:''})],[root,child]),/invalid_drime_catalog_media/);
 const empty=await buildDrimeCatalogStage(rev,[],[root,child]);assert.equal(empty.manifest.media,0);assert.equal(empty.pages.length,0);
});

test('D16 catalog staging session stops on revision/generation drift, stages one page at a time and never publishes a live pointer',async()=>{
 const indexUrl='data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('integrations/drime/persistent-read-index.ts','utf8'),{mode:'transform'})).toString('base64');
 const code=stripTypeScriptTypes(readFileSync('integrations/drime/persistent-catalog-stage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(indexUrl)),{mode:'transform'});
 const {DrimeCatalogStageSessionOwner}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 let rev='00000000-0000-4000-8000-000000000000',generation=0,mutateOnWrite=false,reads=0;
 const items=Array.from({length:101},(_,i)=>({key:'drime:00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),storageProvider:'drime',accountId:'drime:primary',accountEmail:'',remoteId:String(i+1),remoteHash:'file'+i,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07'}));
 const snapshot=async()=>{reads++;return {revision:rev,items,folders:[]};};
 const current=async(r,g)=>r===rev&&g===generation;
 const entries=new Map();
 const bucket={put:async(k,v,o)=>{assert.equal(o.onlyIf.get('if-none-match'),'*');if(mutateOnWrite){generation++;mutateOnWrite=false;}if(entries.has(k))return null;entries.set(k,v);return {};},get:async k=>{const v=entries.get(k);return v?{size:Buffer.byteLength(v),text:async()=>v,httpEtag:'"x"'}:null;}};
 const owner=new DrimeCatalogStageSessionOwner();
 const start=()=>owner.start(snapshot,()=>generation,current);
 const a=await start();assert.equal(a.status,'started');assert.equal(a.pages,2);
 assert.equal((await start()).status,'busy');assert.equal(reads,1);
 assert.equal((await owner.step(bucket,crypto.randomUUID(),current)).status,'unknown');
 assert.equal(entries.size,0);
 const first=await owner.step(bucket,a.token,current);assert.equal(first.status,'page');assert.equal(entries.size,1);
 mutateOnWrite=true;
 assert.equal((await owner.step(bucket,a.token,current)).status,'stale');
 assert.equal((await owner.step(bucket,a.token,current)).status,'unknown');
 assert.ok([...entries.keys()].every(k=>!k.includes('/manifest/')));
 rev='00000000-0000-4000-8000-000000000001';
 const b=await start();assert.equal(b.status,'started');
 assert.equal((await owner.step(bucket,b.token,current)).completed,1);
 assert.equal((await owner.step(bucket,b.token,current)).completed,2);
 const done=await owner.step(bucket,b.token,current);assert.equal(done.status,'staged');assert.equal(done.media,101);assert.match(done.sha256,/^[a-f0-9]{64}$/);
 assert.equal([...entries.keys()].filter(k=>k.includes('/manifest/')).length,1);
 assert.ok([...entries.keys()].every(k=>k.startsWith('drime-read/v1/catalog-stage/')));
 const cold=new DrimeCatalogStageSessionOwner();assert.equal((await cold.step(bucket,b.token,current)).status,'unknown');
 const worker=readFileSync('worker/index.ts','utf8');
 assert.ok(worker.indexOf('if (!authenticated) {')<worker.indexOf("url.pathname==='/api/storage/drime/catalog-stage'"));
 assert.match(worker,/this\.drimeCatalogStage\.start\(\(\)=>this\.readCertifiedCatalogSnapshot\(\)/);
 assert.equal((worker.match(/\.stageDrimeCatalog\(/g)||[]).length,1);
});

test('D16 durable catalog head denies stale publication and remains invalidated across restart',async()=>{
 const {DrimeCatalogHead}=await load('integrations/drime/persistent-catalog-head.ts');
 const entries=new Map();let serial=0;
 const bucket={get:async k=>{const v=entries.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},
 put:async(k,body,o)=>{const v=entries.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;entries.set(k,{body,etag:'"'+(++serial)+'"'});return {};}};
 const a=new DrimeCatalogHead(bucket),b=new DrimeCatalogHead(bucket);
 const ptr={revision:'00000000-0000-4000-8000-000000000001',sha256:'a'.repeat(64)};
 assert.equal(await a.read(),null);
 const start=await a.capture();assert.ok(start);
 assert.equal(await a.publish(start,ptr),true);
 const current=await b.read();assert.deepEqual(current.pointer,ptr);
 const staleBuilder=await a.capture();
 const wins=await Promise.all([a.begin(),b.begin()]);assert.equal(wins.filter(Boolean).length,1);
 const token=wins.find(Boolean);
 const cold=new DrimeCatalogHead(bucket);
 assert.equal(await cold.read(),null);assert.equal(await cold.capture(),null);
 assert.equal(await cold.stillCurrent(current.epoch),false);
 assert.equal(await cold.publish(staleBuilder,ptr),false);
 assert.equal(await cold.finish(crypto.randomUUID()),false);
 assert.equal(await cold.finish(token),true);
 assert.equal(await cold.read(),null);assert.equal(await cold.publish(staleBuilder,ptr),false);
 const latest=await cold.capture();assert.ok(latest);
 const next={...ptr,revision:'00000000-0000-4000-8000-000000000002'};
 assert.equal(await cold.publish(latest,next),true);
 assert.deepEqual((await a.read()).pointer,next);
 assert.equal(await a.publish(latest,ptr),false);
 const key=[...entries.keys()][0];entries.set(key,{etag:'"bad"',body:'{"schema":1}'});
 assert.equal(await a.read(),null);await assert.rejects(()=>a.begin(),/invalid_drime_catalog_head/);
});

test('D16 incremental catalog changes write one object, survive restart and reject stale writer or corrupt chain',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const indexUrl=url(readFileSync('integrations/drime/persistent-read-index.ts','utf8'));
 const headUrl=url(readFileSync('integrations/drime/persistent-catalog-head.ts','utf8'));
 const stageUrl=url(readFileSync('integrations/drime/persistent-catalog-stage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(indexUrl)));
 const code=readFileSync('integrations/drime/persistent-catalog-delta.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(indexUrl)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl));
 const {buildDrimeCatalogDelta,stageDrimeCatalogDelta,readDrimeCatalogDeltaChain}=await import(url(code));
 const {DrimeCatalogHead}=await import(headUrl);
 const objects=new Map();let serial=0,writes=0;
 const bucket={get:async k=>{const v=objects.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},put:async(k,body,o)=>{writes++;const v=objects.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;objects.set(k,{body,etag:'"'+(++serial)+'"'});return {};}};
 const revision=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const root={revision:revision(1),sha256:'a'.repeat(64)};
 const head=new DrimeCatalogHead(bucket);assert.ok(await head.publish(await head.capture(),root));
 const media={key:'drime:'+revision(8),storageProvider:'drime',accountId:'drime:primary',accountEmail:'private',remoteId:'8',remoteHash:'file8',size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07'};
 const token=await head.begin();assert.equal(await head.read(),null);
 const before=writes;
 const next=await stageDrimeCatalogDelta(bucket,root,revision(2),[{kind:'media',key:media.key,record:media}]);
 assert.equal(writes-before,1);assert.equal(next.depth,1);
 assert.equal(await head.finishIncremental(crypto.randomUUID(),root,next),false);
 assert.equal(await head.finishIncremental(token,{...root,sha256:'b'.repeat(64)},next),false);
 assert.equal(await head.finishIncremental(token,root,next),true);
 const cold=new DrimeCatalogHead(bucket);assert.deepEqual((await cold.read()).pointer,next);
 const token2=await cold.begin();
 const removed=await stageDrimeCatalogDelta(bucket,next,revision(3),[{kind:'media',key:media.key,record:null}]);
 assert.equal(await cold.finishIncremental(token2,next,removed),true);
 const chain=await readDrimeCatalogDeltaChain(bucket,removed);
 assert.deepEqual(chain.base,root);assert.equal(chain.deltas.length,2);
 assert.equal(chain.deltas[0].changes[0].record.accountEmail,'');
 assert.equal(chain.deltas[1].changes[0].record,null);
 await assert.rejects(()=>buildDrimeCatalogDelta(removed,revision(4),[{kind:'media',key:'google:1',record:null}]),/invalid_drime_delta_media/);
 await assert.rejects(()=>buildDrimeCatalogDelta({...removed,depth:32},revision(4),[{kind:'media',key:media.key,record:null}]),/invalid_drime_catalog_delta/);
 const k=[...objects.keys()].find(k=>k.includes('/catalog-delta/')&&k.endsWith(next.sha256));
 objects.set(k,{body:'{}',etag:'"bad"'});
 await assert.rejects(()=>readDrimeCatalogDeltaChain(bucket,removed),/digest/);
});

test('D16 cold catalog materialization verifies pages, deltas, folder graph and current head without SQL or writes',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const idx=url(readFileSync('integrations/drime/persistent-read-index.ts','utf8'));
 const headUrl=url(readFileSync('integrations/drime/persistent-catalog-head.ts','utf8'));
 const stageUrl=url(readFileSync('integrations/drime/persistent-catalog-stage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)));
 const deltaUrl=url(readFileSync('integrations/drime/persistent-catalog-delta.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)));
 const code=readFileSync('integrations/drime/persistent-catalog-reader.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)).replace("'./persistent-catalog-delta'",JSON.stringify(deltaUrl));
 const {readDrimePersistentCatalog}=await import(url(code));
 const {DrimeCatalogHead}=await import(headUrl);
 const {buildDrimeCatalogStage,stageDrimeCatalogPage,catalogDigest}=await import(stageUrl);
 const {stageDrimeCatalogDelta}=await import(deltaUrl);
 const entries=new Map();let serial=0,reads=0,writes=0,race=false;
 const bucket={get:async k=>{reads++;const v=entries.get(k);if(race&&k.includes('/manifest/')){race=false;await new DrimeCatalogHead(bucket).begin();}return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},
 put:async(k,body,o)=>{writes++;const v=entries.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;entries.set(k,{body,etag:'"'+(++serial)+'"'});return {};}};
 const rev=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const mk=n=>({key:'drime:'+rev(n),storageProvider:'drime',accountId:'drime:primary',accountEmail:'private',remoteId:String(n),remoteHash:'file'+n,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:'child',uploadedAt:'2026-12-07'});
 const root={key:'root',name:'Root',parentKey:null,createdAt:'2026-12-07'},child={...root,key:'child',name:'Child',parentKey:'root'};
 const items=Array.from({length:1000},(_,i)=>mk(i+1));
 const stage=await buildDrimeCatalogStage(rev(2001),items,[root,child]);
 for(const page of stage.pages)await stageDrimeCatalogPage(bucket,stage.manifest,page);
 const raw=JSON.stringify(stage.manifest),base={revision:rev(2001),sha256:await catalogDigest(raw)};
 const manifestKey='drime-read/v1/catalog-stage/'+base.revision+'/manifest/'+base.sha256;
 await bucket.put(manifestKey,raw,{onlyIf:new Headers({'if-none-match':'*'})});
 const head=new DrimeCatalogHead(bucket);assert.ok(await head.publish(await head.capture(),base));
 const before=writes;reads=0;
 const first=await readDrimePersistentCatalog(bucket);
 assert.equal(first.items.length,1000);assert.equal(first.folders.length,2);
 assert.equal(reads,stage.pages.length+3);assert.equal(writes,before);
 const token=await head.begin();
 assert.equal(await readDrimePersistentCatalog(bucket),null);
 const next=await stageDrimeCatalogDelta(bucket,base,rev(2002),[{kind:'media',key:items[0].key,record:null},{kind:'media',key:items[1].key,record:{...items[1],folderKey:null}}]);
 assert.ok(await head.finishIncremental(token,base,next));
 const second=await readDrimePersistentCatalog(bucket);assert.equal(second.items.length,999);
 assert.equal(second.items.find(x=>x.key===items[1].key).folderKey,null);
 assert.ok(!second.items.some(x=>x.key===items[0].key));
 const pageKey=[...entries.keys()].find(k=>k.includes('/catalog-stage/')&&!k.includes('/manifest/'));
 const saved=entries.get(pageKey);entries.delete(pageKey);
 assert.equal(await readDrimePersistentCatalog(bucket),null);entries.set(pageKey,saved);
 const tok2=await head.begin();
 const bad=await stageDrimeCatalogDelta(bucket,next,rev(2003),[{kind:'folder',key:'root',record:{...root,parentKey:'child'}}]);
 assert.ok(await head.finishIncremental(tok2,next,bad));
 assert.equal(await readDrimePersistentCatalog(bucket),null);
 assert.ok(await head.publish(await head.capture(),base));
 race=true;assert.equal(await readDrimePersistentCatalog(bucket),null);
});

test('D16 media mutation projects confirmed rows once, includes ancestor chain and leaves uncertain writes fenced',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const idx=url(readFileSync('integrations/drime/persistent-read-index.ts','utf8'));
 const headUrl=url(readFileSync('integrations/drime/persistent-catalog-head.ts','utf8'));
 const stageUrl=url(readFileSync('integrations/drime/persistent-catalog-stage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)));
 const deltaUrl=url(readFileSync('integrations/drime/persistent-catalog-delta.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)));
 const code=readFileSync('integrations/drime/persistent-catalog-mutation.ts','utf8').replace("'./persistent-catalog-head'",JSON.stringify(headUrl)).replace("'./persistent-catalog-delta'",JSON.stringify(deltaUrl));
 const {planDrimeMediaCatalogChanges,withDrimeMediaCatalogMutation}=await import(url(code));
 const {DrimeCatalogHead}=await import(headUrl);
 const {readDrimeCatalogDeltaChain}=await import(deltaUrl);
 const rev=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const mk=n=>({key:'drime:'+rev(n),storageProvider:'drime',accountId:'drime:primary',accountEmail:'',remoteId:String(n),remoteHash:'file'+n,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:'child',uploadedAt:'2026-12-07'});
 const a=mk(1),b=mk(2),root={key:'root',name:'Root',parentKey:null,createdAt:'2026-12-07'},child={...root,key:'child',parentKey:'root'};
 const folders=new Map([['root',root],['child',child]]);
 let folderReads=0,canonicalReads=0,reports=0;
 const readFolder=async k=>{folderReads++;return folders.get(k)??null;};
 const canonical=new Map([[a.key,a],[b.key,b]]);
 const read=async k=>{canonicalReads++;return canonical.get(k)??null;};
 const projected=await planDrimeMediaCatalogChanges([a.key,b.key],canonical,readFolder);
 assert.equal(projected.length,4);assert.equal(folderReads,2);
 await assert.rejects(()=>planDrimeMediaCatalogChanges([a.key],new Map(),readFolder),/unsettled/);
 const objects=new Map();let serial=0;
 const bucket={get:async k=>{const v=objects.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},put:async(k,body,o)=>{const v=objects.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;objects.set(k,{body,etag:'"'+(++serial)+'"'});return {};}};
 const head=new DrimeCatalogHead(bucket),base={revision:rev(100),sha256:'a'.repeat(64)};
 assert.ok(await head.publish(await head.capture(),base));
 const run=(execute,keys=[a.key,b.key])=>withDrimeMediaCatalogMutation(bucket,keys,execute,read,readFolder,()=>reports++);
 folderReads=0;
 assert.equal(await run(async get=>{assert.equal(await head.read(),null);await get(a.key);await get(b.key);return 'committed';}),'committed');
 assert.equal(canonicalReads,2);assert.equal(folderReads,2);assert.equal(reports,0);
 const next=(await head.read()).pointer;
 const chain=await readDrimeCatalogDeltaChain(bucket,next);
 assert.equal(chain.deltas[0].changes.length,4);
 assert.equal(await run(async(get,report)=>{await get(a.key);report();return 'confirmed';},[a.key]),'confirmed');
 assert.equal(await head.read(),null);assert.equal(reports,1);
 assert.ok(await head.publish(await head.capture(),base));
 await assert.rejects(()=>run(async()=>{throw Error('ambiguous commit');}),/ambiguous/);
 assert.equal(await head.read(),null);assert.equal(await head.capture(),null);
 assert.equal(await run(async()=>42,['google:1']),42);
 const worker=readFileSync('worker/index.ts','utf8');assert.match(worker,/DRIME_CATALOG_WRITE_ENABLED==='1'/);
 assert.match(worker,/\(canonical,notify\)=>withDrimeIndexedMutation\(this.env,keys,write,canonical,notify\)/);
});

test('D16 shared folders are fenced by the same head and only confirmed changes are projected',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const idx=url(readFileSync('integrations/drime/persistent-read-index.ts','utf8'));
 const headUrl=url(readFileSync('integrations/drime/persistent-catalog-head.ts','utf8'));
 const stageUrl=url(readFileSync('integrations/drime/persistent-catalog-stage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)));
 const deltaUrl=url(readFileSync('integrations/drime/persistent-catalog-delta.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)));
 const code=readFileSync('integrations/drime/persistent-catalog-mutation.ts','utf8').replace("'./persistent-catalog-head'",JSON.stringify(headUrl)).replace("'./persistent-catalog-delta'",JSON.stringify(deltaUrl));
 const {planDrimeFolderCatalogChanges,withDrimeFolderCatalogMutation}=await import(url(code));
 const {DrimeCatalogHead}=await import(headUrl);
 const {readDrimeCatalogDeltaChain}=await import(deltaUrl);
 const root={key:'root',name:'Root',parentKey:null,createdAt:'2026-12-07'},child={...root,key:'child',name:'Child',parentKey:'root'};
 const rows=new Map([['root',root],['child',child]]);let reads=0;
 const read=async key=>{reads++;return rows.get(key)??null;};
 assert.equal((await planDrimeFolderCatalogChanges(['child','root'],read)).length,2);assert.equal(reads,2);
 rows.set('root',{...root,parentKey:'child'});
 await assert.rejects(()=>planDrimeFolderCatalogChanges(['child'],read),/cycle/);rows.set('root',root);
 const objects=new Map();let serial=0,reports=0;
 const bucket={get:async k=>{const v=objects.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},put:async(k,body,o)=>{const v=objects.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;objects.set(k,{body,etag:'"'+(++serial)+'"'});return {};}};
 const head=new DrimeCatalogHead(bucket),base={revision:'00000000-0000-4000-8000-000000000100',sha256:'a'.repeat(64)};
 assert.ok(await head.publish(await head.capture(),base));
 const run=fn=>withDrimeFolderCatalogMutation(bucket,fn,read,()=>reports++);
 const first=await head.read();reads=0;
 assert.equal(await run(async()=>{assert.equal(await head.read(),null);return 0;}),0);
 assert.equal(reads,0);assert.deepEqual((await head.read()).pointer,base);assert.equal(await head.stillCurrent(first.epoch),false);
 await run(async touch=>{assert.equal(await head.begin(),null);rows.set('child',{...child,name:'Renamed'});touch('child');touch('child');});
 const next=(await head.read()).pointer;assert.equal(next.depth,1);assert.equal(reads,2);
 const chain=await readDrimeCatalogDeltaChain(bucket,next);assert.equal(chain.deltas[0].changes.find(c=>c.key==='child').record.name,'Renamed');
 await run(async touch=>{rows.delete('child');touch('child');});
 assert.equal((await readDrimeCatalogDeltaChain(bucket,(await head.read()).pointer)).deltas[1].changes[0].record,null);
 await assert.rejects(()=>run(async()=>{throw Error('uncertain folder write');}),/uncertain/);
 assert.equal(await head.read(),null);assert.equal(await head.capture(),null);assert.equal(reports,0);
 const w=readFileSync('worker/index.ts','utf8');
 for(const name of ['registerFolder','updateFolder','updateFolders','deleteFolders','syncDriveBatch','finishDriveSync']){
  const at=w.indexOf('  async '+name+'('),end=w.indexOf('\n  async ',at+1),method=w.slice(at,end<0?undefined:end);
  assert.match(method,/withSharedFolderCatalogMutation\(async touch=>/);assert.match(method,/touch\(/);
 }
});

test('D16 explicit shadow recovery excludes active mutations and reconciles only pending canonical keys without restoring old head',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const idx=url(readFileSync('integrations/drime/persistent-read-index.ts','utf8'));
 const headUrl=url(readFileSync('integrations/drime/persistent-catalog-head.ts','utf8'));
 const code=readFileSync('integrations/drime/persistent-catalog-recovery.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl));
 const {DrimeCatalogRecoveryOwner}=await import(url(code));
 const {DrimePersistentReadIndex}=await import(idx);
 const {DrimeCatalogHead}=await import(headUrl);
 const entries=new Map();let serial=0,reads=0;
 const bucket={get:async k=>{const v=entries.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},put:async(k,body,o)=>{const v=entries.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;entries.set(k,{body,etag:'"'+(++serial)+'"'});return {};}};
 const rev=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const mk=n=>({key:'drime:'+rev(n),storageProvider:'drime',accountId:'drime:primary',accountEmail:'',remoteId:String(n),remoteHash:'file'+n,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07'});
 const a=mk(1),b=mk(2),c=mk(3),d=mk(4);
 const index=new DrimePersistentReadIndex(bucket),head=new DrimeCatalogHead(bucket);
 for(const x of [a,b,c])assert.ok(await index.begin(x.key));
 assert.ok(await index.seedMissing(d));
 const old={revision:rev(10),sha256:'a'.repeat(64)};
 assert.ok(await head.publish(await head.capture(),old));assert.ok(await head.begin());
 const owner=new DrimeCatalogRecoveryOwner();
 let release;const running=owner.mutation(()=>new Promise(r=>release=r));
 const read=async k=>{reads++;if(k===a.key)return a;if(k===b.key)return {...b,trashedAt:'today'};if(k===c.key)throw Error('SQL quota');throw Error('nonpending read');};
 assert.equal((await owner.recover(bucket,[a.key],read)).status,'busy');assert.equal(reads,0);
 release();await running;
 const result=await owner.recover(bucket,[a.key,b.key,c.key,d.key,a.key],async k=>{
  await assert.rejects(()=>owner.mutation(async()=>assert.fail('concurrent mutation')),/recovery_busy/);
  return read(k);
 });
 assert.deepEqual(result,{status:'reconciled',counts:{visible:1,hidden:1,unchanged:1,conflict:0,failed:1},catalog:'dirty'});
 assert.equal(reads,3);assert.equal(await head.read(),null);assert.ok(await head.capture());
 assert.equal((await index.read(a.key)).state,'visible');assert.equal((await index.read(b.key)).state,'hidden');assert.equal((await index.read(c.key)).state,'unavailable');assert.equal((await index.read(d.key)).state,'visible');
 assert.equal((await owner.recover(bucket,['google:1'],read)).status,'invalid');
 const worker=readFileSync('worker/index.ts','utf8');
 assert.ok(worker.indexOf('if (!authenticated) {')<worker.indexOf("url.pathname==='/api/storage/drime/catalog-reconcile'"));
 assert.match(worker,/DRIME_CATALOG_RECOVERY_ENABLED!=='1'/);
 assert.match(worker,/drimeCatalogRecovery\.mutation\(execute\)/);
 assert.match(worker,/drimeCatalogRecovery\.mutation\(\(\)=>withDrimeFolderCatalogMutation/);
});

test('D16 bounded compaction preserves verified catalog and rejects concurrent writer without SQL',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const idx=url(readFileSync('integrations/drime/persistent-read-index.ts','utf8'));
 const headUrl=url(readFileSync('integrations/drime/persistent-catalog-head.ts','utf8'));
 const stageUrl=url(readFileSync('integrations/drime/persistent-catalog-stage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)));
 const deltaUrl=url(readFileSync('integrations/drime/persistent-catalog-delta.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)));
 const readerUrl=url(readFileSync('integrations/drime/persistent-catalog-reader.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)).replace("'./persistent-catalog-delta'",JSON.stringify(deltaUrl)));
 const {DrimeCatalogCompactionOwner,DRIME_COMPACT_MIN_DEPTH}=await import(url(readFileSync('integrations/drime/persistent-catalog-compaction.ts','utf8').replace("'./persistent-catalog-head'",JSON.stringify(headUrl)).replace("'./persistent-catalog-reader'",JSON.stringify(readerUrl)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl))));
 const {DrimeCatalogHead}=await import(headUrl);
 const {buildDrimeCatalogStage,stageDrimeCatalogPage,catalogDigest}=await import(stageUrl);
 const {stageDrimeCatalogDelta}=await import(deltaUrl);
 const {readDrimePersistentCatalog}=await import(readerUrl);
 const rev=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const mk=n=>({key:'drime:'+rev(n),storageProvider:'drime',accountId:'drime:primary',accountEmail:'',remoteId:String(n),remoteHash:'file'+n,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07'});
 const entries=new Map();let serial=0,reads=0,writes=0;
 const bucket={get:async k=>{reads++;const v=entries.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},put:async(k,body,o)=>{writes++;const v=entries.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;entries.set(k,{body,etag:'"'+(++serial)+'"'});return {};}};
 const head=new DrimeCatalogHead(bucket);
 const items=Array.from({length:1000},(_,i)=>mk(i+1));
 const stage=await buildDrimeCatalogStage(rev(30000),items,[]);
 for(const page of stage.pages)await stageDrimeCatalogPage(bucket,stage.manifest,page);
 const raw=JSON.stringify(stage.manifest),base={revision:rev(30000),sha256:await catalogDigest(raw)};
 await bucket.put('drime-read/v1/catalog-stage/'+base.revision+'/manifest/'+base.sha256,raw,{onlyIf:new Headers({'if-none-match':'*'})});
 assert.ok(await head.publish(await head.capture(),base));
 const compact=new DrimeCatalogCompactionOwner();
 assert.equal((await compact.start(bucket)).status,'not_needed');
 let pointer=base;
 for(let n=0;n<DRIME_COMPACT_MIN_DEPTH;n++){
  const tok=await head.begin();
  const next=await stageDrimeCatalogDelta(bucket,pointer,rev(30001+n),[{kind:'media',key:items[n].key,record:null}]);
  assert.ok(await head.finishIncremental(tok,pointer,next));pointer=next;
 }
 const first=await readDrimePersistentCatalog(bucket);
 const interrupted=await compact.start(bucket);assert.equal(interrupted.status,'started');
 assert.equal((await compact.step(bucket,crypto.randomUUID())).status,'unknown');
 assert.equal((await compact.step(bucket,interrupted.token)).status,'page');
 const tok=await head.begin();assert.ok(await head.finishUnchanged(tok,pointer));
 assert.equal((await compact.step(bucket,interrupted.token)).status,'stale');
 const started=await compact.start(bucket);assert.equal(started.status,'started');
 for(let j=0;j<started.pages;j++){const before=writes;assert.equal((await compact.step(bucket,started.token)).status,'page');assert.equal(writes-before,1);}
 const done=await compact.step(bucket,started.token);assert.equal(done.status,'compacted');
 assert.equal((await head.read()).pointer.depth,undefined);
 const second=await readDrimePersistentCatalog(bucket);assert.deepEqual(second.items,first.items);
 assert.equal(second.items.length,1000-DRIME_COMPACT_MIN_DEPTH);
 assert.ok(entries.size>stage.pages.length+DRIME_COMPACT_MIN_DEPTH);
 assert.equal((await compact.start(bucket)).status,'not_needed');
 // Scale projection and read fixtures, not production measurements.
 for(const count of [1000,6000,12000,20000]){
  const projection=await buildDrimeCatalogStage(rev(40000+count),Array.from({length:count},(_,i)=>mk(i+1)),[]);
  assert.equal(projection.manifest.media,count);assert.equal(projection.pages.length,Math.ceil(count/100));
  assert.equal(projection.manifest.pages.reduce((n,p)=>n+p.rows,0),count);
  assert.ok(projection.manifest.pages.every(p=>p.bytes<=256*1024));
 }
 const worker=readFileSync('worker/index.ts','utf8');assert.match(worker,/DRIME_CATALOG_COMPACT_ENABLED!=='1'/);
});

test('D16 cold catalog at four scales and warm epoch cache stay within bounded R2 reads',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const idx=url(readFileSync('integrations/drime/persistent-read-index.ts','utf8'));
 const headUrl=url(readFileSync('integrations/drime/persistent-catalog-head.ts','utf8'));
 const stageUrl=url(readFileSync('integrations/drime/persistent-catalog-stage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)));
 const deltaUrl=url(readFileSync('integrations/drime/persistent-catalog-delta.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)));
 const readerUrl=url(readFileSync('integrations/drime/persistent-catalog-reader.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)).replace("'./persistent-catalog-delta'",JSON.stringify(deltaUrl)));
 const {DrimeCatalogReadOwner,readDrimePersistentCatalog}=await import(readerUrl);
 const {DrimeCatalogHead}=await import(headUrl);
 const {buildDrimeCatalogStage,stageDrimeCatalogPage,catalogDigest,DRIME_CATALOG_MAX_BASE_BYTES}=await import(stageUrl);
 const rev=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const mk=n=>({key:'drime:'+rev(n),storageProvider:'drime',accountId:'drime:primary',accountEmail:'',remoteId:String(n),remoteHash:'file'+n,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07'});
 for(const count of [1000,6000,12000,20000]){
  const entries=new Map();let serial=0,reads=0,writes=0;
  const bucket={get:async k=>{reads++;const v=entries.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},put:async(k,body,o)=>{writes++;const v=entries.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;entries.set(k,{body,etag:'"'+(++serial)+'"'});return {};}};
  const stage=await buildDrimeCatalogStage(rev(count+30000),Array.from({length:count},(_,i)=>mk(i+1)),[]);
  for(const page of stage.pages)await stageDrimeCatalogPage(bucket,stage.manifest,page);
  const raw=JSON.stringify(stage.manifest),base={revision:stage.manifest.revision,sha256:await catalogDigest(raw)};
  await bucket.put('drime-read/v1/catalog-stage/'+base.revision+'/manifest/'+base.sha256,raw,{onlyIf:new Headers({'if-none-match':'*'})});
  const head=new DrimeCatalogHead(bucket);assert.ok(await head.publish(await head.capture(),base));
  const before=writes;reads=0;
  const cold=await readDrimePersistentCatalog(bucket);
  assert.equal(cold.items.length,count);assert.equal(reads,Math.ceil(count/100)+3);assert.equal(writes,before);
  const owner=new DrimeCatalogReadOwner(bucket);reads=0;
  const pair=await Promise.all([owner.read(),owner.read()]);
  assert.equal(pair[0].items.length,count);assert.equal(pair[1].items.length,count);
  assert.equal(reads,Math.ceil(count/100)+7);
  reads=0;assert.equal((await owner.read()).items.length,count);assert.equal(reads,2);
  const tok=await head.begin();assert.equal(await owner.read(),null);
  assert.ok(await head.finishUnchanged(tok,base));reads=0;
  assert.equal((await owner.read()).items.length,count);assert.equal(reads,Math.ceil(count/100)+5);
  assert.ok(stage.manifest.pages.reduce((n,p)=>n+p.bytes,0)<=DRIME_CATALOG_MAX_BASE_BYTES);
  console.log('DRIME_CATALOG_SCALE',JSON.stringify({records:count,pages:stage.pages.length,bytes:stage.manifest.pages.reduce((n,p)=>n+p.bytes,0),coldReads:stage.pages.length+3,warmReads:2}));
 }
});

test('D16 coverage audit checks both directions, rejects missing/pending/extra visible and revision changes',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const idx=url(readFileSync('integrations/drime/persistent-read-index.ts','utf8'));
 const headUrl=url(readFileSync('integrations/drime/persistent-catalog-head.ts','utf8'));
 const code=readFileSync('integrations/drime/persistent-catalog-coverage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl));
 const {DrimeIndexCoverageAudit}=await import(url(code));
 const {DrimePersistentReadIndex,DRIME_INDEX_MEDIA_PREFIX}=await import(idx);
 const {DrimeCatalogHead}=await import(headUrl);
 const entries=new Map();let serial=0,writes=0;
 const bucket={get:async k=>{const v=entries.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},put:async(k,body,o)=>{writes++;const v=entries.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;entries.set(k,{body,etag:'"'+(++serial)+'"'});return {};},list:async({prefix,cursor})=>{const keys=[...entries.keys()].filter(k=>k.startsWith(prefix)).sort();const n=Number(cursor??0),objects=keys.slice(n,n+2).map(key=>({key}));return {objects,truncated:n+2<keys.length,cursor:String(n+2)};}};
 const rev=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const mk=n=>({key:'drime:'+rev(n),storageProvider:'drime',accountId:'drime:primary',accountEmail:'',remoteId:String(n),remoteHash:'file'+n,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07'});
 const a=mk(1),b={...mk(2),trashedAt:'today'},extra={...mk(3),trashedAt:'today'},bad=mk(4);
 const index=new DrimePersistentReadIndex(bucket),head=new DrimeCatalogHead(bucket);
 assert.ok(await head.capture());await index.seedCanonical(a);await index.seedCanonical(b);await index.seedCanonical(extra);
 let revision=rev(100),rows=[['media:'+a.key,a],['media:'+b.key,b],['media:google:1',{key:'google:1',accountId:'g'}]];
 const read=async cursor=>{const remaining=rows.filter(([k])=>cursor===null||k>cursor);return {rows:remaining.slice(0,1),more:remaining.length>1};};
 const owner=new DrimeIndexCoverageAudit(),current=async()=>revision;
 const run=async()=>{const s=await owner.start(bucket,current);assert.equal(s.status,'started');let r;do{r=await owner.step(bucket,s.token,read,current,'media:');}while(r.status==='page');return r;};
 const before=writes;
 const verified=await run();assert.equal(verified.status,'verified');assert.deepEqual(verified.counts,{canonical:3,visible:1,hidden:1,other:1,indexed:3,extraHidden:1});assert.equal(writes,before);
 await index.seedCanonical(bad);assert.equal((await run()).reason,'extra_conflict');entries.delete(DRIME_INDEX_MEDIA_PREFIX+bad.key);
 const tok=await index.begin(a.key);assert.equal((await run()).reason,'canonical_pending');assert.ok(await index.finish(a.key,tok,a));
 const saved=entries.get(DRIME_INDEX_MEDIA_PREFIX+a.key);entries.delete(DRIME_INDEX_MEDIA_PREFIX+a.key);assert.equal((await run()).reason,'canonical_missing');entries.set(DRIME_INDEX_MEDIA_PREFIX+a.key,saved);
 const started=await owner.start(bucket,current);assert.equal(started.status,'started');revision=rev(101);
 assert.equal((await owner.step(bucket,started.token,read,current,'media:')).reason,'revision_changed');
 const w=readFileSync('worker/index.ts','utf8');assert.match(w,/DRIME_CATALOG_AUDIT_ENABLED!=='1'/);
 assert.ok(w.indexOf('if (!authenticated) {')<w.indexOf("url.pathname==='/api/storage/drime/catalog-audit'"));
});

test('D16 shadow certification owns audit and stage, rejects drift and mismatched coverage before publishing',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const idx=url(readFileSync('integrations/drime/persistent-read-index.ts','utf8'));
 const headUrl=url(readFileSync('integrations/drime/persistent-catalog-head.ts','utf8'));
 const stageUrl=url(readFileSync('integrations/drime/persistent-catalog-stage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)));
 const auditUrl=url(readFileSync('integrations/drime/persistent-catalog-coverage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)));
 const code=readFileSync('integrations/drime/persistent-catalog-certification.ts','utf8').replace("'./persistent-catalog-head'",JSON.stringify(headUrl)).replace("'./persistent-catalog-coverage'",JSON.stringify(auditUrl)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl));
 const {DrimeCatalogCertificationOwner}=await import(url(code));
 const {DrimeCatalogHead}=await import(headUrl);
 const {DrimePersistentReadIndex}=await import(idx);
 const entries=new Map();let serial=0;
 const bucket={get:async k=>{const v=entries.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},put:async(k,body,o)=>{const v=entries.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;entries.set(k,{body,etag:'"'+(++serial)+'"'});return {};},list:async({prefix})=>({objects:[...entries.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false})};
 const rev=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const row={key:'drime:'+rev(1),storageProvider:'drime',accountId:'drime:primary',accountEmail:'',remoteId:'1',remoteHash:'file1',size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:null,uploadedAt:'2026-12-07'};
 const index=new DrimePersistentReadIndex(bucket),head=new DrimeCatalogHead(bucket);await index.seedCanonical(row);
 let revision=rev(10),generation=0,items=[row];
 const ports={revision:async()=>revision,generation:()=>generation,current:async(r,g)=>r===revision&&g===generation,canonicalPage:async()=>({rows:[['media:'+row.key,row]],more:false}),snapshot:async()=>({revision,items,folders:[]}),prefix:'media:'};
 const owner=new DrimeCatalogCertificationOwner();
 const start=await owner.start(bucket,ports);assert.equal(start.status,'started');assert.equal(await head.read(),null);
 assert.equal((await owner.step(bucket,crypto.randomUUID(),ports)).status,'unknown');
 assert.equal((await owner.step(bucket,start.token,ports)).status,'audit_page');
 assert.equal((await owner.step(bucket,start.token,ports)).status,'stage_started');
 assert.equal((await owner.step(bucket,start.token,ports)).status,'stage_page');
 assert.equal(await head.read(),null);
 assert.equal((await owner.step(bucket,start.token,ports)).status,'certified_shadow');
 assert.equal((await head.read()).pointer.revision,revision);
 const mismatch=await owner.start(bucket,ports);items=[];
 assert.equal((await owner.step(bucket,mismatch.token,ports)).status,'audit_page');
 assert.equal((await owner.step(bucket,mismatch.token,ports)).reason,'snapshot_coverage_mismatch');
 items=[{...row,name:'same count, wrong content'}];const altered=await owner.start(bucket,ports);
 assert.equal((await owner.step(bucket,altered.token,ports)).status,'audit_page');
 assert.equal((await owner.step(bucket,altered.token,ports)).reason,'snapshot_coverage_mismatch');
 items=[{...row,key:'drime:'+rev(2)}];const substituted=await owner.start(bucket,ports);
 assert.equal((await owner.step(bucket,substituted.token,ports)).status,'audit_page');
 assert.equal((await owner.step(bucket,substituted.token,ports)).reason,'snapshot_coverage_mismatch');
 items=[row];const race=await owner.start(bucket,ports);
 assert.equal((await owner.step(bucket,race.token,ports)).status,'audit_page');
 const token=await head.begin();assert.ok(await head.finish(token));
 assert.equal((await owner.step(bucket,race.token,ports)).reason,'revision_changed');assert.equal(await head.read(),null);
 const worker=readFileSync('worker/index.ts','utf8');assert.match(worker,/DRIME_CATALOG_CERTIFY_ENABLED!=='1'/);
 assert.match(worker,/e\.DRIME_READ_INDEX_BACKFILL_ENABLED==='1'\|\|e\.DRIME_CATALOG_RECOVERY_ENABLED==='1'/);
});

test('D16 Google writer boundary rejects Drime namespace and inconsistent provider identity',async()=>{
 const source=readFileSync('worker/catalog-views.ts','utf8');
 const start=source.indexOf('export function isGoogleCatalogWriterIdentity('),end=source.indexOf('export function validMediaProviderIdentity(',start);
 assert.ok(start>=0&&end>start);
 const url='data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source.slice(start,end),{mode:'transform'})).toString('base64');
 const {isGoogleCatalogWriterIdentity}=await import(url);
 assert.equal(isGoogleCatalogWriterIdentity({key:'uuid',accountId:'google'}),true);
 assert.equal(isGoogleCatalogWriterIdentity({key:'uuid',accountId:'google',storageProvider:'google-drive'}),true);
 for(const row of [{key:'drime:1',accountId:'google'},{key:'uuid',accountId:'drime:primary'},{key:'uuid',accountId:'google',storageProvider:'drime'}])assert.equal(isGoogleCatalogWriterIdentity(row),false);
 const w=readFileSync('worker/index.ts','utf8');
 for(const name of ['registerMedia','registerMediaIdempotent','registerNativeMediaRecoverable','updateMedia']){
  const at=w.indexOf('  async '+name+'(record: MediaRecord)');assert.ok(at>=0);
  assert.match(w.slice(at,at+430),/!isGoogleCatalogWriterIdentity\(record\)/);
 }
});

test('D16 authenticated-path catalog pages have explicit partial scope, bounded rows and epoch, no SQL or writes',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const idx=url(readFileSync('integrations/drime/persistent-read-index.ts','utf8'));
 const headUrl=url(readFileSync('integrations/drime/persistent-catalog-head.ts','utf8'));
 const stageUrl=url(readFileSync('integrations/drime/persistent-catalog-stage.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)));
 const deltaUrl=url(readFileSync('integrations/drime/persistent-catalog-delta.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)));
 const readerUrl=url(readFileSync('integrations/drime/persistent-catalog-reader.ts','utf8').replace("'./persistent-read-index'",JSON.stringify(idx)).replace("'./persistent-catalog-stage'",JSON.stringify(stageUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)).replace("'./persistent-catalog-delta'",JSON.stringify(deltaUrl)));
 const httpUrl=url(readFileSync('integrations/drime/persistent-catalog-http.ts','utf8').replace("'./persistent-catalog-reader'",JSON.stringify(readerUrl)).replace("'./persistent-catalog-head'",JSON.stringify(headUrl)));
 const {handleDrimeCatalogPage}=await import(httpUrl);
 const {DrimeCatalogHead}=await import(headUrl);
 const {buildDrimeCatalogStage,stageDrimeCatalogPage,catalogDigest}=await import(stageUrl);
 const rev=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const mk=n=>({key:'drime:'+rev(n),storageProvider:'drime',accountId:'drime:primary',accountEmail:'private',remoteId:String(n),remoteHash:'file'+n,size:4,mimeType:'image/jpeg',name:'photo.jpg',eventName:'event',folderKey:'folder',uploadedAt:'2026-12-07'});
 const entries=new Map();let serial=0,reads=0,writes=0;
 const bucket={get:async k=>{reads++;const v=entries.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},put:async(k,body,o)=>{writes++;const v=entries.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;entries.set(k,{body,etag:'"'+(++serial)+'"'});return {};}};
 const stage=await buildDrimeCatalogStage(rev(1000),Array.from({length:205},(_,i)=>mk(i+1)),[{key:'folder',name:'Folder',parentKey:null,createdAt:'2026-12-07'}]);
 for(const page of stage.pages)await stageDrimeCatalogPage(bucket,stage.manifest,page);
 const raw=JSON.stringify(stage.manifest),pointer={revision:stage.manifest.revision,sha256:await catalogDigest(raw)};
 await bucket.put('drime-read/v1/catalog-stage/'+pointer.revision+'/manifest/'+pointer.sha256,raw,{onlyIf:new Headers({'if-none-match':'*'})});
 const head=new DrimeCatalogHead(bucket);assert.ok(await head.publish(await head.capture(),pointer));
 const env={DRIME_READ_INDEX:bucket,DRIME_READ_INDEX_MODE:'active',DRIME_READ_INDEX_READY:'v1-verified',DRIME_CATALOG_WRITE_ENABLED:'1',DRIME_CATALOG_READ_ENABLED:'1'};
 const call=(query='',e=env,method='GET',path='/api/storage/drime/catalog')=>{const u=new URL('https://example.com'+path+query);return handleDrimeCatalogPage(e,new Request(u,{method}),u);};
 reads=0;const before=writes;
 assert.equal((await call('',{...env,DRIME_CATALOG_READ_ENABLED:undefined})).status,503);assert.equal(reads,0);
 assert.equal((await call('?offset=100')).status,400);assert.equal(reads,0);
 assert.equal((await call('',env,'POST')).status,405);
 assert.equal(await call('',env,'GET','/api/bootstrap'),null);
 const response=await call();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');
 const first=await response.json();assert.equal(first.scope,'drime-referenced-folders');assert.equal(first.total,206);assert.equal(first.rows.length,100);assert.equal(first.rows[0].kind,'folder');
 const second=await (await call('?offset='+first.nextOffset+'&epoch='+first.epoch)).json();assert.equal(second.offset,100);assert.equal(second.rows.length,100);
 const third=await (await call('?offset='+second.nextOffset+'&epoch='+first.epoch)).json();assert.equal(third.rows.length,6);assert.equal(third.nextOffset,null);
 assert.equal(new Set([...first.rows,...second.rows,...third.rows].map(r=>r.record.key)).size,206);
 assert.equal(writes,before);
 const token=await head.begin();assert.equal((await call('?offset=100&epoch='+first.epoch)).status,409);
 assert.equal((await call()).status,503);assert.ok(await head.finishUnchanged(token,pointer));
 assert.equal((await call('?offset=100&epoch='+first.epoch)).status,409);
 const fresh=await (await call()).json();assert.notEqual(fresh.epoch,first.epoch);
 const w=readFileSync('worker/index.ts','utf8'),at=w.indexOf("if(url.pathname==='/api/storage/drime/catalog')");
 assert.ok(at>w.indexOf('if (!authenticated) {')&&at<w.indexOf("if (url.pathname === '/api/bootstrap'"));
 assert.doesNotMatch(w.slice(at,w.indexOf("if(url.pathname==='/api/catalog/events'",at)),/googleStore\(|\.storage\./);
});

test('D16 explicit real-binding QA is restricted to synthetic objects and reports CAS cleanup evidence',async()=>{
 const src=readFileSync('integrations/drime/persistent-catalog-qa.ts','utf8');
 const url='data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(src,{mode:'transform'})).toString('base64');
 const {testDrimeR2Cas}=await import(url);
 const entries=new Map([['drime-read/v1/catalog-head',{body:'untouched',etag:'"protected"'}]]);let serial=0;
 const check=k=>assert.match(k,/^qa\/cas\/[a-f0-9-]{36}$/);
 const bucket={get:async k=>{check(k);const v=entries.get(k);return v?{httpEtag:v.etag,size:Buffer.byteLength(v.body),text:async()=>v.body}:null;},put:async(k,body,o)=>{check(k);const v=entries.get(k);if(o.onlyIf.get('if-match')&&o.onlyIf.get('if-match')!==v?.etag)return null;if(o.onlyIf.get('if-none-match')==='*'&&v)return null;entries.set(k,{body,etag:'"'+(++serial)+'"'});return {};},delete:async k=>{check(k);entries.delete(k);}};
 const result=await testDrimeR2Cas(bucket);
 assert.deepEqual(result,{ok:true,created:true,duplicateRejected:true,etagQuoted:true,oneWinner:true,staleRejected:true,integrity:true,cleaned:true});
 assert.equal(entries.size,1);assert.equal(entries.get('drime-read/v1/catalog-head').body,'untouched');
 const failed=await testDrimeR2Cas({...bucket,delete:async()=>{throw Error('unavailable');}});
 assert.equal(failed.ok,false);assert.equal(failed.cleaned,false);
 const w=readFileSync('worker/index.ts','utf8'),at=w.indexOf("url.pathname==='/api/storage/drime/catalog-qa'");
 assert.ok(at>w.indexOf('if (!authenticated) {'));assert.match(w.slice(at,at+1600),/DRIME_R2_CAS_QA_ENABLED!=='1'/);
 assert.match(w.slice(at,at+1600),/request.headers.get\('origin'\)!==url.origin/);
});

test('D16 bounded Drime migration budget and client batch stop on conflicts and quota',async()=>{
 const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
 const policy=url(readFileSync('integrations/drime/persistent-backfill-policy.ts','utf8'));
 const {drimeBackfillBudget,validDrimeBackfillCursor}=await import(policy);
 const today='2026-12-08',usage={status:'ready',days:[{date:today,accountRowsRead:3749999,accountRowsWritten:74999}]};
 assert.equal(drimeBackfillBudget(usage,today),true);
 assert.equal(drimeBackfillBudget({...usage,days:[{...usage.days[0],accountRowsRead:3750000}]},today),false);
 assert.equal(drimeBackfillBudget({status:'error',days:[]},today),false);
 assert.equal(validDrimeBackfillCursor('media:google:1'),false);
 const client=readFileSync('src/features/drime/drimeBackfillBatch.ts','utf8').replace("'../../../integrations/drime/persistent-backfill-policy'",JSON.stringify(policy));
 const {initialDrimeBackfill,runDrimeBackfillBatch}=await import(url(client));
 const cursor=n=>'media:drime:00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 let calls=0;
 const batch=await runDrimeBackfillBatch(initialDrimeBackfill(),async c=>{
  assert.equal(c,calls?cursor(calls):null);calls++;
  return Response.json({status:'ok',processed:50,counts:{...initialDrimeBackfill().counts,createdVisible:50},nextCursor:cursor(calls)});
 },()=>{});
 assert.equal(calls,10);assert.equal(batch.processed,500);assert.equal(batch.status,'paused');
 const blocked=await runDrimeBackfillBatch(batch,async()=>Response.json({status:'ok',processed:1,counts:{...initialDrimeBackfill().counts,conflict:1},nextCursor:cursor(11)}),()=>{});
 assert.equal(blocked.status,'blocked');
 const quota=await runDrimeBackfillBatch(batch,async()=>Response.json({error:'drime_backfill_budget_unavailable'},{status:429}),()=>{});
 assert.equal(quota.status,'quota');assert.equal(quota.cursor,batch.cursor);
 const w=readFileSync('worker/index.ts','utf8');assert.match(w,/prefix:MEDIA_PREFIX\+'drime:',limit:DRIME_BACKFILL_MAX_ROWS\+1/);
 assert.match(w,/drimeBackfillBudget\(usage,now.toISOString\(\).slice\(0,10\)\)/);
});
