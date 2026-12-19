import type { MediaRecord, LocalThumbnailPermission } from './media-types';
import { mediaSourceUrl } from './original-media-url';

// Online only: a slow local bridge must not stall the first network paint.
export const DRIME_LOCAL_READ_GRACE_MS=250;
export type DrimeThumbnailProof={key:string;size:number};
function identity(item:MediaRecord):string|null{
  const t=item.drimeThumbnail;
  if(item.storageProvider!=='drime'||item.accountId!=='drime:primary'||!item.remoteHash||item.trashedAt||item.driveTrashed||!t||
    !Number.isSafeInteger(t.size)||t.size<=0||t.size>128*1024||!/^[a-f0-9]{64}$/.test(t.sha256))return null;
  return JSON.stringify([item.key,item.accountId,item.remoteId,item.remoteHash,item.size,item.mimeType,item.driveModifiedAt||item.uploadedAt,t.remoteId,t.remoteHash,t.size,t.sha256]);
}
/** Only the authenticated live catalog may authorize ephemeral online reuse. */
export function drimeThumbnailProof(item:MediaRecord, live:MediaRecord|undefined, mode:LocalThumbnailPermission):DrimeThumbnailProof|null{
  if(mode==='pending'||mode==='offline'||!live)return null;
  const key=identity(item);
  return key&&identity(live)===key?{key,size:item.drimeThumbnail!.size}:null;
}
// Verified thumbnails never expire by age. Physical storage and session
// authorization have separate owners; HD keeps its existing policy.
type Entry={blob:Blob;expires?:number;gridRoute?:string};
export class DrimeSessionThumbnailMemory{
  private entries=new Map<string,Entry>();
  private bytes=0;
  generation=0;
  constructor(private readonly maxBytes=32*1024*1024,private readonly maxEntries=1024,private readonly displayTtl=60*60_000){}
  // Display-only recovery bytes use a disjoint key. No offline receipt
  // or provider derivative is ever inferred from these pixels.
  gridProof(identity:string,route?:string):DrimeThumbnailProof|null {
    const key='grid:'+identity;
    const e=identity&&this.entries.get(key);
    return e&&(route===undefined||e.gridRoute===route)?{key,size:e.blob.size}:null;
  }
  // A repaired display image may bypass a repeated failed route only for the
  // exact same original, derivative and session. No additional bytes/store.
  markGridRoute(identity:string,route:string,blob:Blob,generation:number):void {
    if(!identity||!route||generation!==this.generation)return;
    const entry=this.entries.get('grid:'+identity);
    if(entry?.blob===blob)entry.gridRoute=route;
  }
  get(proof:DrimeThumbnailProof,now=Date.now()):Blob|null{
    const e=this.entries.get(proof.key);if(!e)return null;
    this.entries.delete(proof.key);
    if((e.expires!==undefined&&e.expires<=now)||e.blob.size!==proof.size){this.bytes-=e.blob.size;return null;}
    this.entries.set(proof.key,e);return e.blob;
  }
  put(proof:DrimeThumbnailProof,blob:Blob,generation:number,now=Date.now()):void{
    if(generation!==this.generation||blob.type!=='image/jpeg'||blob.size!==proof.size||blob.size>(proof.key.startsWith('display:')?1024*1024:128*1024))return;
    const old=this.entries.get(proof.key);if(old){this.bytes-=old.blob.size;this.entries.delete(proof.key);}
    this.entries.set(proof.key,{blob,...(proof.key.startsWith('display:')?{expires:now+this.displayTtl}:{})});this.bytes+=blob.size;
    while(this.bytes>this.maxBytes||this.entries.size>this.maxEntries){
      const k=this.entries.keys().next().value;if(k===undefined)break;
      const entry=this.entries.get(k)!;this.bytes-=entry.blob.size;this.entries.delete(k);
    }
  }
  // Reject only the exact failed decoded blob from this session. A late
  // image error cannot evict a replacement or another account's entry.
  discard(proof:DrimeThumbnailProof,blob:Blob,generation:number):void{
    if(generation!==this.generation)return;
    const entry=this.entries.get(proof.key);
    if(!entry||entry.blob!==blob||entry.blob.size!==proof.size)return;
    this.entries.delete(proof.key);this.bytes-=entry.blob.size;
  }
  clear():void{this.entries.clear();this.bytes=0;this.generation++;}
}
export const drimeSessionThumbnailMemory=new DrimeSessionThumbnailMemory();
export function clearDrimeSessionThumbnails(){drimeSessionThumbnailMemory.clear();}

/** A continuity key is narrower than ordinary display eligibility. It keeps
 * a currently painted network image during a transient derivative revision,
 * never authorizes a new read, never persists a copy, and never crosses
 * a session, owner, original revision, deletion or catalog trust boundary. */
export function drimePaintContinuityKey(item:MediaRecord,live:MediaRecord|undefined,mode:LocalThumbnailPermission,sessionConfirmed:boolean,connected:boolean):string{
 if(mode!=='online'||!sessionConfirmed||!connected||!live)return '';
 const exact=(r:MediaRecord)=>{
  const url=mediaSourceUrl(r,'thumbnail');
  return url.includes('?drimeId=')&&/^(image|video)\//.test(r.mimeType)
   ? JSON.stringify([url,r.mimeType,r.driveModifiedAt||r.uploadedAt,r.sha256Checksum||'']):'';
 };
 const key=exact(item);
 return key&&key===exact(live)?key:'';
}
export function retainPaintedNetworkSource(candidate:string|undefined,paintedKey:string,key:string,decoded:string|null):string|undefined{
 // Once the exact original has painted, a derivative-only update must not
 // replace its DOM source (even with another valid URL) during this visit.
 // The next mount can use the newer verified derivative normally.
 return key&&paintedKey===key&&decoded?.startsWith('/api/media/')?decoded:candidate;
}


/** Only the exact authenticated original can adopt a newer catalog derivative.
 * This is a view projection: no mutation, new catalog query or cache write. */
export function liveDrimeDerivatives(item:MediaRecord,live:MediaRecord|undefined,mode:LocalThumbnailPermission,session:boolean,connected:boolean):MediaRecord{
 if(!live||!drimePaintContinuityKey(item,live,mode,session,connected))return item;
 if(item.drimeThumbnail===live.drimeThumbnail&&item.drimeDisplayPreview===live.drimeDisplayPreview)return item;
 return {...item,drimeThumbnail:live.drimeThumbnail,drimeDisplayPreview:live.drimeDisplayPreview};
}

/** The grace deadline opens the network lane, not a reason to discard a
 * late verified local hit when the visible tile still has no decoded image. */
export function acceptLateDrimeThumbnail(drime:boolean,mode:LocalThumbnailPermission,session:boolean,connected:boolean,hit:boolean,painted:boolean):boolean{
 return drime&&mode==='online'&&session&&connected&&hit&&!painted;
}
