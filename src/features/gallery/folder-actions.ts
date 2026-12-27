import type { Dispatch, SetStateAction, RefObject } from 'react';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord } from '../../services/media-types';
import { postCloudMutation } from '../../services/mutation-client';
import { replaceFolderByKey, buildOptimisticFolderMove, getFolderDescendantKeys } from './catalog';
import { canMoveSelectedFolder } from './folder-selection';

type FolderActionOptions = {
  denyOfflineWrite: () => boolean;
  folderAction: FolderRecord | null;
  folderRename: string;
  folders: FolderRecord[];
  mediaItems: MediaRecord[];
  currentFolderKey: string | null;
  privateDataReadVersionRef: RefObject<number>;
  setFolders: Dispatch<SetStateAction<FolderRecord[]>>;
  setMediaItems: Dispatch<SetStateAction<MediaRecord[]>>;
  setCurrentFolderKey: Dispatch<SetStateAction<string | null>>;
  closeFolderActionAfterSuccess: () => void;
  flashGalleryMessage: (message: string) => void;
  loadPrivateData: () => Promise<unknown>;
  loadTrashItems: () => Promise<unknown>;
};

// One per-render action owner. No effects, new storage, or background requests.
export function createFolderActions({ denyOfflineWrite, folderAction, folderRename, folders, mediaItems, currentFolderKey, privateDataReadVersionRef, setFolders, setMediaItems, setCurrentFolderKey, closeFolderActionAfterSuccess, flashGalleryMessage, loadPrivateData, loadTrashItems }: FolderActionOptions) {
  async function renameFolderAction() {
    if (denyOfflineWrite()) return;
    if (!folderAction) return;

    const name = folderRename.trim();
    if (!name) {
      flashGalleryMessage('Escribe un nombre para el álbum.');
      return;
    }

    const original = folderAction;
    const optimistic: FolderRecord = { ...original, name };

    setFolders((current) => replaceFolderByKey(current, optimistic.key, optimistic));
    closeFolderActionAfterSuccess();
    flashGalleryMessage('Guardando nombre…');

    try {
      const response = await postCloudMutation('/api/folders/update', {
          key: original.key,
          name,
        });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        error?: string;
      };

      if (!response.ok || !data.folder) {
        throw new Error(data.error || 'No se pudo actualizar el álbum.');
      }

      setFolders((current) => current.map((entry) => (
        entry.key === data.folder?.key ? data.folder : entry
      )));
      flashGalleryMessage('Nombre actualizado.');
    } catch (error) {
      setFolders((current) => replaceFolderByKey(current, original.key, original));
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo actualizar el álbum.');
      void loadPrivateData();
    }
  }

  async function moveFolderByKey(sourceKey: string, parentKey: string | null, afterOptimistic: () => void) {
    if (denyOfflineWrite()) return;
    const original = folders.find(folder => folder.key === sourceKey);
    if (!original || !canMoveSelectedFolder(folders, sourceKey, parentKey)) return;
    const optimistic = buildOptimisticFolderMove(original, parentKey, folders);

    // Reject catalog reads started before this optimistic folder move.
    privateDataReadVersionRef.current += 1;
    // Navigation must never wait for the network mutation.
    setFolders((current) => replaceFolderByKey(current, optimistic.key, optimistic));
    afterOptimistic();
    flashGalleryMessage('Moviendo álbum…');

    try {
      const response = await postCloudMutation('/api/folders/update', {
          key: original.key,
          parentKey,
        });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        error?: string;
      };

      if (!response.ok || !data.folder) {
        throw new Error(data.error || 'No se pudo mover el álbum.');
      }

      setFolders((current) => current.map((entry) => (
        entry.key === data.folder?.key ? data.folder : entry
      )));
      flashGalleryMessage('Álbum movido.');

      // Reconcile sibling sort order later; never block Back or the next gesture.
      void loadPrivateData();
    } catch (error) {
      setFolders((current) => replaceFolderByKey(current, original.key, original));
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo mover el álbum.');
      void loadPrivateData();
    }
  }

  async function moveFolderAction(parentKey: string | null) {
    if (folderAction) await moveFolderByKey(folderAction.key, parentKey, closeFolderActionAfterSuccess);
  }

  async function deleteFolderAction() {
    if (denyOfflineWrite()) return;
    if (!folderAction) return;

    const originalAction = folderAction;
    const originalFolders = folders;
    const originalMedia = mediaItems;
    const originalCurrentFolderKey = currentFolderKey;

    const descendantKeys = getFolderDescendantKeys(originalAction.key, folders);
    const optimisticDeleteKeys = new Set<string>([
      originalAction.key,
      ...descendantKeys,
    ]);
    const optimisticMediaKeys = new Set(
      mediaItems
        .filter((item) => item.folderKey !== null && optimisticDeleteKeys.has(item.folderKey))
        .map((item) => item.key),
    );

    // UI-first: disappear immediately, free navigation, finish server work behind it.
    setFolders((current) => current.filter((entry) => !optimisticDeleteKeys.has(entry.key)));
    setMediaItems((current) => current.filter((item) => !optimisticMediaKeys.has(item.key)));

    if (currentFolderKey && optimisticDeleteKeys.has(currentFolderKey)) {
      setCurrentFolderKey(originalAction.parentKey);
    }

    closeFolderActionAfterSuccess();
    flashGalleryMessage(
      optimisticMediaKeys.size
        ? 'Borrando carpeta · enviando archivos a Papelera…'
        : 'Borrando carpeta…',
    );

    try {
      const serverTrashedMediaKeys = new Set<string>();
      let serverDeletedFolderKeys = new Set<string>();
      let deletionCompleted = false;

      // A large folder is processed in safe backend batches. Its tree is only
      // deleted after all its media were moved to the HAVANA NICE CLOUD bin.
      for (let pass = 0; pass < 1000; pass += 1) {
        const response = await fetch('/api/folders/delete', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ key: originalAction.key }),
        });

        const data = await response.json().catch(() => ({})) as {
          ok?: boolean;
          partial?: boolean;
          remaining?: number;
          deletedFolderKeys?: string[];
          trashedMediaKeys?: string[];
          error?: string;
        };

        if (
          response.status === 202 &&
          data.partial === true &&
          Array.isArray(data.trashedMediaKeys) &&
          data.trashedMediaKeys.length > 0 &&
          typeof data.remaining === 'number' &&
          data.remaining > 0
        ) {
          data.trashedMediaKeys.forEach((key) => serverTrashedMediaKeys.add(key));
          continue;
        }

        if (
          !response.ok || data.ok !== true ||
          !Array.isArray(data.deletedFolderKeys) ||
          !Array.isArray(data.trashedMediaKeys) ||
          data.remaining !== 0
        ) {
          throw new Error(data.error || 'No se pudo completar el borrado de la carpeta.');
        }

        serverDeletedFolderKeys = new Set(data.deletedFolderKeys);
        data.trashedMediaKeys.forEach((key) => serverTrashedMediaKeys.add(key));
        deletionCompleted = true;
        break;
      }

      if (!deletionCompleted) {
        throw new Error('La carpeta es demasiado grande para completar el borrado de una sola vez.');
      }

      setFolders((current) => current.filter((entry) => !serverDeletedFolderKeys.has(entry.key)));
      setMediaItems((current) => current.filter((item) => !serverTrashedMediaKeys.has(item.key)));

      flashGalleryMessage(
        serverTrashedMediaKeys.size
          ? 'Carpeta borrada · archivos enviados a Papelera.'
          : 'Carpeta borrada.',
      );

      void loadTrashItems();
    } catch (error) {
      setFolders(originalFolders);
      setMediaItems(originalMedia);
      setCurrentFolderKey(originalCurrentFolderKey);
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo borrar la carpeta.');
      // Earlier batches might already be in Papelera: server is authoritative.
      void loadPrivateData();
      void loadTrashItems();
    }
  }

  return { renameFolderAction, moveFolderAction, moveFolderByKey, deleteFolderAction };
}
