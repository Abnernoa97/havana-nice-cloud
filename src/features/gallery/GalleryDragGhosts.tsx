import type { CSSProperties, Ref } from 'react';
import GalleryThumbnail from './GalleryThumbnail';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord, LocalThumbnailPermission } from '../../services/media-types';

type Position = { x: number; y: number; offsetX: number; offsetY: number; width: number; };
type MediaVisual = Position & { key: string; keys: string[]; height: number; };
type FolderVisual = Position & { key: string; groupTargetKey: string | null; };

/** Media drag ghost uses the existing authorized thumbnail, never a parallel source. */
export function MediaDragGhost({
  visual, item, localMode, authenticatedItem, ghostRef,
}: {
  visual: MediaVisual; item: MediaRecord; localMode: LocalThumbnailPermission;
  authenticatedItem?: MediaRecord; ghostRef: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ghostRef}
      className="mediaDragGhost"
      style={{
        left: visual.x - visual.offsetX,
        top: visual.y - visual.offsetY,
        width: visual.width,
        height: visual.height,
        '--hn-media-drag-x': '0px',
        '--hn-media-drag-y': '0px',
      } as CSSProperties}
      aria-hidden="true"
    >
      <GalleryThumbnail localMode={localMode} authenticatedItem={authenticatedItem} item={item} />
      {item.mimeType.startsWith('video/') && <span className="videoThumbPlay" aria-hidden="true">▶</span>}
      {visual.keys.length > 1 && <span className="mediaDragCount">{visual.keys.length}</span>}
    </div>
  );
}

/** Folder preview clones the already rendered cover; no new cache read or thumbnail mount. */
export function FolderDragGhost({
  visual, folder, coverCount, mediaCount, nestedCount, cloneCover, ghostRef,
}: {
  visual: FolderVisual;
  folder: FolderRecord;
  coverCount: number; mediaCount: number; nestedCount: number;
  cloneCover: (node: HTMLSpanElement | null) => void;
  ghostRef: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ghostRef}
      className="folderDragGhost"
      style={{
        left: visual.x - visual.offsetX,
        top: visual.y - visual.offsetY,
        width: visual.width,
      } as CSSProperties}
      aria-hidden="true"
    >
      <span ref={cloneCover} className={'folderPreview albumCover albumCover-' + Math.max(1, coverCount)} />
      <span className="tileMeta albumMeta listInfoPanel">
        <b>{folder.name}</b>
        <small>{String(mediaCount + nestedCount)}</small>
      </span>
    </div>
  );
}
