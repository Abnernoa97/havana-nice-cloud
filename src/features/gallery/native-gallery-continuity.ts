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
  if(!authorized||paintedKey!==key||!decoded?.startsWith('/api/media/'))return next;
  if(!next)return decoded;
  // Handoff hints can appear/disappear when the catalog becomes authenticated.
  // They don't change the requested image revision; don't reload its pixels.
  const route=(src:string)=>{
    const url=new URL(src,'https://local.invalid');
    url.searchParams.delete('hnRetain');
    url.searchParams.delete('drimeImage');
    return url.pathname+'?'+url.searchParams.toString();
  };
  return next.startsWith('/api/media/')&&route(next)===route(decoded)?decoded:next;
}

/** An online painted derivative may survive a remount only inside the exact
 * live account/version. The display bytes do not grant offline access. */
export function nativeDrimeRevisitAllowed(item:MediaRecord,live:MediaRecord|undefined,mode:string|null,
    nativeHost:boolean,session:boolean,connected:boolean):boolean{
  return nativeHost&&session&&connected&&mode==='online'&&!!live&&
    item.storageProvider==='drime'&&item.accountId==='drime:primary'&&
    !item.trashedAt&&!item.driveTrashed&&!live.trashedAt&&!live.driveTrashed&&
    nativeGalleryMediaKey(item)===nativeGalleryMediaKey(live);
}
/** A verified local result wins unless this exact display frame has already
 * painted. Don't blank a visible frame to replace it with the same content. */
export function chooseNativeDrimeRevisitSource(grid:string|undefined,local:string|null|undefined,
    decoded:string|null):string|undefined{
  return grid&&(!local||decoded===grid)?grid:undefined;
}
