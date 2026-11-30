import type { MediaRecord } from '../../services/media-types';
import {offlineSettings,readOfflineCopyInventory,idFor,isPreparedOfflineReceipt,
  type OfflineSettings,type OfflineCopyInventory} from './engine';
import {browserLocalCachePorts} from './cache';
import {supportsNativePhotoPreparation,beginNativePhotoPreparation,missingNativePhotos,prepareNativePhoto,
  type NativePhotoCandidate} from './native-photo-port';

/** Transitional migration of existing verified photo bodies, owned by the
 * same Smart Offline Sync coordinator. No remote photo fetch, no new cache,
 * no web deletion. Bounded batches preserve gallery responsiveness. */
export async function prepareNativePhotoLibrary(items:MediaRecord[],
    knownSettings:(OfflineSettings & {lastSyncedAt:string|null})|undefined,
    knownInventory:OfflineCopyInventory|undefined,current:()=>boolean):Promise<void> {
  if (!supportsNativePhotoPreparation() || !current()) return;
  try {
    const settings = knownSettings ?? await offlineSettings();
    if (!settings.enabled || !current()) return;
    const usage = await beginNativePhotoPreparation(settings.autoWifi,current);
    if (!usage || usage.used===null || usage.reserved===null || !current()) return;
    let free = usage.quota-usage.used-usage.reserved;
    if (free<=0) return;
    const inventory = knownInventory ?? await readOfflineCopyInventory();
    const byId = new Map(inventory.all.map(row=>[row.id,row]));
    const candidates:NativePhotoCandidate[]=[];
    for (const kind of ['thumbnail','preview'] as const) {
      for (const item of items) {
        if (!item.accountId || item.trashedAt || item.driveTrashed || !item.mimeType.startsWith('image/')) continue;
        const row=byId.get(idFor(item,kind));
        if (!row || row.bytes>1024*1024 || !isPreparedOfflineReceipt(item,kind,row,inventory.cachedUrls,location.href)) continue;
        candidates.push({item,kind,bytes:row.bytes});
      }
    }
    let imported=0;
    for(let offset=0;offset<candidates.length && imported<64 && free>0 && current();offset+=32) {
      const batch=candidates.slice(offset,offset+32);
      const missing=await missingNativePhotos(batch,current);
      if (!missing || !current()) return;
      for(const index of missing) {
        const copy=batch[index];
        if (!current() || imported>=64 || free<=0) return;
        if(copy.bytes>free) continue;
        const row=byId.get(idFor(copy.item,copy.kind));
        if(!row) continue;
        const body=await browserLocalCachePorts.matchPhoto(row.url);
        if (!body || !current()) continue;
        if (await prepareNativePhoto(copy,body,current)) { imported++; free-=copy.bytes; }
        else if (!current()) return;
      }
      await new Promise<void>(resolve=>setTimeout(resolve,0));
    }
  } catch { /* optional native preparation never invalidates the browser fallback */ }
}
