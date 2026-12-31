import type { MediaRecord } from '../../services/media-types';

// Same original and exact derivatives, independent of catalog/session phase.
export function nativeGalleryMediaKey(item:MediaRecord):string {
  const derivative=(d:MediaRecord['drimeThumbnail'])=>d?[d.remoteId,d.remoteHash,d.size,d.sha256]:null;
  return JSON.stringify([item.key,item.accountId,item.mimeType,item.driveModifiedAt||item.uploadedAt||'1',
    item.trashedAt||'',!!item.driveTrashed,item.storageProvider||'',item.remoteId,item.remoteHash||'',
    item.size,item.sha256Checksum||'',item.md5Checksum||'',derivative(item.drimeThumbnail),derivative(item.drimeDisplayPreview)]);
}

// Keep an already decoded network frame only while that exact media still has
// online permission. Never retain a borrowed blob URL or cross a permission loss.
export function retainNativeGalleryNetworkSource(next:string|undefined,paintedKey:string,key:string,
  decoded:string|null,authorized:boolean):string|undefined {
  if(next)return next;
  return authorized&&paintedKey===key&&decoded?.startsWith('/api/media/')?decoded:undefined;
}
