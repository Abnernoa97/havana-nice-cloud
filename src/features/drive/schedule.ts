// Decide when a costly FULL Google Drive reconciliation is justified.
// The server's lastSyncAt is shared across devices; localStorage is only a
// per-device fallback. Never delay an explicit/manual sync.
export const AUTO_DRIVE_FULL_SYNC_COOLDOWN_MS = 4 * 60 * 60_000;
export const AUTO_DRIVE_INTERACTION_IDLE_MS = 2 * 60_000;

export type AutoDriveAccountStatus = {
  id: string;
  fullDriveAccess?: boolean | null;
  lastSyncAt?: string | null;
};

export function dueAutoDriveAccounts(
  accounts: readonly AutoDriveAccountStatus[],
  now: number,
  lastLocalFullSync: number,
  lastUserInteraction: number,
): string[] {
  if (now - lastUserInteraction < AUTO_DRIVE_INTERACTION_IDLE_MS) return [];
  const localAge = now - lastLocalFullSync;
  if (lastLocalFullSync > 0 && localAge >= 0 && localAge < AUTO_DRIVE_FULL_SYNC_COOLDOWN_MS) return [];

  return accounts.filter(account => {
    if (!account.fullDriveAccess || !account.lastSyncAt) return false;
    const serverSyncedAt = Date.parse(account.lastSyncAt);
    // Invalid or future timestamps never suppress a safety scan.
    const serverAge = now - serverSyncedAt;
    return !Number.isFinite(serverAge) || serverAge < 0 || serverAge >= AUTO_DRIVE_FULL_SYNC_COOLDOWN_MS;
  }).map(account => account.id);
}
