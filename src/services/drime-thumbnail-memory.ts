import type { MediaRecord, LocalThumbnailPermission } from './media-types';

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
type Entry={blob:Blob;expires:number};
export class DrimeSessionThumbnailMemory{
  private entries=new Map<string,Entry>();
  private bytes=0;
  generation=0;
  constructor(private readonly maxBytes=16*1024*1024,private readonly maxEntries=256,private readonly ttl=180000){}
  get(proof:DrimeThumbnailProof,now=Date.now()):Blob|null{
    const e=this.entries.get(proof.key);if(!e)return null;
    this.entries.delete(proof.key);
    if(e.expires<=now||e.blob.size!==proof.size){this.bytes-=e.blob.size;return null;}
    this.entries.set(proof.key,e);return e.blob;
  }
  put(proof:DrimeThumbnailProof,blob:Blob,generation:number,now=Date.now()):void{
    if(generation!==this.generation||blob.type!=='image/jpeg'||blob.size!==proof.size||blob.size>(proof.key.startsWith('display:')?1024*1024:128*1024))return;
    const old=this.entries.get(proof.key);if(old){this.bytes-=old.blob.size;this.entries.delete(proof.key);}
    this.entries.set(proof.key,{blob,expires:now+this.ttl});this.bytes+=blob.size;
    while(this.bytes>this.maxBytes||this.entries.size>this.maxEntries){
      const k=this.entries.keys().next().value;if(k===undefined)break;
      const entry=this.entries.get(k)!;this.bytes-=entry.blob.size;this.entries.delete(k);
    }
  }
  clear():void{this.entries.clear();this.bytes=0;this.generation++;}
}
export const drimeSessionThumbnailMemory=new DrimeSessionThumbnailMemory();
export function clearDrimeSessionThumbnails(){drimeSessionThumbnailMemory.clear();}

// Exact locator of a server-seeded JPEG, not a provider credential or
// permission to fetch arbitrary remote entries. Used only for recovery.
export function drimeRecoveryCacheClaim(item:MediaRecord|undefined):string|undefined {
  if(!item||!identity(item))return;
  const t=item.drimeThumbnail!;
  return encodeURIComponent(JSON.stringify([item.key,item.accountId,item.remoteId,item.remoteHash,item.size,
    item.driveModifiedAt||item.uploadedAt,t.remoteId,t.remoteHash,t.size,t.sha256]));
}
