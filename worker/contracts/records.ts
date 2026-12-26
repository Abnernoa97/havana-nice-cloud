// Canonical server persistence and provider data contracts.
export interface PublicGoogleAccount {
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

// Stored accounts add the secret; public projections deliberately omit it.
export interface StoredGoogleAccount extends PublicGoogleAccount {
  refreshToken: string;
}

export interface FolderRecord {
  key: string;
  name: string;
  parentKey: string | null;
  createdAt: string;
  sortOrder?: number;
  manualParent?: boolean;
  source?: 'app' | 'google-drive';
  sourceAccountId?: string;
  sourceRemoteId?: string;
  driveSyncRunId?: string;
}

export interface UploadSessionRecord {
  key: string;
  sessionUrl: string;
  accountId: string;
  accountEmail: string;
  accountDisplayName: string;
  fileName: string;
  mimeType: string;
  size: number;
  folderKey?: string | null;
  eventName?: string;
  remoteId?: string;
  remoteName?: string;
  remoteSize?: number;
  remoteMimeType?: string;
  createdAt: string;
  category?: 'audio';
  nativeAudio?: true;
  opfsSourceKey?: string;
  opfsOriginalSize?: number;
  opfsSourceProof?: string;
}

export interface LoginState {
  failures: number;
  blockedUntil: number;
}

export type NativeFreshReceipt = { accountId: string; remoteId: string; size: number; expiresAt: number };

export interface DriveSyncFile {
  id: string;
  name?: string;
  mimeType?: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  parents?: string[];
  md5Checksum?: string;
  sha256Checksum?: string;
}
