import type { PointerEventHandler } from 'react';
import GalleryThumbnail from './GalleryThumbnail';
import type { MediaRecord, LocalThumbnailPermission } from '../../services/media-types';
import type { FolderRecord } from '../../services/folder-types';

/** A real gallery album tile. Drag/order/history operations stay in the owning App. */
export default function GalleryAlbumTile({
  folder,
  previewMedia,
  firstCoverPriority,
  albumMediaCount,
  nestedFolders,
  isSelected, selectionActive, insertionSide,
  isDraggingSource,
  isGroupTarget,
  isMediaDropTarget,
  localMode,
  authenticatedCatalog,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onActions,
  onOpen,
}: {
  folder: FolderRecord;
  previewMedia: MediaRecord[];
  firstCoverPriority: boolean;
  albumMediaCount: number;
  nestedFolders: number;
  isSelected: boolean;
  insertionSide: 'before' | 'after' | null;
  selectionActive: boolean;
  isDraggingSource: boolean;
  isGroupTarget: boolean;
  isMediaDropTarget: boolean;
  localMode: LocalThumbnailPermission;
  authenticatedCatalog: Map<string, MediaRecord> | null;
  onPointerDown: PointerEventHandler<HTMLButtonElement>;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerUp: PointerEventHandler<HTMLButtonElement>;
  onPointerCancel: PointerEventHandler<HTMLButtonElement>;
  onPointerLeave: PointerEventHandler<HTMLButtonElement>;
  onActions: () => void;
  onOpen: () => void;
}) {
  return (
    <button
      data-folder-key={folder.key}
      data-folder-insertion={insertionSide ?? undefined}
      className={`contentTile folderTile samsungAlbumTile ${isSelected ? 'folderSelected' : ''} ${isDraggingSource ? 'folderDraggingSource' : ''} ${isGroupTarget ? 'folderGroupTarget' : ''} ${isMediaDropTarget ? 'mediaDropFolderTarget' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={onPointerLeave}
      onContextMenu={(event) => {
        event.preventDefault();
        onActions();
      }}
      onClick={onOpen}
      aria-label={'Abrir álbum ' + folder.name}
      aria-pressed={selectionActive ? isSelected : undefined}
    >
      {isSelected && <span className="folderSelectedCheck" aria-hidden="true">✓</span>}
      <span
        className={'folderPreview albumCover albumCover-' + Math.max(1, previewMedia.length)}
        aria-hidden="true"
      >
        {previewMedia.length ? (
          previewMedia.map((preview, coverIndex) => (
            <GalleryThumbnail
              localMode={localMode}
              authenticatedItem={authenticatedCatalog?.get(preview.key)}
              key={preview.key}
              item={preview}
              priority={firstCoverPriority && coverIndex === 0}
            />
          ))
        ) : (
          <span className="emptyAlbumGlyph">
            <span className="folderShape" />
          </span>
        )}
      </span>
      <span className="tileMeta albumMeta">
        <b>{folder.name}</b>
        <small>{String(albumMediaCount + nestedFolders)}</small>
        <span className="listMetaLine" aria-hidden="true">
          <span>ÁLBUM</span>
          <span>·</span>
          <span>{albumMediaCount} archivo{albumMediaCount === 1 ? '' : 's'}</span>
          {nestedFolders > 0 && (
            <>
              <span>·</span>
              <span>{nestedFolders} subálbum{nestedFolders === 1 ? '' : 'es'}</span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}
