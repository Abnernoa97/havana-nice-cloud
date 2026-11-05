import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import {
  galleryDensityFor, galleryViewScope, readGalleryViewPreferences,
  TRASH_VIEW_SCOPE, updateGalleryDensity, writeGalleryViewPreferences,
  type GalleryViewDensity, type GalleryViewPreferences,
} from './view-preferences';

function deviceStorage() {
  try { return window.localStorage; }
  catch { return null; }
}

/** The one owner of root/folder/trash display preferences. A new folder has
 * Mediana until explicitly changed; its stable key then owns that choice. */
export default function useGalleryViewPreferences(folderKey: string | null): {
  viewDensity: GalleryViewDensity;
  setViewDensity: Dispatch<SetStateAction<GalleryViewDensity>>;
  trashViewDensity: GalleryViewDensity;
  setTrashViewDensity: Dispatch<SetStateAction<GalleryViewDensity>>;
} {
  const [preferences, setPreferences] = useState<GalleryViewPreferences>(
    () => readGalleryViewPreferences(deviceStorage()),
  );
  useEffect(() => {
    writeGalleryViewPreferences(deviceStorage(), preferences);
  }, [preferences]);

  const folderScope = galleryViewScope(folderKey);
  const setViewDensity = useCallback<Dispatch<SetStateAction<GalleryViewDensity>>>(
    (action) => setPreferences(previous => {
      const current = galleryDensityFor(previous, folderScope);
      const next = typeof action === 'function' ? action(current) : action;
      return updateGalleryDensity(previous, folderScope, next);
    }),
    [folderScope],
  );
  const setTrashViewDensity = useCallback<Dispatch<SetStateAction<GalleryViewDensity>>>(
    (action) => setPreferences(previous => {
      const current = galleryDensityFor(previous, TRASH_VIEW_SCOPE);
      const next = typeof action === 'function' ? action(current) : action;
      return updateGalleryDensity(previous, TRASH_VIEW_SCOPE, next);
    }),
    [],
  );

  return {
    viewDensity: galleryDensityFor(preferences, folderScope),
    setViewDensity,
    trashViewDensity: galleryDensityFor(preferences, TRASH_VIEW_SCOPE),
    setTrashViewDensity,
  };
}
