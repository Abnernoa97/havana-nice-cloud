/**
 * AUDIO folder metadata only. Distinct from gallery folders and Google Drive
 * file paths. No media records, actual Drive files or offline cache writes.
 */
export const AUDIO_FOLDER_PREFIX = 'audio-folder:';
export const AUDIO_FOLDER_NAME_PREFIX = 'audio-folder-name:';

export interface AudioFolderRecord {
  key: string;
  name: string;
  parentKey?: string | null;
  createdAt: string;
  /** Existing private gallery photo ID; never a copied image. */
  coverMediaKey?: string | null;
}

/** Reject untrusted, empty, path-like and overly long folder names. */
export function normalizeAudioFolderName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // Reject control characters BEFORE collapsing whitespace: never hide newlines.
  if (/[\u0000-\u001f\u007f]/u.test(value)) return null;
  const name = value.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 64 || /[\/\\\u0000-\u001f\u007f]/u.test(name)) return null;
  return name;
}

/** One case-insensitive index per logical name; safe for concurrent requests. */
export function audioFolderNameIndexKey(name: string, parentKey: string | null = null): string {
  // Preserve the existing root index so previously created folders are found.
  return AUDIO_FOLDER_NAME_PREFIX + (parentKey ? parentKey + ':' : '') + name.toLowerCase();
}


/** Pure descendant closure shared by cycle prevention and safe folder deletion. */
export function audioFolderSubtreeKeys(rootKey: string, folders: readonly AudioFolderRecord[]): Set<string> {
  const keys = new Set<string>([rootKey]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const folder of folders) {
      if (!folder.parentKey || !keys.has(folder.parentKey) || keys.has(folder.key)) continue;
      keys.add(folder.key);
      changed = true;
    }
  }
  return keys;
}
