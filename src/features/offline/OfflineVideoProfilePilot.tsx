import { useEffect, useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';
import { canCompressVideo, compressVideo } from './video-compression';

/** Secondary account and local compression are isolated from the primary gallery. */
export default function OfflineVideoProfilePilot({ mediaItems }: { mediaItems: MediaRecord[] }) {
  const [linked, setLinked] = useState(false);
  const [account, setAccount] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; saved: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    let active = true;
    fetch('/api/opfs/google/status', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => { if (!response.ok) throw Error('No disponible'); return response.json(); })
      .then((data: { linked?: boolean; email?: string }) => { if (active) { setLinked(Boolean(data.linked)); setAccount(data.email || ''); } })
      .catch(() => { if (active) setError('La conexión independiente todavía no está disponible.'); });
    return () => { active = false; abort.current?.abort(); };
  }, []);
  const videos = mediaItems.filter(item => item.mimeType.startsWith('video/'));
  async function onPick(file?: File) {
    if (!file || busy) return;
    setError(''); setResult(null); setProgress(0); setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const output = await compressVideo(file, { signal: controller.signal, onProgress: fraction => setProgress(Math.round(fraction * 100)) });
      setResult({ blob: output.blob, name: file.name.replace(/\.[^.]+$/, '') + '-compressed.webm', saved: output.savedPercent });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo comprimir el video.');
    } finally {
      setBusy(false); abort.current = null;
      if (picker.current) picker.current.value = '';
    }
  }
  function download() {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a'); a.href = url; a.download = result.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  return <section className="hnOfflineVideoPilot" aria-label="Videos offline OPFS">
    <strong>Videos offline · OPFS</strong>
    <small>{videos.length.toLocaleString('es-MX')} videos detectados en HAVANA CLOUD.</small>
    <div className="hnOfflineVideoAccount">
      <strong>Almacenamiento de videos comprimidos</strong>
      <div><small>Google Drive secundario · cuenta independiente</small></div>
      <div><small>{linked ? `Cuenta OPFS vinculada: ${account}` : 'Cuenta OPFS pendiente de vincular.'}</small></div>
      {!linked && <button type="button" className="secondary" onClick={() => { window.location.assign('/api/opfs/google/start'); }}>VINCULAR GOOGLE DRIVE PARA OPFS</button>}
    </div>
    <div className="hnOfflineActions">
      <input ref={picker} type="file" accept="video/*" style={{ display: 'none' }} onChange={event => { void onPick(event.target.files?.[0]); }} />
      <button type="button" disabled={busy || !canCompressVideo()} onClick={() => picker.current?.click()}>COMPRIMIR VIDEO LOCAL</button>
      <button type="button" disabled title="La transferencia al Drive secundario aún no está implementada">SINCRONIZAR VIDEOS</button>
      {busy && <button type="button" onClick={() => abort.current?.abort()}>CANCELAR</button>}
    </div>
    {progress !== null && <small role="status">{busy ? `Comprimiendo: ${progress}%` : 'Proceso finalizado.'}</small>}
    {result && <div><small>Compresión lista: {result.saved}% menos espacio. No se ha subido a Google Drive.</small><button type="button" onClick={download}>DESCARGAR VIDEO COMPRIMIDO</button></div>}
    {error && <small role="alert">{error}</small>}
    <small>Prueba local con un video elegido manualmente. No modifica originales, OPFS, Google Drive principal ni Smart Offline Sync.</small>
  </section>;
}
