import type { MediaRecord } from '../../services/media-types';
import type { FolderRecord } from '../../services/folder-types';
import { formatFileSize } from '../../services/media-utilities';

type DriveLabelAccount = { id: string; displayName: string };

/** File details overlay with original markup and no extra history/HTTP owner. */
export default function ViewerDetailsSheet({
  selectedMedia, googleAccounts, folders, onClose,
}: {
  selectedMedia: MediaRecord;
  googleAccounts: DriveLabelAccount[];
  folders: FolderRecord[];
  onClose: () => void;
}) {
  const isDrime=selectedMedia.storageProvider==='drime'||selectedMedia.accountId==='drime:primary';
  return (
        <div
          className="backdrop mediaDetailsBackdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Detalles del archivo"
          onClick={() => onClose()}
        >
          <div className="modal mediaDetailsSheet" onClick={(event) => event.stopPropagation()}>
            <small>DETALLES</small>
            <h2>{selectedMedia.name}</h2>

            <div className="mediaDetailPreview">
              {selectedMedia.mimeType.startsWith('video/') ? (
                <video
                  src={`/api/media/${encodeURIComponent(selectedMedia.key)}/content`}
                  poster={`/api/media/${encodeURIComponent(selectedMedia.key)}/thumbnail`}
                  preload="metadata"
                  muted
                  playsInline
                  controls
                />
              ) : (
                <img
                  src={`/api/media/${encodeURIComponent(selectedMedia.key)}/thumbnail`}
                  alt={selectedMedia.name}
                />
              )}
            </div>

            <dl className="mediaDetailsList">
              <div>
                <dt>UBICACIÓN</dt>
                <dd>
                  {isDrime?'Drime Cloud':`Google Drive · ${googleAccounts.find((account) => account.id === selectedMedia.accountId)?.displayName || selectedMedia.accountEmail}`}
                </dd>
              </div>
              <div>
                <dt>CUENTA</dt>
                <dd>{isDrime?'Drime Cloud':selectedMedia.accountEmail}</dd>
              </div>
              <div>
                <dt>TAMAÑO</dt>
                <dd>{formatFileSize(selectedMedia.size)}</dd>
              </div>
              <div>
                <dt>CARPETA</dt>
                <dd>{folders.find((folder) => folder.key === selectedMedia.folderKey)?.name || 'RAÍZ'}</dd>
              </div>
              <div>
                <dt>SUBIDO</dt>
                <dd>{new Date(selectedMedia.uploadedAt).toLocaleString('es-MX')}</dd>
              </div>
            </dl>

            <button className="profileTextAction detailsClose" onClick={() => onClose()}>
              CERRAR
            </button>
          </div>
        </div>

  );
}
