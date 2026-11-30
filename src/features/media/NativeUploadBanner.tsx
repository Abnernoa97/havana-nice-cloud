import CloudStatus from '../../components/common/CloudStatus';
import { formatFileSize } from '../../services/media-utilities';
import type { NativeUploadStatus } from './useNativeUploadStatus';

/** Presentation only: the native observer remains the unique status owner. */
export default function NativeUploadBanner({ status }: { status: NativeUploadStatus | null }) {
  return (
    <>
      {status?.active && (
        <div className="nativeUploadBar" role="status" aria-live="polite">
          <div>
            <b>SUBIENDO EN SEGUNDO PLANO</b>
            <span>
              {status.text}
              {status.totalBytes
                ? ` · ${formatFileSize(status.sentBytes ?? 0)} de ${formatFileSize(status.totalBytes)}`
                : ''}
            </span>
          </div>
          <div>
            <strong>{status.percent}%</strong>
            {window.HavanaNativeUploads?.supportsQueueRecovery?.() && (status.cancelable ?? 0) > 0 && (
              <button type="button" onClick={() => {
                if (window.confirm('¿Cancelar las subidas en espera? El archivo en curso y los ya guardados se conservan.')) {
                  window.HavanaNativeUploads?.cancelAll?.();
                }
              }}>Cancelar pendientes</button>
            )}
          </div>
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
