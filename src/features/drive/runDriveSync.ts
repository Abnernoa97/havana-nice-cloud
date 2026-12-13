import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { GoogleAccount } from '../../services/drive-types';
import { recordDiagnosticAction } from '../../services/cloud-diagnostics';
import { fetchDriveSyncPage } from './fetchSyncPage';

/** The ONE full Drive sync coordinator, moved intact from App.tsx.
 * It uses the existing page client, catalog loader and session refs:
 * no second engine, no new timer, no extra credentials or storage layer.
 */
export interface DriveSyncContext {
  offlineMode: boolean;
  semanticIndexingRef: RefObject<boolean>;
  aiPanelOpenRef: RefObject<boolean>;
  offlineSyncActiveRef: RefObject<boolean>;
  driveSyncInFlightRef: RefObject<boolean>;
  driveSyncAutomaticRef: RefObject<boolean>;
  foregroundSyncLastAttemptRef: RefObject<number>;
  privateDataReadVersionRef: RefObject<number>;
  driveSyncing: boolean;
  googleAccounts: GoogleAccount[];
  setDriveSyncText: Dispatch<SetStateAction<string>>;
  setDriveSyncing: Dispatch<SetStateAction<boolean>>;
  flashGalleryMessage: (message: string) => void;
  loadPrivateData: () => Promise<unknown>;
}

export async function runDriveSync(
  accountIds: string[] | undefined,
  automatic: boolean,
  context: DriveSyncContext,
): Promise<void> {
  const {
    offlineMode,
    semanticIndexingRef,
    aiPanelOpenRef,
    offlineSyncActiveRef,
    driveSyncInFlightRef,
    driveSyncing,
    googleAccounts,
    setDriveSyncText,
    flashGalleryMessage,
    privateDataReadVersionRef,
    driveSyncAutomaticRef,
    foregroundSyncLastAttemptRef,
    setDriveSyncing,
    loadPrivateData,
  } = context;
    if (offlineMode || (automatic && (semanticIndexingRef.current || aiPanelOpenRef.current || offlineSyncActiveRef.current))) return;
    if (driveSyncInFlightRef.current || driveSyncing) return;

    const requested = accountIds?.length
      ? googleAccounts.filter((account) => accountIds.includes(account.id))
      : googleAccounts;
    const eligible = requested.filter((account) =>
      account.fullDriveAccess && (!automatic || Boolean(account.lastSyncAt)),
    );
    const limited = requested.filter((account) => !account.fullDriveAccess);

    if (!eligible.length && automatic) return;
    if (!eligible.length) {
      setDriveSyncText('Autoriza acceso completo en al menos una cuenta.');
      flashGalleryMessage('Primero autoriza una cuenta de Google Drive.');
      return;
    }

    // Drive may change the catalog across pages. Discard older pending reads.
    privateDataReadVersionRef.current += 1;
    recordDiagnosticAction('driveSyncStart');
    driveSyncInFlightRef.current = true;
    driveSyncAutomaticRef.current = automatic;
    foregroundSyncLastAttemptRef.current = Date.now();
    setDriveSyncing(true);
    if (!automatic) setDriveSyncText('Preparando sincronización…');

    let newMedia = 0;
    let updatedMedia = 0;
    let foldersFound = 0;
    let removedMedia = 0;
    let finalCatalogConfirmed = false;

    try {
      for (let accountIndex = 0; accountIndex < eligible.length; accountIndex += 1) {
        if (automatic && (document.visibilityState !== 'visible' || aiPanelOpenRef.current || semanticIndexingRef.current)) {
          throw new Error('AUTO_PAUSED');
        }
        const account = eligible[accountIndex];
        const runId = crypto.randomUUID();
        let pageToken: string | null = null;
        let pageNumber = 0;

        do {
          if (automatic && (document.visibilityState !== 'visible' || aiPanelOpenRef.current || semanticIndexingRef.current)) {
            throw new Error('AUTO_PAUSED');
          }
          pageNumber += 1;
          if (!automatic) {
            setDriveSyncText(
              `Cuenta ${accountIndex + 1}/${eligible.length} · ${account.email} · bloque ${pageNumber}`,
            );
          }

          const response = await fetchDriveSyncPage({
            accountId: account.id,
            pageToken,
            runId,
            auto: automatic,
          });

          const data = await response.json().catch(() => ({})) as {
            error?: string;
            stage?: string;
            httpStatus?: number;
            detail?: string;
            done?: boolean;
            nextPageToken?: string | null;
            counts?: {
              folders?: number;
              media?: number;
              updated?: number;
            };
            cleanup?: {
              removedMedia?: number;
              removedFolders?: number;
            } | null;
          };

          if (!response.ok) {
            if (automatic && data.error === 'drive_auto_sync_paused') throw new Error('AUTO_PAUSED');
            if (data.error === 'drive_full_access_required') {
              throw new Error(`AUTH:${account.id}`);
            }

            const stage = data.stage || 'desconocido';
            const status = data.httpStatus ? ` · HTTP ${data.httpStatus}` : '';
            throw new Error(`SYNC:${stage}${status}`);
          }

          foldersFound += data.counts?.folders ?? 0;
          newMedia += data.counts?.media ?? 0;
          updatedMedia += data.counts?.updated ?? 0;
          removedMedia += data.cleanup?.removedMedia ?? 0;

          // Any successful page may mutate the remote catalog revision.
          privateDataReadVersionRef.current += 1;
          // Refresh after the first block so a newly authorized account and its
          // initial folders appear immediately instead of waiting for the full Drive scan.
          if ((!automatic && pageNumber === 1) || data.done) {
            const refreshed = await loadPrivateData();
            if (data.done && accountIndex === eligible.length - 1) {
              finalCatalogConfirmed = refreshed != null;
            }
          }

          pageToken = data.done ? null : (data.nextPageToken ?? null);
        } while (pageToken);
      }

      // The last completed account already refreshed the catalog. Only
      // repeat when that refresh could not confirm a current snapshot.
      if (!finalCatalogConfirmed) {
        const refreshed = await loadPrivateData();
        finalCatalogConfirmed = refreshed != null;
      }
      // A successful full scan is a reliable checkpoint across app restarts.
      // Manual sync also counts: no redundant automatic full scan immediately afterwards.
      try { window.localStorage.setItem('hn-cloud-drive-last-full-sync-v1', String(Date.now())); }
      catch { /* Optional device hint; never block synchronization. */ }

      const summary = newMedia > 0
        ? `Listo · ${newMedia} nuevos · ${updatedMedia} actualizados`
        : `Listo · ${updatedMedia} actualizados`;

      if (!automatic) {
        setDriveSyncText(
          limited.length
            ? `${summary} · ${limited.length} cuenta${limited.length === 1 ? '' : 's'} por autorizar`
            : summary,
        );
        flashGalleryMessage(
          newMedia > 0
            ? `${newMedia} archivos nuevos encontrados.`
            : 'Google Drive está sincronizado.',
        );
      }

      if (!finalCatalogConfirmed && (removedMedia > 0 || foldersFound > 0)) {
        window.setTimeout(() => {
          void loadPrivateData();
        }, 400);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (automatic) {
        // Foreground synchronization is quiet and best-effort; a paused page
        // or temporary connection failure must never interrupt the gallery.
        if (message !== 'AUTO_PAUSED') console.warn('Background Drive sync deferred', message);
      } else if (message.startsWith('AUTH:')) {
        setDriveSyncText('Una cuenta necesita autorizar acceso completo.');
      } else if (message.startsWith('SYNC:')) {
        const stage = message.slice(5);
        console.error('Google Drive sync failed', error);
        setDriveSyncText(`Error de sincronización · ${stage}`);
        flashGalleryMessage(`Google Drive: error en ${stage}`);
      } else {
        console.error('Google Drive sync failed', error);
        setDriveSyncText('La sincronización se detuvo. Toca Sincronizar Google Drive para reintentar.');
      }
    } finally {
      driveSyncInFlightRef.current = false;
      driveSyncAutomaticRef.current = false;
      setDriveSyncing(false);
    }
  }
