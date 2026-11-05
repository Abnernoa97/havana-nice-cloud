import { useMemo } from 'react';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord } from '../../services/media-types';
import {
  selectCurrentFolder, selectChildFolders, selectFolderMedia,
  selectGallerySearchResults, buildAlbumCoverIndex,
} from './catalog';

/** The only read-only gallery projection: catalog → album, media and search.
 * App retains catalog/session/drag state; this hook owns no state, I/O,
 * cache access, network requests, listeners or duplicate virtualization.
 */
export default function useGalleryCatalogView({
  folders, mediaItems, currentFolderKey, gallerySearch, folderDragOrder,
}: {
  folders: FolderRecord[];
  mediaItems: MediaRecord[];
  currentFolderKey: string | null;
  gallerySearch: string;
  folderDragOrder: string[] | null;
}) {
  const currentFolder = useMemo(
    () => selectCurrentFolder(folders, currentFolderKey),
    [folders, currentFolderKey],
  );
  const childFolders = useMemo(
    () => selectChildFolders(folders, currentFolderKey),
    [folders, currentFolderKey],
  );
  const visibleMedia = useMemo(
    () => selectFolderMedia(mediaItems, currentFolderKey),
    [mediaItems, currentFolderKey],
  );
  const albumCoverIndex = useMemo(
    () => buildAlbumCoverIndex(folders, mediaItems),
    [folders, mediaItems],
  );
  const { normalizedSearch, shownFolders, shownMedia } = useMemo(
    () => selectGallerySearchResults(childFolders, visibleMedia, gallerySearch, folderDragOrder),
    [childFolders, visibleMedia, gallerySearch, folderDragOrder],
  );
  return {
    currentFolder, childFolders, visibleMedia, albumCoverIndex,
    normalizedSearch, shownFolders, shownMedia,
  };
}
