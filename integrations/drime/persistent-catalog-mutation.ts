import type {MediaRecord} from '../../src/services/media-types';
import type {FolderRecord} from '../../src/services/folder-types';
import type {PrivateIndexBucket} from './persistent-read-index';
import {DrimeCatalogHead} from './persistent-catalog-head';
import {stageDrimeCatalogDelta,DRIME_DELTA_CHANGE_LIMIT} from './persistent-catalog-delta';

type Change={kind:'media';key:string;record:MediaRecord|null}|{kind:'folder';key:string;record:FolderRecord|null};
type CanonicalReader=(key:string)=>Promise<MediaRecord|null>;
/** Use only the rows already re-read under the existing per-media fence.
 * Fetch each affected ancestor at most once, never list the entire library.
 * Missing ancestors or a large mutation require a certified rebuild. */
export async function planDrimeMediaCatalogChanges(keys:readonly string[],settled:ReadonlyMap<string,MediaRecord|null>,readFolder:(key:string)=>Promise<FolderRecord|null>):Promise<Change[]>{
 const changes:Change[]=[],folders=new Map<string,FolderRecord>();
 for(const key of new Set(keys)){
  if(!key.startsWith('drime:')||!settled.has(key))throw Error('drime_catalog_unsettled');
  const item=settled.get(key)??null;
  if(item&&(item.key!==key||item.storageProvider!=='drime'||item.accountId!=='drime:primary'))throw Error('drime_catalog_identity');
  const visible=item&&!item.trashedAt&&!item.driveTrashed?item:null;
  changes.push({kind:'media',key,record:visible});
  if(changes.length+folders.size>DRIME_DELTA_CHANGE_LIMIT)throw Error('drime_catalog_delta_limit');
  let parent=visible?.folderKey??null;
  const chain=new Set<string>();
  while(parent!==null){
   if(chain.has(parent))throw Error('drime_catalog_folder_cycle');
   chain.add(parent);
   if(folders.has(parent))break;
   if(changes.length+folders.size>=DRIME_DELTA_CHANGE_LIMIT)throw Error('drime_catalog_delta_limit');
   const folder=await readFolder(parent);
   if(!folder||folder.key!==parent)throw Error('drime_catalog_folder_missing');
   folders.set(parent,folder);parent=folder.parentKey;
  }
 }
 return [...changes,...Array.from(folders,([key,record])=>({kind:'folder' as const,key,record}))];
}
/** Separate rollout gate from the per-media index; disabled by default.
 * This wrapper does not establish shared-folder writer coverage. Never
 * enable until those writers, reconciliation and base certification exist.
 * The existing index owner remains responsible for canonical mutations. */
export async function withDrimeMediaCatalogMutation<T>(
 bucket:PrivateIndexBucket,keys:readonly string[],
 execute:(read:CanonicalReader,report:()=>void)=>Promise<T>,
 read:CanonicalReader,readFolder:(key:string)=>Promise<FolderRecord|null>,report:()=>void
):Promise<T>{
 const selected=[...new Set(keys.filter(k=>k.startsWith('drime:')))];
 if(!selected.length)return execute(read,report);
 const head=new DrimeCatalogHead(bucket);
 const reservation=await head.beginReservation();
 if(!reservation)throw Error('drime_catalog_mutation_pending');
 const {epoch:token,previous}=reservation;
 const records=new Map<string,MediaRecord|null>();
 let uncertain=false;
 const onUncertain=()=>{uncertain=true;report();};
 // An uncertain canonical operation leaves the durable head writing.
 // Never reset a previous pointer on timeout or ambiguous failure.
 const result=await execute(async key=>{
  const row=await read(key);records.set(key,row);return row;
 },onUncertain);
 try{
  if(!uncertain&&previous){
   const changes=await planDrimeMediaCatalogChanges(selected,records,readFolder);
   const next=await stageDrimeCatalogDelta(bucket,previous,crypto.randomUUID(),changes);
   if(await head.finishIncremental(token,previous,next))return result;
  }
 }catch{/* Canonical success is not turned into a failed upload. */}
 try{if(!await head.finish(token))report();}catch{report();}
 return result;
}

/** Confirm touched rows and their ancestors, with no full catalog scan. */
export async function planDrimeFolderCatalogChanges(keys:readonly string[],readFolder:(key:string)=>Promise<FolderRecord|null>):Promise<Change[]>{
 const selected=new Set(keys),rows=new Map<string,FolderRecord|null>(),verified=new Set<string>();
 if(selected.size>DRIME_DELTA_CHANGE_LIMIT)throw Error('drime_catalog_delta_limit');
 const get=async(key:string)=>{
  if(rows.has(key))return rows.get(key)!;
  if(!key||key.length>1024||rows.size>=DRIME_DELTA_CHANGE_LIMIT)throw Error('drime_catalog_delta_limit');
  const r=await readFolder(key);
  if(r&&r.key!==key)throw Error('drime_catalog_folder_identity');
  rows.set(key,r);return r;
 };
 for(const key of selected){
  let next:string|null=key;const chain=new Set<string>();
  while(next!==null&&!verified.has(next)){
   if(chain.has(next))throw Error('drime_catalog_folder_cycle');
   chain.add(next);const r=await get(next);
   if(!r){if(next!==key)throw Error('drime_catalog_folder_missing');break;}
   next=r.parentKey;
  }
  for(const k of chain)if(rows.get(k))verified.add(k);
 }
 return Array.from(rows,([key,record])=>({kind:'folder' as const,key,record}));
}
/** Share the media writer's durable head. Only confirmed canonical writes
 * report keys; a throw leaves the fence held, never restores stale data. */
export async function withDrimeFolderCatalogMutation<T>(
 bucket:PrivateIndexBucket,execute:(touch:(key:string)=>void)=>Promise<T>,
 readFolder:(key:string)=>Promise<FolderRecord|null>,report:()=>void
):Promise<T>{
 const head=new DrimeCatalogHead(bucket),reservation=await head.beginReservation();
 if(!reservation)throw Error('drime_catalog_mutation_pending');
 const {epoch:token,previous}=reservation;
 const touched=new Set<string>();let oversized=false;
 const result=await execute(key=>{
  if(touched.size>=DRIME_DELTA_CHANGE_LIMIT&&!touched.has(key)){oversized=true;return;}
  touched.add(key);
 });
 try{
  if(previous&&!oversized){
   if(!touched.size){if(await head.finishUnchanged(token,previous))return result;}
   else{
    const changes=await planDrimeFolderCatalogChanges([...touched],readFolder);
    const next=await stageDrimeCatalogDelta(bucket,previous,crypto.randomUUID(),changes);
    if(await head.finishIncremental(token,previous,next))return result;
   }
  }
 }catch{/* Preserve confirmed canonical success; fail closed on catalog. */}
 try{if(!await head.finish(token))report();}catch{report();}
 return result;
}
