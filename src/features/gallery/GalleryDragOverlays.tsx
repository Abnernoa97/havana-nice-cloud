import type { ComponentProps, Ref } from 'react';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord, LocalThumbnailPermission } from '../../services/media-types';
import type { buildAlbumCoverIndex } from './catalog';
import { FolderDragGhost, MediaDragGhost } from './GalleryDragGhosts';

interface GalleryDragOverlaysProps {
  mediaDragVisual: ComponentProps<typeof MediaDragGhost>['visual'] | null;
  folderDragVisual: ComponentProps<typeof FolderDragGhost>['visual'] | null;
  mediaItems: MediaRecord[];
  folders: FolderRecord[];
  albumCoverIndex: ReturnType<typeof buildAlbumCoverIndex>;
  localMode: LocalThumbnailPermission;
  authenticatedCatalog: ReadonlyMap<string, MediaRecord> | null;
  mediaGhostRef: Ref<HTMLDivElement>;
  folderGhostRef: Ref<HTMLDivElement>;
  cloneFolderCover: (node: HTMLSpanElement | null) => void;
}

/** Presentation-only owner for the existing two drag ghosts.
 * All pointer capture, hit testing, reorder writes, thumbnail permissions and
 * drag animation remain in their original owners. No new media requests.
 */
export default function GalleryDragOverlays({
  mediaDragVisual, folderDragVisual, mediaItems, folders, albumCoverIndex,
  localMode, authenticatedCatalog, mediaGhostRef, folderGhostRef, cloneFolderCover,
}: GalleryDragOverlaysProps) {
  // Preserve first-match lookups even if a malformed catalog contains duplicate keys.
  const item = mediaDragVisual
    ? mediaItems.find(entry => entry.key === mediaDragVisual.key)
    : undefined;
  const folder = folderDragVisual
    ? folders.find(entry => entry.key === folderDragVisual.key)
    : undefined;
  const covers = folder
    ? albumCoverIndex.directCovers.get(folder.key)
      ?? albumCoverIndex.descendantCovers.get(folder.key) ?? []
    : [];

  return (
    <>
      {mediaDragVisual && item && (
        <MediaDragGhost
          visual={mediaDragVisual}
          item={item}
          localMode={localMode}
          authenticatedItem={authenticatedCatalog?.get(item.key)}
          ghostRef={mediaGhostRef}
        />
      )}
      {folderDragVisual && folder && (
        <FolderDragGhost
          visual={folderDragVisual}
          folder={folder}
          coverCount={covers.length}
          mediaCount={albumCoverIndex.directCounts.get(folder.key) ?? 0}
          nestedCount={albumCoverIndex.childCounts.get(folder.key) ?? 0}
          ghostRef={folderGhostRef}
          cloneCover={cloneFolderCover}
        />
      )}
    </>
  );
}
