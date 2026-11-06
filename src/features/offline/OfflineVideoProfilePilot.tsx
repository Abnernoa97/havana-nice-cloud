import { useEffect, useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';
import { canCompressVideo, compressVideo } from './video-compression';
import {
  isOpfsAvailable, listQueuedOpfsVideos, queueCompressedOpfsVideo,
  getQueuedOpfsVideo, type QueuedOpfsVideo,
} from './opfs-video-local';
import { listRemoteOpfsVideos, syncQueuedOpfsVideo, type RemoteOpfsVideo } from './opfs-video-transfer';

type Task = 'compress' | 'sync' | null;
const MAX_SOURCE_BYTES = 512 * 1024 * 1024;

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
  const [batchSize, setBatchSize] = useState(3);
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
  const eligibleNext = nextVideos.filter(item => item.size > 0 && item.size <= MAX_SOURCE_BYTES);
  const unsupportedNext = nextVideos.length - eligibleNext.length;

  async function refresh() {
    const [local, secondary] = await Promise.all([
      listQueuedOpfsVideos(),
      listRemoteOpfsVideos(),
    ]);
    setQueue(local);
    setRemote(secondary);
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
    if (task || !canCompressVideo() || !isOpfsAvailable()) return;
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
        setStage('Descargando original: ' + item.name);
        const response = await fetch('/api/media/' + encodeURIComponent(item.key) + '/content', {
          credentials: 'same-origin', cache: 'no-store', signal: abort.signal,
        });
        if (!response.ok) throw new Error('No se pudo obtener el video original: ' + item.name);
        const original = await response.blob();
        if (!original.size || original.size > MAX_SOURCE_BYTES) {
          throw new Error('Video demasiado grande para compresión segura en el navegador: ' + item.name);
        }
        setStage('Comprimiendo ' + (completed + 1) + ' de ' + work.length + ': ' + item.name);
        const output = await compressVideo(original, {
          signal: abort.signal,
          onProgress: fraction => setProgress(Math.round(fraction * 100)),
        });
        if (abort.signal.aborted) break;
        await queueCompressedOpfsVideo({
          sourceKey: item.key,
          name: item.name.replace(/\.[^.]+$/, '') + '-OPFS.webm',
          mimeType: output.mimeType,
          originalSize: output.originalBytes,
          compressedSize: output.compressedBytes,
          savedPercent: output.savedPercent,
        }, output.blob);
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
    <div><small>Por comprimir: {nextVideos.length}{unsupportedNext ? ' · ' + unsupportedNext + ' exceden el límite seguro local de 512 MB o no tienen tamaño válido.' : ''}</small></div>
    <div className="hnOfflineActions">
      <label>Videos por lote: <select disabled={task !== null} value={batchSize} onChange={event => setBatchSize(Number(event.target.value))}>
        <option value={1}>1</option><option value={3}>3</option><option value={10}>10</option>
      </select></label>
      <button type="button" disabled={task !== null || !linked || !isOpfsAvailable() || !canCompressVideo() || !eligibleNext.length} onClick={() => { void compressBatch(); }}>
        COMPRIMIR VIDEOS
      </button>
      <button type="button" disabled={task !== null || !linked || !pending.length} onClick={() => { void syncBatch(); }}>
        SINCRONIZAR VIDEOS ({pending.length})
      </button>
      {task && <button type="button" onClick={() => controller.current?.abort()}>PAUSAR</button>}
    </div>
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
    <small>Compresión en primer plano, un archivo a la vez; mantén la app abierta. Se preservan originales, galería y Smart Offline Sync. Las copias verificadas en Google Drive siguen disponibles en OPFS local.</small>
  </section>;
}
