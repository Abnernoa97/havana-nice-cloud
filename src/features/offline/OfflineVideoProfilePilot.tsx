import { useEffect, useMemo, useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';
import { canCompressVideo, VIDEO_COMPRESSION_QUALITY, type CompressionQuality } from './video-compression';
import {
  isOpfsAvailable, listQueuedOpfsVideos, listPlayableOpfsVideoKeys,
  listSkippedOpfsVideos,
  type QueuedOpfsVideo, type SkippedOpfsVideo,
} from './opfs-video-local';
import { listRemoteOpfsVideos, type RemoteOpfsVideo } from './opfs-video-transfer';
import { runCompressUploadBatch } from './opfs-compress-upload-batch';
import { runPendingAutoUploadBatch } from './opfs-auto-upload-batch';
import { runDeviceOfflineBatch } from './opfs-device-sync-batch';
import { useSecondaryDriveQuota } from './useSecondaryDriveQuota';
import SecondaryDriveQuotaPanel from './SecondaryDriveQuotaPanel';
import { buildOpfsVideoInventory } from './opfs-video-inventory';

type Task = 'compress' | 'upload' | 'download' | null;
/**
 * Independent secondary video library. One foreground batch at a time:
 * primary originals, gallery organization and Smart Offline Sync stay intact.
 */
export default function OfflineVideoProfilePilot({ mediaItems, unifiedVideo=false, syncBusy=false }: {
  mediaItems: MediaRecord[]; unifiedVideo?:boolean; syncBusy?:boolean;
}) {
  const [linked, setLinked] = useState(false);
  const [account, setAccount] = useState('');
  const [queue, setQueue] = useState<QueuedOpfsVideo[]>([]);
  const [playableKeys, setPlayableKeys] = useState<Set<string>>(() => new Set());
  const [skipped, setSkipped] = useState<SkippedOpfsVideo[]>([]);
  const [remote, setRemote] = useState<RemoteOpfsVideo[]>([]);
  const [task, setTask] = useState<Task>(null);
  const [batchSize, setBatchSize] = useState(1);
  const [compressionQuality, setCompressionQuality] = useState<CompressionQuality>('balanced');
  const [remoteReady, setRemoteReady] = useState(false);
  const { secondaryQuota, quotaLoading, quotaError, refreshQuota } = useSecondaryDriveQuota();
  const automaticUploadAttempt = useRef('');
  const [uploadRetryCycle, setUploadRetryCycle] = useState(0);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);

  // The catalog selector runs only when the inventory changes, never on
  // every per-chunk progress or status render during video transfers.
  const { videos, pending, missingOffline, eligibleNext, skippedNow, unsupportedNext } = useMemo(
    () => buildOpfsVideoInventory({
      mediaItems, queue, remote, skipped, compressionQuality, playableKeys,
    }),
    [mediaItems, queue, remote, skipped, compressionQuality, playableKeys],
  );

  async function refresh() {
    // Offline viewing must never depend on the secondary Google API being online.
    const [local, failures, onDevice] = await Promise.all([
      listQueuedOpfsVideos(), listSkippedOpfsVideos(), listPlayableOpfsVideoKeys(),
    ]);
    setQueue(local);
    setSkipped(failures);
    setPlayableKeys(new Set(onDevice));
    try {
      const secondary = await listRemoteOpfsVideos();
      setRemote(secondary);
      setRemoteReady(true);
    } catch {
      setRemoteReady(false);
      if (navigator.onLine) setError('No se pudo comprobar el inventario del Drive secundario.');
    }
  }
  useEffect(() => {
    let active = true;
    fetch('/api/opfs/google/status', { credentials: 'same-origin', cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw Error('No disponible');
        return response.json() as Promise<{ linked?: boolean; email?: string }>;
      })
      .then(data => {
        if (active) { setLinked(Boolean(data.linked)); setAccount(data.email || ''); }
      })
      .catch(() => { if (active) setError('La cuenta secundaria no está disponible.'); });
    if (isOpfsAvailable()) {
      void refresh().catch(() => { if (active) setError('No fue posible leer el almacenamiento OPFS.'); });
    }
    void refreshQuota();
    return () => { active = false; controller.current?.abort(); };
  }, []);

  async function compressBatch() {
    // The device can only run one foreground video task at a time.
    if (syncBusy || task || controller.current || !linked || !remoteReady ||
        !canCompressVideo() || !isOpfsAvailable()) return;
    if (!eligibleNext.length) {
      setStage('No quedan videos compatibles por comprimir en este dispositivo.');
      return;
    }
    const target = Math.min(batchSize, eligibleNext.length);
    const work = eligibleNext.slice(0, Math.min(eligibleNext.length, batchSize * 3));
    const abort = new AbortController();
    controller.current = abort;
    setTask('compress'); setProgress(0); setError('');
    try {
      const outcome = await runCompressUploadBatch(
        work, target, compressionQuality, abort.signal, {
          onProgress: setProgress,
          onStage: setStage,
          onQueueUpdated: () => { void listQueuedOpfsVideos().then(setQueue).catch(() => {}); },
          onRemoteConfirmed: record => setRemote(previous =>
            previous.some(video => video.sourceKey === record.sourceKey)
              ? previous : [...previous, record]),
          onIneffectiveRecorded: () => { void listSkippedOpfsVideos().then(setSkipped).catch(() => {}); },
          onRecordError: setError,
        },
      );
      setProgress(0);
      setStage(abort.signal.aborted
        ? 'Pausado · ' + outcome.uploaded + ' videos enviados a Drive.'
        : 'Lote · ' + outcome.completed + ' comprimidos · ' + outcome.uploaded +
          ' guardados en Drive' +
          (outcome.uploadFailures ? ' · ' + outcome.uploadFailures + ' envío pendiente' : '') +
          (outcome.failed ? ' · ' + outcome.failed + ' omitidos' : '') + '.');
      if (outcome.uploadFailures) setError('Envío automático pendiente: ' +
        outcome.firstUploadFailure + '. La copia se conserva y se reintentará sin volver a comprimir.');
      else if (outcome.failed) setError('Se omitieron ' + outcome.failed +
        ' videos. Primer problema: ' + outcome.firstFailure);
    } catch (cause) {
      if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se completó el lote.');
    } finally {
      setTask(null);
      controller.current = null;
      void refresh().catch(() => {});
    }
  }

  /**
   * Recovery for copies saved in OPFS by an interrupted conversion or older
   * app version. The same upload engine also runs immediately when each new
   * compression finishes. There is NO manual upload button.
   *
   * Only foreground, while the profile is open and internet is available.
   */
  async function sendPendingToSecondary(work: QueuedOpfsVideo[]) {
    if (syncBusy || controller.current || !linked || !remoteReady || !navigator.onLine || !work.length) return;
    const abort = new AbortController();
    controller.current = abort;
    setTask('upload'); setProgress(0); setError('');
    try {
      const outcome = await runPendingAutoUploadBatch(work, abort.signal, {
        onProgress: setProgress,
        onStage: setStage,
        onRemoteConfirmed: record => setRemote(previous =>
          previous.some(video => video.sourceKey === record.sourceKey)
            ? previous : [...previous, record]),
        onQueueUpdated: () => { void listQueuedOpfsVideos().then(setQueue).catch(() => {}); },
      });
      setProgress(0);
      setStage(abort.signal.aborted
        ? 'Envío automático pausado · ' + outcome.completed + ' archivos subidos.'
        : outcome.blocked
          ? 'Envío automático pendiente de conexión o espacio. Las copias quedan guardadas.'
          : 'Envío automático · ' + outcome.completed + ' archivos verificados en Drive' +
            (outcome.failed ? ' · ' + outcome.failed + ' pendientes' : '') + '.');
      if (outcome.failed) setError('Se reintentará el envío de ' + outcome.failed +
        ' archivo(s) pendiente(s). Primer problema: ' + outcome.firstFailure);
    } catch (cause) {
      if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error al reanudar subida.');
    } finally {
      setTask(null);
      controller.current = null;
      void refresh().catch(() => {});
      void refreshQuota();
    }
  }

  // Restore uploads left in the local queue by a previous session/device
  // interruption. React StrictMode and repeated renders cannot start two
  // concurrent transfers; retry on a new online/focus event or new queue.
  useEffect(() => {
    if (syncBusy || !linked || !remoteReady || task !== null || controller.current ||
        !navigator.onLine || !pending.length) return;
    const signature = uploadRetryCycle + ':' +
      pending.map(item => item.sourceKey).sort().join('|');
    if (automaticUploadAttempt.current === signature) return;
    automaticUploadAttempt.current = signature;
    void sendPendingToSecondary([...pending]);
  }, [linked, remoteReady, task, queue, remote, uploadRetryCycle, syncBusy]);

  useEffect(() => {
    const retry = () => {
      if (navigator.onLine) {
        setUploadRetryCycle(previous => previous + 1);
        void refresh().catch(() => {});
      }
    };
    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('focus', retry);
    };
  }, []);

  /**
   * Independent cloud -> device sync: no source re-encoding or upload.
   * All already-compressed videos in the secondary Drive become available
   * offline on this phone, one at a time with storage limits enforced.
   */
  async function syncOfflineDevice() {
    if (unifiedVideo || syncBusy || task || controller.current || !linked || !remoteReady ||
        !isOpfsAvailable() || !missingOffline.length) return;
    const work = [...missingOffline];
    const abort = new AbortController();
    controller.current = abort;
    setTask('download'); setProgress(0); setError('');
    try {
      const outcome = await runDeviceOfflineBatch(work, abort.signal, {
        onProgress: setProgress,
        onStage: setStage,
        onLocalReady: sourceKey => setPlayableKeys(previous => {
          if (previous.has(sourceKey)) return previous;
          const next = new Set(previous);
          next.add(sourceKey);
          return next;
        }),
      });
      setProgress(0);
      setStage(abort.signal.aborted
        ? 'Descarga pausada · ' + outcome.downloaded + ' copias guardadas.'
        : outcome.blocked
          ? 'Descarga pausada por conexión, permisos o almacenamiento disponible.'
          : 'Sincronización de este teléfono terminada · ' + outcome.downloaded + ' nuevas copias' +
            (outcome.already ? ' · ' + outcome.already + ' existentes' : '') +
            (outcome.skipped ? ' · ' + outcome.skipped + ' omitidas' : '') + '.');
      if (outcome.skipped) setError('Algunas copias no se pudieron descargar. Primera: ' + outcome.firstFailure);
    } catch (cause) {
      if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Error de sincronización offline.');
    } finally {
      setTask(null);
      controller.current = null;
      void refresh().catch(() => {});
    }
  }

  const content=<section className="hnOfflineVideoPilot" aria-label={unifiedVideo?'Preparación de videos comprimidos':'Videos offline OPFS'}>
    <strong>{unifiedVideo?'Compresión para TV Sony':'Videos offline · OPFS'}</strong>
    <div><small>{videos.length.toLocaleString('es-MX')} videos de HAVANA CLOUD</small></div>
    <div className="hnOfflineVideoAccount">
      <strong>Almacenamiento de videos comprimidos</strong>
      <div><small>Google Drive secundario · cuenta independiente</small></div>
      <div><small>{linked ? 'Cuenta vinculada: ' + account : 'Cuenta secundaria pendiente de vincular.'}</small></div>
      {!linked && <button type="button" className="secondary" onClick={() => window.location.assign('/api/opfs/google/start')}>VINCULAR GOOGLE DRIVE PARA OPFS</button>}
    </div>
    <SecondaryDriveQuotaPanel
      linked={linked}
      secondaryQuota={secondaryQuota}
      quotaLoading={quotaLoading}
      quotaError={quotaError}
      onRefresh={() => { void refreshQuota(); }}
    />
    <div><small>En Google Drive secundario: {remote.length}{!unifiedVideo && (' · Disponibles offline en este teléfono: '+playableKeys.size+' · Por descargar: '+missingOffline.length)}</small></div>
    <div><small>Envíos automáticos pendientes: {pending.length} · Copias OPFS locales: {queue.length}</small></div>
    <div><small>Por comprimir: {eligibleNext.length}{skippedNow.length ? ' · ' + skippedNow.length + ' omitidos sin ahorro con esta calidad' : ''}{unsupportedNext ? ' · ' + unsupportedNext + ' sin tamaño válido' : ''}</small></div>
    <div className="hnOfflineActions">
      <label>Calidad: <select disabled={task !== null} value={compressionQuality} onChange={event => setCompressionQuality(event.target.value as CompressionQuality)}>
        {Object.entries(VIDEO_COMPRESSION_QUALITY).map(([key, preset]) => (
          <option key={key} value={key}>{preset.label}</option>
        ))}
      </select></label>
      <label>Videos por lote: <select disabled={task !== null} value={batchSize} onChange={event => setBatchSize(Number(event.target.value))}>
        <option value={1}>1</option><option value={3}>3</option><option value={10}>10</option>
      </select></label>
      <button type="button" disabled={syncBusy || task !== null || !linked || !remoteReady || !isOpfsAvailable() || !canCompressVideo() || !eligibleNext.length} onClick={() => { void compressBatch(); }}>
        COMPRIMIR VIDEOS
      </button>
      {!unifiedVideo && <button type="button" className="hnOpfsDeviceSync"
        disabled={task !== null || !linked || !remoteReady || !isOpfsAvailable() || !missingOffline.length}
        onClick={() => { void syncOfflineDevice(); }}>
        SINCRONIZAR OFFLINE EN ESTE TELÉFONO ({missingOffline.length})
      </button>}
      {task && <button type="button" onClick={() => controller.current?.abort()}>PAUSAR</button>}
    </div>
    {!remoteReady && <div><small>Esperando verificar el inventario del Drive secundario. Actualiza con conexión para activar compresión.</small><button type="button" disabled={task !== null} onClick={() => { void refresh(); }}>REINTENTAR CONEXIÓN</button></div>}
    {!isOpfsAvailable() && <div><small>El navegador no permite guardar videos en OPFS.</small></div>}
    {!canCompressVideo() && <div><small>Este navegador no admite el motor de compresión WebM con audio.</small></div>}
    {task && <div><small role="status">{stage} · {progress}%</small><progress max={100} value={progress} /></div>}
    {!task && stage && <div><small role="status">{stage}</small></div>}
    {error && <div><small role="alert">{error}</small></div>}

  </section>;
  return unifiedVideo
    ? <details className="hnOfflineVideoPilot"><summary>Preparación de videos comprimidos</summary>{content}</details>
    : content;
}
