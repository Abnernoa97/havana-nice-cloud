/**
 * OPFS video proof-of-capability. NOT imported into the live application.
 * Inspection is read-only. The synthetic byte probe runs only on explicit call.
 * Never reads Drive, photos, video files, Cache Storage or IndexedDB.
 */
export interface VideoOpfsStorage {
  getDirectory?: () => Promise<FileSystemDirectoryHandle>;
  estimate?: () => Promise<StorageEstimate>;
  persisted?: () => Promise<boolean>;
}
export interface VideoOpfsEnvironment {
  secure?: boolean;
  storage?: VideoOpfsStorage | null;
  /** Injectable only for isolated tests. Real callers use crypto.randomUUID(). */
  nonce?: () => string;
}
export interface VideoOpfsCapabilities {
  secureContext: boolean;
  supported: boolean;
  rootAccessible: boolean;
  usageEstimateBytes: number | null;
  quotaEstimateBytes: number | null;
  remainingEstimateBytes: number | null;
  persistent: boolean | null;
  error: 'insecure' | 'unsupported' | 'inaccessible' | null;
}
export interface VideoOpfsProbeResult {
  success: boolean;
  written: number;
  read: number;
  exact: boolean;
  deleted: boolean;
  error: 'unavailable' | 'io-failed' | 'mismatch' | 'cleanup-failed' | null;
}

function getStorage(environment?: VideoOpfsEnvironment): VideoOpfsStorage | null {
  if (environment && 'storage' in environment) return environment.storage ?? null;
  return typeof navigator !== 'undefined' ? navigator.storage ?? null : null;
}
function secure(environment?: VideoOpfsEnvironment): boolean {
  if (environment && typeof environment.secure === 'boolean') return environment.secure;
  return typeof isSecureContext !== 'undefined' && isSecureContext;
}
function safeBytes(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value : null;
}

/** No writes, network, persistence requests or private file reads. */
export async function inspectVideoOpfs(
  environment?: VideoOpfsEnvironment,
): Promise<VideoOpfsCapabilities> {
  const storage = getStorage(environment);
  const isHttps = secure(environment);
  const supported = isHttps && typeof storage?.getDirectory === 'function';
  const result: VideoOpfsCapabilities = {
    secureContext: isHttps, supported, rootAccessible: false,
    usageEstimateBytes: null, quotaEstimateBytes: null,
    remainingEstimateBytes: null, persistent: null,
    error: !isHttps ? 'insecure' : !supported ? 'unsupported' : null,
  };
  if (isHttps && storage) {
    if (typeof storage.estimate === 'function') {
      try {
        const {usage, quota} = await storage.estimate();
        result.usageEstimateBytes = safeBytes(usage);
        result.quotaEstimateBytes = safeBytes(quota);
        if (result.usageEstimateBytes !== null && result.quotaEstimateBytes !== null) {
          result.remainingEstimateBytes = Math.max(0,
            result.quotaEstimateBytes - result.usageEstimateBytes);
        }
      } catch { /* Browser estimates are optional. */ }
    }
    if (typeof storage.persisted === 'function') {
      try { result.persistent = await storage.persisted() === true; }
      catch { /* Never call persist() from diagnostics. */ }
    }
  }
  if (supported) {
    try {
      await storage!.getDirectory!();
      result.rootAccessible = true;
    } catch { result.error = 'inaccessible'; }
  }
  return result;
}

const TEST_BYTES = new TextEncoder().encode(
  'HAVANA NICE CLOUD - synthetic OPFS compatibility test - v1',
);

/**
 * Only an EXPLICIT invocation writes test bytes to a randomized directory.
 * Finally deletes precisely that directory and confirms absence.
 * A synthetic file is never treated as a saved offline video.
 */
export async function probeVideoOpfs(
  environment?: VideoOpfsEnvironment,
): Promise<VideoOpfsProbeResult> {
  const result: VideoOpfsProbeResult = {
    success: false, written: 0, read: 0, exact: false, deleted: false,
    error: null,
  };
  const storage = getStorage(environment);
  if (!secure(environment) || typeof storage?.getDirectory !== 'function') {
    result.error = 'unavailable';
    return result;
  }
  let nonce: string;
  try {
    nonce = environment?.nonce ? environment.nonce() : crypto.randomUUID();
  } catch {
    result.error = 'unavailable';
    return result;
  }
  if (!/^[a-zA-Z0-9-]{10,90}$/.test(nonce)) {
    result.error = 'unavailable';
    return result;
  }
  const directoryName = 'hn-video-opfs-test-v1-' + nonce;
  let root: FileSystemDirectoryHandle | null = null;
  let created = false;
  try {
    root = await storage.getDirectory();
    const directory = await root.getDirectoryHandle(directoryName, {create: true});
    created = true;
    const handle = await directory.getFileHandle('test.bin', {create: true});
    const writer = await handle.createWritable();
    try {
      await writer.write(TEST_BYTES);
      await writer.close();
    } catch (err) {
      try { await writer.abort(); } catch { /* Always attempt final cleanup. */ }
      throw err;
    }
    result.written = TEST_BYTES.length;
    const file = await handle.getFile();
    const bytes = new Uint8Array(await file.arrayBuffer());
    result.read = bytes.length;
    result.exact = bytes.length === TEST_BYTES.length &&
      bytes.every((value, i) => value === TEST_BYTES[i]);
    if (!result.exact) result.error = 'mismatch';
  } catch {
    if (!result.error) result.error = 'io-failed';
  } finally {
    if (created && root) {
      try {
        await root.removeEntry(directoryName, {recursive: true});
        try {
          await root.getDirectoryHandle(directoryName);
        } catch (err) {
          result.deleted = err instanceof DOMException && err.name === 'NotFoundError';
        }
      } catch { /* Report failed cleanup; do not hide it. */ }
      if (!result.deleted) result.error = 'cleanup-failed';
    }
  }
  result.success = result.exact && result.deleted && result.error === null;
  return result;
}
