import type { PublicPage } from '../features/public/PublicInfoPage';

/**
 * Ten pure, side-effect-free selectors for the existing App presentation.
 * No React hooks, browser globals, storage, navigation or HTTP ownership.
 * Preserve legacy reference identity, order, fallback and numeric semantics.
 */

// 01. Keep original trailing-slash normalization and root fallback.
export function normalizeAppRoutePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

// 02. Map exactly the original three public route names.
export function resolveAppPublicPage(path: string): PublicPage | null {
  return path === '/about' ? 'ABOUT'
    : path === '/privacy' ? 'PRIVACY'
      : path === '/terms' ? 'TERMS'
        : null;
}

export interface AccountQuotaView {
  quotaLimit: number | null;
  quotaUsage: number | null;
}

// 03. Sum all connected quota limits with the original nullish fallback.
export function connectedStorageBytes(accounts: readonly AccountQuotaView[]): number {
  return accounts.reduce((total, account) => total + (account.quotaLimit ?? 0), 0);
}

// 04. Sum all usage figures, without rounding or changing order.
export function usedStorageBytes(accounts: readonly AccountQuotaView[]): number {
  return accounts.reduce((total, account) => total + (account.quotaUsage ?? 0), 0);
}

// 05. Clamp negative reported free space to zero.
export function freeStorageBytes(connected: number, used: number): number {
  return Math.max(0, connected - used);
}

export interface AppMediaSummary {
  key: string;
  size: number;
}

// 06. Compute all trash bytes without altering the media array.
export function trashStorageBytes(items: readonly AppMediaSummary[]): number {
  return items.reduce((total, item) => total + item.size, 0);
}

// 07. Preserve the selected-for-deletion byte calculation and duplicate-key behavior.
export function selectedTrashStorageBytes(
  items: readonly AppMediaSummary[],
  selectedKeys: readonly string[] | null,
): number {
  if (!selectedKeys?.length) return 0;
  const keys = new Set(selectedKeys);
  return items.reduce((total, item) => total + (keys.has(item.key) ? item.size : 0), 0);
}

// 08. Look up the opened trash viewer item; never synthesize a replacement.
export function findTrashViewerMedia<T extends { key: string }>(
  items: readonly T[],
  viewerKey: string | null,
): T | null {
  return viewerKey ? items.find(item => item.key === viewerKey) ?? null : null;
}

// 09. One original density-to-class mapping shared by gallery and trash.
export function galleryViewDensityClass(density: number): string {
  return ['view-list', 'view-large', 'view-medium', 'view-small'][density];
}

// 10. Preserve item order for the existing on-demand download action.
export function mediaSelectedForDownload<T extends { key: string }>(
  items: readonly T[],
  selectedKeys: readonly string[],
): T[] {
  return items.filter(item => selectedKeys.includes(item.key));
}
