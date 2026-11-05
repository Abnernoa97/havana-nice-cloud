import type { PointerEventHandler, PointerEvent as ReactPointerEvent } from 'react';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord, LocalThumbnailPermission } from '../../services/media-types';
import GalleryAlbumTile from './GalleryAlbumTile';

interface AlbumCovers {
  directCovers: Map<string, MediaRecord[]>;
  descendantCovers: Map<string, MediaRecord[]>;
  directCounts: Map<string, number>;
  childCounts: Map<string, number>;
}

/** Gallery album list; its catalog is computed once in App, never refetched here. */
export default function GalleryAlbumList({
  folders, covers, draggingFolderKey, groupingFolderKey, mediaDropFolderKey,
  localMode, authenticatedCatalog, onPointerDown, onPointerMove,
  onPointerUp, onPointerCancel, onPointerLeave, onActions, onOpen,
}: {
  folders: FolderRecord[];
  covers: AlbumCovers;
  draggingFolderKey: string | null;
  groupingFolderKey: string | null;
  mediaDropFolderKey: string | null;
  localMode: LocalThumbnailPermission;
  authenticatedCatalog: Map<string, MediaRecord> | null;
  onPointerDown: (folder: FolderRecord, event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerUp: (folder: FolderRecord, event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: PointerEventHandler<HTMLButtonElement>;
  onPointerLeave: PointerEventHandler<HTMLButtonElement>;
  onActions: (folder: FolderRecord) => void;
  onOpen: (folder: FolderRecord) => void;
}) {
  return (
    <>
      {folders.map((folder, albumIndex) => {
        const previewMedia = covers.directCovers.get(folder.key)
          ?? covers.descendantCovers.get(folder.key) ?? [];
        const albumMediaCount = covers.directCounts.get(folder.key) ?? 0;
        const nestedFolders = covers.childCounts.get(folder.key) ?? 0;
        return (
          <GalleryAlbumTile
            key={folder.key}
            folder={folder}
            previewMedia={previewMedia}
            firstCoverPriority={albumIndex < 3}
            albumMediaCount={albumMediaCount}
            nestedFolders={nestedFolders}
            isDraggingSource={draggingFolderKey === folder.key}
            isGroupTarget={groupingFolderKey === folder.key}
            isMediaDropTarget={mediaDropFolderKey === folder.key}
            localMode={localMode}
            authenticatedCatalog={authenticatedCatalog}
            onPointerDown={(event) => onPointerDown(folder, event)}
            onPointerMove={onPointerMove}
            onPointerUp={(event) => onPointerUp(folder, event)}
            onPointerCancel={onPointerCancel}
            onPointerLeave={onPointerLeave}
            onActions={() => onActions(folder)}
            onOpen={() => onOpen(folder)}
          />
        );
      })}
    </>
  );
}
