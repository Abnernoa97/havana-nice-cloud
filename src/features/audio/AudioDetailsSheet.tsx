import type { AudioItem } from './mp3-upload';
import type { AudioFolder } from './audio-folders';
import { formatAudioBytes } from './mp3-upload';

/** AUDIO-only metadata; reuses the exact gallery details modal classes. */
export default function AudioDetailsSheet({
  item, folders, accountLabel, onClose,
}: {
  item: AudioItem;
  folders: AudioFolder[];
  accountLabel?: string;
  onClose: () => void;
}) {
  const folder = item.folderKey ? folders.find(entry => entry.key === item.folderKey) : null;
  const uploaded = new Date(item.uploadedAt);
  return (
    <div className="backdrop mediaDetailsBackdrop hnAudioDetailsBackdrop"
      role="dialog" aria-modal="true" aria-label="Detalles del audio"
      onClick={onClose}>
      <div className="modal mediaDetailsSheet" onClick={event => event.stopPropagation()}>
        <small>DETALLES</small>
        <h2>{item.name}</h2>
        <div className="mediaDetailPreview">
          <div className="hnAudioDetailArtwork" aria-label="Archivo de audio" role="img">
            <span aria-hidden="true">♫</span>
          </div>
        </div>
        <dl className="mediaDetailsList">
          <div><dt>UBICACIÓN</dt><dd>Google Drive · {accountLabel || item.accountEmail || 'AUDIO'}</dd></div>
          <div><dt>CUENTA</dt><dd>{item.accountEmail || 'Google Drive'}</dd></div>
          <div><dt>TAMAÑO</dt><dd>{formatAudioBytes(item.size)}</dd></div>
          <div><dt>CARPETA</dt><dd>{folder?.name ?? 'AUDIO · RAÍZ'}</dd></div>
          <div><dt>SUBIDO</dt><dd>{Number.isNaN(uploaded.getTime()) ? 'Sin fecha' : uploaded.toLocaleString('es-MX')}</dd></div>
        </dl>
        <button type="button" className="profileTextAction detailsClose" onClick={onClose}>CERRAR</button>
      </div>
    </div>
  );
}
