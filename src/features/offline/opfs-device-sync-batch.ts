import type { RemoteOpfsVideo } from './opfs-video-transfer';
import { downloadRemoteOpfsVideo } from './opfs-video-download';

export interface DeviceOfflineBatchResult {
  downloaded: number;
  already: number;
  skipped: number;
  firstFailure: string;
  blocked: boolean;
}
export interface DeviceOfflineBatchCallbacks {
  onProgress(value: number): void;
  onStage(message: string): void;
  onLocalReady(sourceKey: string): void;
}

/** Secondary Drive -> this device only; never downloads an original or uploads. */
export async function runDeviceOfflineBatch(
  work: RemoteOpfsVideo[],
  signal: AbortSignal,
  events: DeviceOfflineBatchCallbacks,
): Promise<DeviceOfflineBatchResult> {
  let downloaded = 0, already = 0, skipped = 0, firstFailure = '';
  let blocked = false;
  for (let i = 0; i < work.length; i++) {
    if (signal.aborted) break;
    const item = work[i];
    events.onProgress(0);
    events.onStage('Guardando copia offline ' + (i + 1) + ' de ' + work.length + ': ' + item.name);
    try {
      const result = await downloadRemoteOpfsVideo(
        item, fraction => events.onProgress(Math.round(fraction * 100)), signal,
      );
      if (result === 'downloaded') downloaded++;
      else already++;
      // The downloader already validated size + WebM signature before commit.
      // No full physical OPFS rescan is needed after each video.
      events.onLocalReady(item.sourceKey);
      events.onStage('Copias offline listas en este teléfono: ' +
        (downloaded + already) + ' de ' + work.length);
    } catch (cause) {
      if (signal.aborted) break;
      skipped++;
      const reason = cause instanceof Error ? cause.message : 'No se pudo descargar.';
      if (!firstFailure) firstFailure = item.name + ': ' + reason;
      if (!navigator.onLine ||
          /espacio|almacenamiento|storage|quota|403|401|429|fetch|network|conexi[oó]n/i.test(reason)) {
        blocked = true;
        break;
      }
    }
  }
  return { downloaded, already, skipped, firstFailure, blocked };
}
