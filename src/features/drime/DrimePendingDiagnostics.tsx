import { useRef,useState } from 'react';
import { formatStorage } from '../../services/media-utilities';

type Summary={
  pageCount:number;hasMore:boolean;reservedBytes:number;pendingCount:number;
  pendingBytes:number;confirmedBytes:number;fullyAcknowledged:number;
};
function validSummary(value:unknown):value is Summary{
  if(!value||typeof value!=='object')return false;
  const s=value as Summary;
  return [s.pageCount,s.reservedBytes,s.pendingCount,s.pendingBytes,s.confirmedBytes,s.fullyAcknowledged]
    .every(n=>Number.isSafeInteger(n)&&n>=0)&&typeof s.hasMore==='boolean'&&
    s.pageCount<=50&&s.pendingCount<=s.pageCount&&s.confirmedBytes<=s.pendingBytes&&s.fullyAcknowledged<=s.pendingCount;
}

/** Manually requested diagnostics. Does not own account quota or upload state. */
export default function DrimePendingDiagnostics(){
  const busy=useRef(false);
  const [diagnostic,setDiagnostic]=useState<Summary|'running'|'failure'|null>(null);
  const inspectPending=async()=>{
    if(busy.current)return;
    busy.current=true;
    setDiagnostic('running');
    try{
      const response=await fetch('/api/storage/drime/diagnostics',{method:'POST',credentials:'same-origin',cache:'no-store'});
      if(!response.ok)throw Error('diagnostic');
      const result:unknown=await response.json();
      if(!validSummary(result))throw Error('diagnostic');
      setDiagnostic(result);
    }catch{setDiagnostic('failure');}
    finally{busy.current=false;}
  };
  return <>
    <button type="button" className="galaxyAccountRenewAccess" disabled={diagnostic==='running'} onClick={()=>void inspectPending()}>
      {diagnostic==='running'?'REVISANDO…':'REVISAR SUBIDAS PENDIENTES'}
    </button>
    {diagnostic==='failure'&&<small>No se pudo consultar el diagnóstico.</small>}
    {diagnostic&&typeof diagnostic==='object'&&<small role="status">
      {diagnostic.pendingCount} pendientes de {diagnostic.pageCount} sesiones revisadas{diagnostic.hasMore?' (primera página)':''}. Reserva global: {formatStorage(diagnostic.reservedBytes)}. Datos confirmados pendientes: {formatStorage(diagnostic.confirmedBytes)} de {formatStorage(diagnostic.pendingBytes)}. Listas para revisar finalización: {diagnostic.fullyAcknowledged}.
    </small>}
  </>;
}
