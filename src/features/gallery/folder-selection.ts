import type { FolderRecord } from '../../services/folder-types';

/** A destination is valid only when it cannot create a cycle or a no-op. */
export function canMoveSelectedFolder(folders: FolderRecord[], sourceKey: string, parentKey: string | null): boolean {
  const source = folders.find(folder => folder.key === sourceKey);
  if (!source || source.parentKey === parentKey || sourceKey === parentKey) return false;
  const seen = new Set([sourceKey]);
  let cursor = parentKey;
  while (cursor !== null) {
    if (seen.has(cursor)) return false;
    seen.add(cursor);
    const folder = folders.find(entry => entry.key === cursor);
    if (!folder) return false;
    cursor = folder.parentKey;
  }
  return true;
}

export function parentFolderScope(folders: FolderRecord[], scope: string | null): string | null | undefined {
  if (scope === null) return undefined;
  return folders.find(folder => folder.key === scope)?.parentKey;
}

export function isFolderCenter(rect: {left:number;top:number;width:number;height:number} | undefined, x: number, y: number): boolean {
  return Boolean(rect && rect.width > 0 && rect.height > 0 &&
    x > rect.left + rect.width * .22 && x < rect.left + rect.width * .78 &&
    y > rect.top + rect.height * .18 && y < rect.top + rect.height * .82);
}
