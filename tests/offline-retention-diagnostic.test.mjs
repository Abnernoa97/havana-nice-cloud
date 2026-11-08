import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const { inspectOfflineRetention } = await import('../src/offline-retention-diagnostic-test-build.mjs');
const CACHE = 'hn-cloud-private-photos-v1';
const DATABASE = 'hn-cloud-private-offline-v1';
const base = 'https://havana.test';
const photo = { key: 'photoA', mimeType: 'image/jpeg', uploadedAt: '2026-11-04T00:00:00Z' };
const thumbnail = base + '/api/media/photoA/thumbnail';
const preview = base + '/api/media/photoA/preview?v=2026-11-04T00%3A00%3A00Z';
const receipts = [
  { id: 'thumbnail:photoA', url: '/api/media/photoA/thumbnail',
    version: photo.uploadedAt, bytes: 100, verifiedAt: photo.uploadedAt },
  { id: 'preview:photoA', url: '/api/media/photoA/preview?v=2026-11-04T00%3A00%3A00Z',
    version: photo.uploadedAt, bytes: 500, verifiedAt: photo.uploadedAt },
];

const globalKeys = ['window','indexedDB','caches','navigator','location','matchMedia'];
async function runLab({ cacheExists = true, keys = [thumbnail, preview],
  dbExists = true, rows = receipts, persisted = false } = {}) {
  const descriptors = new Map(globalKeys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const actions = [];
  const cache = {
    async keys() { actions.push('photo-cache-read'); return keys.map(url => new Request(url)); },
    async put() { throw Error('diagnostic must not write Cache Storage'); },
    async delete() { throw Error('diagnostic must not delete photo cache entry'); },
  };
  const db = {
    objectStoreNames: { contains(name) { return name === 'meta' || name === 'files'; } },
    close() {},
    transaction(name, mode) {
      assert.equal(name, 'files');
      assert.equal(mode, 'readonly');
      return {
        objectStore(name2) {
          assert.equal(name2, 'files');
          return { getAll() {
            const req = { result: rows, onsuccess: null, onerror: null };
            queueMicrotask(() => req.onsuccess?.({target:req}));
            return req;
          } };
        },
      };
    },
  };
  const mock = {
    window: {},
    indexedDB: {
      async databases() { return dbExists ? [{name:DATABASE}] : []; },
      open(name, version) {
        assert.equal(name, DATABASE);
        assert.equal(version, 1);
        const req = {result:db, onsuccess:null,onupgradeneeded:null,onerror:null};
        queueMicrotask(() => req.onsuccess?.({target:req}));
        return req;
      },
    },
    caches: {
      async keys() { actions.push('list-cache-names'); return cacheExists ? [CACHE] : []; },
      async open(name) {
        assert.equal(name, CACHE);
        assert.equal(cacheExists, true, 'must not create a missing cache');
        return cache;
      },
      async delete() { throw Error('diagnostic must not delete a cache'); },
    },
    navigator: {
      userAgent: 'Android Chromium',
      storage: {
        async persisted() { return persisted; },
        async estimate() { return {usage: 1000, quota: 10_000}; },
        async persist() { throw Error('read-only audit must not request persistence'); },
      },
    },
    location: { href: base+'/', origin: base },
    matchMedia: () => ({matches:false}),
  };
  // The real engine checks window.indexedDB as well as global indexedDB.
  // Node's test environment needs both aliases, exactly like the browser.
  mock.window.indexedDB = mock.indexedDB;
  try {
    for(const [key,value] of Object.entries(mock)){
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    const report = await inspectOfflineRetention([photo]);
    return { report, actions };
  } finally {
    for(const [key,descriptor] of descriptors){
      if(descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
}

test('physical cache keys, matching receipts and persistence are counted with zero writes', async () => {
  const { report, actions } = await runLab({ persisted: true });
  assert.equal(report.indexedDbPresent, true);
  assert.equal(report.photoCachePresent, true);
  assert.equal(report.physicalThumbnailKeys, 1);
  assert.equal(report.physicalPreviewKeys, 1);
  assert.equal(report.photoReceipts, 2);
  assert.equal(report.validThumbnails, 1);
  assert.equal(report.validPreviews, 1);
  assert.equal(report.receiptsMissingCacheKeys, 0);
  assert.equal(report.cacheKeysWithoutReceipts, 0);
  assert.equal(report.persistence, 'protegido');
  assert.deepEqual(actions, ['list-cache-names', 'photo-cache-read']);
});

test('device cache eviction is distinguished from intact IndexedDB receipts', async () => {
  const { report } = await runLab({keys:[thumbnail]});
  assert.equal(report.photoReceipts,2);
  assert.equal(report.physicalThumbnailKeys,1);
  assert.equal(report.physicalPreviewKeys,0);
  assert.equal(report.validThumbnails,1);
  assert.equal(report.validPreviews,0);
  assert.equal(report.receiptsMissingCacheKeys,1);
  assert.equal(report.persistence,'no-protegido');
});

test('cache exists without receipts: report orphaned physical copies, do not erase them', async () => {
  const { report } = await runLab({ rows: [] });
  assert.equal(report.cacheKeysWithoutReceipts,2);
  assert.equal(report.validThumbnails,0);
  assert.equal(report.validPreviews,0);
  assert.equal(report.physicalThumbnailKeys,1);
});

test('missing cache and missing DB remain absent; diagnostic does not recreate photo cache', async () => {
  const { report, actions } = await runLab({ cacheExists:false, dbExists:false, keys:[] });
  assert.equal(report.photoCachePresent,false);
  assert.equal(report.indexedDbPresent,false);
  assert.equal(report.photoReceipts,0);
  assert.equal(report.validPreviews,0);
  assert.deepEqual(actions, ['list-cache-names']);
});

test('stale catalog version does not count old bytes as valid new offline copies', async () => {
  const newer = { ...receipts[0], version:'2010-01-01', url:'/api/media/photoA/thumbnail' };
  const { report } = await runLab({ rows:[newer,receipts[1]] });
  assert.equal(report.obsoleteVersionReceipts,1);
  assert.equal(report.validThumbnails,0);
  assert.equal(report.validPreviews,1);
});

test('profile audit is manual, separate and non-destructive', () => {
  const panel=read('src/features/offline/OfflineRetentionAuditPanel.tsx');
  const profile=read('src/features/offline/OfflineProfileSection.tsx');
  const diag=read('src/features/offline/offline-retention-diagnostics.ts');
  assert.match(panel,/DIAGNOSTICAR COPIAS OFFLINE/);
  assert.match(panel,/SOLICITAR PROTECCIÓN DEL ALMACENAMIENTO/);
  assert.match(panel,/await inspectOfflineRetention\(mediaItems\)/);
  assert.match(profile,/<OfflineRetentionAuditPanel mediaItems=\{mediaItems\}/);
  assert.doesNotMatch(diag,/caches\.delete\(|cache\.delete\(|cache\.put\(|fetch\(|indexedDB\.deleteDatabase/);
  assert.doesNotMatch(diag,/storage\.persist\(/);
});
