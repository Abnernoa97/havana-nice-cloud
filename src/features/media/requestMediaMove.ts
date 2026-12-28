import type { MediaRecord } from '../../services/media-types';
import { postCloudMutation } from '../../services/mutation-client';

/** One authenticated move contract for both the drag and selection UIs.
 * Neither optimistic presentation nor rollback is owned by the transport. */
export async function requestMediaMove(keys: string[], folderKey: string | null): Promise<MediaRecord[]> {
  const response = await postCloudMutation('/api/media/move', { keys, folderKey });
  const data = await response.json().catch(() => ({})) as { items?: MediaRecord[]; error?: string };
  if (!response.ok || !data.items) throw new Error(data.error || 'No se pudieron mover los archivos.');
  return data.items;
}
