import { getOriginWriteCapacity } from '../../services/offline-origin-capacity';

/**
 * Independent OPFS queue for compressed videos only. The existing offline
 * gallery, service worker caches and Smart Offline Sync are never modified.
 */
export interface QueuedOpfsVideo {
  sourceKey: string;
  sourceProof?: string;
  compressedSha256?: string;
  name: string;
  originalSize: number;
  compressedSize: number;
  savedPercent: number;
  mimeType: string;
  createdAt: string;
  uploadKey?: string;
  nextOffset?: number;
  syncedAt?: string;
  remoteId?: string;
}

type OpfsIndex = Record<string, QueuedOpfsVideo>;
const DIR = 'hn-secondary-opfs-videos-v1';
const INDEX = 'video-index.json';
const SKIPPED_INDEX = 'video-compression-skipped-v1.json';
/** A failed size reduction is deterministic only for this source size and quality preset. */
export interface SkippedOpfsVideo {
  sourceKey: string;
  name: string;
  originalSize: number;
  quality: string;
  reason: 'no_space_saved';
  skippedAt: string;
}
type SkippedIndex = Record<string, SkippedOpfsVideo>;
function skipKey(sourceKey: string, originalSize: number, quality: string): string {
  return sourceKey + ':' + originalSize + ':' + quality;
}
async function readSkippedIndex(root: FileSystemDirectoryHandle): Promise<SkippedIndex> {
  try {
    const file = await root.getFileHandle(SKIPPED_INDEX);
    const data: unknown = JSON.parse(await (await file.getFile()).text());
    return data && typeof data === 'object' && !Array.isArray(data) ? data as SkippedIndex : {};
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return {};
    throw error;
  }
}
export async function listSkippedOpfsVideos(): Promise<SkippedOpfsVideo[]> {
  const root = await directory();
  return Object.values(await readSkippedIndex(root))
    .filter(row => row && validKey(row.sourceKey) && row.reason === 'no_space_saved');
}
export async function rememberIneffectiveOpfsCompression(
  entry: Omit<SkippedOpfsVideo, 'skippedAt' | 'reason'>,
): Promise<void> {
  if (!validKey(entry.sourceKey) || !Number.isSafeInteger(entry.originalSize) ||
      entry.originalSize <= 0 || !/^(light|balanced|high)$/.test(entry.quality)) {
    throw new Error('Identificador de compresión inválido.');
  }
  const root = await directory();
  const skipped = await readSkippedIndex(root);
  skipped[skipKey(entry.sourceKey, entry.originalSize, entry.quality)] = {
    ...entry, reason: 'no_space_saved', skippedAt: new Date().toISOString(),
  };
  const file = await root.getFileHandle(SKIPPED_INDEX, { create: true });
  const writer = await file.createWritable();
  try {
    await writer.write(JSON.stringify(skipped));
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

export function isOpfsAvailable(): boolean {
  return typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function';
}
function validKey(sourceKey: string): boolean {
  return /^[a-zA-Z0-9_:\-.]{1,160}$/.test(sourceKey);
}
async function directory(): Promise<FileSystemDirectoryHandle> {
  if (!isOpfsAvailable()) throw new Error('OPFS no está disponible en este navegador.');
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(DIR, { create: true });
}
async function readIndex(root: FileSystemDirectoryHandle): Promise<OpfsIndex> {
  try {
    const handle = await root.getFileHandle(INDEX);
    const data = await (await handle.getFile()).text();
    const parsed: unknown = JSON.parse(data);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as OpfsIndex : {};
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return {};
    throw error;
  }
}
async function writeIndex(root: FileSystemDirectoryHandle, index: OpfsIndex): Promise<void> {
  const handle = await root.getFileHandle(INDEX, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(JSON.stringify(index));
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
}
function fileName(sourceKey: string): string {
  if (!validKey(sourceKey)) throw new Error('Identificador de video inválido.');
  return 'compressed-' + sourceKey + '.webm';
}
export async function listQueuedOpfsVideos(): Promise<QueuedOpfsVideo[]> {
  const root = await directory();
  const index = await readIndex(root);
  return Object.values(index).filter(item => item && validKey(item.sourceKey))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
/**
 * Verify local OPFS files for the device sync counter. The remote inventory
 * is shared; these checked keys describe only physically playable copies
 * available on THIS phone. This function reads but never changes OPFS.
 */
export async function listPlayableOpfsVideoKeys(): Promise<string[]> {
  const root = await directory();
  const index = await readIndex(root);
  const playable: string[] = [];
  for (const entry of Object.values(index)) {
    if (!entry || !validKey(entry.sourceKey) ||
        !entry.mimeType.startsWith('video/webm') ||
        !Number.isSafeInteger(entry.compressedSize) || entry.compressedSize <= 4) continue;
    try {
      const handle = await root.getFileHandle(fileName(entry.sourceKey));
      const file = await handle.getFile();
      if (file.size !== entry.compressedSize) continue;
      const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      if (head[0] === 0x1a && head[1] === 0x45 &&
          head[2] === 0xdf && head[3] === 0xa3) {
        playable.push(entry.sourceKey);
      }
    } catch {
      // File eviction or interrupted copy: do not claim offline availability.
    }
  }
  return playable;
}

export async function getQueuedOpfsVideo(sourceKey: string): Promise<File> {
  const root = await directory();
  const handle = await root.getFileHandle(fileName(sourceKey));
  return handle.getFile();
}
/**
 * Read-only lookup for the existing gallery. A cached copy is usable only if
 * its video-only OPFS index, physical file size and WebM signature agree.
 *
 * This NEVER creates, deletes or updates a local file. Missing or evicted
 * copies simply return null and leave the original gallery path untouched.
 */
export async function findPlayableOpfsVideo(sourceKey: string, expectedProof?: string | null): Promise<File | null> {
  if (expectedProof===null || !isOpfsAvailable() || !validKey(sourceKey)) return null;
  try {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle(DIR);
    const index = await readIndex(folder);
    const entry = index[sourceKey];
    if (!entry || entry.sourceKey!==sourceKey || (expectedProof!==undefined && entry.sourceProof!==expectedProof) || !entry.mimeType.startsWith('video/webm') ||
        !Number.isSafeInteger(entry.compressedSize) || entry.compressedSize <= 4) return null;
    const handle = await folder.getFileHandle(fileName(sourceKey));
    const file = await handle.getFile();
    if (file.size !== entry.compressedSize) return null;
    const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (header[0] !== 0x1a || header[1] !== 0x45 ||
        header[2] !== 0xdf || header[3] !== 0xa3) return null;
    return file;
  } catch {
    return null;
  }
}

export async function patchQueuedOpfsVideo(
  sourceKey: string,
  update: Partial<Omit<QueuedOpfsVideo, 'sourceKey' | 'compressedSize' | 'originalSize'>>,
): Promise<QueuedOpfsVideo> {
  const root = await directory();
  const index = await readIndex(root);
  const current = index[sourceKey];
  if (!current) throw new Error('No se encontró el video comprimido en OPFS.');
  const next = { ...current, ...update, sourceKey, originalSize: current.originalSize, compressedSize: current.compressedSize };
  index[sourceKey] = next;
  await writeIndex(root, index);
  return next;
}


/**
 * Incremental OPFS writer: no hard maximum source-video size and no full
 * compressed Blob in JS RAM. A failed attempt removes ONLY its own incomplete
 * video file, never the gallery's offline files or existing queue entries.
 */
export interface CompressedOpfsWriter {
  append(chunk: Blob): Promise<void>;
  commit(record: Omit<QueuedOpfsVideo, 'createdAt' | 'uploadKey' | 'nextOffset' | 'syncedAt' | 'remoteId'>): Promise<QueuedOpfsVideo>;
  abort(): Promise<void>;
}
export async function createCompressedOpfsWriter(sourceKey: string): Promise<CompressedOpfsWriter> {
  const name = fileName(sourceKey);
  const root = await directory();
  const previous = await readIndex(root);
  if (previous[sourceKey]) throw new Error('Esta copia ya está registrada en OPFS.');
  // Ask for persistence where supported; denied requests still work as
  // best-effort storage and never modify the primary offline engine.
  await navigator.storage.persist?.().catch(() => false);
  const before = await getOriginWriteCapacity(0);
  if (before.reason === 'origin-quota') {
    throw new Error('Espacio compartido insuficiente: se protege Smart Offline Sync.');
  }
  const handle = await root.getFileHandle(name, { create: true });
  const writer = await handle.createWritable();
  let bytesWritten = 0;
  let closed = false;
  let committed = false;
  return {
    async append(chunk: Blob) {
      if (closed) throw new Error('La escritura OPFS ya se cerró.');
      if (!chunk.size) return;
      // Reserve available space for pre-existing Smart Offline Sync storage.
      const room = await getOriginWriteCapacity(chunk.size);
      // If estimate() is unavailable, retain the previous browser-native
      // QuotaExceededError fallback instead of disabling OPFS entirely.
      if (room.reason === 'origin-quota') {
        throw new Error('OPFS detuvo la compresión para proteger el almacenamiento compartido.');
      }
      await writer.write(chunk);
      bytesWritten += chunk.size;
    },
    async commit(record) {
      if (closed || record.sourceKey !== sourceKey || !bytesWritten ||
          record.compressedSize !== bytesWritten ||
          !record.mimeType.startsWith('video/webm') ||
          record.originalSize <= bytesWritten) {
        throw new Error('La copia comprimida no pasó la verificación de integridad.');
      }
      await writer.close();
      closed = true;
      const file = await handle.getFile();
      if (file.size !== bytesWritten) throw new Error('El archivo escrito en OPFS está incompleto.');
      const freshIndex = await readIndex(root);
      if (freshIndex[sourceKey]) {
        throw new Error('El video ya se guardó en otra sesión. No se reemplazará.');
      }
      const next: QueuedOpfsVideo = { ...record, createdAt: new Date().toISOString() };
      freshIndex[sourceKey] = next;
      await writeIndex(root, freshIndex);
      committed = true;
      return next;
    },
    async abort() {
      if (committed) return;
      if (!closed) {
        await writer.abort().catch(() => {});
        closed = true;
      }
      await root.removeEntry(name).catch(() => {});
    },
  };
}
