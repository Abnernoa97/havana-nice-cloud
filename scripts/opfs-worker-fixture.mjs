// Synthetic dedicated-Web-Worker OPFS verification for localhost CI only.
// Never bundled into the PWA; never reads app files, private Drive or existing
// OPFS directories. Only its unique temporary folder is created and removed.
self.onmessage = async event => {
  if (event.data?.run !== true) return;
  const dirName = 'hn-opfs-worker-probe-' + crypto.randomUUID();
  const result = {
    dedicatedWorker: typeof Window === 'undefined' && typeof WorkerGlobalScope !== 'undefined',
    syncHandleSupported: false,
    bytesWritten: 0,
    bytesRead: 0,
    readbackExact: false,
    deleted: false,
    success: false,
    error: null,
  };
  const bytes = Uint8Array.from([3, 7, 11, 19, 23, 43, 71, 101, 127, 151, 199, 251]);
  let root = null;
  let dirCreated = false;
  try {
    root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle(dirName, {create:true});
    dirCreated = true;
    const file = await directory.getFileHandle('worker-test.bin', {create:true});
    result.syncHandleSupported = typeof file.createSyncAccessHandle === 'function';
    if (result.syncHandleSupported) {
      const handle = await file.createSyncAccessHandle();
      try {
        handle.truncate(0);
        result.bytesWritten = handle.write(bytes, {at:0});
        handle.flush();
      } finally {
        handle.close();
      }
    } else {
      const writable = await file.createWritable();
      try {
        await writable.write(bytes);
        await writable.close();
        result.bytesWritten = bytes.length;
      } catch (error) {
        await writable.abort().catch(() => {});
        throw error;
      }
    }
    const readback = new Uint8Array(await (await file.getFile()).arrayBuffer());
    result.bytesRead = readback.length;
    result.readbackExact = readback.length === bytes.length &&
      readback.every((value,index) => value === bytes[index]);
  } catch (error) {
    result.error = String(error?.name || error).slice(0,60);
  } finally {
    if (root && dirCreated) {
      try {
        await root.removeEntry(dirName, {recursive:true});
        try {
          await root.getDirectoryHandle(dirName);
        } catch (error) {
          result.deleted = error?.name === 'NotFoundError';
        }
      } catch (error) {
        result.error = 'cleanup-failed';
      }
    }
  }
  result.success = result.dedicatedWorker && result.bytesWritten === bytes.length &&
    result.readbackExact && result.deleted && !result.error;
  self.postMessage(result);
};
