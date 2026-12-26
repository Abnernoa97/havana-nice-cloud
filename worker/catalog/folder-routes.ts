import { folderParentChangeError, buildFolderReorderProjection, nextFolderSiblingOrder, buildFolderGroupProjection, normalizeFolderCreateInput, normalizeFolderUpdateInput, normalizeFolderGroupKeys, buildFolderReparentProjection, compareFolderDisplayOrder } from '../folder-validation';
import type { FolderRecord } from '../contracts/records';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleFolderRoutes(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region folder-http
    if (url.pathname === '/api/folders') {
      const store = googleStore(env);

      if (request.method === 'GET') {
        return json({
          folders: await store.listFolders(),
        });
      }

      if (request.method === 'POST') {
        const body = await request.json().catch(() => null) as {
          name?: string;
          parentKey?: string | null;
        } | null;

        const { name, parentKey } = normalizeFolderCreateInput(body);

        if (!name) {
          return json({ error: 'folder_name_required' }, { status: 400 });
        }

        // One authoritative folder snapshot covers parent validation and order.
        const folders = await store.listFolders();
        if (parentKey && !folders.some((folder) => folder.key === parentKey)) {
          return json({ error: 'parent_folder_not_found' }, { status: 400 });
        }

        const record: FolderRecord = {
          key: crypto.randomUUID(),
          name,
          parentKey,
          createdAt: new Date().toISOString(),
          sortOrder: nextFolderSiblingOrder(folders, parentKey),
        };

        await store.registerFolder(record);
        return json({ folder: record }, { status: 201 });
      }
    }

    if (url.pathname === '/api/folders/update' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        key?: unknown;
        name?: unknown;
        parentKey?: unknown;
      } | null;

      const key = typeof body?.key === 'string' ? body.key.trim() : '';
      if (!key) {
        return json({ error: 'folder_key_required' }, { status: 400 });
      }

      const store = googleStore(env);
      const folders = await store.listFolders();
      const existing = folders.find((folder) => folder.key === key);

      if (!existing) {
        return json({ error: 'folder_not_found' }, { status: 404 });
      }

      const { name, parentKey, hasParentKey } = normalizeFolderUpdateInput(body, existing);
      if (!name) {
        return json({ error: 'folder_name_required' }, { status: 400 });
      }

      const parentError = folderParentChangeError(key, parentKey, folders);
      if (parentError) {
        return json({ error: parentError }, { status: 400 });
      }

      const { updated, parentChanged, updates } = buildFolderReparentProjection(
        existing, name, parentKey, hasParentKey, folders, compareFolderDisplayOrder,
      );

      if (parentChanged) {
        await store.updateFolders(updates);
      } else {
        await store.updateFolder(updated);
      }

      return json({ folder: updated });
    }

    if (url.pathname === '/api/folders/reorder' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        parentKey?: unknown;
        orderedKeys?: unknown;
      } | null;

      const store = googleStore(env);
      const folders = await store.listFolders();
      const updated = buildFolderReorderProjection(body, folders);
      if (!updated) {
        return json({ error: 'invalid_folder_order' }, { status: 400 });
      }

      await store.updateFolders(updated);
      return json({ folders: updated });
    }

    if (url.pathname === '/api/folders/group' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        sourceKey?: unknown;
        targetKey?: unknown;
        orderedKeys?: unknown;
      } | null;

      const { sourceKey, targetKey } = normalizeFolderGroupKeys(body);

      if (!sourceKey || !targetKey || sourceKey === targetKey) {
        return json({ error: 'invalid_folder_group' }, { status: 400 });
      }

      const store = googleStore(env);
      const folders = await store.listFolders();
      const source = folders.find((folder) => folder.key === sourceKey);
      const target = folders.find((folder) => folder.key === targetKey);

      if (!source || !target) {
        return json({ error: 'folder_not_found' }, { status: 404 });
      }

      if (source.parentKey !== target.parentKey) {
        return json({ error: 'folders_must_share_parent' }, { status: 409 });
      }

      const wrapperDraft: FolderRecord = {
        key: crypto.randomUUID(),
        name: 'Nueva carpeta',
        parentKey: source.parentKey,
        createdAt: new Date().toISOString(),
      };
      const grouping = buildFolderGroupProjection(
        folders, source, target, body?.orderedKeys, wrapperDraft, compareFolderDisplayOrder,
      );

      await store.updateFolders(grouping.updates);
      return json({
        folder: grouping.folder,
        children: grouping.children,
      }, { status: 201 });
    }

    if (url.pathname === '/api/folders/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { key?: unknown } | null;
      const key = typeof body?.key === 'string' ? body.key.trim() : '';

      if (!key) {
        return json({ error: 'folder_key_required' }, { status: 400 });
      }

      const store = googleStore(env);
      const folders = await store.listFolders();
      const rootFolder = folders.find((folder) => folder.key === key);

      if (!rootFolder) {
        return json({ error: 'folder_not_found' }, { status: 404 });
      }

      // A connected storage account can remain available for capacity/uploads even
      // when its old imported Google Drive root is removed from the HAVANA NICE CLOUD
      // gallery. Deleting this folder is therefore a logical gallery operation only.
      const deleteKeys = new Set<string>([key]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const folder of folders) {
          if (folder.parentKey && deleteKeys.has(folder.parentKey) && !deleteKeys.has(folder.key)) {
            deleteKeys.add(folder.key);
            changed = true;
          }
        }
      }

      const media = await store.listMedia('folder-delete');
      const affectedMediaKeys = media
        .filter((item) => item.folderKey !== null && deleteKeys.has(item.folderKey))
        .map((item) => item.key);

      // A Durable Object trash batch is capped at 500 records. Deleting all
      // folders after just the first batch would orphan any remaining media.
      // Process large folders over repeatable requests, and never remove their
      // structure until every visible media record has reached the recycle bin.
      const pendingBatch = affectedMediaKeys.length > 500
        ? affectedMediaKeys.slice(0, 250)
        : affectedMediaKeys;
      const trashed = pendingBatch.length
        ? await store.trashMediaFast(
            pendingBatch,
            new Date().toISOString(),
            true,
          )
        : [];
      const trashedKeys = trashed.map((item) => item.key);

      if (trashedKeys.length !== pendingBatch.length) {
        // Fail closed: leave the folder tree intact for a safe retry/reconcile.
        return json({
          ok: false,
          error: 'folder_trash_incomplete',
          trashedMediaKeys: trashedKeys,
          remaining: Math.max(0, affectedMediaKeys.length - trashedKeys.length),
        }, { status: 409 });
      }

      if (affectedMediaKeys.length > pendingBatch.length) {
        // Older frontends correctly treat ok:false as an error rather than
        // incorrectly announcing that the folder has been deleted.
        return json({
          ok: false,
          partial: true,
          trashedMediaKeys: trashedKeys,
          remaining: affectedMediaKeys.length - trashedKeys.length,
        }, { status: 202 });
      }

      // Persist logical Drive-folder exclusions BEFORE removing their
      // gallery records. This protects manual and future background sync.
      await store.markDriveFoldersHidden(
        folders.filter((folder) => deleteKeys.has(folder.key)),
      );
      await store.deleteFolders([...deleteKeys]);

      return json({
        ok: true,
        deletedFolderKeys: [...deleteKeys],
        trashedMediaKeys: trashedKeys,
        remaining: 0,
      });
    }

// endregion folder-http
    return null;
}

