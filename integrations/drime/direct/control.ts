import {finishDirect,type DirectCatalog,type FinishPort} from './finish';
import {DRIME_DIRECT_V2_PREFIX} from '../upload-admission';
import {issueDirectWindow,type DirectJournal,type DirectTransaction,type DirectRemote} from './authorization.mjs';
import {reconcileDirect,renewMissingDirectPart,type DirectReceipt} from './reconciliation.mjs';

type ProviderSession=DirectRemote & {version:2;kind:'multipart';partBytes:number;approvedScope:string;file:{filename:string;size:number;mime:string;extension:string;workspaceId:0}};
type Stored=DirectJournal & {providerSession:ProviderSession;updatedAt:number};
type Port=FinishPort & {getQuota():Promise<unknown>;directV2Sign?(s:ProviderSession,numbers:number[]):Promise<unknown>;directV2List?(s:ProviderSession):Promise<unknown>};
export type DirectCommand={action:'issue';numbers:number[]}|{action:'reconcile';receipts:DirectReceipt[]}|{action:'finish'}|{action:'renew';part:number;expectedHash:string};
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
 enabled:boolean,id:string,owner:string,command:DirectCommand,clock=()=>Date.now(),catalog?:DirectCatalog){
 if(command?.action==='finish'&&catalog)return finishDirect(storage,service,enabled,id,owner,catalog,clock);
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
    sign:(_remote,numbers)=>service.directV2Sign!(initial.providerSession,numbers)});
   return {status:'issued',window} as const;
  }
  if(command?.action==='renew'&&service.directV2List&&service.directV2Sign){
   const window=await renewMissingDirectPart({id,owner,part:command.part,expectedHash:command.expectedHash,attempt:crypto.randomUUID(),transaction,clock,
    list:()=>service.directV2List!(initial.providerSession),sign:(_remote,numbers)=>service.directV2Sign!(initial.providerSession,numbers)});
   return {status:'issued',window} as const;
  }
  if(command?.action==='reconcile'&&service.directV2List){
   const result=await reconcileDirect({id,owner,transaction,receipts:command.receipts,clock,
    list:()=>service.directV2List!(initial.providerSession)});
   if(result.status==='conflict')return {status:'conflict'} as const;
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
