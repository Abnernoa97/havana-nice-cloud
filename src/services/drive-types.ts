export interface GoogleAccount {
  id: string;
  email: string;
  displayName: string;
  quotaLimit: number | null;
  quotaUsage: number | null;
  connectedAt: string;
  lastOAuthAuthorizationAt?: string | null;
  driveScope?: string;
  fullDriveAccess?: boolean;
  rootRemoteId?: string | null;
  lastSyncAt?: string | null;
}
