/** Shared Drime quota contract, independent of UI features. */
export type DrimeQuota = { connected: true; usedBytes: number; totalBytes: number; availableBytes: number; writeReady?: boolean } | { connected: false };
