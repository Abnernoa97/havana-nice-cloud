import { formatStorage } from '../../services/media-utilities';

/** Existing three-number Drive quota summary, no independent counters/requests. */
export function ProfileStorageCard({
  usedBytes, connectedBytes, availableBytes, providerSummary, partial=false,
}: {
  usedBytes: number;
  connectedBytes: number;
  availableBytes: number;
  providerSummary?: string;
  partial?: boolean;
}) {
  return (
    <section className="galaxyStorageCard">
      <div className="galaxyStorageTop">
        <div>
          <span>{partial?'HAVANA NICE CLOUD · TOTAL PARCIAL':'HAVANA NICE CLOUD'}</span>
          <strong>{formatStorage(usedBytes)}</strong>
          <small>de {formatStorage(connectedBytes)} usados</small>
        </div>
        <div className="galaxyStoragePercent">{connectedBytes > 0 ? Math.round((usedBytes / connectedBytes) * 100) : 0}%</div>
      </div>
      <div className="galaxyStorageTrack"><span style={{ width: `${connectedBytes > 0 ? Math.min(100, (usedBytes / connectedBytes) * 100) : 0}%` }} /></div>
      <div className="galaxyStorageSummary">
        <span><b>{formatStorage(connectedBytes)}</b><small>{partial?'Total confirmado':'Total'}</small></span>
        <span><b>{formatStorage(usedBytes)}</b><small>Usado</small></span>
        <span><b>{formatStorage(availableBytes)}</b><small>{partial?'Disponible confirmado':'Disponible'}</small></span>
      </div>
      {providerSummary && <small style={{display:'block',marginTop:12,color:'#667681'}}>{providerSummary}</small>}
    </section>
  );
}
