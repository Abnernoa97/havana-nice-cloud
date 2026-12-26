import { projectProviderRemoteIndexKey } from '../catalog-views';

export const ACCOUNT_PREFIX = 'google:';
export const MEDIA_PREFIX = 'media:';
export const NATIVE_FRESH_PREFIX = 'native-fresh-google:';
export const NATIVE_FRESH_TTL_MS = 7 * 24 * 60 * 60_000;
export const CATALOG_REVISION_KEY = 'meta:catalog-revision';
export const REMOTE_MEDIA_PREFIX = 'remote-media:';
export const FOLDER_PREFIX = 'folder:';
export const BOOK_PREFIX = 'book:';
export const HIDDEN_DRIVE_FOLDER_PREFIX = 'hidden-drive-folder:';
export const DRIVE_FOLDER_PARENT_PREFIX = 'drive-folder-parent:';
export const AUTO_DRIVE_SYNC_CUTOFF_PREFIX = 'auto-drive-sync-cutoff:';
export const UPLOAD_PREFIX = 'upload:';
export const AUDIO_UPLOAD_CLEANUP_NEXT_AT_KEY = 'meta:audio-upload-cleanup-next-at';
export function remoteMediaIndexKey(accountId: string, remoteId: string) {
  return projectProviderRemoteIndexKey(accountId, remoteId, REMOTE_MEDIA_PREFIX);
}

