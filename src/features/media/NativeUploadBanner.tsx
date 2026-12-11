import { useState } from 'react';
import CloudStatus from '../../components/common/CloudStatus';
import { formatFileSize } from '../../services/media-utilities';
import { useNativeUploadBannerStatus } from './useNativeUploadStatus';

/** Presentation only: the native observer remains the unique status owner. */
export default function NativeUploadBanner({ audio = false }: { audio?: boolean }) {
  const combined = useNativeUploadBannerStatus();
  const [retryRequested,setRetryRequested]=useState(false);
  const [dismissedSummary,setDismissedSummary]=useState<string|null>(null);
  const status = audio ? combined?.audio : combined?.gallery ?? combined;
  // APK 1.1.29 reports pending work as active even when no bytes are moving.
  // Only the existing native registration error proves a saved remote file.
  const registrationPending = Boolean(status?.active && status.error === 'El archivo ya está guardado; falta registrarlo en HAVANA NICE CLOUD. Se reintentará.');
  const onlyRegistrationPending = Boolean(registrationPending && status && typeof status.done === 'number' && status.done + (status.skipped ?? 0) === status.total - 1);
  const awaitingConfirmation = Boolean(status?.active && (registrationPending || status.percent >= 100));
  const waiting = status?.transferState === 'waiting';
  const queued = status?.transferState === 'queued';
  return (
    <>
      {status?.active && (
        <div className="nativeUploadBar">
          <div className="nativeUploadInfo" role="status" aria-live="polite">
            <div className="nativeUploadLine">
              <span>{awaitingConfirmation ? 'Confirmación pendiente' : waiting ? 'En espera de recuperación' : queued ? 'En cola' : 'Subiendo'} · {awaitingConfirmation && typeof status.done==='number' ? `${status.done} de ${status.total} registrados` : `${status.current}/${status.total}`}</span>
              <strong>{status.percent}%{awaitingConfirmation ? ' de datos' : ''}</strong>
            </div>
            <div className="nativeUploadTrack" role="progressbar" aria-label="Progreso de subida"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={status.percent}>
              <span style={{ width: `${status.percent}%` }} />
            </div>
            {status.totalBytes ? (
              <small>{formatFileSize(status.sentBytes ?? 0)} / {formatFileSize(status.totalBytes)}{onlyRegistrationPending ? ' · 1 por registrar' : ''}{awaitingConfirmation && typeof status.confirmedBytes==='number' ? ' · '+formatFileSize(status.confirmedBytes)+' confirmados' : ''}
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
      {status?.completed && !status.active && !status.hideNotice && status.queueId !== dismissedSummary && (status.skipped ?? 0) > 0 && (
        <CloudStatus variant="error">{status.text}{!audio && !status.error && status.queueId && <button type="button" onClick={()=>setDismissedSummary(status.queueId!)}>Cerrar aviso</button>}</CloudStatus>
      )}
      {status?.error && !status.hideNotice && (
        <CloudStatus variant="error">{status.error}</CloudStatus>
      )}
      {!audio&&status?.active&&status.error&&typeof window.HavanaNativeUploads?.retryPending==='function'&&(
        <div className="nativeUploadInfo">
          <button type="button" disabled={retryRequested} onClick={()=>{
            setRetryRequested(true);
            try{window.HavanaNativeUploads?.retryPending?.();}
            finally{window.setTimeout(()=>setRetryRequested(false),2000);}
          }}>{retryRequested?'REINTENTO SOLICITADO':'REINTENTAR SUBIDA'}</button>
          <small>Conserva los archivos confirmados y la sesión pendiente.</small>
        </div>
      )}
    </>
  );
}
