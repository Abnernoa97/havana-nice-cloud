import { useEffect, useRef, useState } from 'react';
import DrimePendingDiagnostics from './DrimePendingDiagnostics';
import DrimeBackfillControl from './DrimeBackfillControl';
import { formatStorage } from '../../services/media-utilities';

import type { DrimeQuota } from '../../services/drime-types';

/** Independent account status, refreshed on Profile mount and foreground; no polling. */
export default function DrimeAccountRow({quota,onQuota}:{quota:DrimeQuota|null;onQuota:(quota:DrimeQuota|null)=>void}) {
  const testBusy = useRef(false);
  const casBusy=useRef(false);
  const [casResult,setCasResult]=useState<'running'|'success'|'failure'|'disabled'|null>(null);
  const runCatalogQa=async()=>{
    if(casBusy.current||casResult!==null)return;
    casBusy.current=true;setCasResult('running');
    try{
      const response=await fetch('/api/storage/drime/catalog-qa',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({confirm:'test-r2-cas-v1'})});
      const result=await response.json() as {ok?:boolean;created?:boolean;duplicateRejected?:boolean;etagQuoted?:boolean;oneWinner?:boolean;staleRejected?:boolean;integrity?:boolean;cleaned?:boolean;error?:string};
      setCasResult(response.status===403&&result.error==='drime_catalog_qa_disabled'?'disabled':response.ok&&result.ok===true&&result.created===true&&result.duplicateRejected===true&&result.etagQuoted===true&&result.oneWinner===true&&result.staleRejected===true&&result.integrity===true&&result.cleaned===true?'success':'failure');
    }catch{setCasResult('failure');}
    finally{casBusy.current=false;}
  };
  const [testResult, setTestResult] = useState<'running' | 'success' | 'failure' | 'cleanup' | null>(null);
  const runTest = async () => {
    if (testBusy.current || testResult !== null) return;
    testBusy.current = true;
    setTestResult('running');
    try {
      const response = await fetch('/api/storage/drime/test', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' });
      const data = await response.json() as {ok?:boolean;cleaned?:boolean};
      setTestResult(response.ok && data.ok ? data.cleaned ? 'success' : 'cleanup' : 'failure');
    } catch { setTestResult('failure'); }
    finally { testBusy.current = false; }
  };
  useEffect(() => {
    let controller: AbortController | undefined;
    const refresh = () => {
      controller?.abort();
      const request = new AbortController();
      controller=request;
      void (async () => {
      try {
        const response = await fetch('/api/storage/drime', {
          credentials: 'same-origin', cache: 'no-store', signal: request.signal,
        });
        const result = response.ok ? await response.json() as DrimeQuota : { connected: false } as const;
        const valid=result.connected===true&&Number.isSafeInteger(result.totalBytes)&&Number.isSafeInteger(result.usedBytes)&&
          Number.isSafeInteger(result.availableBytes)&&result.totalBytes>=0&&result.usedBytes>=0&&
          result.availableBytes===Math.max(0,result.totalBytes-result.usedBytes);
        if (!request.signal.aborted) onQuota(valid?result:{connected:false});
      } catch {
        if (!request.signal.aborted) onQuota({ connected: false });
      }
    })();
    };
    const onVisible=()=>{if(document.visibilityState==='visible')refresh();};
    refresh();
    document.addEventListener('visibilitychange',onVisible);
    return () => {controller?.abort();document.removeEventListener('visibilitychange',onVisible);};
  }, [onQuota]);
  return (
    <article className="galaxyAccountRow" aria-label="Almacenamiento Drime">
          <div className="galaxyAccountAvatar">D</div>
          <div className="galaxyAccountBody" role="status">
            <div className="galaxyAccountTitle">
              <div><b>Drime Cloud</b><small>{quota === null ? 'Comprobando conexión…' : quota.connected ? quota.writeReady ? 'Cuenta conectada · almacenamiento activo' : 'Cuenta conectada · solo consulta' : 'Conexión pendiente'}</small></div>
            {quota?.connected && <span>{formatStorage(quota.availableBytes)} disponibles</span>}
            </div>
            {quota?.connected && (
              <>
                <div className="galaxyAccountTrack"><span style={{ width: `${quota.totalBytes > 0 ? Math.min(100, quota.usedBytes / quota.totalBytes * 100) : 0}%` }} /></div>
                <small>{formatStorage(quota.usedBytes)} de {formatStorage(quota.totalBytes)} usados</small>
                <DrimePendingDiagnostics />
                <DrimeBackfillControl />
                <button type="button" className="galaxyAccountRenewAccess" disabled={casResult!==null} onClick={()=>void runCatalogQa()}>
                  {casResult==='running'?'COMPROBANDO R2…':casResult==='success'?'R2 · PRUEBA CORRECTA':casResult==='disabled'?'R2 · PRUEBA NO HABILITADA':casResult==='failure'?'R2 · REVISIÓN PENDIENTE':'PROBAR CATÁLOGO R2'}
                </button>
                <button type="button" className="galaxyAccountRenewAccess" disabled={testResult !== null} onClick={() => void runTest()}>
                  {testResult === 'running' ? 'PROBANDO…' : testResult === 'success' ? 'PRUEBA CORRECTA' : testResult === 'cleanup' ? 'PRUEBA CORRECTA · LIMPIEZA PENDIENTE' : testResult === 'failure' ? 'PRUEBA PENDIENTE DE REVISIÓN' : 'PROBAR ALMACENAMIENTO'}
                </button>
              </>
            )}
          </div>
    </article>
  );
}
