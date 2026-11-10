import type { MediaRecord } from '../../services/media-types';
import type { FolderRecord } from '../../services/folder-types';
import { formatFileSize } from '../../services/media-utilities';
import { matchesVideoPreviewSource, type VideoPreviewRecord } from '../../../worker/video-preview-policy';
import { cloudVideoPreviewContentUrl } from '../video/cloud-video-preview';

type DriveLabelAccount = { id: string; displayName: string };

/** File details overlay with original markup and no extra history/HTTP owner. */
export default function ViewerDetailsSheet({
  selectedMedia, googleAccounts, folders, cloudPreview, previewJob, previewError, canCreatePreview,
  onCreatePreview, onCancelPreview, onClose,
}: {
  selectedMedia: MediaRecord;
  googleAccounts: DriveLabelAccount[];
  folders: FolderRecord[];
  cloudPreview?: VideoPreviewRecord;
  previewJob: { sourceKey: string; stage: 'compress' | 'upload'; percent: number } | null;
  previewError: string;
  canCreatePreview: boolean;
  onCreatePreview: (item: MediaRecord) => void;
  onCancelPreview: () => void;
  onClose: () => void;
}) {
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
                  src={matchesVideoPreviewSource(cloudPreview, selectedMedia)
                    ? cloudVideoPreviewContentUrl(selectedMedia.key, cloudPreview?.remoteId)
                    : `/api/media/${encodeURIComponent(selectedMedia.key)}/content`}
                  poster={`/api/media/${encodeURIComponent(selectedMedia.key)}/thumbnail`}
                  preload="none"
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
                  Google Drive · {
                    googleAccounts.find((account) => account.id === selectedMedia.accountId)?.displayName
                    || selectedMedia.accountEmail
                  }
                </dd>
              </div>
              <div>
                <dt>CUENTA</dt>
                <dd>{selectedMedia.accountEmail}</dd>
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

            {selectedMedia.mimeType.startsWith('video/') && !selectedMedia.trashedAt && (
              <div className="hnCloudVideoPreviewActions">
                {matchesVideoPreviewSource(cloudPreview, selectedMedia) ? (
                  <p role="status">Vista ligera 720p en Google Drive · descarga original intacta.</p>
                ) : previewJob?.sourceKey === selectedMedia.key ? (
                  <>
                    <p role="status">{previewJob.stage === 'compress' ? 'Creando video ligero' : 'Guardando en Drive'} · {previewJob.percent}%</p>
                    <progress value={previewJob.percent} max={100} aria-label="Progreso de video ligero" />
                    <button className="profileTextAction" type="button" onClick={onCancelPreview}>CANCELAR</button>
                  </>
                ) : (
                  <button className="profileTextAction" type="button"
                    disabled={!canCreatePreview || Boolean(previewJob)}
                    onClick={() => onCreatePreview(selectedMedia)}>
                    CREAR VERSIÓN LIGERA · 720P
                  </button>
                )}
                {!canCreatePreview && !matchesVideoPreviewSource(cloudPreview, selectedMedia) && (
                  <p>Este navegador no admite la conversión. Prueba Chrome en Android o computadora.</p>
                )}
                {previewError && !matchesVideoPreviewSource(cloudPreview, selectedMedia) && (
                  <p role="alert">{previewError}</p>
                )}
              </div>
            )}

            <button className="profileTextAction detailsClose" onClick={() => onClose()}>
              CERRAR
            </button>
          </div>
        </div>

  );
}
