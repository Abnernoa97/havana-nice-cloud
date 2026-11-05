/** Device-only preferences for each gallery location. They never modify the
 * catalog, remote Drive folders, media, offline caches or browser history. */
export type GalleryViewDensity = 0 | 1 | 2 | 3;
export type GalleryViewPreferences = Record<string, GalleryViewDensity>;

export const GALLERY_VIEW_STORAGE_KEY = 'hn-cloud-gallery-view-by-folder-v1';
export const DEFAULT_GALLERY_DENSITY: GalleryViewDensity = 2; // Mediana
export const TRASH_VIEW_SCOPE = 'trash';

export function galleryViewScope(folderKey: string | null): string {
  return folderKey === null ? 'root' : `folder:${folderKey}`;
}

function validDensity(value: unknown): value is GalleryViewDensity {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

export function galleryDensityFor(
  preferences: GalleryViewPreferences,
  scope: string,
): GalleryViewDensity {
  const value = Object.hasOwn(preferences, scope) ? preferences[scope] : undefined;
  return validDensity(value) ? value : DEFAULT_GALLERY_DENSITY;
}

export function updateGalleryDensity(
  preferences: GalleryViewPreferences,
  scope: string,
  density: GalleryViewDensity,
): GalleryViewPreferences {
  if (!validDensity(density) || galleryDensityFor(preferences, scope) === density) return preferences;
  return { ...preferences, [scope]: density };
}

export interface GalleryViewStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readGalleryViewPreferences(storage: Pick<GalleryViewStorage, 'getItem'> | null): GalleryViewPreferences {
  if (!storage) return {};
  try {
    const raw = storage.getItem(GALLERY_VIEW_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const entries = Object.entries(parsed).filter(([scope, density]) =>
      (scope === 'root' || scope === TRASH_VIEW_SCOPE || scope.startsWith('folder:')) &&
      validDensity(density),
    );
    return Object.fromEntries(entries) as GalleryViewPreferences;
  } catch {
    // Private browsing or blocked localStorage: preferences remain in memory.
    return {};
  }
}

export function writeGalleryViewPreferences(
  storage: Pick<GalleryViewStorage, 'setItem'> | null,
  preferences: GalleryViewPreferences,
): void {
  if (!storage) return;
  try {
    storage.setItem(GALLERY_VIEW_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Display density must never block gallery navigation on a full/quotaed phone.
  }
}
