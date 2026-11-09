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

/** Catalog-level validation of media grouping after the authenticated Worker
 * has already read sources and target. Error priority is unchanged:
 * missing/trashed records (404) before different-parent records (409).
 */
export function validateMediaGroupCatalog(
  requestedKeys: readonly string[],
  sourceItems: readonly { folderKey: string | null }[],
  target: { folderKey: string | null; trashedAt?: string | null } | null,
):
  | { error: 'media_not_found'; status: 404 }
  | { error: 'media_must_share_parent'; status: 409 }
  | { parentKey: string | null } {
  if (sourceItems.length !== requestedKeys.length || !target || target.trashedAt) {
    return { error: 'media_not_found', status: 404 };
  }

  const parentKey = target.folderKey ?? null;
  if (sourceItems.some((item) => (item.folderKey ?? null) !== parentKey)) {
    return { error: 'media_must_share_parent', status: 409 };
  }

  return { parentKey };
}

/** Same pre-move destination membership rule as the original route. */
export function mediaMoveTargetExists(
  folderKey: string | null,
  folders: readonly { key: string }[],
): boolean {
  return !folderKey || folders.some((folder) => folder.key === folderKey);
}
