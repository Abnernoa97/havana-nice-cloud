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
          <strong>{status.percent}%</strong>
        </div>
      )}
      {status?.error && !status.active && (
        <CloudStatus variant="error">{status.error}</CloudStatus>
      )}
    </>
  );
}
