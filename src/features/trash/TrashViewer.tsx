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
  const isDrime = item.storageProvider==='drime'||item.accountId.startsWith('drime:');
  const source = `/api/media/${encodeURIComponent(item.key)}/content${isDrime?'?trash=1':''}`;
  return (
    <div className="trashViewer" role="dialog" aria-modal="true" aria-label={item.name}>
      <header className="trashViewerHeader">
        <button onClick={onClose} aria-label="Cerrar">×</button>
        <div><strong>{item.name}</strong><small>{formatFileSize(item.size)} · {isDrime?'Drime Cloud':'Google Drive'}</small></div>
      </header>
      <div className="trashViewerMedia">
        {item.mimeType.startsWith('video/') ? (
          <video src={source} controls playsInline preload="metadata" />
        ) : isTrashFileWithoutImagePreview(item) ? (
          <TrashFilePlaceholder item={item} viewer />
        ) : (
          <img src={source} alt={item.name} />
        )}
      </div>
      <div className="trashViewerActions">
        <button onClick={() => void onRestore()} disabled={busy}>RESTAURAR</button>
        <button className="danger" onClick={onDelete} disabled={busy}>BORRAR DEFINITIVAMENTE</button>
      </div>
    </div>
  );
}
