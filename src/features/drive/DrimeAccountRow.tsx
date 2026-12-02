import { useEffect, useState } from 'react';
import { formatStorage } from '../../services/media-utilities';

type Quota = { connected: true; usedBytes: number; availableBytes: number } | { connected: false };

/** Independent account status, loaded only when opening Profile; no polling. */
export default function DrimeAccountRow() {
  const [quota, setQuota] = useState<Quota | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/storage/drime', {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        const result = response.ok ? await response.json() as Quota : { connected: false } as const;
        if (!controller.signal.aborted) setQuota(result);
      } catch {
        if (!controller.signal.aborted) setQuota({ connected: false });
      }
    })();
    return () => controller.abort();
  }, []);
  return (
    <section className="galaxyProfileSection" aria-label="Almacenamiento Drime">
      <h2>Drime Cloud</h2>
      <div className="galaxyAccountsCard">
        <article className="galaxyAccountRow">
          <div className="galaxyAccountAvatar">D</div>
          <div className="galaxyAccountBody" role="status">
            <div className="galaxyAccountTitle">
              <div><b>Drime</b><small>{quota === null ? 'Comprobando conexión…' : quota.connected ? 'Cuenta conectada · solo consulta' : 'Conexión pendiente'}</small></div>
            {quota?.connected && <span>{formatStorage(quota.availableBytes)} disponibles</span>}
            </div>
            {quota?.connected && <small>{formatStorage(quota.usedBytes)} usados según Drime</small>}
          </div>
        </article>
      </div>
    </section>
  );
}
