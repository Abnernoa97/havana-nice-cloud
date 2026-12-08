import type {MediaRecord} from '../../services/media-types';

// C14 candidate: use only bytes already held by the caller from an original
// explicitly requested by the user. Never fetch a historical original here.
// The existing encoder accepts File; no new storage, format or upload owner.
export const HISTORICAL_DRIME_SOURCE_MAX=16*1024*1024;
const HASH=/^[a-f0-9]{64}$/;
function identity(r:MediaRecord|undefined):string|null{
 if(!r||r.storageProvider!=='drime'||r.accountId!=='drime:primary'||!/^drime:[a-f0-9-]{36}$/i.test(r.key)||r.trashedAt||r.driveTrashed||r.drimeDisplayPreview||!/^[1-9][0-9]*$/.test(r.remoteId)||!Number.isSafeInteger(Number(r.remoteId))||!r.remoteHash||!/^[A-Za-z0-9_-]{1,512}$/.test(r.remoteHash)||!r.sha256Checksum||!HASH.test(r.sha256Checksum)||!Number.isSafeInteger(r.size)||r.size<1||r.size>HISTORICAL_DRIME_SOURCE_MAX||!/^image\/(jpeg|png|webp|avif|heic|heif|bmp)$/i.test(r.mimeType)||!(r.driveModifiedAt||r.uploadedAt))return null;
 return JSON.stringify([r.key,r.accountId,r.remoteId,r.remoteHash,r.size,r.mimeType,r.sha256Checksum,r.driveModifiedAt||r.uploadedAt]);
}
/** Cheap identity recheck, including after asynchronous encoding. */
export function historicalDrimeSourceCurrent(item:MediaRecord,live:MediaRecord|undefined):boolean{
 const expected=identity(item);
 return expected!==null&&identity(live)===expected;
}
/** Requires a current online catalog record before and after async hashing.
 * Caller must still recheck live authorization before any future write.
 * No fallback to preview bytes, no network, and no retention. */
export async function verifiedHistoricalDrimeSource(
 item:MediaRecord,source:Blob,readLive:()=>MediaRecord|undefined,isOnline:()=>boolean,
):Promise<File|undefined>{
 const expected=identity(item);
 const current=()=>isOnline()&&expected!==null&&identity(readLive())===expected;
 if(!current()||source.size!==item.size||source.type!==item.mimeType)return;
 try{
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await source.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==item.sha256Checksum||!current())return;
  return new File([source],'drime-original',{type:source.type});
 }catch{return undefined;}
}
