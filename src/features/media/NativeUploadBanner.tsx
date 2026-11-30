import CloudStatus from '../../components/common/CloudStatus';
import { formatFileSize } from '../../services/media-utilities';
import type { NativeUploadStatus } from './useNativeUploadStatus';

/** Presentation only: the native observer remains the unique status owner. */
export default function NativeUploadBanner({ status, audio = false }: { status: NativeUploadStatus | null; audio?: boolean }) {
  return (
    <>
      {status?.active && (
        <div className="nativeUploadBar">
          <div className="nativeUploadInfo" role="status" aria-live="polite">
            <div className="nativeUploadLine">
              <span>{status.percent >= 100 ? 'Finalizando subida' : 'Subiendo'} · {status.current}/{status.total}</span>
              <strong>{status.percent}%</strong>
            </div>
            <div className="nativeUploadTrack" role="progressbar" aria-label="Progreso de subida"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={status.percent}>
              <span style={{ width: `${status.percent}%` }} />
            </div>
            {status.totalBytes ? (
              <small>{formatFileSize(status.sentBytes ?? 0)} / {formatFileSize(status.totalBytes)}
                {(status.skipped ?? 0) > 0 ? ` · ${status.skipped} omitidos o cancelados` : ''}
              </small>
            ) : null}
          </div>
          {window.HavanaNativeUploads?.supportsQueueRecovery?.() && (status.cancelable ?? 0) > 0 && (
            <button className="nativeUploadCancel" type="button" aria-label="Cancelar pendientes"
              title="Cancelar pendientes" onClick={() => {
                if (window.confirm('¿Cancelar las subidas en espera? El archivo en curso y los ya guardados se conservan.')) {
                  if (audio) window.HavanaNativeUploads?.cancelAudioPending?.();
                  else window.HavanaNativeUploads?.cancelAll?.();
                }
              }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M7 7l10 10M17 7L7 17" />
              </svg>
            </button>
          )}
        </div>
      )}
      {status?.completed && !status.active && (status.skipped ?? 0) > 0 && (
        <CloudStatus variant="error">{status.text}</CloudStatus>
      )}
      {status?.error && (
        <CloudStatus variant="error">{status.error}</CloudStatus>
      )}
    </>
  );
}
