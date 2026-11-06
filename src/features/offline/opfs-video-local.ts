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
  if (quota?.quota && quota.usage && quota.quota - quota.usage < blob.size + 16 * 1024 * 1024) {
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
