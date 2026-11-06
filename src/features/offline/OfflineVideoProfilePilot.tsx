import { useEffect, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';

/** Independent secondary-storage setup. No uploads or credentials until authorized. */
export default function OfflineVideoProfilePilot({ mediaItems }: { mediaItems: MediaRecord[] }) {
  const [linked, setLinked] = useState(false);
  const [account, setAccount] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    fetch('/api/opfs/google/status', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => { if (!response.ok) throw Error('No disponible'); return response.json(); })
      .then((data: { linked?: boolean; email?: string }) => { if (active) { setLinked(Boolean(data.linked)); setAccount(data.email || ''); } })
      .catch(() => { if (active) setError('La conexión independiente todavía no está disponible.'); });
    return () => { active = false; };
  }, []);
  const videos = mediaItems.filter(item => item.mimeType.startsWith('video/'));
  return <section className="hnOfflineVideoPilot" aria-label="Videos offline OPFS">
    <strong>Videos offline · OPFS</strong>
    <small>{videos.length.toLocaleString('es-MX')} videos detectados en HAVANA CLOUD.</small>
    <div className="hnOfflineVideoAccount">
      <strong>Almacenamiento de videos comprimidos</strong>
      <div><small>Google Drive secundario · cuenta independiente</small></div>
      <div><small>{linked ? `Cuenta OPFS vinculada: ${account}` : 'Cuenta OPFS pendiente de vincular.'}</small></div>
      {!linked && <button type="button" className="secondary" onClick={() => { window.location.assign('/api/opfs/google/start'); }}>VINCULAR GOOGLE DRIVE PARA OPFS</button>}
      {error && <small role="status">{error}</small>}
    </div>
    <div className="hnOfflineActions">
      <button type="button" disabled title="Requiere motor de compresión y Drive secundario">COMPRIMIR VIDEOS</button>
      <button type="button" disabled title="Requiere copias comprimidas y conexión OPFS">SINCRONIZAR VIDEOS</button>
    </div>
    <small>Compresión y sincronización de videos aún no disponibles. La conexión secundaria está aislada de Google Drive principal y Smart Offline Sync.</small>
  </section>;
}
