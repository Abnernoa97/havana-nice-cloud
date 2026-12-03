import type { SecondaryQuota } from './useSecondaryDriveQuota';

const formatDriveSize = (bytes: number) => bytes >= 1_000_000_000
  ? `${(bytes / 1_000_000_000).toLocaleString('es-MX', {maximumFractionDigits: 2})} GB`
  : `${(bytes / 1_000_000).toLocaleString('es-MX', {maximumFractionDigits: 1})} MB`;

export interface SecondaryDriveQuotaPanelProps {
  linked: boolean;
  secondaryQuota: SecondaryQuota | null;
  quotaLoading: boolean;
  quotaError: boolean;
  onRefresh: () => void;
  videoCounts?: {total:number;compressed:number|null;pending:number|null;queued:number|null};
}

/** Pure presentation; it never mutates Drive, Cache Storage or OPFS. */
export default function SecondaryDriveQuotaPanel({
  linked, secondaryQuota, quotaLoading, quotaError, onRefresh, videoCounts,
}: SecondaryDriveQuotaPanelProps) {
  if (!linked) return null;
  return <div className="hnOpfsStorage" aria-label="Espacio de Google Drive secundario">
    <div className="hnOpfsStorageHead">
      <strong>Espacio en Drive secundario</strong>
      <button type="button" className="hnOpfsQuotaRefresh" disabled={quotaLoading}
        onClick={onRefresh} aria-label="Actualizar almacenamiento de Google Drive secundario">
        {quotaLoading ? 'Consultando…' : 'Actualizar'}
      </button>
    </div>
    {videoCounts && <div className="hnOpfsVideoCounts">
      <div><b>{videoCounts.total.toLocaleString('es-MX')}</b><small>Total videos</small></div>
      <div><b>{videoCounts.compressed?.toLocaleString('es-MX') ?? '—'}</b><small>Comprimidos</small></div>
      <div><b>{videoCounts.pending?.toLocaleString('es-MX') ?? '—'}</b><small>Pendientes</small></div>
    </div>}
    {secondaryQuota ? <>
      <div className="hnOpfsStorageNumbers">
        <strong>{formatDriveSize(secondaryQuota.usedBytes)} usados</strong>
        <span>{formatDriveSize(secondaryQuota.totalBytes)} total</span>
      </div>
      <div className="hnOpfsStorageTrack" role="progressbar"
        aria-label="Espacio utilizado en Google Drive secundario"
        aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.min(100, Math.round(secondaryQuota.usedBytes / secondaryQuota.totalBytes * 100))}>
        <span style={{ width: `${Math.min(100, secondaryQuota.usedBytes / secondaryQuota.totalBytes * 100)}%` }} />
      </div>
      <small>{formatDriveSize(secondaryQuota.freeBytes)} disponibles</small>
    </> : <small role="status">{quotaLoading ? 'Consultando almacenamiento…' : quotaError
      ? 'No se pudo consultar el espacio. Toca Actualizar.' : 'Esperando información de almacenamiento…'}</small>}
  </div>;
}
