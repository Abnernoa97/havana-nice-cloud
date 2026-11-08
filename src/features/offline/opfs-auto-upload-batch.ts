import { syncQueuedOpfsVideo, type RemoteOpfsVideo } from './opfs-video-transfer';
import type { QueuedOpfsVideo } from './opfs-video-local';

export interface AutoUploadBatchResult {
  completed: number;
  failed: number;
  firstFailure: string;
  blocked: boolean;
}
export interface AutoUploadBatchCallbacks {
  onProgress(value: number): void;
  onStage(message: string): void;
  onRemoteConfirmed(record: RemoteOpfsVideo): void;
  onQueueUpdated(): void;
}

/**
 * Recover pre-existing locally compressed videos and unfinished uploads.
 * The secondary API validates/reuses the source-key upload session.
 * Source originals and photo Smart Offline Sync are never modified.
 */
export async function runPendingAutoUploadBatch(
  work: QueuedOpfsVideo[],
  signal: AbortSignal,
  events: AutoUploadBatchCallbacks,
): Promise<AutoUploadBatchResult> {
  let completed = 0, failed = 0, firstFailure = '';
  let blocked = false;
  for (let i = 0; i < work.length; i++) {
    if (signal.aborted) break;
    const item = work[i];
    events.onProgress(0);
    events.onStage('Enviando automáticamente a Drive ' + (i + 1) + ' de ' + work.length + ': ' + item.name);
    try {
      const registered = await syncQueuedOpfsVideo(
        item, fraction => events.onProgress(Math.round(fraction * 100)), signal,
      );
      completed++;
      events.onRemoteConfirmed(registered);
      events.onQueueUpdated();
    } catch (cause) {
      if (signal.aborted) break;
      failed++;
      const reason = cause instanceof Error ? cause.message : 'Transferencia no disponible.';
      if (!firstFailure) firstFailure = item.name + ': ' + reason;
      // Preserve local compressed bytes for future retry on connectivity/focus.
      if (!navigator.onLine ||
          /quota|space_insufficient|conexi[oó]n|network|fetch|account|unauthorized|forbidden|401|403|429/i.test(reason)) {
        blocked = true;
        break;
      }
    }
  }
  return { completed, failed, firstFailure, blocked };
}
