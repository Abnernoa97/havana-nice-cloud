import { recordCloudActivity } from '../../services/cloud-activity';

/** Single existing HTTP request for paginated Drive sync.
 * The session, 30-second timeout, one retry and 700ms delay are preserved.
 * This is a client function, NOT a second synchronization engine.
 */
export async function fetchDriveSyncPage(
  payload: { accountId: string; pageToken: string | null; runId: string; auto?: boolean },
  attempt = 0,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30000);

  try {
    recordCloudActivity('driveSyncPageRequests');
    return await fetch('/api/google/sync', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    if (attempt < 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      return fetchDriveSyncPage(payload, attempt + 1);
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}
