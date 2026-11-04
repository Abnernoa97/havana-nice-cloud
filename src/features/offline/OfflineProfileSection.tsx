import type { MediaRecord } from '../../services/media-types';
import type { OfflineProgress, OfflineSettings, OfflineSyncProgress } from './engine';
import { formatFileSize } from '../../services/media-utilities';

/** Visual Smart Offline Sync settings only. The existing IndexedDB engine,
 * synchronization, abort, persistence and cleanup remain owned by App.
 */
export default function OfflineProfileSection({
  offlinePrefs, offlineStats, offlineSyncDetail, mediaItems, offlineNote,
  onChangeMaxBytes, onChangeAutoWifi, onSync, onPause, onClearCopies, onToggleEnabled,
}: {
  offlinePrefs: (OfflineSettings & { lastSyncedAt: string | null }) | null;
  offlineStats: OfflineProgress | null;
  offlineSyncDetail: OfflineSyncProgress | null;
  mediaItems: MediaRecord[];
  offlineNote: string;
  onChangeMaxBytes: (bytes: number) => void;
  onChangeAutoWifi: (enabled: boolean) => void;
  onSync: () => void;
  onPause: () => void;
  onClearCopies: () => void;
  onToggleEnabled: (enabled: boolean) => void;
}) {
  return (
                <section className="galaxyProfileSection hnOfflineSection" aria-label="Biblioteca sin conexión">
                  <h2>Biblioteca sin conexión</h2>
                  <div className="hnOfflineCard">
                    <div className="hnOfflineHeading">
                      <div>
                        <strong>Smart Offline Sync</strong>
                        <small>Prepara miniaturas y fotos optimizadas para verlas sin internet.</small>
                      </div>
                      <span className="hnOfflinePill">{offlinePrefs?.enabled ? 'ACTIVO' : 'DESACTIVADO'}</span>
                    </div>
                    {offlinePrefs?.enabled ? (
                      <>
                        <div className="hnOfflineNumbers">
                          <div><b>{offlineSyncDetail?.thumbnailsReady ?? offlineStats?.thumbnailsReady ?? 0}<span> / {offlineStats?.photoCount ?? mediaItems.filter(item => item.mimeType.startsWith('image/')).length}</span></b><small>Miniaturas listas</small></div>
                          <div><b>{offlineSyncDetail?.previewsReady ?? offlineStats?.previewsReady ?? 0}<span> / {offlineStats?.photoCount ?? mediaItems.filter(item => item.mimeType.startsWith('image/')).length}</span></b><small>Fotografías para ver offline</small></div>
                        </div>
                        <div
                          className="hnOfflineTrack"
                          role="progressbar"
                          aria-label="Fotografías preparadas para uso sin conexión"
                          aria-valuenow={offlineSyncDetail?.previewsReady ?? offlineStats?.previewsReady ?? 0}
                          aria-valuemin={0}
                          aria-valuemax={Math.max(1, offlineSyncDetail?.photoCount ?? offlineStats?.photoCount ?? 1)}
                        >
                          <span style={{width: `${(offlineSyncDetail?.photoCount ?? offlineStats?.photoCount) ? Math.min(100, (offlineSyncDetail?.previewsReady ?? offlineStats?.previewsReady ?? 0) / (offlineSyncDetail?.photoCount ?? offlineStats?.photoCount ?? 1) * 100) : 0}%`}}/>
                        </div>
                        <div className="hnOfflineMeta">
                          <span>{formatFileSize(offlineSyncDetail?.storedBytes ?? offlineStats?.storedBytes ?? 0)} usados en este teléfono</span>
                          <span>{offlinePrefs.lastSyncedAt ? `Última: ${new Date(offlinePrefs.lastSyncedAt).toLocaleDateString('es-MX')}` : 'Primera sincronización pendiente'}</span>
                        </div>
                        <label className="hnOfflineField">
                          <span>Espacio máximo de copias offline</span>
                          <select
                            value={offlinePrefs.maxBytes}
                            disabled={Boolean(offlineSyncDetail)}
                            onChange={event => onChangeMaxBytes(Number(event.currentTarget.value))}
                          >
                            <option value={512 * 1024 ** 2}>512 MB</option>
                            <option value={2 * 1024 ** 3}>2 GB</option>
                            <option value={5 * 1024 ** 3}>5 GB</option>
                            <option value={10 * 1024 ** 3}>10 GB</option>
                          </select>
                        </label>
                        <label className="hnOfflineToggle">
                          <input
                            type="checkbox"
                            checked={offlinePrefs.autoWifi}
                            onChange={event => onChangeAutoWifi(event.currentTarget.checked)}
                          />
                          <span>Sincronizar automáticamente cuando se detecte Wi-Fi y la aplicación esté abierta</span>
                        </label>
                        {offlineSyncDetail && (
                          <div className="hnOfflineRunning" role="status">
                            {offlineSyncDetail.kind} · {offlineSyncDetail.done} / {offlineSyncDetail.total}
                            {offlineSyncDetail.errorCount > 0 ? ` · ${offlineSyncDetail.errorCount} fallos` : ''}
                          </div>
                        )}
                        <div className="hnOfflineActions">
                          <button
                            type="button"
                            disabled={Boolean(offlineSyncDetail)}
                            onClick={onSync}
                          >
                            {offlineSyncDetail ? 'SINCRONIZANDO…' : 'SINCRONIZAR AHORA'}
                          </button>
                          {offlineSyncDetail && (
                            <button type="button" className="secondary" onClick={onPause}>PAUSAR</button>
                          )}
                          <button type="button" className="secondary" disabled={Boolean(offlineSyncDetail)} onClick={onClearCopies}>LIBERAR COPIAS</button>
                        </div>
                      </>
                    ) : (
                      <p className="hnOfflineIntro">Sincroniza una vez con buena conexión. Nube guardará copias ligeras en el almacenamiento privado del teléfono para verlas cuando pierdas señal.</p>
                    )}
                    <div className="hnOfflineActions">
                      <button type="button" className="secondary" disabled={Boolean(offlineSyncDetail) || !offlinePrefs} onClick={() => onToggleEnabled(!offlinePrefs?.enabled)}>
                        {offlinePrefs?.enabled ? 'DESACTIVAR Y BORRAR COPIAS' : 'ACTIVAR BIBLIOTECA OFFLINE'}
                      </button>
                    </div>
                    {offlineNote && <p className="hnOfflineNote" role="status">{offlineNote}</p>}
                    <small className="hnOfflineDisclaimer">Solo se guardan copias optimizadas. Los originales y videos completos siguen en Google Drive. Si falta espacio o Android borra datos de la app, los archivos no preparados requerirán internet. El acceso offline en este dispositivo debe protegerse con bloqueo de pantalla.</small>
                  </div>
                </section>
  );
}
