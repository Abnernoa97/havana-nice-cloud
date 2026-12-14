import { useMemo, type ComponentProps, type PointerEvent as ReactPointerEvent } from 'react';
import type { MediaRecord, LocalThumbnailPermission } from '../../services/media-types';
import GalleryGrid from './GalleryGrid';
import GalleryAlbumList from './GalleryAlbumList';
import GalleryMediaTile from './GalleryMediaTile';

interface GalleryCollectionProps {
  grid: Omit<ComponentProps<typeof GalleryGrid>, 'children'>;
  albums: Omit<ComponentProps<typeof GalleryAlbumList>, 'onActions' | 'onOpen'>;
  media: MediaRecord[];
  selectedKeys: string[];
  draggingKeys: string[];
  mediaDropKey: string | null;
  localMode: LocalThumbnailPermission;
  authenticatedCatalog: Map<string, MediaRecord> | null;
  videoDurations: Record<string, number>;
  virtualize: boolean;
  topSpacer: number;
  bottomSpacer: number;
  onFolderActions: ComponentProps<typeof GalleryAlbumList>['onActions'];
  onFolderOpen: ComponentProps<typeof GalleryAlbumList>['onOpen'];
  onMediaPointerDown: (key: string, event: ReactPointerEvent<HTMLButtonElement>) => void;
  onMediaPointerMove: ComponentProps<typeof GalleryMediaTile>['onPointerMove'];
  onMediaPointerUp: (key: string, event: ReactPointerEvent<HTMLButtonElement>) => void;
  onMediaPointerCancel: ComponentProps<typeof GalleryMediaTile>['onPointerCancel'];
  onMediaPointerLeave: ComponentProps<typeof GalleryMediaTile>['onPointerLeave'];
  onMediaContextSelect: (key: string) => void;
  onMediaOpen: (item: MediaRecord) => void;
}

/** Main Gallery DOM owner. Native video, selection, drag and history decisions
 * stay in the App handlers passed below. Virtualization spacers keep their
 * original positions within one GalleryGrid; no second scroll observer.
 */
export default function GalleryCollection({
  grid, albums, media, selectedKeys, draggingKeys, mediaDropKey, localMode,
  authenticatedCatalog, videoDurations, virtualize, topSpacer, bottomSpacer,
  onFolderActions, onFolderOpen,
  onMediaPointerDown, onMediaPointerMove, onMediaPointerUp,
  onMediaPointerCancel, onMediaPointerLeave, onMediaContextSelect, onMediaOpen,
}: GalleryCollectionProps) {
  // A large selection must not repeat linear Array.includes() for every tile.
  // The same exact keys control the existing selected/dragging class names.
  const selectedKeySet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const draggingKeySet = useMemo(() => new Set(draggingKeys), [draggingKeys]);
  // One formatter per collection render, preserving the current device zone.
  const dateFormatter = media.length > 1 ? new Intl.DateTimeFormat('es-MX', {
    day: '2-digit', month: 'short', year: 'numeric',
  }) : undefined;
  return (
    <GalleryGrid {...grid}>
      <GalleryAlbumList {...albums} onActions={onFolderActions} onOpen={onFolderOpen} />
      {virtualize && topSpacer > 0 && (
        <div className="galleryVirtualSpacer" style={{ height: topSpacer }} aria-hidden="true" />
      )}
      {media.map((item) => (
        <GalleryMediaTile
          key={item.key}
          item={item}
          selected={selectedKeySet.has(item.key)}
          draggingSource={draggingKeySet.has(item.key)}
          dropTarget={mediaDropKey === item.key}
          localMode={localMode}
          authenticatedItem={authenticatedCatalog?.get(item.key)}
          duration={videoDurations[item.key]}
          dateFormatter={dateFormatter}
          onPointerDown={(event) => onMediaPointerDown(item.key, event)}
          onPointerMove={onMediaPointerMove}
          onPointerUp={(event) => onMediaPointerUp(item.key, event)}
          onPointerCancel={onMediaPointerCancel}
          onPointerLeave={onMediaPointerLeave}
          onContextSelect={() => onMediaContextSelect(item.key)}
          onOpen={() => onMediaOpen(item)}
        />
      ))}
      {virtualize && bottomSpacer > 0 && (
        <div className="galleryVirtualSpacer" style={{ height: bottomSpacer }} aria-hidden="true" />
      )}
    </GalleryGrid>
  );
}
