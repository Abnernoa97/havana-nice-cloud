import type { AudioItem } from './mp3-upload';

/** One authenticated logical move. Never uploads a second MP3 or calls the gallery API. */
export async function moveAudioToFolder(
  key: string,
  folderKey: string | null,
  request: typeof fetch = fetch,
): Promise<AudioItem> {
  const response = await request('/api/audio/move', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ key, folderKey }),
  });
  if (response.status === 401) throw new Error('Tu sesión caducó. Inicia sesión nuevamente.');
  if (response.status === 404) throw new Error('El audio o la carpeta ya no existe. Vuelve a abrir AUDIO.');
  if (!response.ok) throw new Error('No se pudo mover el audio. Intenta nuevamente.');
  const data = await response.json().catch(() => null) as { item?: AudioItem } | null;
  if (!data?.item || data.item.key !== key || data.item.folderKey !== folderKey) {
    throw new Error('No se pudo confirmar el movimiento. Vuelve a abrir AUDIO.');
  }
  return data.item;
}
