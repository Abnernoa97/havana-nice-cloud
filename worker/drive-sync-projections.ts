/**
 * Pure Drive catalog sync projections. The Durable Object alone owns Google
 * authorization, storage I/O, page snapshots, revision bumps and reconciliation.
 * Preserve legacy name, date, folder and metadata precedence exactly.
 */

export function driveAccountFolderKey(accountId: string): string {
  return `gdrive-account:${accountId}`;
}

export function driveFolderKey(accountId: string, remoteId: string): string {
  return `gdrive-folder:${accountId}:${remoteId}`;
}

/** Auto-import remains restricted to files created after the stored cutoff. */
export function allowDriveAutoImport(createdTime: string | undefined, cutoff: string | null): boolean {
  return !cutoff || Boolean(createdTime && createdTime > cutoff);
}

/** Existing manually placed account roots retain their catalog location. */
export function projectDriveAccountRootFolder(
  account: { id: string; displayName: string; email: string; connectedAt: string },
  rootRemoteId: string,
  runId: string,
  now: string,
  previous: {
    parentKey: string | null;
    createdAt: string;
    sortOrder?: number;
    manualParent?: boolean;
  } | undefined,
) {
  return {
    key: driveAccountFolderKey(account.id),
    name: `Google Drive · ${account.displayName || account.email}`,
    parentKey: previous?.manualParent ? previous.parentKey : null,
    createdAt: previous?.createdAt ?? account.connectedAt ?? now,
    sortOrder: previous?.sortOrder,
    manualParent: previous?.manualParent,
    source: 'google-drive' as const,
    sourceAccountId: account.id,
    sourceRemoteId: rootRemoteId,
    driveSyncRunId: runId,
  };
}

/** Map each physical Drive parent onto its original catalog folder key. */
export function driveParentFolderKey(
  accountId: string,
  rootRemoteId: string,
  parentRemoteId: string,
): string {
  return parentRemoteId === rootRemoteId
    ? driveAccountFolderKey(accountId)
    : driveFolderKey(accountId, parentRemoteId);
}

export function resolveDriveParent(
  accountId: string,
  rootRemoteId: string,
  parents: readonly string[] | undefined,
): { parentRemoteId: string; parentKey: string } {
  const parentRemoteId = parents?.[0] ?? rootRemoteId;
  return {
    parentRemoteId,
    parentKey: driveParentFolderKey(accountId, rootRemoteId, parentRemoteId),
  };
}

/** Imported folders must retain local parent and sibling order overrides. */
export function projectSyncedDriveFolder(
  file: { id: string; name?: string; createdTime?: string; modifiedTime?: string },
  accountId: string,
  parentKey: string,
  runId: string,
  now: string,
  existingFolder: {
    parentKey: string | null;
    createdAt: string;
    sortOrder?: number;
    manualParent?: boolean;
  } | undefined,
) {
  return {
    key: driveFolderKey(accountId, file.id),
    name: file.name?.trim() || 'Carpeta',
    parentKey: existingFolder?.manualParent ? existingFolder.parentKey : parentKey,
    createdAt: existingFolder?.createdAt ?? file.createdTime ?? file.modifiedTime ?? now,
    sortOrder: existingFolder?.sortOrder,
    manualParent: existingFolder?.manualParent,
    source: 'google-drive' as const,
    sourceAccountId: accountId,
    sourceRemoteId: file.id,
    driveSyncRunId: runId,
  };
}

export function isVisualDriveMimeType(mimeType: string): boolean {
  return mimeType.startsWith('image/') || mimeType.startsWith('video/');
}

/** Manual gallery placement is authoritative even after physical Drive moves. */
export function isManuallyPlacedDriveMedia(
  existing: { source?: 'app' | 'google-drive'; folderKey: string | null } | undefined,
  previousDriveParentKey: string,
): boolean {
  return Boolean(
    existing && existing.source === 'google-drive' &&
    existing.folderKey !== previousDriveParentKey
  );
}

/** Preserve number coercion and zero/invalid size behavior from sync pages. */
export function safeDriveMediaSize(size: string | undefined): number {
  const parsed = Number(size ?? 0);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

/** Existing media keeps its catalog identity, user-selected album, and legacy fields. */
export function projectUpdatedDriveMedia<T extends {
  name: string;
  size: number;
  mimeType: string;
  folderKey: string | null;
  source?: 'app' | 'google-drive';
  driveModifiedAt?: string | null;
  md5Checksum?: string | null;
  sha256Checksum?: string | null;
}>(
  existing: T,
  file: { name?: string; modifiedTime?: string; md5Checksum?: string; sha256Checksum?: string },
  mimeType: string,
  safeSize: number,
  parentKey: string,
  parentRemoteId: string,
  runId: string,
  manuallyPlaced: boolean,
): T {
  const imported = existing.source === 'google-drive';
  return {
    ...existing,
    name: file.name?.trim() || existing.name,
    size: safeSize || existing.size,
    mimeType,
    folderKey: imported && !manuallyPlaced ? parentKey : existing.folderKey,
    source: existing.source ?? 'app',
    driveParentId: parentRemoteId,
    driveModifiedAt: file.modifiedTime ?? existing.driveModifiedAt ?? null,
    driveSyncRunId: runId,
    md5Checksum: file.md5Checksum ?? existing.md5Checksum ?? null,
    sha256Checksum: file.sha256Checksum ?? existing.sha256Checksum ?? null,
  };
}

/** New import metadata is computed in memory; UUID generation stays in Worker. */
export function projectNewDriveMedia(
  key: string,
  file: {
    id: string;
    name?: string;
    createdTime?: string;
    modifiedTime?: string;
    md5Checksum?: string;
    sha256Checksum?: string;
  },
  mimeType: string,
  account: { id: string; email: string },
  parentKey: string,
  parentRemoteId: string,
  runId: string,
  now: string,
  safeSize: number,
) {
  return {
    key,
    remoteId: file.id,
    accountId: account.id,
    accountEmail: account.email,
    name: file.name?.trim() || 'Archivo',
    size: safeSize,
    mimeType,
    eventName: 'Google Drive',
    folderKey: parentKey,
    uploadedAt: file.createdTime || file.modifiedTime || now,
    source: 'google-drive' as const,
    driveParentId: parentRemoteId,
    driveModifiedAt: file.modifiedTime ?? null,
    driveSyncRunId: runId,
    md5Checksum: file.md5Checksum ?? null,
    sha256Checksum: file.sha256Checksum ?? null,
  };
}
