import { hasVerifiedBootstrapCatalog } from '../../services/catalog-conditional-version';
import { loadAuthorizedNativePhotoCatalog, saveNativePhotoCatalog } from './native-photo-port';
import { nativePhotoReadEpoch, primeNativePhotoManifest } from './native-photo-reader-state';
import { indexNativePhotoManifest } from './native-photo-reader';
import type { LocalPhotoRecord } from './receipt-policy';

/** The private Android catalog, not the compatibility WebView index, is
 * authoritative on a host that explicitly supports this contract. */
export async function readAuthoritativeNativeCatalog<T extends object>(): Promise<{data:T;etag:string|null}|null> {
  const readerEpoch=nativePhotoReadEpoch();
  const saved = await loadAuthorizedNativePhotoCatalog<T & {nativeCatalogHttpEtag?:string|null}>();
  if (!saved || !hasVerifiedBootstrapCatalog(saved.data, saved.etag)) return null;
  // The bridge already read and verified the complete catalog and exact proof.
  // First visible album covers should not transfer that entire catalog again.
  const records=(saved.data as {items?:LocalPhotoRecord[]}).items;
  if(Array.isArray(records)&&readerEpoch===nativePhotoReadEpoch())
    primeNativePhotoManifest(indexNativePhotoManifest(records),readerEpoch);
  const data = {...saved.data};
  const hasHttp = Object.hasOwn(data, 'nativeCatalogHttpEtag');
  const http = data.nativeCatalogHttpEtag;
  delete data.nativeCatalogHttpEtag;
  // A derived local revision is not evidence of a real HTTP validator.
  const etag = !hasHttp ? saved.etag : http === `W/${saved.etag}` || http === saved.etag ? http : null;
  return {data, etag};
}

/** Caller has already admitted the live authenticated bootstrap. Native
 * commit is required even when the WebView lost its HTTP ETag. */
export async function commitAuthoritativeNativeCatalog(snapshot: object, httpEtag?:string, expectedRevision?:string): Promise<void> {
  if (!hasVerifiedBootstrapCatalog(snapshot, httpEtag)) throw Error('native_catalog_unconfirmed');
  const revision = (snapshot as {catalogIntegrity:{revision:string}}).catalogIntegrity.revision;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(revision)) throw Error('native_catalog_unconfirmed');
  const etag = '"hn-catalog-'+revision+'"';
  if (expectedRevision && expectedRevision !== etag) throw Error('native_catalog_unconfirmed');
  if (!await saveNativePhotoCatalog(snapshot, etag, httpEtag??null)) throw Error('native_catalog_unconfirmed');
}
