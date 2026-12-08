import type { MediaRecord } from '../../src/services/media-types';
import { DrimePersistentReadIndex, type PrivateIndexBucket } from './persistent-read-index';

export interface DrimeIndexEnvironment {
 DRIME_READ_INDEX_MODE?: 'shadow'|'active'|'off';
 DRIME_READ_INDEX?: PrivateIndexBucket;
 // Explicit deployment gate; only after a certified complete backfill.
 DRIME_READ_INDEX_READY?: string;
 DRIME_READ_INDEX_BACKFILL_ENABLED?: string;
 DRIME_CATALOG_STAGE_ENABLED?: string;
 DRIME_CATALOG_WRITE_ENABLED?: string;
 DRIME_CATALOG_RECOVERY_ENABLED?: string;
 DRIME_CATALOG_COMPACT_ENABLED?: string;
 DRIME_CATALOG_AUDIT_ENABLED?: string;
 DRIME_CATALOG_CERTIFY_ENABLED?: string;
 DRIME_CATALOG_READ_ENABLED?: string;
 DRIME_R2_CAS_QA_ENABLED?: string;
}
export function configuredDrimeIndex(env:DrimeIndexEnvironment):DrimePersistentReadIndex|null {
 if(env.DRIME_READ_INDEX_MODE!=='shadow'&&env.DRIME_READ_INDEX_MODE!=='active')return null;
 if(!env.DRIME_READ_INDEX)throw Error('drime_read_index_not_configured');
 return new DrimePersistentReadIndex(env.DRIME_READ_INDEX);
}
const isDrimeKey=(key:string)=>key.startsWith('drime:');
/**
 * A reservation must be durable before the canonical mutation starts.
 * The same protocol is used in shadow and active modes. Failed or uncertain
 * commits leave pending markers, never restore a previously visible record.
 * A failure after a confirmed canonical commit is reported separately: the
 * upload/mutation result must not be falsely described as failed.
 */
export async function withDrimeIndexedMutation<T>(
 env:DrimeIndexEnvironment,keys:readonly string[],mutate:()=>Promise<T>,
 readCanonical:(key:string)=>Promise<MediaRecord|null>,report:()=>void
):Promise<T>{
 const selected=[...new Set(keys.filter(isDrimeKey))];
 if(!selected.length)return mutate();
 const index=configuredDrimeIndex(env);
 if(!index)return mutate();
 const reserved:Array<{key:string;token:string}>=[];
 // Resolve only tokens this invocation actually owns. If reservation fails
 // before mutate starts, no canonical write was attempted by this invocation.
 // Re-read the authority while the token is held; never restore a saved copy
 // or release a token from another invocation.
 const settle=async()=>{
  for(const {key,token} of reserved){
   try{
    const canonical=await readCanonical(key);
    if(canonical&&(canonical.key!==key||canonical.storageProvider!=='drime'||canonical.accountId!=='drime:primary'))
     throw Error('drime_read_index_identity_mismatch');
    const visible=canonical&&!canonical.trashedAt&&!canonical.driveTrashed?canonical:null;
    if(!await index.finish(key,token,visible))throw Error('drime_read_index_commit_pending');
   }catch{report();}
  }
 };
 try{
  for(const key of selected){
   const token=await index.begin(key);
   if(!token)throw Error('drime_read_index_mutation_pending');
   reserved.push({key,token});
  }
 }catch(error){
  await settle();
  throw error;
 }
 // An uncertain mutation is deliberately NOT settled automatically.
 const result=await mutate();
 await settle();
 return result;
}

/** A page covers at most 50 canonical records, including hidden rows and
 * anomalous provider/key combinations. Never used by startup or ordinary UI. */
export async function seedDrimeCanonicalPage(index:DrimePersistentReadIndex,rows:readonly [string,MediaRecord][],prefix:string){
 if(rows.length>50)throw Error('drime_index_page_too_large');
 const counts={createdVisible:0,createdHidden:0,verifiedVisible:0,verifiedHidden:0,pending:0,conflict:0,invalid:0,other:0};
 let processed=0,interrupted=false,lastCursor:string|null=null;
 for(const [storageKey,record] of rows){
  const drime=storageKey.startsWith(prefix+'drime:')||record?.storageProvider==='drime'||record?.accountId?.startsWith('drime:');
  try{
   if(!drime)counts.other++;
   else if(!record||storageKey!==prefix+record.key)counts.invalid++;
   else counts[await index.seedCanonical(record)]++;
  }catch{interrupted=true;break;}
  processed++;lastCursor=storageKey;
 }
 return {counts,processed,interrupted,lastCursor};
}

interface DrimeIndexedDelivery {
 thumbnail(record:MediaRecord):Promise<Response>;
 display(record:MediaRecord):Promise<Response>;
 content(record:MediaRecord,range:string|null,attachment:boolean):Promise<Response>;
}
function response(status:number,error:string){
 return new Response(JSON.stringify({error}),{status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
}
/** Caller MUST already have checked application session authentication.
 * Active mode exclusively resolves Drime from the private index. Unknown,
 * pending, corrupt or unavailable entries never fall back to SQL or to a
 * client-provided locator. Existing Google routes are not intercepted. */
export async function handleIndexedDrimeRead(
 env:DrimeIndexEnvironment,request:Request,url:URL,delivery:DrimeIndexedDelivery
):Promise<Response|null>{
 if(env.DRIME_READ_INDEX_MODE!=='active'||request.method!=='GET')return null;
 const match=url.pathname.match(new RegExp('^/api/media/([^/]+)/(thumbnail|preview|content|display)$'));
 if(!match)return null;
 let key:string;
 try{key=decodeURIComponent(match[1]);}catch{return response(400,'invalid_media_key');}
 if(!isDrimeKey(key))return null;
 if(env.DRIME_READ_INDEX_READY!=='v1-verified')return response(503,'drime_read_index_not_ready');
 try{
  const index=configuredDrimeIndex(env);
  if(!index)return response(503,'drime_read_index_unavailable');
  const found=await index.read(key);
  if(found.state==='hidden')return response(404,'media_not_found');
  if(found.state!=='visible')return response(503,'drime_read_index_unavailable');
  if(match[2]==='content')return await delivery.content(found.record,request.headers.get('range'),url.searchParams.get('download')==='1');
  if(match[2]==='display'){
   if(!found.record.mimeType.startsWith('image/')||!found.record.drimeDisplayPreview)return response(404,'media_not_found');
   return await delivery.display(found.record);
  }
  if(match[2]==='preview'&&!found.record.mimeType.startsWith('image/'))return response(415,'preview_only_for_images');
  return await delivery.thumbnail(found.record);
 }catch{return response(503,'drime_read_index_unavailable');}
}
