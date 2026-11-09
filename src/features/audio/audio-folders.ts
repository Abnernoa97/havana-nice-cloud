/**
 * Dedicated AUDIO folder transport. Does not modify MP3 files, gallery folders,
 * OPFS or Drive. One metadata-only creation request per user submit.
 */
export interface AudioFolder {
  key: string;
  name: string;
  parentKey?: string | null;
  createdAt: string;
}

export async function listAudioFolders(request: typeof fetch = fetch): Promise<AudioFolder[]> {
  const response = await request('/api/audio/folders', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('No se pudieron cargar las carpetas de AUDIO.');
  const body = await response.json() as { folders?: AudioFolder[] };
  if (!Array.isArray(body.folders)) throw new Error('La lista de carpetas es inválida.');
  return body.folders;
}

export async function createAudioFolder(
  name: string,
  request: typeof fetch = fetch,
  parentKey: string | null = null,
): Promise<{ folder: AudioFolder; created: boolean }> {
  const response = await request('/api/audio/folders', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, ...(parentKey ? { parentKey } : {}) }),
  });
  if (response.status === 400) throw new Error('Escribe un nombre válido de hasta 64 caracteres.');
  if (response.status === 404) throw new Error('La carpeta de destino ya no existe.');
  if (response.status === 401) throw new Error('Tu sesión caducó. Vuelve a iniciar sesión.');
  if (!response.ok) throw new Error('No se pudo guardar la carpeta. Intenta nuevamente.');
  const body = await response.json() as { folder?: AudioFolder; created?: boolean };
  if (!body.folder?.key || !body.folder?.name) {
    throw new Error('La carpeta no pudo confirmarse. Vuelve a abrir AUDIO antes de repetir.');
  }
  return { folder: body.folder, created: body.created === true };
}
