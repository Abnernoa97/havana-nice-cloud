import type { AudioItem } from './mp3-upload';

/** AUDIO-only actions: keep this API off gallery and OPFS routes. */
async function audioPost(
  path: string, keys: string[], request: typeof fetch,
): Promise<{ trashedKeys?: string[]; restoredKeys?: string[]; items?: AudioItem[]; failed?: Array<{ key: string; error: string }> }> {
  if (!keys.length || keys.length > 30) throw new Error('Selecciona entre 1 y 30 archivos de audio.');
  const response = await request(path, {
    method: 'POST', cache: 'no-store', credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ keys }),
  });
  if (response.status === 401) throw new Error('Tu sesión caducó. Inicia sesión nuevamente.');
  if (!response.ok) throw new Error('No se pudo completar la acción en AUDIO.');
  return await response.json() as { trashedKeys?: string[]; restoredKeys?: string[]; items?: AudioItem[] };
}

export async function trashAudioFiles(
  keys: string[], request: typeof fetch = fetch,
): Promise<string[]> {
  const result = await audioPost('/api/audio/delete', keys, request);
  if (!Array.isArray(result.trashedKeys)) throw new Error('No se confirmó el borrado en AUDIO.');
  return result.trashedKeys.filter(key => keys.includes(key));
}

export async function listTrashedAudio(
  request: typeof fetch = fetch,
): Promise<AudioItem[]> {
  const response = await request('/api/audio/trash', { cache: 'no-store', credentials: 'same-origin' });
  if (response.status === 401) throw new Error('Tu sesión caducó. Inicia sesión nuevamente.');
  if (!response.ok) throw new Error('No se pudo consultar la Papelera de AUDIO.');
  const data = await response.json().catch(() => null) as { items?: AudioItem[] } | null;
  if (!Array.isArray(data?.items)) throw new Error('La Papelera respondió con datos inválidos.');
  return data.items;
}

export async function restoreAudioFiles(
  keys: string[], request: typeof fetch = fetch,
): Promise<AudioItem[]> {
  const result = await audioPost('/api/audio/trash/restore', keys, request);
  if (!Array.isArray(result.restoredKeys) || !Array.isArray(result.items)) {
    throw new Error('No se confirmó la restauración en AUDIO.');
  }
  return result.items.filter(item =>
    keys.includes(item.key) && result.restoredKeys?.includes(item.key) && !item.trashedAt);
}

/** Only the original audio file is downloadable. Same native DownloadManager as visual files. */
export function downloadAudioFiles(
  items: AudioItem[],
  onResult: (message: string) => void,
): void {
  if (!items.length) return;
  const payload = items.map(item => ({
    key: item.key, name: item.name,
    mimeType: /\.m4a$/i.test(item.name) ? 'audio/mp4' : 'audio/mpeg',
    url: '/api/audio/' + encodeURIComponent(item.key) + '/content?download=1',
  }));
  try {
    const bridge = (window as Window & {
      HavanaNativeDownloads?: { isAvailable(): boolean; downloadItems(payload: string): number };
    }).HavanaNativeDownloads;
    if (bridge?.isAvailable()) {
      const queued = bridge.downloadItems(JSON.stringify({ items: payload }));
      if (queued > 0) {
        onResult(queued === 1 ? 'Descarga de audio iniciada.' : `${queued} descargas de audio iniciadas.`);
        return;
      }
    }
  } catch { /* Use the same browser download fallback as the gallery. */ }
  payload.forEach((item, index) => window.setTimeout(() => {
    const anchor = document.createElement('a');
    anchor.href = item.url;
    anchor.download = item.name;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }, index * 180));
  onResult(items.length === 1 ? 'Descarga de audio iniciada.' : `${items.length} descargas de audio iniciadas.`);
}
