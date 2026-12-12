import type {MediaRecord,LocalThumbnailPermission} from './media-types';
import type {DrimeThumbnailProof} from './drime-thumbnail-memory';
/** Exact live online identity, separate from the thumbnail key. */
export function drimeDisplayProof(item:MediaRecord,live:MediaRecord|undefined,mode:LocalThumbnailPermission):DrimeThumbnailProof|null{
 if(mode==='pending'||mode==='offline'||!live)return null;
 const key=(r:MediaRecord)=>{
  const d=r.drimeDisplayPreview;
  if(r.storageProvider!=='drime'||r.accountId!=='drime:primary'||r.trashedAt||r.driveTrashed||!r.mimeType.startsWith('image/')||!r.remoteHash||!r.sha256Checksum||!d||d.remoteId===r.remoteId||d.remoteHash===r.remoteHash||d.remoteId===r.drimeThumbnail?.remoteId||d.remoteHash===r.drimeThumbnail?.remoteHash||!Number.isSafeInteger(d.size)||d.size<=0||d.size>1024*1024||!/^[a-f0-9]{64}$/.test(d.sha256)||!Number.isInteger(d.width)||!Number.isInteger(d.height)||d.width<1||d.height<1||d.width>1600||d.height>1600)return null;
  return 'display:'+JSON.stringify([r.key,r.accountId,r.remoteId,r.remoteHash,r.size,r.sha256Checksum,r.driveModifiedAt||r.uploadedAt,d.remoteId,d.remoteHash,d.size,d.sha256,d.width,d.height]);
 };
 const id=key(item);return id&&key(live)===id?{key:id,size:item.drimeDisplayPreview!.size}:null;
}

/** Native browser readiness for this exact authenticated network layer.
 * A revoked blob or a previous source must never satisfy the HD gate. */
export function readyNativeDisplaySource(node:HTMLImageElement|null,url:string|null):boolean{
 return !!(url&&url.startsWith('/api/media/')&&node?.complete&&node.naturalWidth>0&&node.getAttribute('src')===url&&node.currentSrc===node.src);
}
