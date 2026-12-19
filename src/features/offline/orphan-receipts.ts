import { idFor, offlinePhotoUrl, versionFor, type OfflineMedia, type StoredEntry } from './receipt-policy';
import { readBoundedImageBlob, verifyPhotoSource } from './photo-source-validation';

type Photo = OfflineMedia & {
  storageProvider?: string; accountId?: string; remoteId?: string; remoteHash?: string;
  trashedAt?: string | null; driveTrashed?: boolean;
  drimeThumbnail?: {remoteId:string;remoteHash:string;size:number;sha256:string};
};

/** Repair metadata only. A canonical URL or MIME never proves the owner or
 * revision. Only an exact small JPEG digest from the already authorized
 * offline catalog can recover a missing receipt. Unknown files stay intact.
 */
export async function recoverOrphanPhotoReceipts(input: {
  items: readonly Photo[];
  receipts: readonly StoredEntry[];
  cachedUrls: ReadonlySet<string>;
  cache: Pick<Cache, 'match'>;
  baseHref: string;
  current: () => boolean;
  commit: (receipt: StoredEntry) => Promise<void>;
}): Promise<number> {
  const existing = new Set(input.receipts.map(row => row.id));
  const keys = new Map<string, Photo | null>();
  for (const item of input.items) keys.set(item.key, keys.has(item.key) ? null : item);
  let recovered = 0, checked = 0;
  for (const item of keys.values()) {
    if (!input.current()) break;
    if (!item || item.storageProvider !== 'drime' || item.accountId !== 'drime:primary' ||
        !item.key.startsWith('drime:') || !item.mimeType.startsWith('image/') ||
        item.trashedAt || item.driveTrashed || !item.remoteId || !item.remoteHash) continue;
    const expected = item.drimeThumbnail;
    const id = idFor(item, 'thumbnail'), url = offlinePhotoUrl(item, 'thumbnail');
    if (existing.has(id) || !expected?.remoteId || !expected.remoteHash ||
        !Number.isSafeInteger(expected.size) || expected.size < 4 || expected.size > 131072 ||
        !/^[a-f0-9]{64}$/.test(expected.sha256) ||
        !input.cachedUrls.has(new URL(url, input.baseHref).href)) continue;
    try {
      const response = await input.cache.match(url);
      if (!response?.ok || !input.current()) continue;
      const blob = await readBoundedImageBlob(response, expected.size);
      if (!await verifyPhotoSource(blob, expected) || !input.current()) continue;
      await input.commit({id,url,version:versionFor(item),bytes:blob.size,verifiedAt:new Date().toISOString()});
      existing.add(id);
      recovered++;
    } catch { /* A corrupt file or a failed receipt cannot erase other copies. */ }
    if (++checked % 16 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  return recovered;
}
