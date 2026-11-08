import { useEffect, useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';
import {
  canCompressVideo, compressVideoFromUrl,
  VIDEO_COMPRESSION_QUALITY, type CompressionQuality,
} from './video-compression';
import {
  isOpfsAvailable, listQueuedOpfsVideos, listPlayableOpfsVideoKeys,
  createCompressedOpfsWriter, listSkippedOpfsVideos, rememberIneffectiveOpfsCompression,
  type QueuedOpfsVideo, type SkippedOpfsVideo,
} from './opfs-video-local';
import { listRemoteOpfsVideos, syncQueuedOpfsVideo, type RemoteOpfsVideo } from './opfs-video-transfer';
import { downloadRemoteOpfsVideo } from './opfs-video-download';

type Task = 'compress' | 'upload' | 'download' | null;
type SecondaryQuota = { email: string; usedBytes: number; totalBytes: number; freeBytes: number; checkedAt: string };
const formatDriveSize = (bytes: number) => bytes >= 1_000_000_000
  ? `${(bytes / 1_000_000_000).toLocaleString('es-MX', {maximumFractionDigits: 2})} GB`
  : `${(bytes / 1_000_000).toLocaleString('es-MX', {maximumFractionDigits: 1})} MB`;
/**
 * Independent secondary video library. One foreground batch at a time:
 * primary originals, gallery organization and Smart Offline Sync stay intact.
 */
export default function OfflineVideoProfilePilot({ mediaItems }: { mediaItems: MediaRecord[] }) {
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
  const [secondaryQuota, setSecondaryQuota] = useState<SecondaryQuota | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState(false);
  const automaticUploadAttempt = useRef('');
  const [uploadRetryCycle, setUploadRetryCycle] = useState(0);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);

  // Avoid processing the same sourceKey twice if the catalog transiently
  // presents duplicate rows. Separate vertical/horizontal keys stay distinct.
  const videos = [...new Map(mediaItems
    .filter(item => item.mimeType.startsWith('video/') && !item.trashedAt)
    .map(item => [item.key, item] as const)).values()];
  const remoteKeys = new Set(remote.map(item => item.sourceKey));
  const queuedKeys = new Set(queue.map(item => item.sourceKey));
  const pending = queue.filter(item => !item.syncedAt && !remoteKeys.has(item.sourceKey));
  // Remote copies are global; offline copies are local to each phone.
  const missingOffline = remote.filter(item => !playableKeys.has(item.sourceKey));
  const nextVideos = videos.filter(item => !remoteKeys.has(item.key) && !queuedKeys.has(item.key));
  const ineffective = new Set(skipped.filter(row => row.quality === compressionQuality)
    .map(row => row.sourceKey + ':' + row.originalSize));
  const eligibleNext = nextVideos.filter(item => Number.isSafeInteger(item.size) && item.size > 0 &&
    !ineffective.has(item.key + ':' + item.size));
  const skippedNow = nextVideos.filter(item => ineffective.has(item.key + ':' + item.size));
  const unsupportedNext = nextVideos.length - eligibleNext.length - skippedNow.length;

  async function refreshQuota() {
    setQuotaLoading(true);
    try {
      const response = await fetch('/api/opfs/google/quota', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error('secondary_quota_unavailable');
      const data = await response.json() as SecondaryQuota;
      if (!Number.isSafeInteger(data.usedBytes) || data.usedBytes < 0 ||
          !Number.isSafeInteger(data.totalBytes) || data.totalBytes <= 0 ||
          !Number.isSafeInteger(data.freeBytes) || data.freeBytes < 0) {
        throw new Error('secondary_quota_invalid');
      }
      setSecondaryQuota(data);
      setQuotaError(false);
    } catch {
      setSecondaryQuota(null);
      setQuotaError(true);
    } finally {
      setQuotaLoading(false);
    }
  }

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
    // A ref guard is immediate; state alone does not block double taps until
    // React commits the next render. Never open two writers for one video.
    if (task || controller.current || !linked || !remoteReady || !canCompressVideo() || !isOpfsAvailable()) return;
    if (!eligibleNext.length) {
      setStage('No quedan videos compatibles por comprimir en este dispositivo.');
      return;
    }
    // The selected 1/3/10 is a TARGET of completed videos, not a maximum
    // number of attempts. A single incompatible source may be skipped.
    // Bound the search to avoid an unbounded loop on a mostly invalid catalog.
    const target = Math.min(batchSize, eligibleNext.length);
    const work = eligibleNext.slice(0, Math.min(eligibleNext.length, batchSize * 3));
    const abort = new AbortController();
    controller.current = abort;
    setTask('compress'); setProgress(0); setError('');
    let completed = 0;
    let attempted = 0;
    let failed = 0;
    let firstFailure = '';
    let uploaded = 0;
    let uploadFailures = 0;
    let firstUploadFailure = '';
    try {
      for (const item of work) {
        if (abort.signal.aborted || completed >= target) break;
        attempted += 1;
        setProgress(0);
        setStage('Comprimiendo ' + (completed + 1) + ' de ' + target + ': ' + item.name);
        let writer: Awaited<ReturnType<typeof createCompressedOpfsWriter>> | null = null;
        let saved = false;
        try {
          // Only catalogued video MIME types enter the independent OPFS folder.
          if (!item.mimeType.startsWith('video/')) throw new Error('No es un video.');
          writer = await createCompressedOpfsWriter(item.key);
          const output = await compressVideoFromUrl({
            url: '/api/media/' + encodeURIComponent(item.key) + '/content',
            mimeType: item.mimeType,
            originalBytes: item.size,
          }, {
            signal: abort.signal,
            bitsPerSecond: VIDEO_COMPRESSION_QUALITY[compressionQuality].videoBitsPerSecond,
            audioBitsPerSecond: VIDEO_COMPRESSION_QUALITY[compressionQuality].audioBitsPerSecond,
            onProgress: fraction => setProgress(Math.round(fraction * 100)),
            onChunk: chunk => writer!.append(chunk),
          });
          if (abort.signal.aborted) throw new DOMException('Cancelado', 'AbortError');
          const newlyCompressed = await writer.commit({
            sourceKey: item.key,
            name: item.name.replace(/\.[^.]+$/, '').slice(0, 185) + '-OPFS.webm',
            mimeType: output.mimeType,
            originalSize: output.originalBytes,
            compressedSize: output.compressedBytes,
            savedPercent: output.savedPercent,
          });
          saved = true;
          completed += 1;
          // This is one action: compress -> upload automatically -> verify.
          // OPFS is the safe streaming staging area; no extra upload tap.
          void listQueuedOpfsVideos().then(setQueue).catch(() => {});
          if (abort.signal.aborted) break;
          setProgress(0);
          setStage('Guardando automáticamente en Drive secundario ' +
            completed + ' de ' + target + ': ' + item.name);
          try {
            const registered = await syncQueuedOpfsVideo(
              newlyCompressed, fraction => setProgress(Math.round(fraction * 100)), abort.signal,
            );
            uploaded++;
            setRemote(previous => previous.some(video => video.sourceKey === registered.sourceKey)
              ? previous : [...previous, registered]);
            void listQueuedOpfsVideos().then(setQueue).catch(() => {});
          } catch (uploadIssue) {
            if (abort.signal.aborted) break;
            uploadFailures++;
            const reason = uploadIssue instanceof Error ? uploadIssue.message : 'No se pudo subir la copia.';
            if (!firstUploadFailure) firstUploadFailure = item.name + ': ' + reason;
            // The compressed copy remains indexed locally and is retried
            // automatically on the next online/focus or queue refresh.
            // Do not fill the phone with more staging files if cloud upload
            // is unavailable; resume the current batch after connectivity.
            setStage('Envío pendiente; copia comprimida conservada en OPFS.');
            break;
          }
        } catch (cause) {
          if (abort.signal.aborted) break;
          failed += 1;
          const reason = cause instanceof Error ? cause.message : 'Formato o reproducción incompatible.';
          if (!firstFailure) firstFailure = item.name + ': ' + reason;
          if (/^El resultado no ahorra espacio\b/i.test(reason)) {
            // Skip this source on future batches with the SAME size/quality.
            // Changing compression quality permits an explicit new attempt.
            try {
              await rememberIneffectiveOpfsCompression({
                sourceKey: item.key, name: item.name,
                originalSize: item.size, quality: compressionQuality,
              });
              setSkipped(await listSkippedOpfsVideos());
            } catch {
              setError('No se pudo guardar el historial de videos sin ahorro en OPFS.');
            }
          }
          // A single incompatible/corrupt video cannot silently end the
          // selected 3- or 10-video batch. Continue with the NEXT video.
          setStage('Omitido incompatible · ' + item.name + ' · continuando con el siguiente.');
          // Only stop on a REAL shared storage, network or auth failure.
          // "El resultado no ahorra espacio" means ineffective compression,
          // NOT "out of storage": skip that individual video and continue.
          const sharedFailure = /^(?:Espacio compartido insuficiente|OPFS detuvo la compresión)/i.test(reason) ||
            /\b(?:QuotaExceededError|NetworkError|NotAllowedError|storage quota exceeded|failed to fetch|network request failed)\b/i.test(reason) ||
            /(?:HTTP|status|error)[_ :]*(?:401|403)\b/i.test(reason);
          if (sharedFailure || !navigator.onLine) {
            setStage('Lote pausado por falta de conexión, permisos o almacenamiento compartido.');
            break;
          }
        } finally {
          if (!saved && writer) await writer.abort().catch(() => {});
        }
      }
    } finally {
      const paused = abort.signal.aborted;
      setProgress(0);
      setStage(paused
        ? 'Pausado · ' + uploaded + ' videos enviados a Drive.'
        : 'Lote · ' + completed + ' comprimidos · ' + uploaded +
          ' guardados en Drive' + (uploadFailures ? ' · ' + uploadFailures + ' envío pendiente' : '') +
          (failed ? ' · ' + failed + ' omitidos' : '') + '.');
      if (uploadFailures) setError('Envío automático pendiente: ' + firstUploadFailure +
        '. La copia se conserva y se reintentará sin volver a comprimir.');
      else if (failed) setError('Se omitieron ' + failed + ' videos. Primer problema: ' + firstFailure);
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
    if (controller.current || !linked || !remoteReady || !navigator.onLine || !work.length) return;
    const abort = new AbortController();
    controller.current = abort;
    setTask('upload'); setProgress(0); setError('');
    let completed = 0;
    let failed = 0;
    let firstFailure = '';
    let blocked = false;
    try {
      for (let i = 0; i < work.length; i++) {
        if (abort.signal.aborted) break;
        const item = work[i];
        setProgress(0);
        setStage('Enviando automáticamente a Drive ' + (i + 1) + ' de ' + work.length + ': ' + item.name);
        try {
          const registered = await syncQueuedOpfsVideo(
            item, fraction => setProgress(Math.round(fraction * 100)), abort.signal,
          );
          completed++;
          setRemote(previous => previous.some(video => video.sourceKey === registered.sourceKey)
            ? previous : [...previous, registered]);
          setQueue(await listQueuedOpfsVideos());
        } catch (cause) {
          if (abort.signal.aborted) break;
          failed++;
          const reason = cause instanceof Error ? cause.message : 'Transferencia no disponible.';
          if (!firstFailure) firstFailure = item.name + ': ' + reason;
          // Keep the source's compressed OPFS copy for a later automatic retry.
          if (!navigator.onLine ||
              /quota|space_insufficient|conexi[oó]n|network|fetch|account|unauthorized|forbidden|401|403|429/i.test(reason)) {
            blocked = true;
            break;
          }
        }
      }
    } finally {
      setProgress(0);
      setStage(abort.signal.aborted
        ? 'Envío automático pausado · ' + completed + ' archivos subidos.'
        : blocked
          ? 'Envío automático pendiente de conexión o espacio. Las copias quedan guardadas.'
          : 'Envío automático · ' + completed + ' archivos verificados en Drive' +
            (failed ? ' · ' + failed + ' pendientes' : '') + '.');
      if (failed) setError('Se reintentará el envío de ' + failed +
        ' archivo(s) pendiente(s). Primer problema: ' + firstFailure);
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
    if (!linked || !remoteReady || task !== null || controller.current ||
        !navigator.onLine || !pending.length) return;
    const signature = uploadRetryCycle + ':' +
      pending.map(item => item.sourceKey).sort().join('|');
    if (automaticUploadAttempt.current === signature) return;
    automaticUploadAttempt.current = signature;
    void sendPendingToSecondary([...pending]);
  }, [linked, remoteReady, task, queue, remote, uploadRetryCycle]);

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
    if (task || controller.current || !linked || !remoteReady ||
        !isOpfsAvailable() || !missingOffline.length) return;
    const work = [...missingOffline];
    const abort = new AbortController();
    controller.current = abort;
    setTask('download'); setProgress(0); setError('');
    let downloaded = 0;
    let already = 0;
    let skipped = 0;
    let firstFailure = '';
    let blocked = false;
    try {
      for (let i = 0; i < work.length; i++) {
        if (abort.signal.aborted) break;
        const item = work[i];
        setProgress(0);
        setStage('Guardando copia offline ' + (i + 1) + ' de ' + work.length + ': ' + item.name);
        try {
          const result = await downloadRemoteOpfsVideo(
            item,
            fraction => setProgress(Math.round(fraction * 100)),
            abort.signal,
          );
          if (result === 'downloaded') downloaded++;
          else already++;
          // downloadRemoteOpfsVideo has already verified the local WebM file
          // and its byte length. Only update this key, not all OPFS files.
          // A full physical inventory remains available on initial refresh.
          setPlayableKeys(previous => {
            if (previous.has(item.sourceKey)) return previous;
            const next = new Set(previous);
            next.add(item.sourceKey);
            return next;
          });
          setStage('Copias offline listas en este teléfono: ' + (downloaded + already) +
            ' de ' + work.length);
        } catch (cause) {
          if (abort.signal.aborted) break;
          skipped++;
          const reason = cause instanceof Error ? cause.message : 'No se pudo descargar.';
          if (!firstFailure) firstFailure = item.name + ': ' + reason;
          // Don't keep requesting large files when all are blocked by storage,
          // connectivity or account credentials.
          if (!navigator.onLine || /espacio|almacenamiento|storage|quota|403|401|429|fetch|network|conexi[oó]n/i.test(reason)) {
            blocked = true;
            break;
          }
        }
      }
    } finally {
      setProgress(0);
      setStage(abort.signal.aborted
        ? 'Descarga pausada · ' + downloaded + ' copias guardadas.'
        : blocked
          ? 'Descarga pausada por conexión, permisos o almacenamiento disponible.'
          : 'Sincronización de este teléfono terminada · ' + downloaded + ' nuevas copias' +
            (already ? ' · ' + already + ' existentes' : '') +
            (skipped ? ' · ' + skipped + ' omitidas' : '') + '.');
      if (skipped) setError('Algunas copias no se pudieron descargar. Primera: ' + firstFailure);
      setTask(null);
      controller.current = null;
      void refresh().catch(() => {});
    }
  }

  return <section className="hnOfflineVideoPilot" aria-label="Videos offline OPFS">
    <strong>Videos offline · OPFS</strong>
    <div><small>{videos.length.toLocaleString('es-MX')} videos de HAVANA CLOUD</small></div>
    <div className="hnOfflineVideoAccount">
      <strong>Almacenamiento de videos comprimidos</strong>
      <div><small>Google Drive secundario · cuenta independiente</small></div>
      <div><small>{linked ? 'Cuenta OPFS vinculada: ' + account : 'Cuenta OPFS pendiente de vincular.'}</small></div>
      {!linked && <button type="button" className="secondary" onClick={() => window.location.assign('/api/opfs/google/start')}>VINCULAR GOOGLE DRIVE PARA OPFS</button>}
    </div>
    {linked && <div className="hnOpfsStorage" aria-label="Espacio de Google Drive secundario">
      <div className="hnOpfsStorageHead">
        <strong>Espacio en Drive secundario</strong>
        <button type="button" className="hnOpfsQuotaRefresh" disabled={quotaLoading}
          onClick={() => { void refreshQuota(); }} aria-label="Actualizar almacenamiento de Google Drive secundario">
          {quotaLoading ? 'Consultando…' : 'Actualizar'}
        </button>
      </div>
      {secondaryQuota ? <>
        <div className="hnOpfsStorageNumbers">
          <strong>{formatDriveSize(secondaryQuota.usedBytes)} usados</strong>
          <span>{formatDriveSize(secondaryQuota.totalBytes)} total</span>
        </div>
        <div className="hnOpfsStorageTrack" role="progressbar"
          aria-label="Espacio utilizado en Google Drive secundario"
          aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.min(100, Math.round(secondaryQuota.usedBytes / secondaryQuota.totalBytes * 100))}>
          <span style={{ width: `${Math.min(100, secondaryQuota.usedBytes / secondaryQuota.totalBytes * 100)}%` }} />
        </div>
        <small>{formatDriveSize(secondaryQuota.freeBytes)} disponibles · cuota completa de esa cuenta</small>
      </> : <small role="status">{quotaLoading ? 'Consultando almacenamiento…' : quotaError
        ? 'No se pudo consultar el espacio. Toca Actualizar.' : 'Esperando información de almacenamiento…'}</small>}
    </div>}
    <div><small>En Google Drive secundario: {remote.length} · Disponibles offline en este teléfono: {playableKeys.size} · Por descargar: {missingOffline.length}</small></div>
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
      <button type="button" disabled={task !== null || !linked || !remoteReady || !isOpfsAvailable() || !canCompressVideo() || !eligibleNext.length} onClick={() => { void compressBatch(); }}>
        COMPRIMIR VIDEOS
      </button>
      <button type="button" className="hnOpfsDeviceSync"
        disabled={task !== null || !linked || !remoteReady || !isOpfsAvailable() || !missingOffline.length}
        onClick={() => { void syncOfflineDevice(); }}>
        SINCRONIZAR OFFLINE EN ESTE TELÉFONO ({missingOffline.length})
      </button>
      {task && <button type="button" onClick={() => controller.current?.abort()}>PAUSAR</button>}
    </div>
    {!remoteReady && <div><small>Esperando verificar el inventario del Drive secundario. Actualiza con conexión para activar compresión.</small><button type="button" disabled={task !== null} onClick={() => { void refresh(); }}>REINTENTAR CONEXIÓN</button></div>}
    {!isOpfsAvailable() && <div><small>El navegador no permite guardar videos en OPFS.</small></div>}
    {!canCompressVideo() && <div><small>Este navegador no admite el motor de compresión WebM con audio.</small></div>}
    {task && <div><small role="status">{stage} · {progress}%</small><progress max={100} value={progress} /></div>}
    {!task && stage && <div><small role="status">{stage}</small></div>}
    {error && <div><small role="alert">{error}</small></div>}



  </section>;
}
