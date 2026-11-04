// HAVANA CLOUD 3 — optional semantic image search (CLIP).
// Runs only after the user requests indexing/search. No relationship to
// existing Smart Offline Sync, image fingerprint worker or Google Drive writes.
import {
  AutoProcessor, AutoTokenizer, CLIPVisionModelWithProjection,
  CLIPTextModelWithProjection, RawImage, env,
} from '@huggingface/transformers';

const MODEL = 'Xenova/clip-vit-base-patch32';
const MODEL_REV = 'clip-vit-base-patch32-q4-v2';
// Android WebView: one WASM thread avoids attempting unsupported shared-memory workers.
const wasmBackend = env.backends.onnx.wasm;
if (wasmBackend) {
  wasmBackend.numThreads = 1;
  wasmBackend.proxy = false;
  // Never dynamically import executable ONNX modules from a third-party CDN.
  // The Vite postbuild stages exact matching runtime assets on our origin.
  wasmBackend.wasmPaths = new URL('/ort/', self.location.origin).href;
}
const DB_NAME = 'hn_semantic_visual_search_v1';
const TABLE = 'vectors';
const FEEDBACK_TABLE = 'feedback';

type CatalogEntry = {
  key: string; name: string; mimeType: string; size: number;
  uploadedAt?: string; md5Checksum?: string | null; driveModifiedAt?: string | null;
};
type Request =
  | { type: 'status'; items: CatalogEntry[] }
  | { type: 'index'; items: CatalogEntry[] }
  | { type: 'search'; items: CatalogEntry[]; query: string; image?: Blob }
  | { type: 'clear' };
type Stored = {
  id: string; version: string; vector: Int8Array; kind: 'image' | 'poster';
};
type Feedback = { id: string; positive: string[]; negative: string[] };
type Reply =
  | { type: 'status'; ready: number; total: number }
  | { type: 'progress'; done: number; total: number; available: number; skipped: number; perMinute: number }
  | { type: 'telemetry'; metric: 'semanticLocalThumbnail' | 'semanticOnlineThumbnail' | 'semanticEdgeHit' | 'semanticEdgeMiss' | 'semanticFailedThumbnail' }
  | { type: 'stage'; message: string }
  | { type: 'results'; results: Array<{ key: string; score: number; kind: string }>; queryId: string; feedback: Record<string, 'positive' | 'negative'> }
  | { type: 'complete'; indexed: number; skipped: number; total: number }
  | { type: 'cleared' }
  | { type: 'error'; message: string; code?: string; detail?: string };
function send(message: Reply) { self.postMessage(message); }
function diagnostic(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error);
  // No stack, URL parameters, cookies, model requests or file names are sent out.
  const detail = raw.replace(/https?:\/\/[^\s\x22\x27]+/g, '[URL]').slice(0, 220);
  const lower = raw.toLowerCase();
  const code = /local_runtime_asset_unavailable|local_runtime_network_error/.test(lower) ? 'LOCAL_RUNTIME_ASSET'
    : /fetch|network|cors|failed to load|http/.test(lower) ? 'NETWORK_OR_MODEL_DOWNLOAD'
    : /memory|allocation|out of bounds|oom/.test(lower) ? 'MEMORY_LIMIT'
    : /wasm|webassembly|runtime|ort/.test(lower) ? 'WASM_RUNTIME'
    : /missing|not found|404|unauthorized|403/.test(lower) ? 'MODEL_FILE'
    : 'MODEL_INITIALIZATION';
  return { code, detail: detail || 'Sin detalles adicionales del motor.' };
}
function versionOf(x: CatalogEntry) {
  return [MODEL_REV, x.size, x.mimeType, x.md5Checksum || '', x.driveModifiedAt || ''].join('|');
}
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TABLE)) db.createObjectStore(TABLE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(FEEDBACK_TABLE)) db.createObjectStore(FEEDBACK_TABLE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function txResult<T>(db: IDBDatabase, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>, table = TABLE): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(table, mode);
    const request = action(tx.objectStore(table));
    let value: T;
    request.onsuccess = () => { value = request.result; };
    tx.oncomplete = () => resolve(value);
    tx.onabort = tx.onerror = () => reject(tx.error || new Error('index_db_failed'));
  });
}
function recordId(key: string) { return MODEL_REV + ':' + key; }
const put = (db: IDBDatabase, record: Stored) =>
  txResult<IDBValidKey>(db, 'readwrite', (store) => store.put(record));
const getAll = (db: IDBDatabase) =>
  txResult<Stored[]>(db, 'readonly', (store) => store.getAll());
const getFeedback = (db: IDBDatabase, id: string) =>
  txResult<Feedback | undefined>(db, 'readonly', (store) => store.get(id), FEEDBACK_TABLE);
function clear(db: IDBDatabase): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([TABLE, FEEDBACK_TABLE], 'readwrite');
    tx.objectStore(TABLE).clear();
    tx.objectStore(FEEDBACK_TABLE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('index_db_clear_failed'));
  });
}

function normalize(values: Float32Array | number[]): Int8Array {
  const x = Array.from(values);
  const norm = Math.sqrt(x.reduce((sum, v) => sum + v * v, 0));
  if (!norm || !Number.isFinite(norm)) throw new Error('invalid_visual_embedding');
  return Int8Array.from(x.map((v) => Math.max(-127, Math.min(127, Math.round(127 * v / norm)))));
}
function similarity(a: Int8Array, b: Int8Array) {
  if (a.length !== b.length) return -1;
  let dot = 0, n1 = 0, n2 = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    n1 += a[i] * a[i];
    n2 += b[i] * b[i];
  }
  return n1 && n2 ? dot / Math.sqrt(n1 * n2) : -1;
}
let visionPromise: Promise<{ model: Awaited<ReturnType<typeof CLIPVisionModelWithProjection.from_pretrained>>; processor: Awaited<ReturnType<typeof AutoProcessor.from_pretrained>> }> | null = null;
let textPromise: Promise<{ model: Awaited<ReturnType<typeof CLIPTextModelWithProjection.from_pretrained>>; tokenizer: Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>> }> | null = null;
async function verifySameOriginRuntime(): Promise<void> {
  // Verify exact MIME for the dynamic JS module. A 200 text/html response
  // indicates the SPA fallback, not a real runnable local ONNX module.
  for (const filename of ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) {
    const url = new URL('/ort/' + filename, self.location.origin);
    let response: Response;
    try {
      response = await fetch(url, { method: 'HEAD', credentials: 'same-origin', cache: 'no-store' });
    } catch {
      throw new Error('local_runtime_network_error: ' + filename);
    }
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || contentType.includes('text/html')) {
      throw new Error('local_runtime_asset_unavailable: ' + filename + ' HTTP ' + response.status);
    }
  }
}
async function visionReady() {
  if (!visionPromise) {
    send({ type: 'stage', message: 'Verificando motor WASM alojado en HAVANA CLOUD…' });
    visionPromise = (async () => {
      await verifySameOriginRuntime();
      send({ type: 'stage', message: 'Preparando modelo visual local (primera vez: descarga grande)…' });
      const processor = await AutoProcessor.from_pretrained(MODEL);
      const model = await CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: 'q4', device: 'wasm' });
      return { model, processor };
    })().catch((error) => {
      visionPromise = null;
      throw new Error('semantic_model_unavailable: ' +
        (error instanceof Error ? error.message : String(error)));
    });
  }
  return visionPromise;
}
async function textReady() {
  if (!textPromise) {
    send({ type: 'stage', message: 'Preparando comprensión de texto local…' });
    textPromise = (async () => {
      const tokenizer = await AutoTokenizer.from_pretrained(MODEL);
      const model = await CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm' });
      return { model, tokenizer };
    })().catch((error) => { textPromise = null; throw error; });
  }
  return textPromise;
}
async function imageEmbedding(blob: Blob): Promise<Int8Array> {
  // Decode errors belong to the individual thumbnail; model failures do not.
  const image = await RawImage.fromBlob(blob);
  const { model, processor } = await visionReady();
  try {
    const inputs = await processor(image);
    const output = await model(inputs);
    return normalize(output.image_embeds.data as Float32Array);
  } catch (error) {
    throw new Error('semantic_model_inference_failed: ' +
      (error instanceof Error ? error.message : String(error)));
  }
}
async function textEmbedding(query: string): Promise<Int8Array> {
  const { model, tokenizer } = await textReady();
  const inputs = tokenizer([query], { padding: true, truncation: true });
  const output = await model(inputs);
  return normalize(output.text_embeds.data as Float32Array);
}
async function status(items: CatalogEntry[]) {
  const db = await openDb();
  try {
    const versions = new Map(items.map((item) => [recordId(item.key), versionOf(item)]));
    let ready = 0;
    for (const record of await getAll(db)) {
      if (versions.get(record.id) === record.version) ready++;
    }
    send({ type: 'status', ready, total: items.length });
  } finally { db.close(); }
}
type OfflineThumbnails = { cache: Cache; keys: Set<string> };
/**
 * Read-only reuse of Smart Offline Sync receipts. An older cached thumbnail
 * is never used unless its saved Drive version matches this catalog entry.
 * No cache/IndexedDB records are changed, deleted or reset by visual search.
 */
async function verifiedOfflineThumbnails(items: CatalogEntry[]): Promise<OfflineThumbnails | null> {
  try {
    const db = await new Promise<IDBDatabase | null>((resolve) => {
      const request = indexedDB.open('hn-cloud-private-offline-v1');
      // If Smart Offline Sync was never enabled, do not create its database.
      request.onupgradeneeded = () => { request.transaction?.abort(); };
      request.onerror = request.onblocked = () => resolve(null);
      request.onsuccess = () => resolve(request.result);
    });
    if (!db) return null;
    let receipts: Array<{ id: string; url: string; version: string }>;
    try {
      if (!db.objectStoreNames.contains('files')) return null;
      receipts = await txResult<Array<{ id: string; url: string; version: string }>>(
        db, 'readonly', (store) => store.getAll(), 'files',
      );
    } finally { db.close(); }
    const expected = new Map(
      items.filter((item) => item.mimeType.startsWith('image/')).map((item) => [
        'thumbnail:' + item.key, {
          key: item.key,
          url: '/api/media/' + encodeURIComponent(item.key) + '/thumbnail',
          version: item.driveModifiedAt || item.uploadedAt || '1',
        },
      ]),
    );
    const keys = new Set<string>();
    for (const receipt of receipts) {
      const candidate = expected.get(receipt.id);
      if (candidate && receipt.url === candidate.url && receipt.version === candidate.version) {
        keys.add(candidate.key);
      }
    }
    if (!keys.size) return null;
    return { cache: await caches.open('hn-cloud-private-photos-v1'), keys };
  } catch {
    // Unsupported IndexedDB/Cache Storage in older WebViews: network fallback.
    return null;
  }
}
async function fetchThumbnail(item: CatalogEntry, offline: OfflineThumbnails | null): Promise<Blob> {
  const path = '/api/media/' + encodeURIComponent(item.key) + '/thumbnail';
  if (offline?.keys.has(item.key)) {
    try {
      const response = await offline.cache.match(path);
      if (response?.ok) {
        const blob = await response.blob();
        if (blob.type.startsWith('image/') && blob.size <= 12 * 1024 * 1024) {
          send({ type: 'telemetry', metric: 'semanticLocalThumbnail' });
          return blob;
        }
      }
    } catch { /* A missing/evicted receipt falls back to the live thumbnail. */ }
  }
  // Record actual HTTP thumbnail fetches separately from cached local copies.
  // No photo names, IDs or file contents ever leave this worker as telemetry.
  send({ type: 'telemetry', metric: 'semanticOnlineThumbnail' });
  const response = await fetch(path, { credentials: 'same-origin', cache: 'force-cache' });
  if (!response.ok) {
    send({ type: 'telemetry', metric: 'semanticFailedThumbnail' });
    throw new Error('thumbnail_unavailable');
  }
  const edgeStatus = response.headers.get('x-hn-thumbnail-cache');
  if (edgeStatus === 'HIT') send({ type: 'telemetry', metric: 'semanticEdgeHit' });
  else if (edgeStatus === 'MISS') send({ type: 'telemetry', metric: 'semanticEdgeMiss' });
  const blob = await response.blob();
  if (!blob.type.startsWith('image/') || blob.size > 12 * 1024 * 1024) {
    throw new Error('unsupported_thumbnail');
  }
  return blob;
}
async function index(items: CatalogEntry[]) {
  const db = await openDb();
  let available = 0, skipped = 0, done = 0;
  const startedAt = performance.now();
  try {
    // Reuse previously committed visual vectors; never analyze them twice.
    const versions = new Map(items.map((item) => [recordId(item.key), versionOf(item)]));
    const readyKeys = new Set(
      (await getAll(db)).filter((record) => versions.get(record.id) === record.version).map((record) => record.id),
    );
    available = readyKeys.size;
    const offline = await verifiedOfflineThumbnails(items);
    // Prefetch no more than three small posters while one image is being
    // inferred. Inference itself stays strictly sequential on a single WASM
    // thread, protecting Android memory and the responsive gallery.
    // Existing vectors are reused without fetching anything.
    for (let offset = 0; offset < items.length; offset += 3) {
      const batch = items.slice(offset, offset + 3);
      const preparations = batch.map(async (item) => {
        try {
          if (readyKeys.has(recordId(item.key))) return { cached: true as const };
          return { cached: false as const, blob: await fetchThumbnail(item, offline) };
        } catch {
          return { cached: false as const, blob: null };
        }
      });
      for (let pos = 0; pos < batch.length; pos++) {
        const item = batch[pos];
        const prepared = await preparations[pos];
        if (prepared.cached) {
          // Already included in the initial ready total.
        } else if (!prepared.blob) {
          skipped++;
        } else {
          try {
            const vector = await imageEmbedding(prepared.blob);
            await put(db, {
              id: recordId(item.key), version: versionOf(item), vector,
              kind: item.mimeType.startsWith('video/') ? 'poster' : 'image',
            });
            available++;
            readyKeys.add(recordId(item.key));
          } catch (error) {
            if (String(error).includes('semantic_model_unavailable') ||
                String(error).includes('semantic_model_inference_failed')) {
              send({ type: 'error',
                message: 'No se pudo iniciar el modelo visual. La galería y las fotos offline están a salvo.',
                ...diagnostic(error) });
              return;
            }
            skipped++;
          }
        }
        done++;
        if (done % 4 === 0 || done === items.length) {
          const elapsedMinutes = Math.max(0.001, (performance.now() - startedAt) / 60000);
          send({ type: 'progress', done, total: items.length, available, skipped,
            perMinute: Math.max(0, Math.round(done / elapsedMinutes)) });
        }
      }
    }
    send({ type: 'complete', indexed: available, skipped, total: items.length });
  } finally { db.close(); }
}
// CLIP embeds reference images and text in the same joint space.
function informativeInstruction(query: string): string {
  const trimmed = query.trim();
  // A generic command adds no visual detail; keep the reference embedding
  // alone rather than reducing relevance with text about "similar photos".
  if (/^(?:(?:busca|búscame|encuentra|muestra|quiero)\s+)?(?:(?:fotos?|imágenes?)\s+)?(?:parecid[ao]s?|similares|relacionad[ao]s?)(?:\s+(?:a|con)\s+(?:esta|la)\s+(?:foto|imagen))?[\s.!?]*$/i.test(trimmed)) return '';
  return trimmed;
}
async function feedbackId(query: string, image?: Blob): Promise<string> {
  const text = query.trim().toLocaleLowerCase('es-MX').replace(/\s+/g, ' ');
  if (!image) return 'text:' + text;
  // A small local fingerprint reliably identifies a repeated photo reference.
  const prefix = await image.slice(0, 256 * 1024).arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', prefix);
  const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return 'image:' + image.size + ':' + hex + ':' + text;
}
async function search(items: CatalogEntry[], query: string, image?: Blob) {
  if (!image && !query.trim()) throw new Error('Escribe una descripción o selecciona una imagen.');
  const db = await openDb();
  try {
    const instruction = image ? informativeInstruction(query) : query.trim();
    const queryId = await feedbackId(instruction, image);
    const visualVector = image ? await imageEmbedding(image) : null;
    const textVector = instruction ? await textEmbedding(instruction.slice(0, 240)) : null;
    const vector = visualVector && textVector
      ? normalize(Array.from(visualVector, (value, i) => value * 0.8 + textVector[i] * 0.2))
      : (visualVector ?? textVector!);
    const versions = new Map(items.map((item) => [recordId(item.key), versionOf(item)]));
    const valid = (await getAll(db)).filter((entry) => entry.version === versions.get(entry.id));
    const feedback = await getFeedback(db, queryId) ?? { id: queryId, positive: [], negative: [] };
    const positives = new Set(feedback.positive);
    const negatives = new Set(feedback.negative);
    const good = valid.filter((entry) => positives.has(entry.id.slice(MODEL_REV.length + 1)));
    const bad = valid.filter((entry) => negatives.has(entry.id.slice(MODEL_REV.length + 1)));
    // Relevance feedback: Rocchio-style adjustment in existing CLIP space.
    // No model training, upload or change to saved image vectors.
    const tunedVector = good.length || bad.length ? normalize(Array.from(vector, (value, i) => {
      const plus = good.length ? good.reduce((sum, entry) => sum + entry.vector[i], 0) / good.length : 0;
      const minus = bad.length ? bad.reduce((sum, entry) => sum + entry.vector[i], 0) / bad.length : 0;
      return value + 0.30 * plus - 0.20 * minus;
    })) : vector;
    const results = valid
      .map((entry) => {
        const key = entry.id.slice(MODEL_REV.length + 1);
        return {
          key,
          score: similarity(tunedVector, entry.vector) + (positives.has(key) ? 0.04 : 0),
          kind: entry.kind,
        };
      })
      .filter((entry) => entry.score > -1)
      .sort((a, b) => b.score - a.score)
      // Preserve a fixed top-40 relevance window before removing explicitly
      // rejected files. Otherwise 20 rejected photos simply pull 20 more
      // weak matches into the screen.
      .slice(0, 40)
      .filter((entry) => !negatives.has(entry.key));
    const votes: Record<string, 'positive' | 'negative'> = {};
    feedback.positive.forEach((key) => { votes[key] = 'positive'; });
    feedback.negative.forEach((key) => { votes[key] = 'negative'; });
    send({ type: 'results', results, queryId, feedback: votes });
  } finally { db.close(); }
}

// Serialize inference requests. Feedback writes are handled independently by
// the page so leaving to view an album cannot interrupt their persistence.
let commandQueue: Promise<void> = Promise.resolve();
self.onmessage = (event: MessageEvent<Request>) => {
  const command = event.data;
  commandQueue = commandQueue.then(async () => {
    if (command.type === 'status') return status(command.items);
    if (command.type === 'index') return index(command.items);
    if (command.type === 'search') return search(command.items, command.query, command.image);
    if (command.type === 'clear') {
      const db = await openDb();
      try { await clear(db); } finally { db.close(); }
      send({ type: 'cleared' });
    }
  }).catch((error) => {
    send({ type: 'error', message: 'No se pudo completar la operación local.', ...diagnostic(error) });
  });
};
