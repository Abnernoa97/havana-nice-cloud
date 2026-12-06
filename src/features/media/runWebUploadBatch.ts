import type { Dispatch, SetStateAction } from 'react';
import type { MediaRecord } from '../../services/media-types';
import type { GoogleAccount } from '../../services/drive-types';
import { formatFileSize } from '../../services/media-utilities';
import { recordDiagnosticAction } from '../../services/cloud-diagnostics';
import { uploadRetryDelayMs } from './uploadRetryDelay';
import { clampUploadChunkSize, nextUploadChunkSize, calculateUploadNumbers, selectUploadConcurrency, webGoogleChunkCeiling } from './upload-math';

export interface WebUploadContext {
  currentFolderKey: string | null;
  folderName: string | undefined;
  setUploading: Dispatch<SetStateAction<boolean>>;
  setUploadMessage: Dispatch<SetStateAction<string>>;
  setMediaItems: Dispatch<SetStateAction<MediaRecord[]>>;
  setGoogleAccounts: Dispatch<SetStateAction<GoogleAccount[]>>;
  hidePlusMenuWithoutNavigation: () => void;
  loadPrivateData: () => Promise<unknown>;
  /** Independent rollout; absent from production caller until near-quota validation. */
  batchGoogleQuotaRefresh?: boolean;
  tryAlternativeUpload?: (file:File,onProgress:(bytes:number,retrying?:boolean)=>void)=>Promise<MediaRecord|null>;
}

/** The ONE existing browser upload pipeline: session → bounded chunks →
 * registration → catalog/quota updates. The native Android upload bridge
 * stays in App and is never called here. No IndexedDB/cache operations.
 */
export async function runWebUploadBatch(files: File[], {
  currentFolderKey, folderName, setUploading, setUploadMessage, setMediaItems,
  setGoogleAccounts, hidePlusMenuWithoutNavigation, loadPrivateData, tryAlternativeUpload, batchGoogleQuotaRefresh = false,
}: WebUploadContext): Promise<void> {
    recordDiagnosticAction('uploadWebStart');
    setUploading(true);
    hidePlusMenuWithoutNavigation();
    setUploadMessage('');

    const googleChunkCeiling = webGoogleChunkCeiling(files);
    const progress = new Map<number, number>();
    const totalUploadBytes = files.reduce((sum, file) => sum + file.size, 0);
    let completed = 0;
    let drimeCompleted = 0;
    const failures = new Map<number,string>();
    const touchedGoogleAccounts = new Set<string>();

    const updateOverallProgress = (index: number, uploadedBytes: number, retrying = false) => {
      const safeBytes = Math.max(0, Math.min(files[index]?.size ?? 0, uploadedBytes));
      progress.set(index, safeBytes);

      const { sentBytes, totalPercent } = calculateUploadNumbers(files, progress, totalUploadBytes);
      const bytesText = `${formatFileSize(sentBytes)} de ${formatFileSize(totalUploadBytes)}`;

      setUploadMessage(
        retrying
          ? `Reintentando · ${bytesText} · ${totalPercent}%`
          : `Subiendo ${Math.min(files.length, completed + failures.size + 1)} de ${files.length} · ${bytesText} · ${totalPercent}%`,
      );
    };

    const uploadOne = async (file: File, index: number) => {
      updateOverallProgress(index, 0);
      const alternate=tryAlternativeUpload?await tryAlternativeUpload(file,(bytes,retrying)=>updateOverallProgress(index,bytes,retrying)):null;
      if(alternate){
        setMediaItems(current=>[alternate,...current.filter(item=>item.key!==alternate.key)]);
        completed+=1;
        if(alternate.storageProvider==='drime')drimeCompleted+=1;
        updateOverallProgress(index,file.size);
        return;
      }

      const sessionResponse = await fetch('/api/google/upload/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          type: file.type || 'application/octet-stream',
          folderKey: currentFolderKey,
          eventName: folderName || 'RAÍZ',
        }),
      });

      if (!sessionResponse.ok) {
        if (sessionResponse.status === 413) {
          throw new Error('No hay suficiente espacio libre en las cuentas conectadas.');
        }
        throw new Error('No se pudo preparar la subida.');
      }

      const session = await sessionResponse.json() as {
        uploadKey: string;
        chunkSize: number;
        account: {
          id: string;
          email: string;
          displayName: string;
        };
      };

      let uploaded: {
        id?: string;
        name?: string;
        size?: string;
        mimeType?: string;
      } | null = null;
      let registeredFromUpload: MediaRecord | null = null;

      let offset = 0;
      let chunkSize = clampUploadChunkSize(session.chunkSize);

      while (offset < file.size) {
        const end = Math.min(file.size, offset + chunkSize);
        const chunk = file.slice(offset, end);

        let chunkResponse: Response | null = null;
        let lastError: unknown = null;
        const chunkStarted = performance.now();
        let attemptsUsed = 0;

        for (let attempt = 0; attempt < 4; attempt += 1) {
          attemptsUsed = attempt + 1;
          const controller = new AbortController();
          const timeout = window.setTimeout(() => controller.abort(), 60_000);

          try {
            if (attempt > 0) {
              updateOverallProgress(
                index,
                offset,
                true,
              );
            }

            chunkResponse = await fetch('/api/google/upload/chunk', {
              method: 'POST',
              credentials: 'same-origin',
              signal: controller.signal,
              headers: {
                'content-type': 'application/octet-stream',
                'x-upload-key': session.uploadKey,
                'x-upload-start': String(offset),
              },
              body: chunk,
            });

            if (chunkResponse.ok) break;
            lastError = new Error(`HTTP ${chunkResponse.status}`);
          } catch (error) {
            lastError = error instanceof DOMException && error.name === 'AbortError'
              ? new Error('La conexión tardó demasiado.')
              : error;
          } finally {
            window.clearTimeout(timeout);
          }

          await new Promise((resolve) => setTimeout(resolve, uploadRetryDelayMs(attempt)));
        }

        if (!chunkResponse || !chunkResponse.ok) {
          throw lastError instanceof Error
            ? lastError
            : new Error(`No se pudo subir ${file.name}.`);
        }

        const chunkResult = await chunkResponse.json() as {
          complete: boolean;
          nextOffset?: number;
          file?: {
            id?: string;
            name?: string;
            size?: string;
            mimeType?: string;
          };
          item?: MediaRecord;
        };

        if (chunkResult.complete) {
          uploaded = chunkResult.file ?? null;
          registeredFromUpload = chunkResult.item ?? null;
          progress.set(index, file.size);
          break;
        }

        // A 308 with no Range acknowledges zero bytes, not the sent chunk.
        // Stop a stalled or inconsistent session rather than repeatedly
        // submitting the same offset or skipping unconfirmed source bytes.
        const confirmedOffset = chunkResult.nextOffset;
        if (typeof confirmedOffset !== 'number' || !Number.isSafeInteger(confirmedOffset) ||
            confirmedOffset <= offset || confirmedOffset > end || confirmedOffset >= file.size) {
          throw new Error('Google Drive no confirmó el avance de la subida. No se continuará enviando bloques sin confirmar.');
        }
        const partialAcknowledgement = confirmedOffset < end;
        offset = confirmedOffset;
        const elapsed = performance.now() - chunkStarted;

        // Ajuste automático: conexión rápida = bloques mayores; lenta/inestable = bloques menores.
        chunkSize = nextUploadChunkSize(chunkSize, partialAcknowledgement ? Math.max(2, attemptsUsed) : attemptsUsed, elapsed, googleChunkCeiling);

        updateOverallProgress(
          index,
          Math.min(file.size, offset),
        );
      }

      if (!uploaded?.id) {
        throw new Error('Google Drive no devolvió el identificador del archivo.');
      }

      let registered: { item: MediaRecord } | null = registeredFromUpload
        ? { item: registeredFromUpload }
        : null;

      if (!registered) {
        const registerPayload = {
          remoteId: uploaded.id,
          accountId: session.account.id,
          accountEmail: session.account.email,
          name: uploaded.name || file.name,
          size: Number(uploaded.size ?? file.size),
          mimeType: uploaded.mimeType || file.type || 'application/octet-stream',
          eventName: folderName || 'RAÍZ',
          folderKey: currentFolderKey,
        };

        for (let attempt = 0; attempt < 4; attempt += 1) {
          const registerResponse = await fetch('/api/media/register', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(registerPayload),
          }).catch(() => null);

          if (registerResponse?.ok) {
            registered = await registerResponse.json() as { item: MediaRecord };
            break;
          }

          if (attempt < 3) {
            updateOverallProgress(index, file.size, true);
            await new Promise((resolve) => window.setTimeout(resolve, uploadRetryDelayMs(attempt)));
          }
        }
      }

      if (!registered) {
        throw new Error(
          `${file.name} ya está guardado; HAVANA NICE CLOUD conservará la sesión para finalizar el registro.`,
        );
      }
      setMediaItems((current) => [
        registered.item,
        ...current.filter((item) => item.key !== registered.item.key),
      ]);

      completed += 1;
      progress.set(index, file.size);
      updateOverallProgress(index, file.size);

      // Record only confirmed Google files. Drime never enters this set.
      if (batchGoogleQuotaRefresh) {
        touchedGoogleAccounts.add(session.account.id);
      } else {
        // Preserve the previously deployed per-confirmation refresh cadence.
        void fetch('/api/google/accounts/refresh', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: session.account.id }),
        }).then(async (response) => {
          if (!response.ok) return;
          const data = await response.json() as { accounts: GoogleAccount[] };
          setGoogleAccounts(data.accounts);
        }).catch(() => undefined);
      }
    };

    const refreshTouchedGoogleAccounts = async () => {
      const ids = [...touchedGoogleAccounts];
      for (let offset = 0; offset < ids.length; offset += 64) {
        const targets = ids.slice(offset, offset + 64);
        try {
          const response = await fetch('/api/google/accounts/refresh', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(targets.length === 1 ? { id: targets[0] } : { ids: targets }),
          });
          if (response.ok) {
            const data = await response.json() as { accounts: GoogleAccount[] };
            setGoogleAccounts(data.accounts);
          }
        } catch {
          // Quota display is best effort; confirmed upload is never retried.
        }
      }
    };

    try {
      const concurrency = selectUploadConcurrency(files);
      let nextIndex = 0;

      const worker = async () => {
        while (nextIndex < files.length) {
          const index = nextIndex;
          nextIndex += 1;
          try {
            await uploadOne(files[index], index);
          } catch (error) {
            // A failed file must not release the batch lock while other
            // transfers are active, nor suppress unrelated queued files.
            failures.set(index,error instanceof Error?error.message:'La subida falló.');
          }
        }
      };

      await Promise.all(
        Array.from({ length: concurrency }, () => worker()),
      );

      if(failures.size){
        recordDiagnosticAction('uploadWebError');
        const first=failures.get(Math.min(...failures.keys()))!;
        setUploadMessage(files.length===1?first:`${completed} de ${files.length} archivos subidos · ${failures.size} sin confirmar · Drime: ${drimeCompleted} · Google Drive: ${completed-drimeCompleted}. ${first}`);
      }else{
        setUploadMessage(
          `${files.length} archivo${files.length === 1 ? '' : 's'} subido${files.length === 1 ? '' : 's'}${drimeCompleted===files.length?' a Drime Cloud':drimeCompleted===0?' a Google Drive':` · Drime: ${drimeCompleted} · Google Drive: ${files.length-drimeCompleted}`}.`,
        );
        recordDiagnosticAction('uploadWebDone');
      }
      // Once per confirmed-account batch, not once per uploaded file.
      if (batchGoogleQuotaRefresh) void refreshTouchedGoogleAccounts();
      if(completed>0)void loadPrivateData();
    } catch (error) {
      recordDiagnosticAction('uploadWebError');
      setUploadMessage(error instanceof Error ? error.message : 'La subida falló.');
    } finally {
      setUploading(false);
    }
}
