import type { MediaRecord } from '../../services/media-types';
import { formatFileSize } from '../../services/media-utilities';
import TrashFilePlaceholder, { isTrashFileWithoutImagePreview } from './TrashFilePlaceholder';

/** Trash photo/video fullscreen preview: no additional player or history owner. */
export default function TrashViewer({
  item, busy, onClose, onRestore, onDelete,
}: {
  item: MediaRecord;
  busy: boolean;
  onClose: () => void;
  onRestore: () => void | Promise<void>;
  onDelete: () => void;
}) {
  return (
    <div className="trashViewer" role="dialog" aria-modal="true" aria-label={item.name}>
      <header className="trashViewerHeader">
        <button onClick={onClose} aria-label="Cerrar">×</button>
        <div><strong>{item.name}</strong><small>{formatFileSize(item.size)}</small></div>
      </header>
      <div className="trashViewerMedia">
        {item.mimeType.startsWith('video/') ? (
          <video src={`/api/media/${encodeURIComponent(item.key)}/content`} controls playsInline preload="metadata" />
        ) : isTrashFileWithoutImagePreview(item) ? (
          <TrashFilePlaceholder item={item} viewer />
        ) : (
          <img src={`/api/media/${encodeURIComponent(item.key)}/content`} alt={item.name} />
        )}
      </div>
      <div className="trashViewerActions">
        <button onClick={() => void onRestore()} disabled={busy}>RESTAURAR</button>
        <button className="danger" onClick={onDelete} disabled={busy}>BORRAR DEFINITIVAMENTE</button>
      </div>
    </div>
  );
}
