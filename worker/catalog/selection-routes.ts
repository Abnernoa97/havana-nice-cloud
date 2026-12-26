import type { MediaRecord } from '../../src/services/media-types';
import { nextFolderSiblingOrder } from '../folder-validation';
import { normalizeMediaGroupRequest, normalizeMediaMoveRequest, validateMediaGroupCatalog } from '../media-selection';
import type { FolderRecord } from '../contracts/records';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleSelectionRoutes(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region selection-http
    if (url.pathname === '/api/media/group' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        keys?: unknown;
        targetKey?: unknown;
      } | null;

      const parsed = normalizeMediaGroupRequest(body);
      if (!parsed) {
        return json({ error: 'invalid_media_group' }, { status: 400 });
      }
      const { keys, targetKey } = parsed;

      const store = googleStore(env);
      const sourceItems = (await Promise.all(keys.map((key) => store.getMedia(key))))
        .filter((item): item is MediaRecord => Boolean(item && !item.trashedAt));
      const target = await store.getMedia(targetKey);

      const catalogValidation = validateMediaGroupCatalog(keys, sourceItems, target);
      if ('error' in catalogValidation) {
        return json({ error: catalogValidation.error }, { status: catalogValidation.status });
      }
      const { parentKey } = catalogValidation;

      const folders = await store.listFolders();


      const folder: FolderRecord = {
        key: crypto.randomUUID(),
        name: 'Nueva carpeta',
        parentKey,
        createdAt: new Date().toISOString(),
        sortOrder: nextFolderSiblingOrder(folders, parentKey),
      };

      await store.registerFolder(folder);

      const moveKeys = [...keys, targetKey];
      const items = await store.moveMedia(moveKeys, folder.key);

      if (items.length !== moveKeys.length) {
        await store.deleteFolders([folder.key]);
        return json({ error: 'media_group_move_failed' }, { status: 500 });
      }

      return json({ folder, items }, { status: 201 });
    }

    if (url.pathname === '/api/media/move' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        keys?: unknown;
        folderKey?: unknown;
      } | null;

      const parsed = normalizeMediaMoveRequest(body);
      if (!parsed) {
        return json({ error: 'invalid_media_selection' }, { status: 400 });
      }
      const { keys, folderKey } = parsed;

      const store = googleStore(env);

      // SQL07C: canonical destination lookup, never enumerate unrelated folders.
      if (folderKey && !await store.getFolder(folderKey)) {
        return json({ error: 'folder_not_found' }, { status: 400 });
      }

      const items = await store.moveMedia(keys, folderKey);

      if (!items.length) {
        return json({ error: 'media_not_found' }, { status: 404 });
      }

      return json({ items });
    }

// endregion selection-http
    return null;
}

