// Pure display labels for existing HAVANA CLOUD catalog and Drive metadata.
// Does not call Google Drive, modify accounts, or access local storage.
export type GalleryPathFolder = {
  key: string;
  name: string;
  parentKey: string | null;
  source?: 'app' | 'google-drive';
  sourceAccountId?: string;
  sourceRemoteId?: string;
};
export type GalleryPathMedia = {
  accountId: string;
  accountEmail: string;
  driveParentId?: string | null;
  source?: 'app' | 'google-drive';
  remoteId: string;
};
export type GalleryPathAccount = {
  id: string;
  email: string;
  rootRemoteId?: string | null;
};

/** Shared, read-only ancestor traversal for album and Drive labels. */
function folderNameTrail(start: GalleryPathFolder | undefined, folders: GalleryPathFolder[]) {
  const parts: string[] = [];
  const visited = new Set<string>();
  let cursor = start;
  while (cursor && !visited.has(cursor.key)) {
    visited.add(cursor.key);
    parts.unshift(cursor.name);
    cursor = cursor.parentKey
      ? folders.find((folder) => folder.key === cursor?.parentKey)
      : undefined;
  }
  return parts;
}

/** Original FolderActionSheet and MoveMediaSheet display label without UI state. */
export function formatFolderDisplayPath(folder: GalleryPathFolder, folders: GalleryPathFolder[]) {
  return folderNameTrail(folder, folders).join(' / ');
}

export function buildFolderPath(folderKey: string | null, folders: GalleryPathFolder[]) {
  if (!folderKey) return 'Álbumes / Raíz';
  const parts = folderNameTrail(folders.find((folder) => folder.key === folderKey), folders);
  return parts.length ? `Álbumes / ${parts.join(' / ')}` : 'Álbumes / Raíz';
}

export function buildDriveLocation(item: GalleryPathMedia, folders: GalleryPathFolder[], googleAccounts: GalleryPathAccount[]) {
  const account = googleAccounts.find((entry) => entry.id === item.accountId);
  const driveFolder = item.driveParentId
    ? folders.find((folder) => (
        folder.source === 'google-drive' &&
        folder.sourceAccountId === item.accountId &&
        folder.sourceRemoteId === item.driveParentId
      ))
    : null;

  let folderPath = 'Ubicación de Drive pendiente de indexar';

  if (driveFolder) {
    folderPath = folderNameTrail(driveFolder, folders).join(' / ');
  } else if (item.driveParentId && account?.rootRemoteId === item.driveParentId) {
    folderPath = 'Google Drive / Raíz';
  } else if (!item.driveParentId && item.source === 'app') {
    folderPath = 'Google Drive / ubicación física administrada por HAVANA NICE CLOUD';
  }

  return {
    accountEmail: account?.email || item.accountEmail,
    folderPath,
    remoteId: item.remoteId,
  };
}

