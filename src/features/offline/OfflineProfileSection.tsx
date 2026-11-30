import { lazy, Suspense, useEffect, useState } from 'react';
// OPFS video compression and transfer code loads only when Profile is opened.
// Keep the main gallery and photo-first offline engine lightweight.
const OfflineVideoProfilePilot = lazy(() => import('./OfflineVideoProfilePilot'));
const OfflineRetentionAuditPanel = lazy(() => import('./OfflineRetentionAuditPanel'));
const NativeOriginalPanel = lazy(() => import('./NativeOriginalPanel'));
import type { NativePhotoUsage } from './native-photo-port';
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
  const [nativeUsage, setNativeUsage] = useState<NativePhotoUsage | null>(null);
  const nativeQuota = nativeUsage?.quota ?? null;
  const [quotaBusy, setQuotaBusy] = useState(false);
  const [quotaNote, setQuotaNote] = useState('');
  const enabled = offlinePrefs?.enabled === true;
  // Match the native motor's own feature gate. Older APKs and PWA keep
  // their previous controls, without silently losing a working download path.
  const unifiedVideo = (() => {
    try {
      const bridge=(window as Window & {HavanaNativeUploads?: {
        supportsNativeCompressedOffline?:()=>boolean;
      }}).HavanaNativeUploads;
      return bridge?.supportsNativeCompressedOffline?.()===true;
    } catch { return false; }
  })();
  useEffect(() => {
    let current = true;
    setNativeUsage(null);
    setQuotaNote('');
    if (enabled && typeof window !== 'undefined' && 'HavanaNativePhotos' in window) {
      void import('./native-photo-port').then(port => port.readNativePhotoQuota())
        .then(usage => { if (current) setNativeUsage(usage); }).catch(() => {});
    }
    return () => { current = false; };
  }, [enabled]);
  async function changeNativeQuota(bytes: number) {
    if (quotaBusy) return;
    setQuotaBusy(true);
    setQuotaNote('');
    try {
      const port = await import('./native-photo-port');
      setNativeUsage(await port.setNativePhotoQuota(bytes));
    } catch {
      setQuotaNote('No se confirmó el límite. Vuelve a abrir Perfil para verificarlo.');
    } finally {
      setQuotaBusy(false);
    }
  }
  const photoCount = mediaItems.filter(item => item.mimeType.startsWith('image/')).length;
  // These are two distinct measurements:
  // - last physically verified copies (persisted checkpoint or fresh scan)
  // - tasks processed during THIS download (done / total, up to 2 per photo).
  // The 0/0 preflight is NOT an inventory and may never erase genuine counts.
  const verifiedOverview = offlineStats?.photoCount === photoCount ? offlineStats : null;
  const liveCopies = offlineSyncDetail && offlineSyncDetail.total > 0 &&
    offlineSyncDetail.photoCount === photoCount ? offlineSyncDetail : null;
  const counts = liveCopies ?? verifiedOverview;
  const thumbnailCount = counts?.thumbnailsReady;
  const previewCount = counts?.previewsReady;
  const actualStoredBytes = counts?.storedBytes;
  const totalPhotos = photoCount;
  const checkingCopies = offlinePrefs?.enabled && !counts;
  return (
                <section className="galaxyProfileSection hnOfflineSection" aria-label="Biblioteca sin conexión">
                  <h2>Biblioteca sin conexión</h2>
                  <div className="hnOfflineCard">
                    <div className="hnOfflineHeading">
                      <div>
                        <strong>Smart Offline Sync</strong>
                        <small>{unifiedVideo?'Prepara miniaturas, fotos y videos comprimidos para verlos sin internet.':'Prepara miniaturas y fotos optimizadas para verlas sin internet.'}</small>
                      </div>
                      <span className="hnOfflinePill">{offlinePrefs?.enabled ? 'ACTIVO' : 'DESACTIVADO'}</span>
                    </div>
                    {offlinePrefs?.enabled ? (
                      <>
                        <div className="hnOfflineNumbers">
                          <div><b>{thumbnailCount ?? '—'}<span> / {totalPhotos}</span></b><small>Miniaturas listas</small></div>
                          <div><b>{previewCount ?? '—'}<span> / {totalPhotos}</span></b><small>Fotografías para ver offline</small></div>
                        </div>
                        <div
                          className="hnOfflineTrack"
                          role="progressbar"
                          aria-label="Fotografías preparadas para uso sin conexión"
                          aria-valuenow={previewCount}
                          aria-valuemin={0}
                          aria-valuemax={Math.max(1, totalPhotos)}
                          aria-busy={Boolean(checkingCopies)}
                        >
                          {previewCount !== undefined && <span style={{width: `${totalPhotos ? Math.min(100, previewCount / totalPhotos * 100) : 0}%`}}/>}
                        </div>
                        <div className="hnOfflineMeta">
                          <span>{actualStoredBytes === undefined ? 'Verificando espacio local…' : `${formatFileSize(actualStoredBytes)} guardados en este teléfono`}</span>
                          <span>{offlinePrefs.lastSyncedAt
                            ? `Última preparación completa: ${new Date(offlinePrefs.lastSyncedAt).toLocaleDateString('es-MX')}`
                            : (previewCount || thumbnailCount)
                              ? 'Copias disponibles · preparación completa pendiente'
                              : 'Biblioteca pendiente de preparar'}</span>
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
                        {nativeQuota !== null && (
                          <>
                            <label className="hnOfflineField">
                              <span>Límite adicional de fotos nativas (Android)</span>
                              <select value={nativeQuota} disabled={quotaBusy || Boolean(offlineSyncDetail)}
                                onChange={event => void changeNativeQuota(Number(event.currentTarget.value))}>
                                {[32, 64, 128].map(mib => <option key={mib} value={mib * 1024 ** 2}>{mib} MiB</option>)}
                              </select>
                            </label>
                            {nativeUsage?.used != null && nativeUsage.reserved != null && (
                              <div className="hnOfflineMeta">
                                <span>{formatFileSize(nativeUsage.used)} ocupados · {formatFileSize(nativeUsage.reserved)} reservados</span>
                                {nativeUsage.used > nativeUsage.quota && <span>Límite alcanzado · se conservan las copias existentes</span>}
                              </div>
                            )}
                            {quotaNote && <p className="hnOfflineNote" role="status">{quotaNote}</p>}
                          </>
                        )}
                        <label className="hnOfflineToggle">
                          <input
                            type="checkbox"
                            checked={offlinePrefs.autoWifi}
                            onChange={event => onChangeAutoWifi(event.currentTarget.checked)}
                          />
                          <span>Sincronizar automáticamente cuando se detecte Wi-Fi y la aplicación esté abierta</span>
                        </label>
                        {unifiedVideo && <Suspense fallback={null}>
                          <NativeOriginalPanel mediaItems={mediaItems} unifiedVideo syncBusy={Boolean(offlineSyncDetail)} />
                        </Suspense>}
                        {offlineSyncDetail && (
                          <div className="hnOfflineRunning" role="status">
                            <span>{offlineSyncDetail.kind}</span>
                            {offlineSyncDetail.total > 0 && (
                              <small>{offlineSyncDetail.done.toLocaleString('es-MX')} de {offlineSyncDetail.total.toLocaleString('es-MX')} tareas revisadas (miniaturas + fotos)</small>
                            )}
                            {offlineSyncDetail.errorCount > 0 && <small>{offlineSyncDetail.errorCount} fallos</small>}
                          </div>
                        )}
                        <div className="hnOfflineActions">
                          <button
                            type="button"
                            disabled={Boolean(offlineSyncDetail)}
                            onClick={onSync}
                          >
                            {offlineSyncDetail ? 'SINCRONIZANDO…' : unifiedVideo ? 'SINCRONIZAR FOTOS Y VIDEOS' : 'SINCRONIZAR AHORA'}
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
                    {offlinePrefs?.enabled && nativeQuota !== null && !unifiedVideo && <Suspense fallback={null}>
                      <NativeOriginalPanel mediaItems={mediaItems} />
                    </Suspense>}
                    {offlinePrefs?.enabled && <Suspense fallback={null}>
                      <OfflineRetentionAuditPanel mediaItems={mediaItems} />
                    </Suspense>}
                    <Suspense fallback={<div className="hnOfflineVideoPilot" role="status">Cargando herramientas de video offline…</div>}>
                      <OfflineVideoProfilePilot mediaItems={mediaItems} unifiedVideo={unifiedVideo} syncBusy={Boolean(offlineSyncDetail)} />
                    </Suspense>
                    {offlineNote && <p className="hnOfflineNote" role="status">{offlineNote}</p>}
                  </div>
                </section>
  );
}
