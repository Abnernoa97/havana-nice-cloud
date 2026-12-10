import type { ComponentType, PointerEventHandler, PointerEvent as ReactPointerEvent, TouchEventHandler } from 'react';
import { formatFileSize } from '../../services/media-utilities';
import TrashFilePlaceholder, { isTrashFileWithoutImagePreview } from './TrashFilePlaceholder';
import type { LocalThumbnailPermission, MediaRecord } from '../../services/media-types';

/** Single trash gallery list. Keep back/history and selection decision in App. */
export default function TrashMediaList({
  trashItems, trashSelectedKeys, viewModeClass, localMode, authenticatedCatalog, Thumbnail,
  onTouchStart, onTouchMove, onTouchEnd, onPointerDown, onPointerMove,
  onPointerEnd, onContextSelect, onOpenOrSelect,
}: {
  trashItems: MediaRecord[];
  trashSelectedKeys: string[];
  viewModeClass: string;
  localMode: LocalThumbnailPermission;
  authenticatedCatalog: Map<string, MediaRecord> | null;
  Thumbnail: ComponentType<{ item: MediaRecord; localMode: LocalThumbnailPermission; authenticatedItem?: MediaRecord }>;
  onTouchStart: TouchEventHandler<HTMLElement>;
  onTouchMove: TouchEventHandler<HTMLElement>;
  onTouchEnd: TouchEventHandler<HTMLElement>;
  onPointerDown: (key: string, event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerEnd: () => void;
  onContextSelect: (key: string, alreadySelected: boolean) => void;
  onOpenOrSelect: (key: string) => void;
}) {
  return (
    <section
      className={`contentCollection ${viewModeClass} insideAlbumCollection mediaOnly trashCollection ${trashSelectedKeys.length ? 'selectionMode' : ''}`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      {trashItems.map((item) => {
        const isVideo = item.mimeType.startsWith('video/');
        const isFile = isTrashFileWithoutImagePreview(item);
        const selected = trashSelectedKeys.includes(item.key);
        return (
          <article className={`contentTile mediaTile ${selected ? 'selected' : ''}`} key={item.key}>
            <button
              className="mediaPreview mediaOpenButton"
              onPointerDown={(event) => onPointerDown(item.key, event)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerEnd}
              onPointerCancel={onPointerEnd}
              onPointerLeave={onPointerEnd}
              onContextMenu={(event) => { event.preventDefault(); onContextSelect(item.key, selected); }}
              onClick={() => onOpenOrSelect(item.key)}
              aria-label={isVideo ? `Abrir video ${item.name}` : isFile ? `Abrir archivo ${item.name}` : `Abrir foto ${item.name}`}
            >
              {isFile
                ? <TrashFilePlaceholder item={item} />
                : <Thumbnail localMode={localMode} authenticatedItem={authenticatedCatalog?.get(item.key)} item={item} />}
              {isVideo && <span className="videoThumbPlay" aria-hidden="true">▶</span>}
              {selected && <span className="gallerySelectionMark" aria-hidden="true">✓</span>}
            </button>
            <div className="tileMeta mediaInfo trashMediaInfo">
              <b>{item.name}</b>
              <small>{formatFileSize(item.size)} · {item.storageProvider==='drime'||item.accountId.startsWith('drime:')?'Drime Cloud':'Google Drive'}</small>
            </div>
          </article>
        );
      })}
    </section>
  );
}
