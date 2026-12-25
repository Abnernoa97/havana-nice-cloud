import type { RefObject } from 'react';
import type { MediaRecord } from '../../services/media-types';
import { saveOfflineCatalog, recoverNativeOfflineMetadata, type OfflineCopyInventory, type OfflineSnapshot } from './engine';

type NativeCatalogAdmission = {
  liveCatalogRef: RefObject<{data:OfflineSnapshot<unknown,MediaRecord>;etag:string|null}|null>;
  offlineCatalogSaveRef: RefObject<Promise<void>>;
};

/** Native-only admission. Reuse the authenticated snapshot, never fetch or
 * prepare bodies in response to an unconfirmed catalog/inventory. */
export async function confirmNativeCatalog(context:NativeCatalogAdmission,items:MediaRecord[],current:()=>boolean):Promise<boolean>{
  if(!('HavanaNativePhotos' in window))return true;
  const catalog=context.liveCatalogRef.current;
  const port=await import('./native-photo-port');
  if(!port.streamingSupported())return true;
  if(catalog?.data.items!==items||!catalog.etag?.startsWith('"hn-catalog-'))throw Error('Catálogo Android pendiente de verificar.');
  const etag=catalog.etag;
  const valid=()=>current()&&context.liveCatalogRef.current===catalog;
  // Join the existing catalog writer barrier so sync, profile, logout and
  // explicit clearing cannot race a second native catalog publication.
  const task=context.offlineCatalogSaveRef.current.catch(()=>undefined).then(async()=>{
    if(!valid())return false;
    if(!await port.hasNativePhotoCatalog(etag)){
      if(!valid())return false;
      await saveOfflineCatalog(catalog.data,etag);
      if(!valid())return false;
      if(!await port.hasNativePhotoCatalog(etag))throw Error('Catálogo Android pendiente. Las copias se conservan.');
    }
    return valid();
  });
  context.offlineCatalogSaveRef.current=task.then(()=>undefined,()=>undefined);
  return task;
}

/** Retry the physical read once after an authorized Profile-only repair.
 * A stale account, opt-out, or active sync never initiates a metadata write. */
export async function recoverProfileInventory<T>(context:NativeCatalogAdmission,current:()=>boolean,read:()=>Promise<T>,error:unknown):Promise<T>{
  const catalog=context.liveCatalogRef.current;
  if(!current()||!catalog||!await confirmNativeCatalog(context,catalog.data.items,current)||!current())throw error;
  return read();
}

/** Native receipt reconciliation is not part of the initial gallery bundle. */
export async function restoreNativeOverview(inventory:OfflineCopyInventory,recovered:WeakSet<OfflineCopyInventory>,maxBytes:number,current:()=>boolean,note:(message:string)=>void):Promise<void>{
  if(!current()||recovered.has(inventory))return;
  const restored=await recoverNativeOfflineMetadata(inventory,current,maxBytes).catch(()=>null);
  if(!current())return;
  if(restored!==null)recovered.add(inventory);
  if(restored&&restored>0)note(restored+' copias Android reconocidas al recuperar el índice local.');
}
