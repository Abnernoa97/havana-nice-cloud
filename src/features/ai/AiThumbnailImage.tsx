import type { MediaRecord } from '../../services/media-types';

/**
 * Single thumbnail markup used by AI duplicate, similarity, quality and
 * detailed-review panels. Does not fetch or cache separately: the browser
 * keeps ownership of the same native lazy-loaded <img>.
 */
export default function AiThumbnailImage({ mediaKey }: { mediaKey: MediaRecord['key'] }) {
  return (
    <img
      src={`/api/media/${encodeURIComponent(mediaKey)}/thumbnail`}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}
