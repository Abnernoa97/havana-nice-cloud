import type { AudioItem } from './mp3-upload';
import { formatAudioBytes } from './mp3-upload';

/** Isolated AUDIO recycle bin. First delete preserves the original on Drive. */
export default function AudioTrashSheet({
  items, loading, busy, error, onRestore, onClose,
}: {
  items: AudioItem[];
  loading: boolean;
  busy: boolean;
  error: string;
  onRestore: (key: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="hnAudioFolderBackdrop hnAudioTrashBackdrop" role="dialog"
      aria-modal="true" aria-label="Papelera de AUDIO"
      onClick={() => { if (!busy) onClose(); }}>
      <div className="hnAudioFolderSheet hnAudioTrashSheet" onClick={event => event.stopPropagation()}>
        <header className="hnAudioFolderSheetHeader">
          <div><strong>Papelera de AUDIO</strong>
            <small>Los audios se pueden restaurar. Los originales siguen en Google Drive.</small></div>
          <button type="button" aria-label="Cerrar Papelera" disabled={busy} onClick={onClose}>×</button>
        </header>
        {loading ? (
          <p role="status" className="hnAudioLibraryLoading">Cargando Papelera…</p>
        ) : items.length ? (
          <ul className="hnAudioTrashList">
            {items.map(item => (
              <li key={item.key}>
                <div><strong>{item.name}</strong><small>{formatAudioBytes(item.size)}</small></div>
                <button type="button" disabled={busy} onClick={() => onRestore(item.key)}>
                  {busy ? 'PROCESANDO…' : 'RESTAURAR'}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="hnAudioLibraryEmptyNote">La Papelera de AUDIO está vacía.</p>}
        {error && <p role="alert" className="hnAudioFolderActionError">{error}</p>}
      </div>
    </div>
  );
}
