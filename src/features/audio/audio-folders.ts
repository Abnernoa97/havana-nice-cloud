/**
 * Dedicated AUDIO folder transport. Does not modify MP3 files, gallery folders,
 * OPFS or Drive. One metadata-only creation request per user submit.
 */
export interface AudioFolder {
  key: string;
  name: string;
  parentKey?: string | null;
  createdAt: string;
  coverMediaKey?: string | null;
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


/** Update one virtual AUDIO folder without editing any gallery media or Drive files. */
export interface AudioFolderChanges {
  name?: string;
  parentKey?: string | null;
  coverMediaKey?: string | null;
}

export async function updateAudioFolder(
  key: string,
  changes: AudioFolderChanges,
  request: typeof fetch = fetch,
): Promise<AudioFolder> {
  const response = await request('/api/audio/folders/update', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ key, ...changes }),
  });
  const body = await response.json().catch(() => null) as {
    folder?: AudioFolder; error?: string;
  } | null;
  if (response.status === 401) throw new Error('Tu sesión caducó. Vuelve a entrar.');
  if (response.status === 404) throw new Error('La carpeta o la foto ya no existe. Actualiza AUDIO.');
  if (body?.error === 'duplicate_name') throw new Error('Ya existe una carpeta con ese nombre en esa ubicación.');
  if (body?.error === 'cycle') throw new Error('No puedes mover una carpeta dentro de sí misma.');
  if (body?.error === 'invalid_cover') throw new Error('La foto ya no está disponible. Elige otra.');
  if (!response.ok) throw new Error('No se pudieron guardar los cambios de la carpeta.');
  const saved = body?.folder;
  if (!saved || saved.key !== key
    || (changes.parentKey !== undefined && (saved.parentKey ?? null) !== changes.parentKey)
    || (changes.coverMediaKey !== undefined && (saved.coverMediaKey ?? null) !== changes.coverMediaKey)) {
    throw new Error('No se pudo confirmar el cambio. Abre AUDIO nuevamente.');
  }
  return saved;
}

/**
 * Bounded, repeatable deletion of AUDIO folder structure only. The server
 * first rehomes every MP3 to the parent, never removing physical files.
 */
export async function deleteAudioFolder(
  key: string,
  request: typeof fetch = fetch,
): Promise<void> {
  let previousRemaining = Number.POSITIVE_INFINITY;
  for (let step = 0; step < 500; step += 1) {
    const response = await request('/api/audio/folders/delete', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const body = await response.json().catch(() => null) as {
      done?: boolean; remaining?: number;
    } | null;
    if (response.status === 401) throw new Error('Tu sesión caducó. Vuelve a entrar.');
    if (response.status === 404) throw new Error('La carpeta ya no existe. Actualiza AUDIO.');
    if (!response.ok && response.status !== 202) {
      throw new Error('No se pudo eliminar la carpeta. Los MP3 siguen guardados.');
    }
    if (body?.done === true && response.ok) return;
    const remaining = body?.remaining;
    if (response.status !== 202 || !Number.isSafeInteger(remaining)
      || remaining === undefined || remaining < 0 || remaining >= previousRemaining) {
      throw new Error('La eliminación no avanzó. Actualiza AUDIO para reintentar.');
    }
    previousRemaining = remaining;
  }
  throw new Error('La carpeta contiene demasiados elementos para esta operación. Actualiza AUDIO.');
}
