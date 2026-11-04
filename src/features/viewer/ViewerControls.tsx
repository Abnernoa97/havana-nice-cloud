import { formatDuration } from '../../services/media-utilities';

export function ViewerTopBar({
  visible, name, position, total, onBack,
}: { visible: boolean; name: string; position: number; total: number; onBack: () => void }) {
  return (
    <div className={`viewerTopBar viewerChrome ${visible ? 'is-visible' : 'is-hidden'}`}>
      <button className="viewerClose" aria-label="Volver" onClick={onBack}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 7.5 12 15 19.5" /></svg>
      </button>
      <div className="viewerTopMeta"><strong>{name}</strong><small>{position} / {total}</small></div>
    </div>
  );
}

export function ViewerTimeline({
  visible, currentTime, duration, onSeek,
}: { visible: boolean; currentTime: number; duration: number; onSeek: (value: number) => void }) {
  return (
    <div className={`viewerTimeline viewerChrome ${visible ? 'is-visible' : 'is-hidden'}`} onClick={(event) => event.stopPropagation()}>
      <span>{formatDuration(currentTime) || '0:00'}</span>
      <input type="range" min="0" max={duration || 0} step="0.1"
        value={Math.min(currentTime, duration || 0)}
        aria-label="Posición del video"
        onChange={(event) => onSeek(Number(event.target.value))} />
      <span>{formatDuration(duration) || '0:00'}</span>
    </div>
  );
}

export function ViewerBottomActions({
  visible, onDetails, onDownload, onDelete,
}: {visible: boolean; onDetails: () => void; onDownload: () => void; onDelete: () => void}) {
  return (
    <div className={`viewerBottomBar viewerChrome ${visible ? 'is-visible' : 'is-hidden'}`}>
      <button onClick={onDetails} aria-label="Ver detalles">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.25" /><path d="M12 10.7v5.1M12 7.8h.01" /></svg>
        <span>Detalles</span>
      </button>
      <button onClick={onDownload} aria-label="Descargar">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v10" /><path d="m8.2 10.4 3.8 3.8 3.8-3.8" /><path d="M5 18.5h14" /></svg>
        <span>Descargar</span>
      </button>
      <button className="danger" onClick={onDelete} aria-label="Borrar">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 8.5v9.2c0 .8.6 1.3 1.4 1.3h6.2c.8 0 1.4-.5 1.4-1.3V8.5" /><path d="M6 6.5h12M9.5 6.5V4.8h5v1.7" /></svg>
        <span>Borrar</span>
      </button>
    </div>
  );
}
