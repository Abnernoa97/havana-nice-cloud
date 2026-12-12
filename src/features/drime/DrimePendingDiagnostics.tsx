import { useRef,useState } from 'react';
import { formatStorage } from '../../services/media-utilities';

type PendingStage={stage:string;count:number;bytes:number;confirmedBytes:number;olderThan24h:number};
const stageLabels:Record<string,string>={
  creating:'Creación sin confirmar',small:'Por enviar',small_pending:'Envío pequeño sin confirmar',
  parts:'Fragmentos pendientes',completing:'Cierre sin confirmar',bytes_complete:'Datos completos',
  registering:'Registro sin confirmar',remote_saved:'Archivo remoto guardado',verified:'Verificado',
  aborting:'Cancelación sin confirmar',
};
type Summary={
  scope?:'direct';pageCount:number;pagesReviewed?:number;reservationChanged?:boolean;cleanupEligible:number;hasMore:boolean;reservedBytes:number;pendingCount:number;
  pendingBytes:number;confirmedBytes:number;fullyAcknowledged:number;pendingStages:PendingStage[];pendingThumbnails?:number;pendingThumbnailBytes?:number;
};
function validSummary(value:unknown):value is Summary{
  if(!value||typeof value!=='object')return false;
  const s=value as Summary;
  return [s.pageCount,s.cleanupEligible,s.reservedBytes,s.pendingCount,s.pendingBytes,s.confirmedBytes,s.fullyAcknowledged]
    .every(n=>Number.isSafeInteger(n)&&n>=0)&&typeof s.hasMore==='boolean'&&
    (s.pendingThumbnails===undefined&&s.pendingThumbnailBytes===undefined||Number.isSafeInteger(s.pendingThumbnails)&&s.pendingThumbnails!>=0&&s.pendingThumbnails!<=s.pageCount&&Number.isSafeInteger(s.pendingThumbnailBytes)&&s.pendingThumbnailBytes!>=0&&s.pendingThumbnailBytes!<=s.pendingThumbnails!*128*1024)&&s.pageCount<=500&&(s.pagesReviewed===undefined||(Number.isSafeInteger(s.pagesReviewed)&&s.pagesReviewed>=1&&s.pagesReviewed<=10))&&(s.reservationChanged===undefined||typeof s.reservationChanged==='boolean')&&s.cleanupEligible<=s.pendingCount&&s.pendingCount<=s.pageCount&&s.confirmedBytes<=s.pendingBytes&&s.fullyAcknowledged<=s.pendingCount&&Array.isArray(s.pendingStages)&&s.pendingStages.every(g=>g&&typeof g.stage==='string'&&[g.count,g.bytes,g.confirmedBytes,g.olderThan24h].every(n=>Number.isSafeInteger(n)&&n>=0)&&g.confirmedBytes<=g.bytes&&g.olderThan24h<=g.count)&&s.pendingStages.reduce((n,g)=>n+g.count,0)===s.pendingCount;
}

/** Manually requested diagnostics. Does not own account quota or upload state. */
export default function DrimePendingDiagnostics(){
  const busy=useRef(false);
  const [diagnostic,setDiagnostic]=useState<Summary|'running'|'failure'|null>(null);
  const [cleanupResult,setCleanupResult]=useState<string|null>(null);
  const [timingReport,setTimingReport]=useState<string|null>(null);
  const nativeTiming=window.HavanaNativeUploads as (typeof window.HavanaNativeUploads & {getDrimeTimingReport?:()=>string})|undefined;
  const cleanup=async()=>{
    if(busy.current)return;
    busy.current=true;
    setDiagnostic('running');
    setCleanupResult(null);
    try{
      const response=await fetch('/api/storage/drime/cleanup',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({confirm:'cancel-stale-incomplete'})});
      if(!response.ok)throw Error('cleanup');
      const result=await response.json() as {cancelled:number;releasedBytes:number;requiresReview:boolean};
      if(!Number.isSafeInteger(result.cancelled)||result.cancelled<0||result.cancelled>6||!Number.isSafeInteger(result.releasedBytes)||result.releasedBytes<0||typeof result.requiresReview!=='boolean')throw Error('cleanup');
      setCleanupResult(result.cancelled+' sesiones canceladas · '+formatStorage(result.releasedBytes)+' liberados. '+(result.requiresReview?'Hay sesiones que requieren revisión. ':'')+'Consulta nuevamente para verificar la reserva.');
      setDiagnostic(null);
    }catch{setCleanupResult('No se pudo confirmar la limpieza. Revisa las sesiones antes de volver a intentarlo.');setDiagnostic(null);}
    finally{busy.current=false;}
  };
  const inspectPending=async(direct=false)=>{
    if(busy.current)return;
    busy.current=true;
    setDiagnostic('running');
    try{
      const response=await fetch('/api/storage/drime/diagnostics'+(direct?'?scope=direct':''),{method:'POST',credentials:'same-origin',cache:'no-store'});
      if(!response.ok)throw Error('diagnostic');
      const result:unknown=await response.json();
      if(!validSummary(result)||(result.scope==='direct')!==direct||(direct&&result.cleanupEligible!==0))throw Error('diagnostic');
      setDiagnostic(result);
    }catch{setDiagnostic('failure');}
    finally{busy.current=false;}
  };
  return <>
    <button type="button" className="galaxyAccountRenewAccess" disabled={diagnostic==='running'} onClick={()=>void inspectPending()}>
      {diagnostic==='running'?'REVISANDO…':'REVISAR SUBIDAS PENDIENTES'}
    </button>
    <button type="button" className="galaxyAccountRenewAccess" disabled={diagnostic==='running'} onClick={()=>void inspectPending(true)}>REVISAR DIRECT V2</button>
    {typeof nativeTiming?.getDrimeTimingReport==='function'&&<button type="button" className="galaxyAccountRenewAccess" onClick={()=>{try{setTimingReport(nativeTiming.getDrimeTimingReport?.()||'Sin mediciones en este proceso.');}catch{setTimingReport('No se pudo leer el informe local.');}}}>MEDIR SUBIDAS DRIME</button>}
    {timingReport&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:'0.75rem'}}>{timingReport}</pre>}
    {cleanupResult&&<small role="status">{cleanupResult}</small>}
    {diagnostic&&typeof diagnostic==='object'&&diagnostic.scope!=='direct'&&!diagnostic.hasMore&&!diagnostic.reservationChanged&&diagnostic.pageCount<=50&&diagnostic.cleanupEligible>0&&diagnostic.cleanupEligible<=6&&<button type="button" className="galaxyAccountRenewAccess" onClick={()=>void cleanup()}>CANCELAR SUBIDAS INCOMPLETAS ANTIGUAS</button>}
    {diagnostic==='failure'&&<small>No se pudo consultar el diagnóstico.</small>}
    {diagnostic&&typeof diagnostic==='object'&&<div role="status"><small>
      {diagnostic.pendingCount} pendientes de {diagnostic.pageCount} {diagnostic.scope==='direct'?'sesiones Direct V2 revisadas':'sesiones legacy revisadas'}{diagnostic.hasMore?' (revisión parcial)':diagnostic.scope==='direct'?' (revisión Direct V2 completa)':' (revisión legacy completa)'}. Reserva global (incluye Direct V2): {formatStorage(diagnostic.reservedBytes)}. Datos confirmados pendientes: {formatStorage(diagnostic.confirmedBytes)} de {formatStorage(diagnostic.pendingBytes)}. Listas para revisar finalización: {diagnostic.fullyAcknowledged}. {diagnostic.scope==='direct'?'Sin cancelación desde este informe.':'Legacy elegibles para revisión: '+diagnostic.cleanupEligible+'.'} Protegidas: {diagnostic.pendingCount-diagnostic.cleanupEligible}.
    </small><small style={{display:'block'}}>{diagnostic.scope==='direct'?'Solo recibos locales Direct V2; no se verificó el proveedor.':'Direct V2 no está incluido en este listado.'} La diferencia con la reserva global no demuestra espacio liberable.</small>{diagnostic.scope==='direct'&&diagnostic.pendingThumbnails!==undefined&&<small style={{display:'block'}}>Miniaturas con reserva pendiente: {diagnostic.pendingThumbnails} · {formatStorage(diagnostic.pendingThumbnailBytes??0)} (no liberable sin prueba).</small>}{diagnostic.reservationChanged&&<small style={{display:'block'}}>La reserva cambió durante la consulta; los totales no son una instantánea única.</small>}{diagnostic.scope!=='direct'&&diagnostic.pendingCount>0&&diagnostic.cleanupEligible===0&&<small style={{display:'block'}}>No hay sesiones legacy elegibles en esta revisión. Las demás reservas requieren evidencia individual.</small>}{diagnostic.pendingStages.map(g=><small key={g.stage} style={{display:'block'}}>{stageLabels[g.stage]??'Estado pendiente'}: {g.count} · {formatStorage(g.confirmedBytes)} / {formatStorage(g.bytes)} · {g.olderThan24h} con más de 24 h.</small>)}</div>}
  </>;
}
