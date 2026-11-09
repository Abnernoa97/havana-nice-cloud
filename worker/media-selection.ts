/**
 * Read-only request validation for authenticated media grouping and moving.
 * This module must never request, mutate, trash, or delete media.
 * Legacy group and move selection rules intentionally differ.
 */
export function normalizeMediaGroupRequest(
  body: { keys?: unknown; targetKey?: unknown } | null,
): { keys: string[]; targetKey: string } | null {
  const keys = Array.isArray(body?.keys)
    ? [...new Set(body.keys.filter(
        (key): key is string => typeof key === 'string' && key.trim().length > 0,
      ))]
    : [];
  const targetKey = typeof body?.targetKey === 'string' ? body.targetKey.trim() : '';

  if (!keys.length || keys.length > 500 || !targetKey || keys.includes(targetKey)) {
    return null;
  }

  return { keys, targetKey };
}

/** Unlike media/group, media/move preserves repeated keys and each original
 * nonempty key string; only the requested destination folder is trimmed.
 */
export function normalizeMediaMoveRequest(
  body: { keys?: unknown; folderKey?: unknown } | null,
): { keys: string[]; folderKey: string | null } | null {
  const keys = Array.isArray(body?.keys)
    ? body.keys.filter(
        (key): key is string => typeof key === 'string' && key.trim().length > 0,
      )
    : [];
  const folderKey =
    body?.folderKey === null || body?.folderKey === undefined
      ? null
      : typeof body.folderKey === 'string'
        ? body.folderKey.trim() || null
        : null;

  if (!keys.length || keys.length > 500) return null;
  return { keys, folderKey };
}
