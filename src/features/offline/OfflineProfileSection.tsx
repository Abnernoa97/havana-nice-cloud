import { summarizeNativePhotoCauses } from './native-photo-causes';
import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from 'react';
// OPFS video compression and transfer code loads only when Profile is opened.
// Keep the main gallery and photo-first offline engine lightweight.
const OfflineVideoProfilePilot = lazy(() => import('./OfflineVideoProfilePilot'));
const OfflineRetentionAuditPanel = lazy(() => import('./OfflineRetentionAuditPanel'));
const NativeOriginalPanel = lazy(() => import('./NativeOriginalPanel'));
import { hasConfirmedPhotoWriter } from '../../services/offline-origin-capacity';
const NativeRetentionAuditPanel = lazy(() => import('./NativeRetentionAuditPanel'));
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
  const [nativeUsageCurrent, setNativeUsageCurrent] = useState(false);
  const [quotaBusy, setQuotaBusy] = useState(false);
  const [quotaNote, setQuotaNote] = useState('');
  const enabled = offlinePrefs?.enabled === true;
  const nativeWriter = hasConfirmedPhotoWriter();
  const syncing = Boolean(offlineSyncDetail);
  const nativeQueue = typeof window!=='undefined'&&window.HavanaNativeUploads?.supportsNativePhotoQueue?.()===true;
  const nativeStreaming = (() => { try { return (window as Window & {HavanaNativeUploads?:{
    supportsNativePhotoStreaming?:()=>boolean}}).HavanaNativeUploads?.supportsNativePhotoStreaming?.()===true;
  } catch { return false; } })();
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
  const usageEpoch = useRef(0);
  const confirmDiagnosticUsage = useCallback((usage: NativePhotoUsage | null) => {
    // A completed diagnostic supersedes an earlier in-flight automatic read.
    usageEpoch.current++;
    setNativeUsage(usage);
    setNativeUsageCurrent(usage!==null);
  }, []);
  useLayoutEffect(() => {
    const id = ++usageEpoch.current;
    let current = true;
    // Do not erase the last confirmed physical read on sync start. It is
    // expressly labelled as the previous reading while a writer is active.
    if (!enabled || !nativeQueue || !offlineStats&&!syncing) setNativeUsage(null);
    setNativeUsageCurrent(false);
    setQuotaNote('');
    if (enabled && (!nativeWriter || !syncing) && typeof window !== 'undefined' && 'HavanaNativePhotos' in window) {
      void import('./native-photo-port').then(port => port.readNativePhotoQuota())
        .then(usage => { if (current && id === usageEpoch.current) {
          if (usage || !nativeQueue) setNativeUsage(usage);
          setNativeUsageCurrent(usage!==null);
        } }).catch(() => {});
    }
    return () => { current = false; };
  }, [enabled, nativeWriter, nativeQueue, syncing, offlineStats, offlinePrefs?.maxBytes, mediaItems]);
  async function changeNativeQuota(bytes: number) {
    if (quotaBusy) return;
    setQuotaBusy(true);
    setQuotaNote('');
    try {
      const port = await import('./native-photo-port');
      const usage=await port.setNativePhotoQuota(bytes);
      setNativeUsage(usage);
      setNativeUsageCurrent(usage!==null);
    } catch {
      setQuotaNote('No se confirmó el límite. Vuelve a abrir Perfil para verificarlo.');
    } finally {
      setQuotaBusy(false);
    }
  }
  const photoCount = mediaItems.filter(item => item.mimeType.startsWith('image/')&&(!nativeQueue||(!item.trashedAt&&!item.driveTrashed))).length;
  // These are two distinct measurements:
  // - last physically verified copies (persisted checkpoint or fresh scan)
  // - tasks processed during THIS download (done / total, up to 2 per photo).
  // The 0/0 preflight is NOT an inventory and may never erase genuine counts.
  const verifiedOverview = offlineStats?.photoCount === photoCount ? offlineStats : null;
  const liveCopies = offlineSyncDetail && (offlineSyncDetail.total > 0 || offlineSyncDetail.nativeOverviewConfirmed) &&
    offlineSyncDetail.photoCount === photoCount && (!nativeQueue || offlineSyncDetail.nativeOverviewConfirmed===true) ? offlineSyncDetail : null;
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
                        {unifiedVideo && <Suspense fallback={null}>
                          <NativeOriginalPanel mediaItems={mediaItems} unifiedVideo syncBusy={Boolean(offlineSyncDetail)} />
                        </Suspense>}
                        {offlineSyncDetail && (
                          <div className="hnOfflineRunning" role="status">
                            <span>{offlineSyncDetail.kind}</span>
                            {offlineSyncDetail.total > 0 && (
                              <small>{offlineSyncDetail.done.toLocaleString('es-MX')} de {offlineSyncDetail.total.toLocaleString('es-MX')} tareas revisadas (miniaturas + fotos)</small>
                            )}
                            {offlineSyncDetail.nativePhotoCauses ? <>
                              {offlineSyncDetail.errorCount>0&&<small>{offlineSyncDetail.errorCount} respuestas no válidas o ausentes</small>}
                              {summarizeNativePhotoCauses(offlineSyncDetail.nativePhotoCauses).map(row=>
                                <small key={row.provider+'.'+row.kind}>{row.provider==='drime'?'Drime':row.provider==='google'?'Google Drive':'Otro'} · {row.kind==='thumbnail'?'miniaturas':'fotos'}: {[
                                  row.missing&&`${row.missing} no disponibles`,
                                  row.rejected&&`${row.rejected} rechazadas por verificación`,
                                  row.noProof&&`${row.noProof} sin fuente verificable`,
                                  row.held&&`${row.held} aplazadas por protección`,
                                  row.cooldown&&`${row.cooldown} pendientes de reintento`,
                                  row.grid&&`${row.grid} recuperadas para cuadrícula`,
                                  row.failed&&`${row.failed} fallos de transferencia`
                                ].filter(Boolean).join(' · ')}</small>)}
                            </> : offlineSyncDetail.errorCount > 0 && <small>{offlineSyncDetail.errorCount} pendientes o fallos sin clasificar</small>}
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
                        </div>
                      </>
                    ) : (
                      <div className="hnOfflineActions"><button type="button" disabled={!offlinePrefs} onClick={() => onToggleEnabled(true)}>ACTIVAR BIBLIOTECA OFFLINE</button></div>
                    )}
                    {enabled && <details className="hnOfflineTools">
                      <summary>Más opciones</summary>
                      <div className="hnOfflineToolBody">
                        {(nativeQuota !== null || nativeWriter) && (
                          <>
                            {nativeStreaming || nativeWriter ? <p className="hnOfflineNote">Android usa el límite de copias offline seleccionado arriba.</p> :
                            <label className="hnOfflineField">
                              <span>Límite adicional de fotos nativas (Android)</span>
                              <select value={nativeQuota ?? undefined} disabled={quotaBusy || Boolean(offlineSyncDetail)}
                                onChange={event => void changeNativeQuota(Number(event.currentTarget.value))}>
                                {[32, 64, 128].map(mib => <option key={mib} value={mib * 1024 ** 2}>{mib} MiB</option>)}
                              </select>
                            </label>}
                            {nativeUsage?.used != null && nativeUsage.reserved != null ? (
                              <div className="hnOfflineMeta">
                                <span>{formatFileSize(nativeUsage.used)} ocupados · {formatFileSize(nativeUsage.reserved)} reservados{nativeQueue && !nativeUsageCurrent ? ' · última lectura' : ''}</span>
                                {nativeUsage.used > nativeUsage.quota && <span>Límite alcanzado · se conservan las copias existentes</span>}
                              </div>
                            ) : nativeWriter && <p className="hnOfflineNote">{syncing ? 'Ocupación física pendiente de confirmación al terminar o pausar.' : 'Ocupación física Android no confirmada.'}</p>}
                            {quotaNote && <p className="hnOfflineNote" role="status">{quotaNote}</p>}
                          </>
                        )}
                        <div className="hnOfflineActions">
                          <button type="button" className="secondary" disabled={Boolean(offlineSyncDetail)} onClick={onClearCopies}>LIBERAR COPIAS</button>
                          <button type="button" className="secondary" disabled={Boolean(offlineSyncDetail)} onClick={() => onToggleEnabled(false)}>DESACTIVAR Y BORRAR COPIAS</button>
                        </div>
                        <Suspense fallback={null}>
                          {nativeWriter ? <NativeRetentionAuditPanel mediaItems={mediaItems} overview={offlineStats} busy={syncing} quotaScope={offlinePrefs?.maxBytes} onUsageConfirmed={confirmDiagnosticUsage} /> :
                            <OfflineRetentionAuditPanel mediaItems={mediaItems} />}
                        </Suspense>
                      </div>
                    </details>}
                    {offlinePrefs?.enabled && nativeQuota !== null && !unifiedVideo && <Suspense fallback={null}>
                      <NativeOriginalPanel mediaItems={mediaItems} />
                    </Suspense>}
                    <Suspense fallback={<div className="hnOfflineVideoPilot" role="status">Cargando herramientas de video offline…</div>}>
                      <OfflineVideoProfilePilot mediaItems={mediaItems} unifiedVideo={unifiedVideo} syncBusy={Boolean(offlineSyncDetail)} />
                    </Suspense>
                    {offlineNote && <p className="hnOfflineNote" role="status">{offlineNote}</p>}
                  </div>
                </section>
  );
}
