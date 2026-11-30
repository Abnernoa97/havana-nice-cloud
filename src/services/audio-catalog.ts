/** Shared authenticated audio catalog reader and DTO. No upload or offline state. */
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
