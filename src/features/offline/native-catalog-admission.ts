import type { RefObject } from 'react';
import type { MediaRecord } from '../../services/media-types';
import { offlineSettings, saveOfflineCatalog, type OfflineSnapshot } from './engine';
import { hasVerifiedBootstrapCatalog } from '../../services/catalog-conditional-version';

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
  if(!current()||context.liveCatalogRef.current!==catalog)return false;
  if(catalog?.data.items!==items)throw Error('El catálogo activo cambió antes de verificarlo en Android.');
  if(!hasVerifiedBootstrapCatalog(catalog.data,catalog.etag))throw Error('El catálogo no tiene una revisión completa verificada.');
  // The authenticated response attests its exact revision even when WebView
  // strips the HTTP ETag. Android needs a stable local revision, not a HTTP
  // validator. The real response ETag remains separate in storage.
  const revision=(catalog.data as OfflineSnapshot<unknown,MediaRecord> & {catalogIntegrity:{revision:string}}).catalogIntegrity.revision;
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(revision))throw Error('La revisión del catálogo Android no es válida.');
  const etag='"hn-catalog-'+revision+'"';
  const valid=()=>current()&&context.liveCatalogRef.current===catalog;
  // Join the existing catalog writer barrier so sync, profile, logout and
  // explicit clearing cannot race a second native catalog publication.
  const task=context.offlineCatalogSaveRef.current.catch(()=>undefined).then(async()=>{
    if(!valid())return false;
    if(!await port.hasNativePhotoCatalog(etag)){
      if(!valid())return false;
      await saveOfflineCatalog(catalog.data,catalog.etag??undefined,undefined,etag);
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

/** A live, accepted 304 can migrate a verified online startup index without
 * a new network request. Do not enable Offline or revive a superseded catalog. */
export async function admitNativeCatalogAfterOnlineStartup(context:NativeCatalogAdmission,items:MediaRecord[],current:()=>boolean):Promise<boolean>{
  if(!current()||!(await offlineSettings()).enabled||!current())return false;
  const confirmed=await confirmNativeCatalog(context,items,current);
  if(!confirmed||!current())return false;
  if(window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()!==true)return true;
  const catalog=context.liveCatalogRef.current;
  const revision=(catalog?.data as (OfflineSnapshot & {catalogIntegrity?:{revision?:string}})|undefined)?.catalogIntegrity?.revision??'';
  return (await import('./native-offline-access')).authorizeNativeOfflineAccess(revision,()=>current()&&context.liveCatalogRef.current===catalog);
}
