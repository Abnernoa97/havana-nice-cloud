import type { MediaRecord } from '../../services/media-types';

/** Independent secondary-storage setup. No uploads or credentials until authorized. */
export default function OfflineVideoProfilePilot({ mediaItems }: { mediaItems: MediaRecord[] }) {
  const videos = mediaItems.filter(item => item.mimeType.startsWith('video/'));
  return <section className="hnOfflineVideoPilot" aria-label="Videos offline OPFS">
    <strong>Videos offline · OPFS</strong>
    <small>{videos.length.toLocaleString('es-MX')} videos detectados en HAVANA CLOUD.</small>
    <div className="hnOfflineVideoAccount">
      <strong>Almacenamiento de videos comprimidos</strong>
      <small>Google Drive secundario · cuenta independiente</small>
      <small>Cuenta pendiente de vincular.</small>
    </div>
    <div className="hnOfflineActions">
      <button type="button" disabled title="Requiere motor de compresión y Drive secundario">COMPRIMIR VIDEOS</button>
      <button type="button" disabled title="Requiere copias comprimidas y conexión OPFS">SINCRONIZAR VIDEOS</button>
    </div>
    <small>Configuración pendiente. No se modifica Google Drive ni Smart Offline Sync.</small>
  </section>;
}
