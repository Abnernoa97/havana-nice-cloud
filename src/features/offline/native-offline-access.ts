import { resetNativePhotoReader } from './native-photo-reader-state';
import { nativeOfflineAccessMessage } from './native-photo-port';

let generation=0;
export function nativeOfflineAccessSupported():boolean{
  return typeof window!=='undefined'&&window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()===true;
}
/** Caller already received live authenticated catalog and verified native commit. */
export async function authorizeNativeOfflineAccess(revision:string,current:()=>boolean):Promise<boolean>{
  if(!nativeOfflineAccessSupported())return true;
  const ticket=generation;
  if(!current()||!/^[A-Za-z0-9_-]{1,128}$/.test(revision))return false;
  const etag='"hn-catalog-'+revision+'"';
  const reply=await nativeOfflineAccessMessage({op:'access-authorize',etag});
  return generation===ticket&&current()&&reply.allowed===true&&reply.etag===etag&&/^[a-f0-9]{64}$/.test(reply.sha??'');
}
export async function revokeNativeOfflineAccess():Promise<void>{
  if(!nativeOfflineAccessSupported())return;
  generation++;
  resetNativePhotoReader();
  await nativeOfflineAccessMessage({op:'access-revoke'});
}
