import { useEffect, useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';
import {
  canCompressVideo, compressVideoFromUrl,
  VIDEO_COMPRESSION_QUALITY, type CompressionQuality,
} from './video-compression';
import {
  isOpfsAvailable, listQueuedOpfsVideos, createCompressedOpfsWriter,
  type QueuedOpfsVideo,
} from './opfs-video-local';
import { listRemoteOpfsVideos, syncQueuedOpfsVideo, type RemoteOpfsVideo } from './opfs-video-transfer';

type Task = 'compress' | 'sync' | null;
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
  const [remote, setRemote] = useState<RemoteOpfsVideo[]>([]);
  const [task, setTask] = useState<Task>(null);
  const [batchSize, setBatchSize] = useState(1);
  const [compressionQuality, setCompressionQuality] = useState<CompressionQuality>('balanced');
  const [remoteReady, setRemoteReady] = useState(false);
  const [secondaryQuota, setSecondaryQuota] = useState<SecondaryQuota | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);

  const videos = mediaItems.filter(item => item.mimeType.startsWith('video/') && !item.trashedAt);
  const remoteKeys = new Set(remote.map(item => item.sourceKey));
  const queuedKeys = new Set(queue.map(item => item.sourceKey));
  const pending = queue.filter(item => !item.syncedAt && !remoteKeys.has(item.sourceKey));
  const nextVideos = videos.filter(item => !remoteKeys.has(item.key) && !queuedKeys.has(item.key));
  const eligibleNext = nextVideos.filter(item => Number.isSafeInteger(item.size) && item.size > 0);
  const unsupportedNext = nextVideos.length - eligibleNext.length;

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
    setQueue(await listQueuedOpfsVideos());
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
    if (task || !linked || !remoteReady || !canCompressVideo() || !isOpfsAvailable()) return;
    if (!eligibleNext.length) {
      setStage('No quedan videos compatibles por comprimir en este dispositivo.');
      return;
    }
    const work = eligibleNext.slice(0, batchSize);
    const abort = new AbortController();
    controller.current = abort;
    setTask('compress'); setProgress(0); setError('');
    let completed = 0;
    try {
      for (const item of work) {
        if (abort.signal.aborted) break;
        if (!item.mimeType.startsWith('video/')) continue;
        setStage('Leyendo video en flujo: ' + item.name);
        const writer = await createCompressedOpfsWriter(item.key);
        try {
          setStage('Comprimiendo ' + (completed + 1) + ' de ' + work.length + ': ' + item.name);
          const output = await compressVideoFromUrl({
            url: '/api/media/' + encodeURIComponent(item.key) + '/content',
            mimeType: item.mimeType,
            originalBytes: item.size,
          }, {
            signal: abort.signal,
            bitsPerSecond: VIDEO_COMPRESSION_QUALITY[compressionQuality].videoBitsPerSecond,
            audioBitsPerSecond: VIDEO_COMPRESSION_QUALITY[compressionQuality].audioBitsPerSecond,
            onProgress: fraction => setProgress(Math.round(fraction * 100)),
            onChunk: chunk => writer.append(chunk),
          });
          if (abort.signal.aborted) throw new DOMException('Cancelado', 'AbortError');
          await writer.commit({
            sourceKey: item.key,
            name: item.name.replace(/\.[^.]+$/, '').slice(0, 185) + '-OPFS.webm',
            mimeType: output.mimeType,
            originalSize: output.originalBytes,
            compressedSize: output.compressedBytes,
            savedPercent: output.savedPercent,
          });
        } catch (compressionError) {
          await writer.abort();
          throw compressionError;
        }
        completed++;
        setProgress(0);
        setStage('Guardados en OPFS: ' + completed + ' de ' + work.length);
        setQueue(await listQueuedOpfsVideos());
      }
    } catch (cause) {
      if (!abort.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'La compresión no pudo completarse.');
      }
    } finally {
      setStage(abort.signal.aborted ? 'Proceso pausado. Las copias terminadas se conservaron.' : 'Compresión finalizada. Listo para sincronizar.');
      setTask(null); controller.current = null;
      void refresh().catch(() => {});
    }
  }

  async function syncBatch() {
    if (task || !linked || !pending.length) return;
    const abort = new AbortController();
    controller.current = abort;
    setTask('sync'); setProgress(0); setError('');
    let completed = 0;
    try {
      for (const item of pending) {
        if (abort.signal.aborted) break;
        setStage('Subiendo ' + (completed + 1) + ' de ' + pending.length + ': ' + item.name);
        await syncQueuedOpfsVideo(item, fraction => setProgress(Math.round(fraction * 100)), abort.signal);
        completed++;
        setProgress(0);
        setStage('Verificados en Google Drive secundario: ' + completed);
        setQueue(await listQueuedOpfsVideos());
      }
    } catch (cause) {
      if (!abort.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'No fue posible sincronizar.');
      }
    } finally {
      setStage(abort.signal.aborted ? 'Sincronización pausada. Puedes reanudarla.' : 'Sincronización terminada o pausada; revisa los contadores.');
      setTask(null); controller.current = null;
      void refresh().catch(() => {});
      void refreshQuota();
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
    <div><small>Comprimidos en este dispositivo: {queue.length} · Sincronizados en Drive secundario: {remote.length} · Pendientes de subir: {pending.length}</small></div>
    <div><small>Por comprimir: {nextVideos.length}{unsupportedNext ? ' · ' + unsupportedNext + ' no tienen tamaño válido.' : ''}</small></div>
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
      <button type="button" disabled={task !== null || !linked || !pending.length} onClick={() => { void syncBatch(); }}>
        SINCRONIZAR VIDEOS ({pending.length})
      </button>
      {task && <button type="button" onClick={() => controller.current?.abort()}>PAUSAR</button>}
    </div>
    {!remoteReady && <div><small>Esperando verificar el inventario del Drive secundario. Actualiza con conexión para activar compresión.</small><button type="button" disabled={task !== null} onClick={() => { void refresh(); }}>REINTENTAR CONEXIÓN</button></div>}
    {!isOpfsAvailable() && <div><small>El navegador no permite guardar videos en OPFS.</small></div>}
    {!canCompressVideo() && <div><small>Este navegador no admite el motor de compresión WebM con audio.</small></div>}
    {task && <div><small role="status">{stage} · {progress}%</small><progress max={100} value={progress} /></div>}
    {!task && stage && <div><small role="status">{stage}</small></div>}
    {error && <div><small role="alert">{error}</small></div>}
    <small>La calidad indicada es una estimación por minuto. El motor reduce los bits por segundo, no la resolución en píxeles. Las copias ya creadas conservan sus características.</small>

    <small>La reproducción offline de estos videos está disponible directamente en la galería al perder conexión. La compresión y sincronización permanecen aquí; se conservan originales y Smart Offline Sync.</small>
  </section>;
}
