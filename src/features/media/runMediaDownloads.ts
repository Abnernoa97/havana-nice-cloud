import type { MediaRecord } from '../../services/media-types';

/** One native-bridge-first download owner with unchanged 180 ms browser fallbacks. */
export function runMediaDownloads(items: MediaRecord[], flashGalleryMessage: (message: string) => void, clearSelection: () => void): void {
  if (!items.length) return;
    if (window.HavanaNativeDownloads?.isAvailable?.()) {
      try {
        const queued = window.HavanaNativeDownloads.downloadItems(
          JSON.stringify({
            items: items.map((item) => ({
              key: item.key,
              name: item.name,
              mimeType: item.mimeType,
              url: `/api/media/${encodeURIComponent(item.key)}/content?download=1`,
            })),
          }),
        );

        if (queued > 0) {
          flashGalleryMessage(
            queued === 1
              ? 'Descarga iniciada.'
              : `${queued} descargas iniciadas.`,
          );
          clearSelection();
          return;
        }
      } catch {
        // Fall through to browser downloads if the native bridge is unavailable.
      }
    }

    items.forEach((item, index) => {
      window.setTimeout(() => {
        const link = document.createElement('a');
        link.href = `/api/media/${encodeURIComponent(item.key)}/content?download=1`;
        link.download = item.name;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }, index * 180);
    });

    flashGalleryMessage(
      items.length === 1
        ? 'Descarga iniciada.'
        : `${items.length} descargas iniciadas.`,
    );
    clearSelection();
}
