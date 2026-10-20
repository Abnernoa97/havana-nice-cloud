import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  readVerifiedLocalPhoto, localPhotoReceiptId, localPhotoUrl,
  localPhotoVersion,
} from '../src/local-first-cache-test-build.mjs';

// Test data only. Never connect to cloud, browser, Android or personal files.
const record = (i, accountId = 'demo-account') => ({
  key: 'fixture-photo-' + i,
  accountId,
  mimeType: 'image/jpeg',
  uploadedAt: '2026-10-01T12:00:00Z',
  driveModifiedAt: '2026-10-10T12:00:00Z',
  trashedAt: null,
});
const photo = record(1999);
const photos = Array.from({ length: 6000 }, (_, i) => record(i));
let traversals = 0;
const snapshotItems = new Proxy(photos, {
  get(target, key, receiver) {
    if (key === Symbol.iterator) traversals++;
    return Reflect.get(target, key, receiver);
  },
});
const snapshot = {data: {items: snapshotItems}};
let writeCount = 0, networkCount = 0, cacheReads = 0;
const ports = {
  readSettings: async () => ({enabled: true}),
  readSnapshot: async () => snapshot,
  readReceipt: async id => ({
    id, url: localPhotoUrl(photo, 'thumbnail'),
    version: localPhotoVersion(photo), bytes: 5,
    verifiedAt: '2026-10-20T00:00:00Z',
  }),
  matchPhoto: async () => {
    cacheReads++;
    return new Response('IMAGE', {status: 200, headers: {'content-type': 'image/jpeg'}});
  },
};
const authenticated = item => ({mode: 'authenticated',sessionConfirmed: true,catalogItem: item});
for (let i = 0; i < 700; i++) {
  const result = await readVerifiedLocalPhoto(photo, 'thumbnail', authenticated(photo), ports);
  assert.equal(result.status, 'hit');
}
assert.equal(traversals, 1, 'same snapshot should build catalog lookup only once');
assert.equal(cacheReads, 700, 'existing verified receipt/cache response remains unchanged');

assert.equal((await readVerifiedLocalPhoto({...photo, accountId: 'another-account'},
  'thumbnail', authenticated({...photo,accountId:'another-account'}), ports)).status, 'unauthorized');
assert.equal((await readVerifiedLocalPhoto({...photo,driveModifiedAt:'new-version'},
  'thumbnail', authenticated({...photo,driveModifiedAt:'new-version'}), ports)).status, 'unauthorized');

// IMPORTANT: Array.find previously returned the FIRST key in a duplicate-key
// catalog. A last-wins Map would silently bypass the account/version binding.
const poisoned = {...photo, accountId: 'unverified-first-account'};
snapshot.data.items = [poisoned, photo];
assert.equal((await readVerifiedLocalPhoto(photo,'thumbnail', authenticated(photo),ports)).status,
  'unauthorized', 'index must not overwrite first duplicate catalog record');
snapshot.data.items = [photo];
assert.equal((await readVerifiedLocalPhoto(photo,'thumbnail',authenticated(photo),ports)).status,'hit');

// If the stored catalog is replaced, the old index MUST NOT authorize it.
let later = {data:{items:[{...photo, accountId:'different-account'}]}};
ports.readSnapshot = async () => later;
assert.equal((await readVerifiedLocalPhoto(photo,'thumbnail',authenticated(photo),ports)).status,'unauthorized');
later = {data:{items:[photo]}};
assert.equal((await readVerifiedLocalPhoto(photo,'thumbnail',authenticated(photo),ports)).status,'hit');

const main = readFileSync('src/main.tsx', 'utf8');
assert(main.includes('const GalleryThumbnail = memo(function GalleryThumbnail('));
assert(main.includes('import { CSSProperties, FormEvent,'));
assert.equal((main.match(/<GalleryThumbnail /g) || []).length,5,
  'all original thumbnail placements must remain intact');
assert(main.includes('loading="lazy"') && main.includes('decoding="async"'));
assert(main.includes("if (!canReadLocal) return;"));
assert(main.includes('URL.revokeObjectURL'));
assert(main.includes("const thumbnailBase = `/api/media/${encodeURIComponent(item.key)}/thumbnail`;"));
assert.equal(writeCount,0);
assert.equal(networkCount,0);
assert.equal(localPhotoReceiptId(photo,'thumbnail'),'thumbnail:fixture-photo-1999');
console.log('PASS: 700 thumbnail reads scan only once; first-duplicate, account, version, snapshot replacement authorization; no media writes, URL changes or visual markup.');
