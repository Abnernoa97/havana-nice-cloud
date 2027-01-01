export const nativePhotoCauseReasons=['missing','rejected','noProof','held','cooldown','grid','failed'] as const;
type CauseReason=typeof nativePhotoCauseReasons[number];
type Provider='drime'|'google'|'other';
type Kind='thumbnail'|'preview';
export type NativePhotoCauses=Partial<Record<`${Provider}.${Kind}.${CauseReason}`,number>>;
export function parseNativePhotoCauses(raw:unknown,attempted:number,missing:number,unverified:number):NativePhotoCauses|undefined{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return undefined;
  const entries=Object.entries(raw);
  if(entries.length>42)return undefined;
  let absent=0,unconfirmed=0,failed=0;
  for(const [key,n] of entries){
    if(!/^(drime|google|other)\.(thumbnail|preview)\.(missing|rejected|noProof|held|cooldown|grid|failed)$/.test(key)||
       typeof n!=='number'||!Number.isSafeInteger(n)||n<0||n>attempted)return undefined;
    if(key.endsWith('.missing'))absent+=n;
    else if(key.endsWith('.failed'))failed+=n;
    else unconfirmed+=n;
  }
  if(absent!==missing||unconfirmed!==unverified||failed>1||absent+unconfirmed+failed>attempted)return undefined;
  return Object.fromEntries(entries) as NativePhotoCauses;
}
export function summarizeNativePhotoCauses(causes:NativePhotoCauses){
  return (['drime','google','other'] as const).flatMap(provider=>
    (['thumbnail','preview'] as const).map(kind=>{
      const count=(reason:CauseReason)=>causes[`${provider}.${kind}.${reason}`]??0;
      return {provider,kind,missing:count('missing'),rejected:count('rejected'),noProof:count('noProof'),
        held:count('held'),cooldown:count('cooldown'),grid:count('grid'),failed:count('failed')};
    }).filter(row=>row.missing+row.rejected+row.noProof+row.held+row.cooldown+row.grid+row.failed>0));
}
export function nativePhotoActualErrors(causes:NativePhotoCauses|undefined,legacy:number):number{
  return causes?summarizeNativePhotoCauses(causes).reduce((n,row)=>n+row.missing+row.rejected+row.failed,0):legacy;
}
