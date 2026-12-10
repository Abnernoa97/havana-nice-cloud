import { useEffect, useRef, useState } from 'react';
import DrimePendingDiagnostics from './DrimePendingDiagnostics';
import { formatStorage } from '../../services/media-utilities';

import type { DrimeQuota } from '../../services/drime-types';

/** Independent account status, refreshed on Profile mount and foreground; no polling. */
export default function DrimeAccountRow({quota,onQuota}:{quota:DrimeQuota|null;onQuota:(quota:DrimeQuota|null)=>void}) {
  const testBusy = useRef(false);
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
    window.addEventListener('hn-drime-quota-refresh',refresh);
    return () => {controller?.abort();document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('hn-drime-quota-refresh',refresh);};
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
                <button type="button" className="galaxyAccountRenewAccess" disabled={testResult !== null} onClick={() => void runTest()}>
                  {testResult === 'running' ? 'PROBANDO…' : testResult === 'success' ? 'PRUEBA CORRECTA' : testResult === 'cleanup' ? 'PRUEBA CORRECTA · LIMPIEZA PENDIENTE' : testResult === 'failure' ? 'PRUEBA PENDIENTE DE REVISIÓN' : 'PROBAR ALMACENAMIENTO'}
                </button>
              </>
            )}
          </div>
    </article>
  );
}
