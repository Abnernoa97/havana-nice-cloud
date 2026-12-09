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

// Shared by the client scheduler and the server's fresh account check.
export function isRecentDriveFullSync(lastSyncAt: string | null | undefined, now: number): boolean {
  if (!lastSyncAt) return false;
  const age = now - Date.parse(lastSyncAt);
  return Number.isFinite(age) && age >= 0 && age < AUTO_DRIVE_FULL_SYNC_COOLDOWN_MS;
}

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
    // Invalid or future timestamps never suppress a safety scan.
    return !isRecentDriveFullSync(account.lastSyncAt, now);
  }).map(account => account.id);
}
