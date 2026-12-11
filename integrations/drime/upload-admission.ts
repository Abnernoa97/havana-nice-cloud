import { DRIME_UPLOAD_PREFIX, DRIME_RESERVATION_KEY, DRIME_PART_BYTES, validDrimeSpec, sameDrimeSpec, type DrimeUploadSpec } from './coordinator';

export const DRIME_DIRECT_V2_PREFIX='drime-direct-v2:';
type Quota={connected?:boolean;usedBytes?:number;totalBytes?:number;availableBytes?:number};
type QuotaPort={getQuota():Promise<unknown>};
type ReadPort=Pick<DurableObjectStorage,'get'>;
type TxPort=Pick<DurableObjectStorage,'transaction'>;
type DirectReservation={version:2;owner:string;spec:DrimeUploadSpec;partBytes:number;stage:'creating';updatedAt:number};
function validQuota(q:Quota|null):q is Required<Quota>{
  return Boolean(q?.connected&&Number.isSafeInteger(q.totalBytes)&&Number.isSafeInteger(q.usedBytes)&&
    Number.isSafeInteger(q.availableBytes)&&q.totalBytes!>=0&&q.usedBytes!>=0&&q.availableBytes===Math.max(0,q.totalBytes!-q.usedBytes!));
}
const validReserved=(v:number)=>Number.isSafeInteger(v)&&v>=0;

// Extracted read-only legacy check; same quota policy, with explicit protection
// against handing an already pinned direct-v2 item to the v1 upload path.
export async function checkLegacyDrimeRecovery(storage:ReadPort,service:QuotaPort|undefined,enabled:string|undefined,spec:DrimeUploadSpec,folderPrefix:string){
  if(enabled!=='1'||!service)return {ready:false,reason:'disabled'};
  if(!validDrimeSpec(spec))return {ready:false,reason:'invalid_file'};
  const [existing,direct,folder,reserved,quota]=await Promise.all([
    storage.get(DRIME_UPLOAD_PREFIX+spec.id),
    storage.get(DRIME_DIRECT_V2_PREFIX+spec.id),
    spec.folderKey?storage.get(folderPrefix+spec.folderKey):Promise.resolve(true),
    storage.get<number>(DRIME_RESERVATION_KEY),
    service.getQuota().catch(()=>null) as Promise<Quota|null>
  ]);
  if(existing||direct)return {ready:false,reason:'existing_journal'};
  if(!folder)return {ready:false,reason:'folder_missing'};
  if(!validQuota(quota)||!validReserved(reserved??0))return {ready:false,reason:'quota_unverified'};
  if(quota.availableBytes-(reserved??0)<spec.size)return {ready:false,reason:'insufficient_space'};
  return {ready:true,reason:'ready'};
}

// Internal candidate only. No public route, no provider create, no release.
// owner must be supplied by an authenticated server identity, not a body field.
// The exact shared legacy quota counter and namespace are used atomically.
export async function reserveDirectV2(storage:TxPort,service:QuotaPort|undefined,enabled:boolean,
  spec:DrimeUploadSpec,owner:string,partBytes:number,folderPrefix:string,mediaPrefix:string,now=Date.now()){
  if(!enabled||!service)return {status:'disabled'} as const;
  // Only 5 MiB is verified live. Admission to the candidate is deliberately
  // restricted to 128 MiB; alternate geometry/20 GB require explicit tests.
  if(!validDrimeSpec(spec)||spec.id!==spec.id.toLowerCase()||! /^[a-f0-9]{64}$/.test(owner)||
    partBytes!==DRIME_PART_BYTES||spec.size<partBytes||spec.size>128*1024*1024||!Number.isFinite(now))
    return {status:'invalid'} as const;
  const q=await service.getQuota().catch(()=>null) as Quota|null;
  if(!validQuota(q))return {status:'quota_unverified'} as const;
  return storage.transaction(async tx=>{
    const key=DRIME_DIRECT_V2_PREFIX+spec.id;
    const existing=await tx.get<DirectReservation>(key);
    if(existing)return {status:existing.version===2&&existing.owner===owner&&existing.partBytes===partBytes&&sameDrimeSpec(existing.spec,spec)?'existing':'conflict'} as const;
    if(await tx.get(DRIME_UPLOAD_PREFIX+spec.id)||await tx.get(mediaPrefix+'drime:'+spec.id))
      return {status:'conflict'} as const;
    if(spec.folderKey&&!await tx.get(folderPrefix+spec.folderKey))return {status:'folder_missing'} as const;
    const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
    if(!validReserved(reserved))return {status:'quota_unverified'} as const;
    if(q.availableBytes-reserved<spec.size)return {status:'insufficient_space'} as const;
    const record:DirectReservation={version:2,owner,spec,partBytes,stage:'creating',updatedAt:now};
    await tx.put(key,record);
    await tx.put(DRIME_RESERVATION_KEY,reserved+spec.size);
    return {status:'reserved'} as const;
  });
}
