import type { PointerEventHandler } from 'react';
import GalleryThumbnail from './GalleryThumbnail';
import { formatDuration, formatFileSize } from '../../services/media-utilities';
import type { MediaRecord, LocalThumbnailPermission } from '../../services/media-types';

/** Canonical gallery media tile; all native playback, viewer and drag decisions stay in App. */
export default function GalleryMediaTile({
  item, selected, draggingSource, dropTarget, localMode, authenticatedItem, duration,
  onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onPointerLeave,
  onContextSelect, onOpen,
}: {
  item: MediaRecord;
  selected: boolean;
  draggingSource: boolean;
  dropTarget: boolean;
  localMode: LocalThumbnailPermission;
  authenticatedItem?: MediaRecord;
  duration: number;
  onPointerDown: PointerEventHandler<HTMLButtonElement>;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerUp: PointerEventHandler<HTMLButtonElement>;
  onPointerCancel: PointerEventHandler<HTMLButtonElement>;
  onPointerLeave: PointerEventHandler<HTMLButtonElement>;
  onContextSelect: () => void;
  onOpen: () => void;
}) {
  const isVideo = item.mimeType.startsWith('video/');
  return (
    <article
      data-media-key={item.key}
      className={`contentTile mediaTile ${selected ? 'selected' : ''} ${draggingSource ? 'mediaDraggingSource' : ''} ${dropTarget ? 'mediaDropMediaTarget' : ''}`}
    >
      <button
        className="mediaPreview mediaOpenButton"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={onPointerLeave}
        onContextMenu={(event) => { event.preventDefault(); onContextSelect(); }}
        onClick={onOpen}
        aria-label={isVideo ? `Abrir video ${item.name}` : `Abrir foto ${item.name}`}
      >
        <GalleryThumbnail localMode={localMode} authenticatedItem={authenticatedItem} item={item} />
        {isVideo && <span className="videoThumbPlay" aria-hidden="true">▶</span>}
        {isVideo && formatDuration(duration) && (
          <span className="videoDuration">{formatDuration(duration)}</span>
        )}
        {selected && <span className="gallerySelectionMark" aria-hidden="true">✓</span>}
      </button>

      <div className="tileMeta mediaInfo listInfoPanel">
        <b>{item.name}</b>
        <small>{formatFileSize(item.size)} · {item.storageProvider==='drime'||item.accountId.startsWith('drime:')?'Drime Cloud':'Google Drive'}</small>
        <span className="listMetaLine" aria-hidden="true">
          <span>{isVideo ? 'VIDEO' : 'FOTO'}</span>
          <span>·</span>
          <span>{formatFileSize(item.size)}</span>
          <span>·</span>
          <span>{new Date(item.uploadedAt).toLocaleDateString('es-MX', {
            day: '2-digit', month: 'short', year: 'numeric',
          })}</span>
        </span>
      </div>
    </article>
  );
}
