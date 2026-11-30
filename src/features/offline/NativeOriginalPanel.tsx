import {useEffect, useMemo, useState} from 'react';
import type {MediaRecord} from '../../services/media-types';
import {formatFileSize} from '../../services/media-utilities';
import {fetchAudioLibrary, type AudioItem} from '../../services/audio-catalog';
import {readOriginalUsage, configureOriginal, queueOriginal, originalStatus, cancelOriginal, listSavedOriginals, playSavedOriginal,
  ORIGINAL_QUOTAS, ORIGINAL_HOURS, type OriginalKind, type OriginalSelection,
  type OriginalUsage, type OriginalJob, type SavedOriginal} from './native-photo-port';

const running = (job: OriginalJob | null) => Boolean(job && ['ENQUEUED','RUNNING','BLOCKED'].includes(job.state));
const labels: Record<string,string> = {IDLE:'Sin transferencia', ENQUEUED:'En cola · requiere Wi-Fi', RUNNING:'Guardando original',
  BLOCKED:'En espera', SUCCEEDED:'Copia guardada', FAILED:'No se pudo guardar', CANCELLED:'Cancelado'};

function selection(kind: OriginalKind, item: MediaRecord | AudioItem): OriginalSelection | null {
  if (!item.accountId || !item.remoteId || !item.uploadedAt || item.trashedAt ||
      ('driveTrashed' in item && item.driveTrashed) || !Number.isSafeInteger(item.size) || item.size <= 0) return null;
  if (kind === 'video' && !item.mimeType.startsWith('video/')) return null;
  if (kind === 'audio' && !/\.(mp3|m4a)$/i.test(item.name)) return null;
  return {kind,accountId:item.accountId,key:item.key,remoteId:item.remoteId,
    name:item.name,size:item.size,mimeType:item.mimeType,uploadedAt:item.uploadedAt,
    driveModifiedAt:'driveModifiedAt' in item ? item.driveModifiedAt : undefined,
    sha256Checksum:item.sha256Checksum};
}

/** Android capability-gated controls within the existing offline profile.
 * No new cache/credentials, no bulk download, no changes to online playback. */
export default function NativeOriginalPanel({mediaItems}: {mediaItems: MediaRecord[]}) {
  const [kind,setKind] = useState<OriginalKind>('video');
  const [usage,setUsage] = useState<OriginalUsage|null>(null);
  const [supported,setSupported] = useState(false);
  const [audio,setAudio] = useState<AudioItem[]>([]);
  const [saved,setSaved] = useState<SavedOriginal[]>([]);
  const [query,setQuery] = useState('');
  const [job,setJob] = useState<OriginalJob|null>(null);
  const [busy,setBusy] = useState(false);
  const [note,setNote] = useState('');
  useEffect(() => {
    let current = true;
    setUsage(null);
    setSaved([]);
    // The native dispatcher is single-flight. A concurrent status request
    // would be rejected while reading usage; await each response in order.
    void (async () => {
      const value = await readOriginalUsage(kind);
      if (!current) return;
      if (value) { setSupported(true); setUsage(value); }
      const status = await originalStatus();
      if (current && status) setJob(status);
      if (!current || !value) return;
      const copies = await listSavedOriginals(kind);
      if (current && copies) setSaved(copies);
    })();
    return () => { current = false; };
  },[kind]);
  const jobId = job?.job;
  const isRunning = running(job);
  useEffect(() => {
    if (!isRunning || !jobId) return;
    let current = true;
    let reading = false;
    const timer = setInterval(async () => {
      if (reading) return;
      reading = true;
      try {
        const status = await originalStatus(jobId);
        if (current && status) {
          setJob(status);
          if (!running(status)) {
            const snapshot = await readOriginalUsage(kind);
            if (current && snapshot) setUsage(snapshot);
            if (!current) return;
            const copies = await listSavedOriginals(kind);
            if (current && copies) setSaved(copies);
          }
        }
      } finally { reading = false; }
    },3000);
    return () => { current = false; clearInterval(timer); };
  },[jobId,isRunning,kind]);
  const choices = useMemo(() => (kind === 'video' ? mediaItems : audio)
    .map(item => selection(kind,item)).filter((item): item is OriginalSelection => item !== null)
    .filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0,50),[kind,mediaItems,audio,query]);
  async function act(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setNote('');
    try { await task(); }
    catch { setNote('No se confirmó la operación. Actualiza el estado y vuelve a intentarlo.'); }
    finally { setBusy(false); }
  }
  function chooseKind(next: OriginalKind) {
    if (busy || next === kind) return;
    setKind(next); setQuery(''); setNote('');
    if (next === 'audio') void act(async () => { setAudio(await fetchAudioLibrary()); });
  }
  if (!supported) return null;
  return <section className="hnOfflineVideoPilot" aria-label="Originales offline Android">
    <strong>Originales offline · Android</strong>
    <div className="hnOfflineActions">
      <button type="button" className="secondary" aria-pressed={kind === 'video'} disabled={busy} onClick={() => chooseKind('video')}>VIDEO</button>
      <button type="button" className="secondary" aria-pressed={kind === 'audio'} disabled={busy} onClick={() => chooseKind('audio')}>AUDIO</button>
    </div>
    {usage && <>
      <label className="hnOfflineField"><span>Límite de almacenamiento</span>
        <select value={usage.quota} disabled={busy || isRunning} onChange={event => {
          const quota = Number(event.currentTarget.value);
          void act(async () => setUsage(await configureOriginal(kind,quota,usage.hours)));
        }}>{ORIGINAL_QUOTAS.map(bytes => <option key={bytes} value={bytes}>{formatFileSize(bytes)}</option>)}</select>
      </label>
      <label className="hnOfflineField"><span>Retención de nuevas copias</span>
        <select value={usage.hours} disabled={busy || isRunning} onChange={event => {
          const hours = Number(event.currentTarget.value);
          void act(async () => setUsage(await configureOriginal(kind,usage.quota,hours)));
        }}>{ORIGINAL_HOURS.map(hours => <option key={hours} value={hours}>{hours} horas</option>)}</select>
      </label>
      <small>{formatFileSize(usage.used)} ocupados · {formatFileSize(usage.reserved)} reservados</small>
    </>}
    {job && <p className="hnOfflineNote" role="status">{labels[job.state] || 'Estado no confirmado'}</p>}
    <div className="hnOfflineActions">
      <button type="button" className="secondary" disabled={busy} onClick={() => void act(async () => {
        const status = await originalStatus(job?.job ?? undefined);
        if (!status) throw Error('status_unavailable');
        setJob(status);
        const snapshot = await readOriginalUsage(kind);
        if (snapshot) setUsage(snapshot);
        const copies = await listSavedOriginals(kind);
        if (copies) setSaved(copies);
      })}>ACTUALIZAR ESTADO</button>
      {isRunning && <button type="button" className="secondary" disabled={busy} onClick={() => void act(cancelOriginal)}>CANCELAR</button>}
      {kind === 'audio' && <button type="button" className="secondary" disabled={busy} onClick={() => void act(async () => setAudio(await fetchAudioLibrary()))}>CARGAR AUDIOS</button>}
    </div>
    {saved.length > 0 && <>
      <strong>Copias guardadas</strong>
      <div className="hnOfflineActions">
        {saved.map(copy => <button type="button" className="secondary" key={copy.id}
          disabled={busy || copy.expires <= Date.now()} onClick={() => void act(async () => {
            await playSavedOriginal(copy.id);
          })}>Reproducir {copy.name} · {formatFileSize(copy.bytes)}</button>)}
      </div>
    </>}
    <label className="hnOfflineField"><span>Buscar original</span>
      <input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} placeholder="Nombre del archivo" />
    </label>
    <div className="hnOfflineActions">
      {choices.map(item => <button type="button" className="secondary" key={item.accountId+':'+item.key}
        disabled={busy || isRunning || !usage || item.size > usage.quota}
        onClick={() => void act(async () => {
          const id = await queueOriginal(item);
          setJob({job:id,state:'ENQUEUED'});
        })}>Guardar {item.name} · {formatFileSize(item.size)}</button>)}
    </div>
    {note && <p className="hnOfflineNote" role="status">{note}</p>}
  </section>;
}
