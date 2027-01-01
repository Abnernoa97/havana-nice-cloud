import {useEffect, useMemo, useState} from 'react';
import type {MediaRecord} from '../../services/media-types';
import {formatFileSize} from '../../services/media-utilities';
import {fetchAudioLibrary, type AudioItem} from '../../services/audio-catalog';
import {readOriginalUsage, configureOriginal, queueOriginal, originalStatus, cancelOriginal, listSavedOriginals, playSavedOriginal, inspectOriginals,
  ORIGINAL_QUOTAS, ORIGINAL_HOURS, type OriginalKind, type OriginalSelection,
  type OriginalUsage, type OriginalJob, type SavedOriginal, type OriginalInspection} from './native-photo-port';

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
export default function NativeOriginalPanel({mediaItems, unifiedVideo=false, syncBusy=false}: {
  mediaItems: MediaRecord[]; unifiedVideo?:boolean; syncBusy?:boolean;
}) {
  const [kind,setKind] = useState<OriginalKind>('video');
  const [usage,setUsage] = useState<OriginalUsage|null>(null);
  const [supported,setSupported] = useState(false);
  const [audio,setAudio] = useState<AudioItem[]>([]);
  const [saved,setSaved] = useState<SavedOriginal[]>([]);
  const [query,setQuery] = useState('');
  const [page,setPage] = useState(0);
  const [inspection,setInspection] = useState<{choices:OriginalSelection[];rows:OriginalInspection[]}|null>(null);
  const [job,setJob] = useState<OriginalJob|null>(null);
  const [busy,setBusy] = useState(false);
  const [note,setNote] = useState('');
  const compactVideo=unifiedVideo && kind==='video';
  useEffect(() => {
    if(syncBusy) return;
    let current = true;
    setUsage(null);
    setSaved([]);
    // The native dispatcher is single-flight. A concurrent status request
    // would be rejected while reading usage; await each response in order.
    void (async () => {
      const value = await readOriginalUsage(kind);
      if (!current) return;
      if (value) { setSupported(true); setUsage(value); }
      if(compactVideo) return; // No catalog/list polling in the video summary.
      const status = await originalStatus();
      if (current && status) setJob(status);
      if (!current || !value) return;
      const copies = await listSavedOriginals(kind);
      if (current && copies) setSaved(copies);
    })();
    return () => { current = false; };
  },[kind,compactVideo,syncBusy]);
  const jobId = job?.job;
  const isRunning = running(job);
  useEffect(() => {
    if (compactVideo || syncBusy || !isRunning || !jobId) return;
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
  },[jobId,isRunning,kind,compactVideo,syncBusy]);
  const choices = useMemo(() => (compactVideo ? [] : kind === 'video' ? mediaItems : audio)
    .map(item => selection(kind,item)).filter((item): item is OriginalSelection => item !== null)
    .filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase())),[kind,mediaItems,audio,query,compactVideo]);
  const pageCount=Math.max(1,Math.ceil(choices.length/20));
  const currentPage=Math.min(page,pageCount-1);
  const visible=useMemo(()=>choices.slice(currentPage*20,currentPage*20+20),[choices,currentPage]);
  useEffect(()=>{
    let current=true;
    setInspection(null);
    if (compactVideo || syncBusy || busy || isRunning || !visible.length || usage?.inventoryVersion!==2) return;
    let timer:ReturnType<typeof setTimeout>;
    let attempts=0;
    const refresh=async()=>{
      const rows=await inspectOriginals(visible);
      if (!current) return;
      if (rows) setInspection({choices:visible,rows});
      else if (++attempts<3) timer=setTimeout(refresh,1500);
    };
    timer=setTimeout(refresh,350);
    return ()=>{current=false;clearTimeout(timer);};
  },[visible,busy,isRunning,saved,job?.state,usage?.inventoryVersion,compactVideo,syncBusy]);
  const inspected=inspection?.choices===visible?inspection.rows:null;
  async function act(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setNote('');
    try { await task(); }
    catch { setNote('No se confirmó la operación. Actualiza el estado y vuelve a intentarlo.'); }
    finally { setBusy(false); }
  }
  function chooseKind(next: OriginalKind) {
    if (busy || syncBusy || next === kind) return;
    setKind(next); setQuery(''); setPage(0); setInspection(null); setNote('');
    if (next === 'audio') void act(async () => { setAudio(await fetchAudioLibrary()); });
  }
  if (!supported) return null;
  return <section className="hnOfflineVideoPilot" aria-label="Originales offline Android">
    <strong>{unifiedVideo?'Multimedia sin conexión':'Originales offline · Android'}</strong>
    <div className="hnOfflineActions">
      <button type="button" className="secondary" aria-pressed={kind === 'video'} disabled={busy || syncBusy} onClick={() => chooseKind('video')}>VIDEO</button>
      <button type="button" className="secondary" aria-pressed={kind === 'audio'} disabled={busy || syncBusy} onClick={() => chooseKind('audio')}>AUDIO</button>
    </div>
    {usage && <>
      <label className="hnOfflineField"><span>Límite de almacenamiento</span>
        <select value={usage.quota} disabled={busy || syncBusy || (!compactVideo && isRunning)} onChange={event => {
          const quota = Number(event.currentTarget.value);
          void act(async () => setUsage(await configureOriginal(kind,quota,usage.hours)));
        }}>{ORIGINAL_QUOTAS.map(bytes => <option key={bytes} value={bytes}>{formatFileSize(bytes)}</option>)}</select>
      </label>
      {!compactVideo && usage.permanent && <small>Copias permanentes · hasta liberación explícita o revocación</small>}
      {!compactVideo && !usage.permanent && <label className="hnOfflineField"><span>Retención de nuevas copias</span>
        <select value={usage.hours} disabled={busy || isRunning} onChange={event => {
          const hours = Number(event.currentTarget.value);
          void act(async () => setUsage(await configureOriginal(kind,usage.quota,hours)));
        }}>{ORIGINAL_HOURS.map(hours => <option key={hours} value={hours}>{hours} horas</option>)}</select>
      </label>}
      <small>Espacio físico: {formatFileSize(usage.used)} · {formatFileSize(usage.reserved)} reservados</small>
    </>}
    {compactVideo ? <small>{mediaItems.filter(item=>item.mimeType.startsWith('video/') && !item.trashedAt && !item.driveTrashed).length.toLocaleString('es-MX')} videos en la biblioteca</small> : <>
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
    {(!mediaItems.length || kind==='audio' && !audio.length || usage?.inventoryVersion!==2) && saved.length > 0 && <>
      <strong>Copias guardadas</strong>
      <div className="hnOfflineActions">
        {saved.map(copy => <button type="button" className="secondary" key={copy.id}
          disabled={busy || copy.expires <= Date.now()} onClick={() => void act(async () => {
            await playSavedOriginal(copy.id);
          })}>Reproducir {copy.name} · {formatFileSize(copy.bytes)}</button>)}
      </div>
    </>}
    <label className="hnOfflineField"><span>Buscar original</span>
      <input type="search" value={query} onChange={event => {setQuery(event.currentTarget.value);setPage(0);}} placeholder="Nombre del archivo" />
    </label>
    {usage && usage.inventoryVersion!==2 && <small>Actualiza Android para comprobar el estado de cada archivo antes de guardarlo.</small>}
    <small>{choices.length.toLocaleString('es-MX')} archivos · Página {currentPage+1} de {pageCount}</small>
    <div className="hnOfflineActions">
      {visible.map((item,index) => {
        const copy=inspected?.[index];
        const ready=copy?.state==='saved';
        return <button type="button" className="secondary" key={item.accountId+':'+item.key}
          disabled={busy || isRunning || !usage || !copy || copy.state==='unsupported' || (!ready && copy.state==='missing' && item.size>usage.quota)}
          onClick={()=>void act(async()=>{
            if (!copy || copy.state==='unsupported') return;
            if (ready) await playSavedOriginal(copy.id);
            else {
              setInspection(null);
              const id = await queueOriginal(item);
              setJob({job:id,state:'ENQUEUED'});
            }
          })}>{ready?'Reproducir':copy?.state==='recoverable'?'Recuperar copia':copy?.state==='unsupported'?'No compatible':copy?'Guardar':'Comprobando'} {item.name} · {formatFileSize(item.size)}</button>;
      })}
    </div>
    {pageCount>1 && <div className="hnOfflineActions">
      <button type="button" className="secondary" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>ANTERIOR</button>
      <button type="button" className="secondary" disabled={currentPage+1===pageCount} onClick={()=>setPage(currentPage+1)}>SIGUIENTE</button>
    </div>}
    </>}
    {note && <p className="hnOfflineNote" role="status">{note}</p>}
  </section>;
}
