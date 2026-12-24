import { nativePhotoKey } from './native-photo-identity';
import { loadNativePhotoCatalog } from './native-photo-port';

type SavedPhoto = {accountId?:string;key:string;mimeType:string;uploadedAt:string;driveModifiedAt?:string|null;trashedAt?:string|null};
type SavedCatalog = {items:SavedPhoto[];folders:unknown[];accounts:unknown[];google?:unknown};
type NativeIndex = {id:'native-index-v1';etag:string;rows:[string,number][]};

/** The SQLite receipt and verified private file are authoritative. This IDB
 * projection is disposable metadata; it never masquerades as a Cache receipt. */
export function projectVerifiedNativeIndex(data:SavedCatalog, etag:string, inventory:ReadonlyMap<string,number>):NativeIndex|null {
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
  const rows:[string,number][]=[];
  for (const [key,bytes] of inventory) {
    if (valid.has(key) && Number.isSafeInteger(bytes) && bytes>0 && bytes<=15*1024*1024) rows.push([key,bytes]);
  }
  rows.sort((a,b)=>a[0].localeCompare(b[0]));
  return {id:'native-index-v1',etag,rows};
}

/** Rebuild missing or damaged WebView metadata in one transaction. Preserve a
 * different valid browser catalog: the native snapshot may be older. Explicit
 * opt-out also wins. Native inventory is reverified on each physical scan. */
export async function recoverNativeOfflineIndex(db:IDBDatabase, inventory:ReadonlyMap<string,number>,
    current:()=>boolean):Promise<number> {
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
    const oldIndex=await read<NativeIndex>('native-index-v1');
    if (!current() || settings?.enabled===false ||
        (catalog?.etag?.startsWith('"hn-catalog-') && catalog.etag!==saved.etag &&
          Array.isArray(catalog.data?.items))) { tx.abort(); await done.catch(()=>{}); return 0; }
    const catalogDamaged=!catalog || catalog.etag!==saved.etag ||
      JSON.stringify(catalog.data)!==JSON.stringify(saved.data);
    const indexDamaged=!oldIndex || oldIndex.etag!==index.etag ||
      JSON.stringify(oldIndex.rows)!==JSON.stringify(index.rows);
    if (!settings || settings.enabled!==true)
      store.put({id:'settings',enabled:true,autoWifi:false,maxBytes:2*1024**3,lastSyncedAt:null});
    if (catalogDamaged)
      store.put({id:'catalog',data:saved.data,etag:saved.etag,savedAt:new Date().toISOString()});
    if (indexDamaged) store.put(index);
    await done;
    return catalogDamaged || indexDamaged || !settings ? index.rows.length : 0;
  } catch (error) {
    try { tx.abort(); } catch { /* Transaction already ended. */ }
    await done.catch(()=>{});
    throw error;
  }
}
