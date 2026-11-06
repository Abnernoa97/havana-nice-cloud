/**
 * Independent OPFS queue for compressed videos only. The existing offline
 * gallery, service worker caches and Smart Offline Sync are never modified.
 */
export interface QueuedOpfsVideo {
  sourceKey: string;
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
// Leave headroom for the primary offline gallery, thumbnails and browser data.
const SHARED_ORIGIN_RESERVE_BYTES = 256 * 1024 * 1024;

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
export async function getQueuedOpfsVideo(sourceKey: string): Promise<File> {
  const root = await directory();
  const handle = await root.getFileHandle(fileName(sourceKey));
  return handle.getFile();
}
export async function queueCompressedOpfsVideo(
  record: Omit<QueuedOpfsVideo, 'createdAt' | 'uploadKey' | 'nextOffset' | 'syncedAt' | 'remoteId'>,
  blob: Blob,
): Promise<QueuedOpfsVideo> {
  if (!validKey(record.sourceKey) || !blob.size || blob.size !== record.compressedSize ||
      !record.mimeType.startsWith('video/webm') || record.originalSize <= blob.size) {
    throw new Error('La copia comprimida no pasó las verificaciones.');
  }
  const root = await directory();
  const index = await readIndex(root);
  if (index[record.sourceKey]?.syncedAt) throw new Error('El video ya se encuentra sincronizado.');
  const quota = await navigator.storage.estimate().catch(() => null);
  if (quota?.quota != null && quota.usage != null &&
      quota.quota - quota.usage < blob.size + SHARED_ORIGIN_RESERVE_BYTES) {
    throw new Error('Espacio local insuficiente para guardar la copia comprimida.');
  }
  const handle = await root.getFileHandle(fileName(record.sourceKey), { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
  const next: QueuedOpfsVideo = {
    ...record, createdAt: new Date().toISOString(),
  };
  index[record.sourceKey] = next;
  await writeIndex(root, index);
  return next;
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
  const before = await navigator.storage.estimate().catch(() => null);
  if (before?.quota != null && before.usage != null &&
      before.quota - before.usage < SHARED_ORIGIN_RESERVE_BYTES) {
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
      const estimate = await navigator.storage.estimate().catch(() => null);
      if (estimate?.quota != null && estimate.usage != null &&
          estimate.quota - estimate.usage < chunk.size + SHARED_ORIGIN_RESERVE_BYTES) {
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
