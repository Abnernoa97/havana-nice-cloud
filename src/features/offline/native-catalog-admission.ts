import type { RefObject } from 'react';
import type { MediaRecord } from '../../services/media-types';
import { saveOfflineCatalog, type OfflineSnapshot } from './engine';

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
  const valid=()=>current()&&context.liveCatalogRef.current===catalog;
  await context.offlineCatalogSaveRef.current;
  if(!valid())return false;
  if(!await port.hasNativePhotoCatalog(catalog.etag)){
    if(!valid())return false;
    await saveOfflineCatalog(catalog.data,catalog.etag);
    if(!await port.hasNativePhotoCatalog(catalog.etag))throw Error('Catálogo Android pendiente. Las copias se conservan.');
  }
  return valid();
}

