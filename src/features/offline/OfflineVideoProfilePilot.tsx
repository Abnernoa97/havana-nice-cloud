import { useEffect, useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';
import { canCompressVideo, compressVideoFromUrl } from './video-compression';
import {
  isOpfsAvailable, listQueuedOpfsVideos, createCompressedOpfsWriter,
  getQueuedOpfsVideo, type QueuedOpfsVideo,
} from './opfs-video-local';
import { listRemoteOpfsVideos, syncQueuedOpfsVideo, type RemoteOpfsVideo } from './opfs-video-transfer';

type Task = 'compress' | 'sync' | null;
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
  const [remoteReady, setRemoteReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  const videos = mediaItems.filter(item => item.mimeType.startsWith('video/') && !item.trashedAt);
  const remoteKeys = new Set(remote.map(item => item.sourceKey));
  const queuedKeys = new Set(queue.map(item => item.sourceKey));
  const pending = queue.filter(item => !item.syncedAt && !remoteKeys.has(item.sourceKey));
  const nextVideos = videos.filter(item => !remoteKeys.has(item.key) && !queuedKeys.has(item.key));
  const eligibleNext = nextVideos.filter(item => Number.isSafeInteger(item.size) && item.size > 0);
  const unsupportedNext = nextVideos.length - eligibleNext.length;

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
    }
  }

  async function preview(item: QueuedOpfsVideo) {
    try {
      const file = await getQueuedOpfsVideo(item.sourceKey);
      setPreviewUrl(previous => { if (previous) URL.revokeObjectURL(previous); return URL.createObjectURL(file); });
      setError('');
    } catch {
      setError('Esta copia ya no está disponible localmente.');
    }
  }
  async function download(item: QueuedOpfsVideo) {
    try {
      const file = await getQueuedOpfsVideo(item.sourceKey);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url; link.download = item.name; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setError('No fue posible abrir la copia OPFS.');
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
    <div><small>Comprimidos en este dispositivo: {queue.length} · Sincronizados en Drive secundario: {remote.length} · Pendientes de subir: {pending.length}</small></div>
    <div><small>Por comprimir: {nextVideos.length}{unsupportedNext ? ' · ' + unsupportedNext + ' no tienen tamaño válido.' : ''}</small></div>
    <div className="hnOfflineActions">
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
    {queue.length > 0 && <div>
      <strong>Copias comprimidas de este dispositivo</strong>
      {queue.slice(-10).reverse().map(item => <div key={item.sourceKey}>
        <small>{item.name} · {item.savedPercent}% de ahorro · {remoteKeys.has(item.sourceKey) || item.syncedAt ? 'Sincronizado' : 'Pendiente'}</small>
        <button type="button" disabled={task !== null} onClick={() => { void preview(item); }}>VER OFFLINE</button>
        <button type="button" disabled={task !== null} onClick={() => { void download(item); }}>GUARDAR COPIA</button>
      </div>)}
    </div>}
    {previewUrl && <div><video src={previewUrl} controls playsInline preload="metadata" style={{ maxWidth: '100%', maxHeight: '320px' }} /><button type="button" onClick={() => { URL.revokeObjectURL(previewUrl); setPreviewUrl(null); }}>CERRAR</button></div>}
    <small>Compresión progresiva en primer plano, un video a la vez, sin límite fijo de MB; depende del formato compatible, espacio OPFS y cuota real de Google Drive. Mantén la app abierta. La carpeta OPFS está separada y reserva 256 MiB del almacenamiento compartido para proteger Smart Offline Sync.</small>
  </section>;
}
