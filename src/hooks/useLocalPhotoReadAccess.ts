import { useMemo } from 'react';
import { sameLocalPhotoVersion, type LocalPhotoAccess } from '../features/offline/cache';
import {
  readLocalPhotoObjectUrl, type ThumbnailObjectUrlResult,
} from '../features/offline/thumbnails';
import { acquireAuthorizedWarmNativeThumbnail, type NativeWarmDisplayLease } from '../features/offline/native-photo-reader-state';
import type { NativePhotoReadOptions } from '../features/offline/receipt-policy';
import type { LocalThumbnailPermission, MediaRecord } from '../services/media-types';

export { readLocalGeneratedDrimePreview } from '../features/offline/thumbnails';

type LocalPhotoKind = 'preview' | 'thumbnail';

/**
 * One real React hook shared by Gallery and Viewer for their authorized
 * cache-first photo reads. Reuses the EXISTING offline receipt/cache engine.
 * Neither creates another store nor persists media/Blob URLs.
 * Caller still owns its own lazy observer, decoded view state and URL cleanup.
 */
export function useLocalPhotoReadAccess({
  item, localMode, authenticatedItem, identity, rejectVideo,
}: {
  item: MediaRecord;
  localMode: LocalThumbnailPermission;
  authenticatedItem?: MediaRecord;
  identity: string;
  rejectVideo: boolean;
}): {
  canReadLocal: boolean;
  acquireWarmThumbnail:()=>NativeWarmDisplayLease|null;
  readLocalPhoto: (kind: LocalPhotoKind, options?:NativePhotoReadOptions) => Promise<ThumbnailObjectUrlResult>;
} {
  // Identity contains every cache version/security field used by the reader.
  // A search result or album snapshot with an unchanged identity reuses one
  // stable reader function instead of restarting an IndexedDB read on rerender.
  return useMemo(() => {
    const canReadLocal = (!rejectVideo || !item.mimeType.startsWith('video/')) &&
      !item.trashedAt && (
        localMode === 'offline' || (
          localMode === 'online' && authenticatedItem !== undefined &&
          !authenticatedItem.trashedAt &&
          sameLocalPhotoVersion(item, authenticatedItem)
        )
      );
    const access: LocalPhotoAccess | null = !canReadLocal ? null :
      localMode === 'offline'
        ? { mode: 'offline', offlineOptIn: true }
        : { mode: 'authenticated', sessionConfirmed: true, catalogItem: authenticatedItem! };
    return {
      canReadLocal,
      acquireWarmThumbnail:()=>access?acquireAuthorizedWarmNativeThumbnail(item,access):null,
      readLocalPhoto: (kind: LocalPhotoKind, options?:NativePhotoReadOptions): Promise<ThumbnailObjectUrlResult> => {
        // Never convert a revoked online session into an offline permission.
        if (!access) return Promise.resolve({ status: 'miss', reason: 'unauthorized' });
        return readLocalPhotoObjectUrl(item, kind, access, options ? {nativeRead:options} : undefined);
      },
    };
  }, [identity, localMode, rejectVideo]);
}
