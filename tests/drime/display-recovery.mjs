import { readWorkerImplementation } from '../helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DrimeTransport} from '../../integrations/drime/transport.mjs';
import {m,item,intent,remote,saved,store,keys,run,mutation} from './display-fixture.mjs';

test('HD receipt recovery needs no original or JPEG buffer and never writes remotely',async()=>{
 const db=store();let verify=0;
 const {calls,service}=mutation({verifyDisplayReceipt:async()=>({verified:++verify>1})});
 assert.equal((await run(db,service)).status,'pending');
 assert.equal(db.data.get('journal').stage,'saved');
 const readOnly={verifyDisplayReceipt:service.verifyDisplayReceipt};
 assert.equal((await m.resumeDisplay(db,keys,'c'.repeat(64),readOnly)).status,'pending');
 assert.equal((await m.resumeDisplay(db,keys,item.sha256Checksum,readOnly,'d'.repeat(64))).status,'pending');
 assert.equal(verify,1);
 assert.equal((await m.resumeDisplay(db,keys,item.sha256Checksum,readOnly)).status,'attached');
 assert.equal(calls.writes,1);assert.equal(verify,2);
 assert.equal(db.data.get('reserved'),1000000);
 assert.equal((await m.resumeDisplay(db,keys,item.sha256Checksum,readOnly)).status,'already');
 const {drimeDisplayPreview,...original}=db.data.get('media');assert.deepEqual(original,item);
});
test('HD read-only recovery cannot guess an unknown receipt or bypass deletion',async()=>{
 const db=store();let writes=0,reads=0;
 const {service}=mutation({storeSmall:async()=>{writes++;throw Error('lost receipt');}});
 assert.equal((await run(db,service)).status,'pending');
 const readOnly={verifyDisplayReceipt:async()=>{reads++;return {verified:true};}};
 assert.equal((await m.resumeDisplay(db,keys,item.sha256Checksum,readOnly)).status,'pending');
 assert.equal(db.data.get('journal').stage,'creating');
 assert.equal(writes,1);assert.equal(reads,0);
 db.data.set('journal',saved());db.data.set('deletion',true);
 assert.equal((await m.resumeDisplay(db,keys,item.sha256Checksum,readOnly)).status,'pending');
 assert.equal(reads,0);assert.equal(db.data.get('reserved'),1000000+intent.size);
 assert.deepEqual(db.data.get('media'),item);
});

test('bounded Drime receipt lookup verifies exact private name, identity and digest',async()=>{
 const entry={id:3,name:remote.name,hash:remote.remoteHash,file_size:remote.size,workspace_id:0,public:false,deleted_at:null,is_deleted:0,parent_id:null,type:'image',mime:'image/jpeg'};
 const listing=(entries,last=1,page=1)=>({current_page:page,last_page:last,data:entries});
 const probe=(pages)=>{let calls=0,verified=0;const t=new DrimeTransport('synthetic',async(url,init)=>{
  calls++;assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');assert.equal(new URL(url).pathname,'/api/v1/drive/file-entries');assert.equal(new URL(url).searchParams.get('perPage'),'50');assert.equal(new URL(url).searchParams.get('query'),'name:"'+remote.name+'"');assert.equal(new URL(url).searchParams.get('pageId'),'search');assert.equal(new URL(url).searchParams.get('workspaceId'),'0');
  return Response.json(pages[calls-1]);
 });t.verifyDisplayReceipt=async(a,b,sha)=>{verified++;assert.equal(a.remoteId,item.remoteId);assert.deepEqual(b,remote);assert.equal(sha,intent.sha256);return {verified:true};};return {t,counts:()=>[calls,verified]};};
 let q=probe([listing([entry])]);assert.deepEqual(await q.t.findDisplayReceipt(item,intent),remote);assert.deepEqual(q.counts(),[1,1]);
 q=probe([listing([],2),listing([entry],2,2)]);assert.deepEqual(await q.t.findDisplayReceipt(item,intent),remote);assert.deepEqual(q.counts(),[2,1]);
 for(const page of [listing([entry,{...entry,id:4}]),listing([entry],3),listing([{...entry,public:true}]),listing([{...entry,workspace_id:1}]),listing([{...entry,deleted_at:'today'}]),listing([{...entry,parent_id:8}]),listing([{...entry,hash:item.remoteHash}]),listing([{...entry,name:'unrelated.jpg'}]),listing([])]){
  q=probe([page]);assert.equal(await q.t.findDisplayReceipt(item,intent),null);assert.deepEqual(q.counts(),[1,0]);
 }
 q=probe([listing([entry])]);q.t.verifyDisplayReceipt=async()=>({verified:false});assert.equal(await q.t.findDisplayReceipt(item,intent),null);
 q=probe([listing([],2),listing([entry],2,1)]);assert.equal(await q.t.findDisplayReceipt(item,intent),null);assert.deepEqual(q.counts(),[2,0]);
});
test('explicit recovery adopts a verified lost receipt without another upload or quota reservation',async()=>{
 const db=store();let writes=0,lookups=0,checks=0;
 const {service}=mutation({storeSmall:async()=>{writes++;throw Error('lost');}});
 assert.equal((await run(db,service)).status,'pending');
 const port={findDisplayReceipt:async(p,i)=>{lookups++;assert.equal(p.remoteId,item.remoteId);assert.deepEqual(i,intent);return remote;},verifyDisplayReceipt:async()=>{checks++;return {verified:true};}};
 assert.equal((await m.recoverDisplayReceipt(db,keys,item.sha256Checksum,port)).status,'attached');
 assert.equal(writes,1);assert.equal(lookups,1);assert.equal(checks,1);assert.equal(db.data.get('reserved'),1000000);
 assert.equal((await m.recoverDisplayReceipt(db,keys,item.sha256Checksum,port)).status,'already');assert.equal(lookups,1);
});
test('inconclusive recovery holds reservation and refuses wrong identity or concurrent trash',async()=>{
 const db=store();const {service}=mutation({storeSmall:async()=>{throw Error('lost');}});
 await run(db,service);
 const port={findDisplayReceipt:async()=>null,verifyDisplayReceipt:async()=>{throw Error('unexpected');}};
 assert.equal((await m.recoverDisplayReceipt(db,keys,item.sha256Checksum,port)).status,'pending');
 assert.equal((await m.recoverDisplayReceipt(db,keys,item.sha256Checksum,{...port,findDisplayReceipt:async()=>({...remote,remoteId:'2'})})).status,'pending');
 assert.equal((await m.recoverDisplayReceipt(db,keys,item.sha256Checksum,{...port,findDisplayReceipt:async()=>{db.data.set('media',{...item,trashedAt:'now'});return remote;}})).status,'pending');
 assert.equal(db.data.get('journal').stage,'creating');assert.equal(db.data.get('reserved'),1000000+intent.size);
});

test('HD recovery searches by exact derivative name rather than scanning a large root',async()=>{
 const hit={id:3,name:remote.name,hash:remote.remoteHash,file_size:remote.size,workspace_id:0,public:false,deleted_at:null,is_deleted:0,parent_id:null,type:'image',mime:'image/jpeg'};
 let pages=0,checks=0;
 const t=new DrimeTransport('synthetic',async(url,init)=>{
  pages++;const p=new URL(url).searchParams;
  assert.equal(p.get('query'),'name:"'+remote.name+'"');assert.equal(p.get('pageId'),'search');assert.equal(init.method,'GET');assert.equal(p.get('page'),'1');
  // Fixture: a large library can return a single matching search result.
  return Response.json({current_page:1,last_page:1,data:[{...hit,id:4,name:remote.name+'.bak'},hit]});
 });
 t.verifyDisplayReceipt=async(parent,entry,sha)=>{checks++;assert.deepEqual(entry,remote);assert.equal(sha,intent.sha256);return {verified:true};};
 assert.deepEqual(await t.findDisplayReceipt(item,intent),remote);
 assert.equal(pages,1);assert.equal(checks,1);
 const w=readFileSync('integrations/drime/worker.mjs','utf8');
 assert.match(w,/async findDisplayReceipt\(original,intent\)/);
 assert.match(w,/\.findDisplayReceipt\(original,intent\)/);
});

test('explicit HD recovery admission permits one operation and enforces cooldown without a queue',async()=>{
 let now=1000,calls=0,release;
 const gate=new m.DisplayRecoveryAdmission(()=>now);
 const work=()=>{calls++;return new Promise(resolve=>{release=resolve;});};
 const first=gate.run(work);
 assert.equal((await gate.run(work)).status,'pending');assert.equal(calls,1);
 now=90000;assert.equal((await gate.run(work)).status,'pending');assert.equal(calls,1);
 release({status:'attached'});assert.equal((await first).status,'attached');
 now=119999;assert.equal((await gate.run(work)).status,'pending');
 now=120000;assert.equal((await gate.run(async()=>({status:'already'}))).status,'already');
});
test('explicit HD recovery route is gated, authenticated by existing upload origin and resolves canonical original',()=>{
 const w=readWorkerImplementation();
 const route=w.slice(w.indexOf("if(path==='/api/drime/upload/display-recover')"),w.indexOf("const body=await request.json().catch(()=>null) as {id?:string;thumbnail?:string}"));
 assert.match(route,/DRIME_DISPLAY_PREVIEW_ENABLED!=='1'/);
 assert.match(route,/request.body!==null/);
 assert.match(route,/store.recoverDrimeDisplayPreview\(id,sha\)/);
 const section=w.slice(w.indexOf("url.pathname.startsWith('/api/drime/upload/')"),w.indexOf("if(path==='/api/drime/upload/display-recover')"));
 assert.match(section,/request.headers.get\('origin'\)!==url.origin/);
 const owner=w.slice(w.indexOf('  async recoverDrimeDisplayPreview('),w.indexOf('  async beginDrimeUpload('));
 assert.match(owner,/drimeDisplayRecoveryAdmission.run/);
 assert.match(owner,/confirmed\?\.stage!=='catalogued'/);
 assert.match(owner,/confirmed.item.sha256Checksum!==sourceSha256/);
 assert.match(owner,/recoverDisplayReceipt\(this.ctx.storage/);
 assert.match(owner,/this.notifyCatalogChanged\(\)/);
 assert.doesNotMatch(owner,/storeSmall|deleteDisplayEntry|setTimeout|setInterval/);
 assert.equal((w.match(/store.recoverDrimeDisplayPreview\(/g)||[]).length,1);
});



test('live lookup failure reports fixed categories without relaxing identity or requesting additional pages',async()=>{
 const hit={id:3,name:remote.name,hash:remote.remoteHash,file_size:remote.size,workspace_id:0,public:false,deleted_at:null,is_deleted:0,parent_id:null,type:'image',mime:'image/jpeg'};
 for(const [payload,reason] of [
 [{current_page:1,last_page:3,data:[]},'page_limit'],
 [{current_page:1,last_page:1,data:[]},'name_not_found'],
 [{current_page:1,last_page:1,data:[{...hit,parent_id:0}]},'root_zero'],
 [{current_page:1,last_page:1,data:[{...hit,public:true}]},'privacy'],
 [{current_page:1,last_page:1,data:[{...hit,name:'private-unrelated.jpg'}]},'query_broadened']]){
  let requests=0;const reasons=[];const t=new DrimeTransport('synthetic',async()=>{requests++;return Response.json(payload);});
  t.verifyDisplayReceipt=async()=>{throw Error('must not verify rejected row');};
  assert.equal(await t.findDisplayReceipt(item,intent,r=>reasons.push(r)),null);
  assert.equal(requests,1);assert.deepEqual(reasons,[reason]);
 }
});

test('HD recovery combines explicit deletion evidence from search and exact model, never trusts missing or contradictory state',async()=>{
 const bytes=Uint8Array.of(255,216,255,217);
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 const target={...remote,size:bytes.length};
 const hit={id:Number(target.remoteId),name:target.name,hash:target.remoteHash,file_size:target.size,workspace_id:0,public:false,deleted_at:null,is_deleted:0,parent_id:null,type:'image',mime:'image/jpeg'};
 const parent={id:Number(item.remoteId),name:item.name,hash:item.remoteHash,file_size:item.size,workspace_id:0,public:false,type:'image',deleted_at:null,is_deleted:0};
 const probe=async(listingPatch={},modelPatch={},parentPatch={})=>{
  const calls=[],reasons=[];
  const t=new DrimeTransport('synthetic',async(url,init)=>{
   const path=new URL(url).pathname;calls.push(path);
   assert.equal(init.method,'GET');
   if(path.endsWith('/drive/file-entries'))return Response.json({current_page:1,last_page:1,data:[{...hit,...listingPatch}]});
   if(path.endsWith('/'+item.remoteId+'/model'))return Response.json({status:'success',fileEntry:{...parent,...parentPatch}});
   if(path.endsWith('/'+target.remoteId+'/model'))return Response.json({status:'success',fileEntry:{...hit,...modelPatch}});
   throw Error('unexpected request');
  });
  t.download=async hash=>{calls.push('digest');assert.equal(hash,target.remoteHash);return new Response(bytes,{headers:{'content-type':'image/jpeg','content-length':String(bytes.length)}});};
  const result=await t.findDisplayReceipt(item,{...intent,size:bytes.length,sha256:sha},reason=>reasons.push(reason));
  return {result,calls,reasons};
 };
 for(const [listing,model] of [[{is_deleted:undefined},{}],[{deleted_at:undefined},{is_deleted:undefined}],[{deleted_at:undefined,is_deleted:undefined},{}],[{}, {deleted_at:undefined,is_deleted:undefined}]]){
  const x=await probe(listing,model);assert.deepEqual(x.result,target);assert.equal(x.calls.length,4);assert.deepEqual(x.reasons,['verified']);
 }
 for(const [listing,model,p,reason,count] of [
  [{is_deleted:1},{},{},'deletion_state',1],
  [{deleted_at:'today'},{},{},'deletion_state',1],
  [{is_deleted:'0'},{},{},'deletion_state',1],
  [{is_deleted:null},{},{},'deletion_state',1],
  [{},{is_deleted:true},{},'model_deletion_state',3],
  [{},{deleted_at:'today'},{},'model_deletion_state',3],
  [{is_deleted:undefined},{is_deleted:undefined},{},'deletion_evidence_missing',3],
  [{deleted_at:undefined},{deleted_at:undefined},{},'deletion_evidence_missing',3],
  [{},{parent_id:5},{},'model_parent',3],
  [{},{},{is_deleted:1},'parent_deletion_state',3]
 ]){
  const x=await probe(listing,model,p);assert.equal(x.result,null);assert.equal(x.calls.length,count);assert.deepEqual(x.reasons,[reason]);
 }
});

test('thumbnail lookup uses exact name, private root, and bounded digest evidence',async()=>{
 const bytes=Uint8Array.of(255,216,255,217);
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 const hit={id:3,name:'HAVANA-DRIME-THUMB-'+item.remoteId+'.jpg',hash:'private-thumb',file_size:4,workspace_id:0,public:false,deleted_at:null,is_deleted:0,parent_id:null,type:'image',mime:'image/jpeg'};
 const parent={id:Number(item.remoteId),name:item.name,hash:item.remoteHash,file_size:item.size,workspace_id:0,public:false,type:'image',deleted_at:null,is_deleted:0};
 async function probe(rows,patch={},digestBytes=bytes){
  let calls=0,downloads=0;
  const t=new DrimeTransport('synthetic',async(url,init)=>{
   calls++;assert.equal(init.method,'GET');const u=new URL(url);
   if(u.pathname.endsWith('/drive/file-entries')){assert.equal(u.searchParams.get('query'),'name:"'+hit.name+'"');return Response.json({current_page:1,last_page:1,data:rows});}
   if(u.pathname.endsWith('/'+item.remoteId+'/model'))return Response.json({status:'success',fileEntry:parent});
   if(u.pathname.endsWith('/3/model'))return Response.json({status:'success',fileEntry:{...hit,...patch}});
   throw Error('unexpected request');
  });
  t.download=async hash=>{downloads++;assert.equal(hash,hit.hash);return new Response(digestBytes,{headers:{'content-type':'image/jpeg','content-length':'4'}});};
  const result=await t.findThumbnailReceipt(item,{size:4,sha256:sha});
  return {result,calls,downloads};
 }
 const ok=await probe([hit]);assert.equal(ok.result.remoteId,'3');assert.equal(ok.downloads,1);
 for(const rows of [[],[hit,{...hit,id:4}],[{...hit,public:true}],[{...hit,parent_id:8}],[{...hit,is_deleted:1}]]){const r=await probe(rows);assert.equal(r.result,null);assert.equal(r.downloads,0);}
 assert.equal((await probe([hit],{parent_id:5})).result,null);
 assert.equal((await probe([hit],{deleted_at:'today'}).catch(()=>({result:null}))).result,null);
 assert.equal((await probe([hit],{},Uint8Array.of(255,216,0,217)).catch(()=>({result:null}))).result,null);
});


test('CAT02C2C2 failed HD history write rolls back attachment, then exact receipt recovery commits',async()=>{
 const {writeTrackedCatalogRevision,CATALOG_HISTORY_KEY,emptyHistory,collectHistory}=await import('./display-fixture.mjs');
 const db=store(),{calls,service}=mutation();db.data.set(CATALOG_HISTORY_KEY,emptyHistory('v1'));
 const k={...keys,writeRevision:async(tx,from,to,key)=>{await writeTrackedCatalogRevision(tx,keys.revision,from,to,{media:[key],accounts:[]});throw Error('history write interrupted');}};
 assert.equal((await m.finishDisplay(db,k,item.sha256Checksum,Uint8Array.from((await import('./display-fixture.mjs')).bytes).buffer,service)).status,'pending');
 assert.equal(db.data.get('revision'),'v1');assert.equal(db.data.get('media').drimeDisplayPreview,undefined);assert.equal(db.data.get(CATALOG_HISTORY_KEY).head,'v1');assert.equal(calls.writes,1);
 const good={...keys,writeRevision:(tx,from,to,key)=>writeTrackedCatalogRevision(tx,keys.revision,from,to,{media:[key],accounts:[]})};
 assert.equal((await m.resumeDisplay(db,good,item.sha256Checksum,{verifyDisplayReceipt:service.verifyDisplayReceipt})).status,'attached');assert.equal(calls.writes,1);assert.deepEqual(collectHistory(db.data.get(CATALOG_HISTORY_KEY),'v1',db.data.get('revision')),{media:[item.key],accounts:[]});
});
