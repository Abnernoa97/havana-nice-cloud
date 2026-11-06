/** Pure future OPFS video-copy contract. NOT imported by the live PWA.
 * OPFS file names must never reveal email addresses, tokens, remote IDs,
 * human titles or original file names. IndexedDB storage comes later.
 */
export type VideoPhase='pending'|'partial'|'verified'|'failed'|'evicted';
export interface VideoIdentity { accountId:string;mediaKey:string;sourceVersion:string }
export interface VideoPaths { directory:'hn-video-private-v1';partial:string;ready:string }
export interface VideoReceipt extends VideoIdentity {
  schemaVersion:1;phase:VideoPhase;expectedBytes:number;
  confirmedBytes:number;paths:VideoPaths;
}
export interface VideoPhysicalProof {
  sourceVersion:string;confirmedBytes:number;fullReadbackVerified?:boolean;
}
const validCount=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const validIdentity=(x:VideoIdentity)=>[x.accountId,x.mediaKey,x.sourceVersion]
  .every(v=>typeof v==='string'&&v.trim().length>0&&v.length<=2048);

/** Collision-resistant stable filename for (account, media, version).
 * Remote metadata stays in a future private receipt, not the OPFS filename.
 */
export async function opaqueVideoPaths(identity:VideoIdentity):Promise<VideoPaths>{
  if(!validIdentity(identity))throw Error('invalid-video-identity');
  if(typeof crypto==='undefined'||!crypto.subtle)throw Error('secure-crypto-unavailable');
  const tuple=JSON.stringify(['hn-video-v1',identity.accountId,identity.mediaKey,identity.sourceVersion]);
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(tuple));
  const hash=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  return {directory:'hn-video-private-v1',partial:'v_'+hash+'.part',ready:'v_'+hash+'.ready'};
}
export async function beginVideoReceipt(identity:VideoIdentity,expectedBytes:number):Promise<VideoReceipt>{
  if(!validCount(expectedBytes)||expectedBytes===0)throw Error('invalid-video-length');
  return {...identity,schemaVersion:1,phase:'pending',expectedBytes,confirmedBytes:0,
    paths:await opaqueVideoPaths(identity)};
}
/** Never infer verification from a UI percentage; require physical readback
 * of exact bytes and the expected remote version before marking ready.
 */
export function transitionVideoReceipt(
  current:VideoReceipt,next:VideoPhase,proof?:VideoPhysicalProof,
):VideoReceipt{
  const allowed:Record<VideoPhase,readonly VideoPhase[]>={
    pending:['partial','failed','evicted'],
    partial:['partial','verified','failed','evicted'],
    verified:['evicted'],failed:['pending','evicted'],evicted:['pending'],
  };
  if(!allowed[current.phase].includes(next))throw Error('invalid-video-transition');
  if(next==='pending')return {...current,phase:next,confirmedBytes:0};
  if(next==='failed')return {...current,phase:next};
  if(next==='evicted')return {...current,phase:next,confirmedBytes:0};
  if(!proof||proof.sourceVersion!==current.sourceVersion||!validCount(proof.confirmedBytes)||
    proof.confirmedBytes>current.expectedBytes)throw Error('unverified-video-bytes');
  if(next==='partial'&&!(proof.confirmedBytes>current.confirmedBytes&&
      proof.confirmedBytes<current.expectedBytes))throw Error('invalid-partial-video');
  if(next==='verified'&&!(proof.confirmedBytes===current.expectedBytes&&
      proof.fullReadbackVerified===true))throw Error('unverified-video-completion');
  return {...current,phase:next,confirmedBytes:proof.confirmedBytes};
}
