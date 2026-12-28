import type { MediaRecord } from '../../services/media-types';
import { validateMediaMutationBatch } from '../../services/media-utilities';
import { postCloudMutation } from '../../services/mutation-client';

export type TrashFailure = { key: string; error: string };

/** Non-destructive move TO Trash. Exactly the existing 25-key batches, 30s
 * abort per request and strict acknowledgement; confirmation/rollback,
 * queue ownership and offline copies remain exclusively in App.
 */
export async function runQueuedMediaTrashWrites(uniqueKeys: string[], success: string[], failures: TrashFailure[], duplicateKeepKey?:string): Promise<void> {
  try {
        for (let offset = 0; offset < uniqueKeys.length; offset += 25) {
          const chunk = uniqueKeys.slice(offset, offset + 25);
          // A lost network response must not hold the serial queue forever.
          // On timeout the result remains unconfirmed and will be reconciled.
          const controller = new AbortController();
          const timeoutId = window.setTimeout(() => controller.abort(), 30_000);
          let response: Response | null = null;
          try {
            response = await fetch('/api/media/delete', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(duplicateKeepKey ? { keys: chunk, duplicateKeepKey } : { keys: chunk }),
              signal: controller.signal,
            }).catch(() => null);
          } finally {
            window.clearTimeout(timeoutId);
          }

          if (!response?.ok) {
            chunk.forEach((key) => failures.push({ key, error: 'delete_request_failed' }));
            continue;
          }

          const result = validateMediaMutationBatch(
            await response.json().catch(() => null),
            chunk,
            'trashedKeys',
          );
          success.push(...result.succeeded);
          failures.push(...result.failed);
        }
      } catch (error) {
        // Network or decoding failures must never make a queued job vanish.
        const processed = new Set([...success, ...failures.map((item) => item.key)]);
        uniqueKeys.filter((key) => !processed.has(key)).forEach((key) => {
          failures.push({
            key,
            error: error instanceof Error ? error.message : 'background_trash_failed',
          });
        });
  }
}

/** Shared, sequential transport for the two confirmed Trash operations.
 * A failed request accounts for its whole batch; each operation owns its
 * acknowledgement rules and all destructive decisions remain in App.
 */
async function runTrashBatches(
  uniqueKeys: string[],
  endpoint: '/api/trash/restore' | '/api/trash/delete',
  requestError: 'restore_failed' | 'delete_failed',
  failures: TrashFailure[],
  accept: (payload: unknown, chunk: string[]) => void,
): Promise<void> {
  for (let index = 0; index < uniqueKeys.length; index += 25) {
    const chunk = uniqueKeys.slice(index, index + 25);
    const response = await postCloudMutation(endpoint, { keys: chunk }).catch(() => null);
    if (!response?.ok) {
      chunk.forEach((key) => failures.push({ key, error: requestError }));
      continue;
    }
    accept(await response.json().catch(() => null), chunk);
  }
}

/** Restoration never frees local files. A malformed server acknowledgement
 * is always unconfirmed and restored via the existing App rollback.
 */
export async function runTrashRestoreWrites(uniqueKeys: string[], restoredItems: MediaRecord[], failures: TrashFailure[]): Promise<void> {
  await runTrashBatches(uniqueKeys, '/api/trash/restore', 'restore_failed', failures, (payload, chunk) => {
    const data = payload as {
      restored?: MediaRecord[];
      failed?: Array<{ key: string; error: string }>;
    } | null;
    if (
      !data ||
      !Array.isArray(data.restored) ||
      !Array.isArray(data.failed) ||
      data.restored.some((item) => !item || !chunk.includes(item.key)) ||
      data.failed.some((item) => !item || !chunk.includes(item.key)) ||
      data.restored.some(item=>Boolean(item.trashedAt||item.driveTrashed)) ||
      new Set([...data.restored,...data.failed].map(item=>item.key)).size!==data.restored.length+data.failed.length
    ) {
      chunk.forEach((key) => failures.push({ key, error: 'unconfirmed_restore' }));
      return;
    }

    const confirmed = new Set<string>();
    data.restored.forEach((item) => {
      if (!confirmed.has(item.key)) {
        restoredItems.push(item);
        confirmed.add(item.key);
      }
    });
    data.failed.forEach((item) => {
      if (!confirmed.has(item.key)) {
        failures.push({key:item.key,error:typeof item.error==='string'?item.error:'restore_failed'});
        confirmed.add(item.key);
      }
    });
    chunk.filter((key) => !confirmed.has(key)).forEach((key) => {
      failures.push({ key, error: 'unconfirmed_restore' });
    });
  });
}

/** Permanent deletion transport ONLY. It does not erase device copies, choose
 * keys, confirm the action, refresh quotas or read private image bytes.
 * App alone gates all these decisions and checks confirmed results.
 */
export async function runConfirmedTrashDeleteWrites(uniqueKeys: string[], deletedKeys: string[], failures: TrashFailure[]): Promise<void> {
  await runTrashBatches(uniqueKeys, '/api/trash/delete', 'delete_failed', failures, (payload, chunk) => {
    const result = validateMediaMutationBatch(payload, chunk, 'deletedKeys');
    deletedKeys.push(...result.succeeded);
    failures.push(...result.failed);
  });
}
