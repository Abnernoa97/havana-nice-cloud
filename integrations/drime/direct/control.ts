import {finishDirect,attachDirectThumbnail,confirmedDirectSource,type DirectCatalog,type FinishPort} from './finish';
import {DISPLAY_LIMIT,DISPLAY_JOURNAL_PREFIX,DRIME_DISPLAY_PILOT,finishDisplay,recoverDisplayReceipt,type DisplayMutationPort,type DisplayRecoveryPort} from '../display-preview';
import {DRIME_THUMB_MAX,DRIME_DELETE_PREFIX,DRIME_RESERVATION_KEY} from '../coordinator';
import {DRIME_DIRECT_V2_PREFIX,validDirectPilotGeometry,type PreparedDirectWindows} from '../upload-admission';
import {issueDirectWindow,verifyDirectSignedGrant,type DirectJournal,type DirectTransaction,type DirectRemote} from './authorization.mjs';
import {reconcileDirect,renewMissingDirectPart,type DirectReceipt} from './reconciliation.mjs';

type ProviderSession=DirectRemote & {version:2;kind:'multipart';partBytes:number;approvedScope:string;checkedCompletion?:'v1';file:{filename:string;size:number;mime:string;extension:string;workspaceId:0}};
type Stored=DirectJournal & {providerSession:ProviderSession;updatedAt:number};
type Port=FinishPort & Partial<DisplayMutationPort & DisplayRecoveryPort> & {getQuota():Promise<unknown>;directV2Sign?(s:ProviderSession,numbers:number[]):Promise<unknown>;directV2List?(s:ProviderSession):Promise<unknown>};
export type DirectCommand={action:'issue';numbers:number[]}|{action:'reconcile';receipts:DirectReceipt[];intents?:number[]}|{action:'finish'}|{action:'thumbnail';bytes:ArrayBuffer}|{action:'recover-thumbnail'}|{action:'recover-display'}|{action:'display';bytes:ArrayBuffer}|{action:'renew';part:number;expectedHash:string};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
function pinned(j:Stored|undefined,id:string,owner:string):Stored{
 if(!j||j.version!==2||j.id!==id||j.owner!==owner||j.stage!=='parts'||!j.providerSession||
   j.providerSession.version!==2||j.providerSession.key!==j.remote?.key||j.providerSession.uploadId!==j.remote?.uploadId||
   j.providerSession.approvedScope!==j.approvedScope||!HASH.test(j.approvedScope)||
   j.providerSession.partBytes!==j.geometry?.partBytes||j.providerSession.file?.size!==j.geometry?.size)
   throw Error('direct_not_authorized');
 return j;
}
// Only the internal Durable Object may call this adapter. Owner is derived by
// the future authenticated route. Neither key, uploadId, scope nor grant URL
// is accepted as an input; all are obtained from the exact stored session.
export async function directControl(storage:Pick<DurableObjectStorage,'transaction'|'get'>,service:Port|undefined,
 enabled:boolean,id:string,owner:string,command:DirectCommand,clock=()=>Date.now(),catalog?:DirectCatalog,prepared?:PreparedDirectWindows){
 if(command?.action==='finish'&&catalog)return finishDirect(storage,service,enabled,id,owner,catalog,clock);
 if(command?.action==='thumbnail'&&catalog){
  const result=await attachDirectThumbnail(storage,service,enabled,id,owner,command.bytes,catalog);
  return {...result,displayEnabled:enabled&&catalog.displayEnabled===true&&result.status!=='rejected'};
 }
 if(command?.action==='recover-thumbnail'&&catalog)return attachDirectThumbnail(storage,service,enabled,id,owner,null,catalog,clock);
 if(command?.action==='recover-display'){
  if(!enabled||!catalog?.displayEnabled||!catalog.recoveryGate||!service?.findDisplayReceipt||!service.verifyDisplayReceipt)return {status:'rejected'} as const;
  try{
   const source=await confirmedDirectSource(storage,id,owner,catalog);
   if(!source)return {status:'rejected'} as const;
   const result=await catalog.recoveryGate.run(()=>recoverDisplayReceipt(storage,{
    media:catalog.mediaPrefix+source.key,journal:DISPLAY_JOURNAL_PREFIX+source.key,
    deletion:DRIME_DELETE_PREFIX+source.key,reservation:DRIME_RESERVATION_KEY,revision:catalog.revisionKey,writeRevision:catalog.writeRevision
   },source.sha256,service as DisplayRecoveryPort));
   if(result.transition)catalog.changed(result.transition.from,result.transition.to,source.key);
   return {status:result.status};
  }catch{return {status:'pending'} as const;}
 }
 if(command?.action==='display'){
  if(!enabled||!catalog?.displayEnabled||!service?.storeSmall||!service.verifyDisplayReceipt)return {status:'rejected'} as const;
  try{
   const source=await confirmedDirectSource(storage,id,owner,catalog);
   if(!source)return {status:'rejected'} as const;
   const result=await finishDisplay(storage,{
    media:catalog.mediaPrefix+source.key,journal:DISPLAY_JOURNAL_PREFIX+source.key,
    deletion:DRIME_DELETE_PREFIX+source.key,reservation:DRIME_RESERVATION_KEY,revision:catalog.revisionKey,writeRevision:catalog.writeRevision
   },source.sha256,command.bytes,service as DisplayMutationPort,DRIME_DISPLAY_PILOT);
   if(result.transition)catalog.changed(result.transition.from,result.transition.to,source.key);
   return {status:result.status};
  }catch{return {status:'pending'} as const;}
 }
 if(!enabled||!service)return {status:'disabled'} as const;
 if(!UUID.test(id)||!HASH.test(owner))return {status:'invalid'} as const;
 try{
  const key=DRIME_DIRECT_V2_PREFIX+id;
  const initial=pinned(await storage.get<Stored>(key),id,owner);
  const transaction:DirectTransaction=async(given,fn)=>{
   if(given!==id)throw Error('direct_identity_changed');
   return storage.transaction(async tx=>{
    const current=pinned(await tx.get<Stored>(key),id,owner);
    if(current.remote.key!==initial.remote.key||current.remote.uploadId!==initial.remote.uploadId||
      current.approvedScope!==initial.approvedScope||current.sourceHash!==initial.sourceHash||
      current.geometry.size!==initial.geometry.size||current.geometry.partBytes!==initial.geometry.partBytes||
      current.geometry.count!==initial.geometry.count)throw Error('direct_identity_changed');
    return fn({get:async()=>current,put:async next=>{
     if(next.id!==id||next.owner!==owner||next.version!==2||next.remote.key!==current.remote.key||
       next.remote.uploadId!==current.remote.uploadId||next.approvedScope!==current.approvedScope||
       next.sourceHash!==current.sourceHash||JSON.stringify(next.geometry)!==JSON.stringify(current.geometry))
       throw Error('direct_identity_changed');
     // Write only mutable authorization fields, retaining reserved metadata.
     if(next.stage!==current.stage||JSON.stringify(next.parts)!==JSON.stringify(current.parts))
       await tx.put(key,{...current,stage:next.stage,parts:next.parts,updatedAt:clock()});
    }});
   });
  };
  if(command?.action==='issue'&&service.directV2Sign){
   const window=await issueDirectWindow({id,owner,numbers:command.numbers,attempt:crypto.randomUUID(),
    approvedScope:initial.approvedScope,transaction,clock,
    sign:async(_remote,numbers)=>{
     // This callback runs only after the durable window reservation.
     const cached=prepared?.take(id,owner,initial.providerSession,numbers,clock());
     if(cached)try{return await Promise.all(cached.map(g=>verifyDirectSignedGrant(initial,g,clock())));}catch{}
     return service.directV2Sign!(initial.providerSession,numbers);
    }});
   return {status:'issued',window} as const;
  }
  if(command?.action==='renew'&&service.directV2List&&service.directV2Sign){
   const window=await renewMissingDirectPart({id,owner,part:command.part,expectedHash:command.expectedHash,attempt:crypto.randomUUID(),transaction,clock,
    list:()=>service.directV2List!(initial.providerSession),sign:(_remote,numbers)=>service.directV2Sign!(initial.providerSession,numbers)});
   return {status:'issued',window} as const;
  }
  if(command?.action==='reconcile'&&service.directV2List){
   let unavailable=false;
   const result=await reconcileDirect({id,owner,transaction,receipts:command.receipts,intents:command.intents,clock,
    list:async()=>{try{return await service.directV2List!(initial.providerSession);}catch{unavailable=true;throw Error('direct_list_unavailable');}}}).catch(error=>{
     if(unavailable)return null;
     throw error;
    });
   if(!result)return {status:'pending',phase:'list_unavailable'} as const;
   if(result.status==='conflict')return {status:'conflict'} as const;
   if(result.status==='pending')return {status:'pending',phase:'list_incomplete'} as const;
   return {status:'reconciled',snapshot:{id,sourceHash:initial.sourceHash,size:initial.geometry.size,
    partBytes:initial.geometry.partBytes,stage:'parts',held:result.missing.map(p=>p.part),
    ...(result.released?.length?{released:result.released}:{}),
    ...(result.renewable?.length?{renewable:result.renewable}:{}),
    confirmed:result.confirmed.map(({part,size,etag,sha256})=>({part,size,etag,sha256}))}} as const;
  }
  return {status:'invalid'} as const;
 }catch{
  // No provider error, credential, URL or arbitrary request data returned.
  // Keep all reservations and receipts on uncertain operations.
  return {status:'pending'} as const;
 }
}

// Authenticated same-origin candidate endpoint. The app's shared session
// authenticates the workspace; a random per-upload secret independently
// binds the durable journal to its initiating client across session renewal.
// No caller-supplied owner digest, remote key or uploadId is accepted.
type DirectRouteStore={
 reserveDrimeDirectV2(spec:import('../coordinator').DrimeUploadSpec,owner:string,partBytes:number):Promise<unknown>;
 controlDrimeDirectV2(id:string,owner:string,command:DirectCommand):Promise<unknown>;
};
export async function handleDirectV2Request(request:Request,enabled:boolean,store:DirectRouteStore):Promise<Response>{
 const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
 if(!enabled)return reply({status:'disabled'},404);
 if(request.method!=='POST'||request.headers.get('origin')!==new URL(request.url).origin||
    request.headers.get('x-havana-native-drime')!=='1')
   return reply({status:'invalid'},403);
 const secret=request.headers.get('x-hn-direct-proof')??'';
 if(!HASH.test(secret))return reply({status:'invalid'},403);
 // A dedicated bounded JPEG branch shares authentication, not JSON limits.
 const type=request.headers.get('content-type')?.split(';')[0];
 if(type==='image/jpeg'){
  const id=request.headers.get('x-hn-direct-id')??'';
  if(!UUID.test(id)||!request.body)return reply({status:'invalid'},400);
  const kind=request.headers.get('x-hn-derivative')??'thumbnail';
  if(kind!=='thumbnail'&&kind!=='display')return reply({status:'invalid'},400);
  const reader=request.body.getReader(),bytes=new Uint8Array(kind==='display'?DISPLAY_LIMIT:DRIME_THUMB_MAX);let length=0;
  try{
   for(;;){const {done,value}=await reader.read();if(done)break;if(length+value.length>bytes.length)return reply({status:'invalid'},413);bytes.set(value,length);length+=value.length;}
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hn-direct-v2:'+id+':'+secret));
   const owner=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
   return reply(await store.controlDrimeDirectV2(id,owner,{action:kind,bytes:bytes.slice(0,length).buffer}));
  }catch{return reply({status:'pending'});}
  finally{await reader.cancel().catch(()=>{});}
 }
 if(type!=='application/json')return reply({status:'invalid'},403);
 // Bounded streaming JSON; never accept original media here.
 const reader=request.body?.getReader();
 if(!reader)return reply({status:'invalid'},400);
 let body:Record<string,unknown>;
 try{
  const bytes=new Uint8Array(8192);let length=0;
  for(;;){const {done,value}=await reader.read();if(done)break;if(length+value.length>bytes.length)return reply({status:'invalid'},413);bytes.set(value,length);length+=value.length;}
  const data:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(bytes.subarray(0,length)));
  if(!data||typeof data!=='object'||Array.isArray(data))return reply({status:'invalid'},400);
  body=data as Record<string,unknown>;
 }catch{return reply({status:'invalid'},400);}
 finally{await reader.cancel().catch(()=>{});}
 const id=body.id;
 if(typeof id!=='string'||!UUID.test(id))return reply({status:'invalid'},400);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hn-direct-v2:'+id+':'+secret));
 const owner=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
 try{
  if(body.action==='begin'){
   const spec={id,name:body.name,size:body.size,mime:body.mime,sha256:body.sha256,folderKey:body.folderKey,eventName:body.eventName} as import('../coordinator').DrimeUploadSpec;
   if(!validDirectPilotGeometry(spec.size,body.partBytes))return reply({status:'invalid'},400);
   return reply(await store.reserveDrimeDirectV2(spec,owner,body.partBytes));
  }
  let command:DirectCommand;
  if(body.action==='issue'&&Array.isArray(body.numbers)&&body.numbers.length>=1&&body.numbers.length<=2&&body.numbers.every(n=>Number.isSafeInteger(n)&&n>0)&&new Set(body.numbers).size===body.numbers.length)command={action:'issue',numbers:body.numbers};
  else if(body.action==='reconcile'&&Array.isArray(body.receipts)&&body.receipts.length<=2){
   if(!body.receipts.every(r=>r&&Number.isSafeInteger(r.part)&&r.part>0&&Number.isSafeInteger(r.size)&&r.size>0&&typeof r.etag==='string'&&r.etag.length<=130&&HASH.test(r.sha256)&&UUID.test(r.attempt)))return reply({status:'invalid'},400);
   const intents=body.intents??[];
   if(!Array.isArray(intents)||intents.length>2||new Set(intents).size!==intents.length||!intents.every(n=>Number.isSafeInteger(n)&&n>0))return reply({status:'invalid'},400);
   command={action:'reconcile',receipts:body.receipts.map(({part,size,etag,sha256,attempt})=>({part,size,etag,sha256,attempt})),intents};
  }
  else if(body.action==='renew'&&typeof body.part==='number'&&Number.isSafeInteger(body.part)&&body.part>0&&typeof body.expectedHash==='string'&&HASH.test(body.expectedHash))command={action:'renew',part:body.part,expectedHash:body.expectedHash};
  else if(body.action==='finish')command={action:'finish'};
  else if(body.action==='recover-thumbnail'||body.action==='recover-display')command={action:body.action};
  else return reply({status:'invalid'},400);
  return reply(await store.controlDrimeDirectV2(id,owner,command));
 }catch{return reply({status:'pending'});}
}
