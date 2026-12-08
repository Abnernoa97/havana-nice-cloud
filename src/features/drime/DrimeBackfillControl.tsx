import {useRef,useState} from 'react';
import {initialDrimeBackfill,runDrimeBackfillBatch} from './drimeBackfillBatch';
export default function DrimeBackfillControl(){
 const [value,setValue]=useState(initialDrimeBackfill),[busy,setBusy]=useState(false);
 const owner=useRef(false);
 const run=async()=>{
  if(owner.current||value.status==='complete'||value.status==='blocked')return;
  owner.current=true;setBusy(true);
  try{
   const result=await runDrimeBackfillBatch(value,cursor=>fetch('/api/storage/drime/read-index/backfill',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({confirm:'seed-index-page-v1',cursor})}),setValue);
   setValue(result);
  }finally{owner.current=false;setBusy(false);}
 };
 const label=busy?'MIGRANDO…':value.status==='complete'?'MIGRACIÓN · ESCANEO COMPLETO':value.status==='blocked'?'MIGRACIÓN · REVISIÓN NECESARIA':value.status==='quota'?'MIGRACIÓN · PAUSADA POR CUOTA':value.status==='disabled'?'MIGRACIÓN NO HABILITADA':value.processed?'CONTINUAR MIGRACIÓN R2':'MIGRAR CATÁLOGO R2';
 return <><button type="button" className="galaxyAccountRenewAccess" disabled={busy||value.status==='complete'||value.status==='blocked'} onClick={()=>void run()}>{label}</button>
 {value.processed>0&&<small role="status">{value.processed} registros revisados · {value.counts.createdVisible+value.counts.createdHidden} nuevos · {value.counts.verifiedVisible+value.counts.verifiedHidden} verificados</small>}
 {value.status==='error'&&<small role="status">Operación interrumpida. El siguiente intento no duplica registros.</small>}
 {value.status==='complete'&&<small role="status">Escaneo terminado. Falta certificación del catálogo; no está activo.</small>}</>;
}
