/**
 * HAVANA CLOUD 3 — Punto 05.2
 * Pure decision helper: schedule AUTO Smart Offline Sync only when the
 * foreground gallery is idle. No cache access, network, state writes or timers.
 *
 * Manual sync is deliberately outside this gate.
 */
export interface AutomaticOfflineSyncEnvironment {
  authenticated: boolean;
  offlineMode: boolean;
  enabled: boolean;
  autoWifi: boolean;
  confirmedWifi: boolean;
  visible: boolean;
  offlineSyncBusy: boolean;
  driveSyncBusy: boolean;
  uploadBusy: boolean;
  analysisBusy: boolean;
  now: number;
  lastAttemptAt: number;
}

export const AUTO_OFFLINE_SYNC_MIN_INTERVAL_MS = 15 * 60_000;

export function canStartAutomaticOfflineSync(s: AutomaticOfflineSyncEnvironment): boolean {
  if (!s.authenticated || s.offlineMode || !s.enabled || !s.autoWifi ||
      !s.confirmedWifi || !s.visible || s.offlineSyncBusy ||
      s.driveSyncBusy || s.uploadBusy || s.analysisBusy) return false;
  if (!Number.isFinite(s.now) || !Number.isFinite(s.lastAttemptAt) ||
      s.now < 0 || s.lastAttemptAt < 0 || s.now < s.lastAttemptAt) return false;
  return s.lastAttemptAt === 0 ||
    s.now - s.lastAttemptAt >= AUTO_OFFLINE_SYNC_MIN_INTERVAL_MS;
}
