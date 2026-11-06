import { useEffect, useRef, useState } from 'react';

const FOLDER = 'hn-video-profile-pilot-v1';
const MAX_BYTES = 512 * 1024 * 1024;
const FILE = 'offline-video';
const INFO = 'video-info.json';
type StoredVideo = { bytes: number; mime: string };
const validMime = (mime: string) => mime === 'video/mp4' || mime === 'video/webm';
async function videoFolder() {
  if (!navigator.storage?.getDirectory) throw Error('OPFS no está disponible en este navegador.');
  return (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create: true });
}
async function readVideo() {
  const folder = await videoFolder();
  const info = JSON.parse(await (await folder.getFileHandle(INFO)).getFile().then(f => f.text())) as StoredVideo;
  if (!validMime(info.mime) || !Number.isSafeInteger(info.bytes) || info.bytes <= 0 || info.bytes > MAX_BYTES) throw Error('Registro de video inválido.');
  const file = await (await folder.getFileHandle(FILE)).getFile();
  if (file.size !== info.bytes) throw Error('La copia del video está incompleta.');
  return { file, info };
}
/** Isolated, opt-in OPFS pilot. Never touches photo caches, Google Drive or sync preferences. */
export default function OfflineVideoProfilePilot() {
  const [status, setStatus] = useState('Comprobando copia local…');
  const [stored, setStored] = useState<StoredVideo | null>(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const currentUrl = useRef<string | null>(null);
  const mounted = useRef(true);
  const showVideo = (file: File) => {
    if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    const next = URL.createObjectURL(file);
    currentUrl.current = next;
    if (mounted.current) setUrl(next);
  };
  useEffect(() => {
    mounted.current = true;
    void readVideo().then(({ file, info }) => {
      if (!mounted.current) return;
      setStored(info);
      showVideo(file);
      setStatus('Copia local disponible, incluso sin internet.');
    }).catch(() => { if (mounted.current) setStatus('Todavía no hay un video guardado.'); });
    return () => {
      mounted.current = false;
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
      currentUrl.current = null;
    };
  }, []);
  const save = async () => {
    const file = input.current?.files?.[0];
    if (!file) { setStatus('Selecciona primero un video.'); return; }
    if (!validMime(file.type) || !file.size || file.size > MAX_BYTES) {
      setStatus('Selecciona un MP4 o WebM de hasta 512 MB.'); return;
    }
    setBusy(true);
    setStatus('Guardando copia privada…');
    try {
      const folder = await videoFolder();
      const handle = await folder.getFileHandle(FILE, { create: true });
      const writer = await handle.createWritable();
      try { await file.stream().pipeTo(writer); } catch (error) { await writer.abort().catch(() => {}); throw error; }
      const copied = await handle.getFile();
      if (copied.size !== file.size) throw Error('No se guardó el video completo.');
      const meta: StoredVideo = { bytes: copied.size, mime: file.type };
      const infoWriter = await (await folder.getFileHandle(INFO, { create: true })).createWritable();
      await infoWriter.write(JSON.stringify(meta));
      await infoWriter.close();
      setStored(meta);
      showVideo(copied);
      setStatus('Video guardado y comprobado. Puedes reproducirlo sin internet.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo guardar la copia.');
    } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm('¿Borrar solamente este video de prueba guardado en OPFS?')) return;
    setBusy(true);
    try {
      const folder = await videoFolder();
      await Promise.all([FILE, INFO].map(name => folder.removeEntry(name).catch(e => {
        if (e?.name !== 'NotFoundError') throw e;
      })));
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
      currentUrl.current = null;
      setUrl(null);
      setStored(null);
      if (input.current) input.current.value = '';
      setStatus('Copia de video eliminada. Las fotos y los originales no se modificaron.');
    } catch { setStatus('No se pudo eliminar la copia local.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="hnOfflineVideoPilot" aria-label="Videos offline OPFS">
      <strong>Videos offline · OPFS</strong>
      <small>Prueba inicial con un video de tu teléfono (máximo 512 MB). Se guarda una copia privada; no se sube ni modifica el original.</small>
      <label className="hnOfflineVideoPicker">
        <span>{busy ? 'PROCESANDO…' : 'SELECCIONAR VIDEO'}</span>
        <input ref={input} type="file" accept="video/*" disabled={busy} aria-label="Seleccionar video de la galería" onChange={() => {
          const chosen = input.current?.files?.[0];
          if (chosen) setStatus(`Seleccionado: ${chosen.name} · ${(chosen.size / 1024 ** 2).toFixed(1)} MB`);
        }} />
      </label>
      <div className="hnOfflineActions">
        <button type="button" disabled={busy} onClick={() => void save()}>{busy ? 'PROCESANDO…' : 'GUARDAR VIDEO OFFLINE'}</button>
        {stored && <button type="button" className="secondary" disabled={busy} onClick={() => void remove()}>BORRAR VIDEO DE PRUEBA</button>}
      </div>
      {url && <video controls playsInline preload="metadata" src={url} className="hnOfflineVideoPlayer" />}
      <small role="status">{status}{stored ? ` · ${(stored.bytes / 1024 ** 2).toFixed(1)} MB` : ''}</small>
    </div>
  );
}
