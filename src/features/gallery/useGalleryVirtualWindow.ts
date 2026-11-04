import { useLayoutEffect, useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';

/** Sole owner of the existing gallery window, measurement and scroll listeners.
 * Returns original rows and spacers; never downloads or touches cache/storage.
 * Native drag temporarily disables virtualization exactly as before.
 */
export default function useGalleryVirtualWindow({
  currentFolderKey, viewDensity, normalizedSearch, shownFoldersCount,
  shownMedia, mediaDragging, folderDragging,
}: {
  currentFolderKey: string | null;
  viewDensity: number;
  normalizedSearch: string;
  shownFoldersCount: number;
  shownMedia: MediaRecord[];
  mediaDragging: boolean;
  folderDragging: boolean;
}) {
  const galleryGridRef = useRef<HTMLElement>(null);
  const galleryGridMetricsRef = useRef<{ key: string; columns: number; stride: number; gap: number } | null>(null);
  const [galleryGridWindow, setGalleryGridWindow] = useState<{
    key: string; startRow: number; endRow: number; columns: number; stride: number; gap: number;
  } | null>(null);

  // Render only visible media rows in large, folder-free albums. The fallback
  // deliberately keeps the original DOM during any drag operation.
  const galleryGridKey = `${currentFolderKey || 'root'}:${viewDensity}:${normalizedSearch}`;
  const virtualizeGalleryGrid = Boolean(
    currentFolderKey && shownFoldersCount === 0 && shownMedia.length >= 180 &&
    !mediaDragging && !folderDragging
  );
  const approximateColumns = viewDensity === 0 ? 1 : viewDensity === 1 ? 3
    : viewDensity === 2 ? (window.innerWidth > 600 ? 6 : 4)
      : (window.innerWidth > 600 ? 8 : 5);
  const gridLayout = virtualizeGalleryGrid && galleryGridWindow?.key === galleryGridKey
    ? galleryGridWindow : null;
  const gridColumns = gridLayout?.columns || approximateColumns;
  const gridRowCount = Math.ceil(shownMedia.length / gridColumns);
  const gridStartRow = virtualizeGalleryGrid
    ? Math.min(Math.max(0, gridRowCount - 1), gridLayout?.startRow ?? 0)
    : 0;
  const gridEndRow = virtualizeGalleryGrid
    ? Math.min(gridRowCount, Math.max(gridStartRow + 1,
      gridLayout?.endRow ?? Math.min(gridRowCount, Math.ceil(96 / gridColumns))))
    : gridRowCount;
  const gridStride = gridLayout?.stride || (
    viewDensity === 0 ? 80 : Math.max(40, window.innerWidth / gridColumns)
  );
  const gridGap = gridLayout?.gap || 0;
  const galleryRenderMedia = virtualizeGalleryGrid
    ? shownMedia.slice(gridStartRow * gridColumns, Math.min(shownMedia.length, gridEndRow * gridColumns))
    : shownMedia;
  const galleryTopSpacer = gridStartRow ? Math.max(0, gridStartRow * gridStride - gridGap) : 0;
  const galleryBottomSpacer = gridEndRow < gridRowCount
    ? Math.max(0, (gridRowCount - gridEndRow) * gridStride - gridGap) : 0;

  useLayoutEffect(() => {
    if (!virtualizeGalleryGrid) {
      galleryGridMetricsRef.current = null;
      return;
    }
    const grid = galleryGridRef.current;
    if (!grid) return;
    let disposed = false;
    let pendingFrame: number | null = null;

    const measureAndUpdate = (refresh = false) => {
      if (disposed) return;
      let metrics = galleryGridMetricsRef.current;
      if (refresh || !metrics || metrics.key !== galleryGridKey) {
        const style = window.getComputedStyle(grid);
        const columns = Math.max(1, style.gridTemplateColumns.trim().split(/\s+/).length);
        const gap = Number.parseFloat(style.rowGap) || 0;
        const firstTile = grid.querySelector<HTMLElement>('.mediaTile');
        if (!firstTile) return;
        const height = firstTile.getBoundingClientRect().height;
        if (height < 1) return;
        metrics = { key: galleryGridKey, columns, stride: height + gap, gap };
        galleryGridMetricsRef.current = metrics;
      }
      const bounds = grid.getBoundingClientRect();
      const rows = Math.ceil(shownMedia.length / metrics.columns);
      // Group rows into blocks of four: fewer full React re-renders
      // during a fast vertical flick while keeping generous overscan.
      const firstVisibleRow = Math.max(0, Math.floor(-bounds.top / metrics.stride));
      const startRow = Math.max(0, Math.min(rows - 1,
        Math.floor(Math.max(0, firstVisibleRow - 8) / 4) * 4));
      const lastVisibleRow = Math.ceil((window.innerHeight - bounds.top) / metrics.stride);
      const endRow = Math.min(rows, Math.max(startRow + 16,
        Math.ceil((lastVisibleRow + 10) / 4) * 4));
      setGalleryGridWindow((previous) => (
        previous?.key === galleryGridKey &&
        previous.startRow === startRow && previous.endRow === endRow &&
        previous.columns === metrics!.columns &&
        Math.abs(previous.stride - metrics!.stride) < 0.5
          ? previous
          : { startRow, endRow, ...metrics! }
      ));
    };

    const onScroll = () => {
      if (pendingFrame !== null) return;
      pendingFrame = window.requestAnimationFrame(() => {
        pendingFrame = null;
        measureAndUpdate();
      });
    };
    const onResize = () => {
      galleryGridMetricsRef.current = null;
      measureAndUpdate(true);
    };
    measureAndUpdate(true);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      disposed = true;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (pendingFrame !== null) window.cancelAnimationFrame(pendingFrame);
    };
  }, [galleryGridKey, virtualizeGalleryGrid, shownMedia.length]);

  return {
    galleryGridRef, virtualizeGalleryGrid, galleryRenderMedia,
    galleryTopSpacer, galleryBottomSpacer,
  };
}
