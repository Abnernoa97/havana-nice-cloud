/** AUDIO-only browser upload. Shares Drive's resumable protocol but never uses gallery state. */
export interface AudioItem {
  key: string;
  remoteId?: string;
  name: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
  accountId?: string;
  accountEmail?: string;
  sha256Checksum?: string | null;
  trashedAt?: string | null;
  folderKey?: string | null;
}
/** Explicit AUDIO-only limit: 3 decimal GB per audio file, not a shared gallery quota. */
export const MAX_AUDIO_UPLOAD_BYTES = 3_000_000_000;
export const AUDIO_CHUNK_BYTES = 8 * 1024 * 1024;

export function audioMimeType(name: string): 'audio/mpeg' | 'audio/mp4' {
  return /\.m4a$/i.test(name) ? 'audio/mp4' : 'audio/mpeg';
}
export function isAudioFile(file: Pick<File, 'name' | 'size' | 'type'>): boolean {
  if (!/^[^\\/]+\.(mp3|m4a)$/i.test(file.name) || !Number.isSafeInteger(file.size) ||
      file.size <= 0 || file.size > MAX_AUDIO_UPLOAD_BYTES) return false;
  const type = file.type.trim().toLowerCase();
  if (type === '' || type === 'application/octet-stream') return true;
  return audioMimeType(file.name) === 'audio/mp4'
    ? ['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac'].includes(type)
    : ['audio/mpeg', 'audio/mp3', 'audio/x-mpeg'].includes(type);
}
export function formatAudioBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1_000_000_000) return (bytes / 1048576).toFixed(1) + ' MB';
  return (bytes / 1_000_000_000).toFixed(2) + ' GB';
}
export async function fetchAudioLibrary(request: typeof fetch = fetch): Promise<AudioItem[]> {
  const response = await request('/api/audio', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('No se pudo cargar la biblioteca de audio.');
  const data = await response.json() as { items?: AudioItem[] };
  if (!Array.isArray(data.items)) throw new Error('La biblioteca respondió con datos inválidos.');
  return data.items;
}
export async function uploadAudioFile(
  file: File,
  onProgress: (percent: number) => void,
  request: typeof fetch = fetch,
  folderKey: string | null = null,
): Promise<AudioItem> {
  if (file.size > MAX_AUDIO_UPLOAD_BYTES) {
    throw new Error('El límite por archivo de AUDIO es 3 GB.');
  }
  if (!isAudioFile(file)) {
    throw new Error('Selecciona un archivo MP3 o M4A válido y que no esté vacío.');
  }
  const sessionResponse = await request('/api/audio/upload/session', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: file.name, size: file.size, type: file.type, ...(folderKey ? { folderKey } : {}) }),
  });
  if (!sessionResponse.ok) {
    if (sessionResponse.status === 413) {
      const detail = await sessionResponse.json().catch(() => null) as { error?: string } | null;
      if (detail?.error === 'audio_file_too_large') throw new Error('El límite por archivo de AUDIO es 3 GB.');
      throw new Error('No hay espacio suficiente en una sola cuenta conectada para este audio.');
    }
    if (sessionResponse.status === 401) throw new Error('La sesión caducó. Vuelve a entrar a HAVANA CLOUD.');
    throw new Error('No se pudo preparar la subida del audio.');
  }
  const session = await sessionResponse.json() as { uploadKey?: string; chunkSize?: number };
  if (!session.uploadKey || typeof session.uploadKey !== 'string') throw new Error('Sesión de audio inválida.');
  // Strictly bounded chunks, no copies of the full audio file and no local cache writes.
  const chunkSize = Math.min(AUDIO_CHUNK_BYTES, Math.max(1, Number(session.chunkSize) || AUDIO_CHUNK_BYTES));
  let offset = 0;
  let noProgressCount = 0;
  onProgress(0);
  while (offset < file.size) {
    const nextEnd = Math.min(file.size, offset + chunkSize);
    const chunk = file.slice(offset, nextEnd);
    let response: Response | null = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        response = await request('/api/audio/upload/chunk', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'content-type': 'application/octet-stream',
            'x-upload-key': session.uploadKey,
            'x-upload-start': String(offset),
          },
          body: chunk,
        });
        if (response.ok || response.status < 500 && response.status !== 429) break;
      } catch {
        // Transient network failures may be retried against the same resumable offset.
      }
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
    }
    if (!response?.ok) {
      const message = response?.status === 401
        ? 'La sesión caducó. Vuelve a entrar a HAVANA CLOUD.'
        : 'No se confirmó la subida. Comprueba AUDIO antes de volver a intentarlo.';
      throw new Error(message);
    }
    const result = await response.json() as {
      complete?: boolean; nextOffset?: number; item?: AudioItem;
    };
    if (result.complete) {
      if (!result.item?.key) throw new Error('El audio se subió pero falta confirmar su registro.');
      onProgress(100);
      return result.item;
    }
    const acknowledged = Number(result.nextOffset);
    if (!Number.isSafeInteger(acknowledged) || acknowledged < offset || acknowledged > file.size) {
      throw new Error('Google Drive devolvió un avance de audio inválido.');
    }
    if (acknowledged === offset) {
      noProgressCount += 1;
      if (noProgressCount >= 4) throw new Error('La subida no avanzó. Comprueba AUDIO antes de reintentar.');
    } else noProgressCount = 0;
    offset = acknowledged;
    onProgress(Math.min(99, Math.round(offset / file.size * 100)));
  }
  throw new Error('El audio requiere confirmación final del servidor.');
}
