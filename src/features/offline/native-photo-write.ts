import { nativePhotoBridge, sendNativePhoto } from './native-photo-bridge';

type NativePhotoItem = {
  key: string;
  accountId?: string;
  uploadedAt: string;
  driveModifiedAt?: string | null;
};

export async function saveNewNativePhoto(
  item: NativePhotoItem,
  kind: 'thumbnail' | 'preview',
  blob: Blob,
  signal: AbortSignal,
): Promise<boolean> {
  if (!item.accountId || !nativePhotoBridge() || signal.aborted ||
      blob.size < 1 || blob.size > 1024 * 1024) return false;
  try {
    const data = new Uint8Array(await blob.arrayBuffer());
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    const sha = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    let raw = '';
    for (let start = 0; start < data.length; start += 8192)
      raw += String.fromCharCode(...data.subarray(start, start + 8192));
    if (signal.aborted) return false;
    const reply = await sendNativePhoto({
      op: 'import', accountId: item.accountId, key: item.key,
      revision: item.driveModifiedAt || item.uploadedAt || '1',
      kind, bytes: blob.size, mime: blob.type.toLowerCase(), sha, data: btoa(raw),
    }, 3000);
    if (signal.aborted) return false;
    if (reply?.capacityDenied) throw new DOMException('Sin capacidad para otra copia nativa.', 'QuotaExceededError');
    return reply?.ok === true;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') throw error;
    return false;
  }
}
