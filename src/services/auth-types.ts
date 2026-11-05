import type { LocalThumbnailPermission } from './media-types';

/** Shared shape for existing private session and Google setup responses. */
export interface AuthStatus {
  configured: boolean;
  authenticated: boolean;
}

export interface GoogleStatus {
  configured: boolean;
}

/** Pure, fail-closed thumbnail gate. No cache/media/network access is granted
 * until the existing authentication/bootstrap workflow permits it.
 */
export function thumbnailReadPermission({
  authenticated, offlineMode, offlineEnabled, awaitingOnlineSession, onlineCatalogVerified,
}: {
  authenticated: boolean;
  offlineMode: boolean;
  offlineEnabled: boolean;
  awaitingOnlineSession: boolean;
  onlineCatalogVerified: boolean;
}): LocalThumbnailPermission {
  return !authenticated
    ? null : offlineMode
      ? (offlineEnabled ? 'offline' : null)
      : awaitingOnlineSession ? 'pending'
        : onlineCatalogVerified && offlineEnabled ? 'online' : null;
}
