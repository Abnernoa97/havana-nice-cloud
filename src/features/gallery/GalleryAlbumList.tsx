import type { ReactNode, PointerEventHandler, PointerEvent as ReactPointerEvent } from 'react';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord, LocalThumbnailPermission } from '../../services/media-types';
import GalleryAlbumTile from './GalleryAlbumTile';
import AlbumSeparator from './AlbumSeparator';
import { separatorSlot, type AlbumSeparatorRecord } from './album-separators';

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
  separators, onMoveSeparator, onRemoveSeparator, selectedFolderKey, insertion,
}: {
  folders: FolderRecord[];
  selectedFolderKey: string | null;
  insertion: { key: string; side: 'before' | 'after' } | null;
  separators: AlbumSeparatorRecord[];
  onMoveSeparator: (id: string, slot: number) => void;
  onRemoveSeparator: (id: string) => void;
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
  const children: ReactNode[] = [];
  const bySlot = new Map<number, AlbumSeparatorRecord[]>();
  for (const separator of separators) {
    const slot = separatorSlot(separator.slot, folders.length);
    const atSlot = bySlot.get(slot) ?? [];
    atSlot.push(separator);
    bySlot.set(slot, atSlot);
  }
  const appendSeparators = (slot: number) => {
    for (const separator of bySlot.get(slot) ?? []) {
      children.push(<AlbumSeparator key={'separator:' + separator.id} separator={separator} slot={slot} count={folders.length} onMove={onMoveSeparator} onRemove={onRemoveSeparator} />);
    }
  };
  folders.forEach((folder, albumIndex) => {
        appendSeparators(albumIndex);
        const previewMedia = covers.directCovers.get(folder.key)
          ?? covers.descendantCovers.get(folder.key) ?? [];
        const albumMediaCount = covers.directCounts.get(folder.key) ?? 0;
        const nestedFolders = covers.childCounts.get(folder.key) ?? 0;
        children.push(
          <GalleryAlbumTile
            key={folder.key}
            folder={folder}
            previewMedia={previewMedia}
            firstCoverPriority={albumIndex < 3}
            albumMediaCount={albumMediaCount}
            nestedFolders={nestedFolders}
            isSelected={selectedFolderKey === folder.key}
            insertionSide={insertion?.key === folder.key ? insertion.side : null}
            selectionActive={selectedFolderKey !== null}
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
  });
  appendSeparators(folders.length);
  return <>{children}</>;
}
