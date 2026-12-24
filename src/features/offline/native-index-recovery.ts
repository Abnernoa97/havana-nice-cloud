import { nativePhotoKey } from './native-photo-identity';
import { loadNativePhotoCatalog } from './native-photo-port';

type SavedPhoto = {accountId?:string;key:string;mimeType:string;uploadedAt:string;driveModifiedAt?:string|null;trashedAt?:string|null};
type SavedCatalog = {items:SavedPhoto[];folders:unknown[];accounts:unknown[];google?:unknown};


/** Rebuild the account- and revision-bound index in memory from native evidence.
 * Never persist a second index or fabricate a browser Cache receipt. */
export function projectVerifiedNativeIndex(data:SavedCatalog, etag:string, inventory:ReadonlyMap<string,number>):Map<string,number>|null {
  if (!etag.startsWith('"hn-catalog-') || !Array.isArray(data?.items) ||
      !Array.isArray(data.folders) || !Array.isArray(data.accounts) || data.items.length>100000) return null;
  const valid = new Set<string>();
  for (const item of data.items) {
    if (!item || typeof item.mimeType!=='string') return null;
    if (!item.mimeType.startsWith('image/') || item.trashedAt) continue;
    if (typeof item.key!=='string' || !item.key || item.key.length>512 ||
        typeof item.accountId!=='string' || !item.accountId || item.accountId.length>512 ||
        typeof item.uploadedAt!=='string') return null;
    for (const kind of ['thumbnail','preview'] as const) {
      const key=nativePhotoKey(item,kind);
      if (key) valid.add(key);
    }
  }
  const index = new Map<string,number>();
  for (const [key,bytes] of inventory) {
    if (valid.has(key) && Number.isSafeInteger(bytes) && bytes>0 && bytes<=15*1024*1024) index.set(key,bytes);
  }
  return index;
}

/** Restore only the WebView metadata that the gallery needs. The verified
 * native inventory remains the source of truth; there is no durable duplicate.
 * Preserve a newer browser catalog and explicit opt-out. */
export async function recoverNativeOfflineIndex(db:IDBDatabase, inventory:ReadonlyMap<string,number>,
    current:()=>boolean, maxBytes:number):Promise<number> {
  const saved=await loadNativePhotoCatalog<SavedCatalog>();
  if (!saved || !current()) return 0;
  const index=projectVerifiedNativeIndex(saved.data,saved.etag,inventory);
  if (!index) return 0;
  const tx=db.transaction('meta','readwrite');
  const store=tx.objectStore('meta');
  const read=<T>(key:string)=>new Promise<T|undefined>((resolve,reject)=>{
    const request=store.get(key);
    request.onsuccess=()=>resolve(request.result as T|undefined);
    request.onerror=()=>reject(request.error);
  });
  const done=new Promise<void>((resolve,reject)=>{
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??Error('native_index_tx_aborted'));
    tx.onerror=()=>reject(tx.error??Error('native_index_tx_failed'));
  });
  try {
    const settings=await read<{enabled?:boolean;maxBytes?:number}>('settings');
    const catalog=await read<{etag?:string;data?:SavedCatalog}>('catalog');
    const obsoleteIndex=await read<unknown>('native-index-v1');
    if (!current() || settings?.enabled===false ||
        (catalog?.etag?.startsWith('"hn-catalog-') && catalog.etag!==saved.etag &&
          Array.isArray(catalog.data?.items))) { tx.abort(); await done.catch(()=>{}); return 0; }
    const catalogDamaged=!catalog || catalog.etag!==saved.etag ||
      JSON.stringify(catalog.data)!==JSON.stringify(saved.data);
    if (!settings || settings.enabled!==true)
      store.put({id:'settings',enabled:true,autoWifi:false,maxBytes,lastSyncedAt:null});
    if (catalogDamaged)
      store.put({id:'catalog',data:saved.data,etag:saved.etag,savedAt:new Date().toISOString()});
    if (obsoleteIndex !== undefined) store.delete('native-index-v1');
    await done;
    return catalogDamaged || !settings || settings.enabled!==true ? index.size : 0;
  } catch (error) {
    try { tx.abort(); } catch { /* Transaction already ended. */ }
    await done.catch(()=>{});
    throw error;
  }
}
