import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  readLocalPhotoObjectUrl, readLocalThumbnailObjectUrl,
} from '../src/local-first-thumbnails-test-build.mjs';

const item={
  key:'synthetic-preview-0001',
  accountId:'synthetic-drive-account',
  mimeType:'image/jpeg',
  uploadedAt:'2026-10-01T00:00:00Z',
  driveModifiedAt:'2026-10-12T00:00:00Z',
};
const expected='/api/media/synthetic-preview-0001/preview?v=2026-10-12T00%3A00%3A00Z';
const receipt={
  id:'preview:synthetic-preview-0001',
  url:expected,
  version:item.driveModifiedAt,
  bytes:5,
  verifiedAt:'2026-10-12T00:01:00Z',
};
const events={settings:0,snapshot:0,receipt:0,cache:0,download:0,write:0,object:0};
let storedCatalog=[item],enabled=true,actualReceipt=receipt;
const ports={
  readSettings:async()=>{events.settings++;return {enabled};},
  readSnapshot:async()=>{events.snapshot++;return {data:{items:storedCatalog}};},
  readReceipt:async id=>{events.receipt++;return id===receipt.id?actualReceipt:undefined;},
  matchPhoto:async path=>{
    events.cache++;
    assert.equal(path,expected,'must match versioned preview, not an original');
    return new Response('IMAGE',{status:200,headers:{'content-type':'image/jpeg'}});
  },
};
const createObjectUrl=blob=>{
  events.object++;
  assert.equal(blob.type,'image/jpeg');
  assert.equal(blob.size,5);
  return 'blob:phase04-synthetic/'+events.object;
};
const online=record=>({mode:'authenticated',sessionConfirmed:true,catalogItem:record});
const offline={mode:'offline',offlineOptIn:true};
async function lookup(photo=item,auth=online(item),io=ports){
  return readLocalPhotoObjectUrl(photo,'preview',auth,{ports:io,createObjectUrl});
}

// Online cache-first must return a temporary blob without a network request.
let r=await lookup();
assert.equal(r.status,'hit');
assert.match(r.url,/^blob:phase04-synthetic/);
assert.equal(events.download,0);
r=await lookup(item,offline);
assert.equal(r.status,'hit');
assert.equal(events.download,0);

// A stale version, wrong connected Drive account or missing consent must
// never reveal cached private bytes.
const changed={...item,driveModifiedAt:'2026-10-15T00:00:00Z'};
r=await lookup(changed,online(changed));
assert.equal(r.status,'miss');
assert.equal(r.reason,'unauthorized');
const other={...item,accountId:'different-account'};
r=await lookup(other,online(other));
assert.equal(r.status,'miss');
assert.equal(r.reason,'unauthorized');
r=await lookup(item,{mode:'authenticated',sessionConfirmed:false,catalogItem:item});
assert.equal(r.status,'miss');
assert.equal(r.reason,'unauthorized');
r=await lookup(item,{mode:'offline',offlineOptIn:false});
assert.equal(r.status,'miss');
assert.equal(r.reason,'unauthorized');
r=await lookup({...item,trashedAt:'2026-10-12T00:11:00Z'},online(item));
assert.equal(r.status,'miss');
assert.equal(r.reason,'unsupported');

const baseline=events.cache;
storedCatalog=[other];
r=await lookup(item,online(item));
assert.equal(r.status,'miss');
assert.equal(r.reason,'unauthorized');
assert.equal(events.cache,baseline,'wrong-account receipt must not access cached image');
storedCatalog=[item];

actualReceipt={...receipt,version:'old-version'};
r=await lookup();
assert.equal(r.status,'miss');
assert.equal(r.reason,'stale');
actualReceipt=receipt;
enabled=false;
r=await lookup();
assert.equal(r.status,'miss');
assert.equal(r.reason,'not-prepared');
enabled=true;

// Legacy thumbnail entry point must keep working, even if preview uses the
// shared reader and is not wired into the Service Worker.
r=await readLocalThumbnailObjectUrl(item,online(item),{
  ports:{...ports,readReceipt:async()=>undefined},createObjectUrl,
});
assert.equal(r.status,'miss');

// Static architecture checks: local first preview, no automatic original and
// no next-photo prefetch, original only after explicit zoom or failed active Drime preview.
const main=readAppImplementation();
const viewer=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
const gestures=readFileSync('src/features/viewer/usePhotoGestures.ts','utf8');
const thumbnail=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
const backend=readWorkerImplementation();
const sw=readFileSync('public/sw.js','utf8');
const offlineCode=readFileSync('src/features/offline/engine.ts','utf8');
const native=readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoActivity.kt','utf8');
assert(viewer.includes("readLocalPhoto('preview')"));
assert(readFileSync('src/hooks/useLocalPhotoReadAccess.ts','utf8').includes("readLocalPhotoObjectUrl(item, kind, access, options ? {nativeRead:options} : undefined)"));
assert(viewer.includes('src={previewSrc}'));
assert(viewer.includes("localMode === 'pending' ? undefined"));
assert(gestures.includes("scale >= 2.25 && !originalRequestedRef.current"));
assert(viewer.includes("recordCloudActivity('galleryOriginalOnDemand')"));
assert(!(viewer+gestures).includes('setTimeout(() => setLoadOriginal(true)'),'timer auto-original must be removed');
assert(!viewer.includes('neighbor.src ='),'automatic next-preview download must be removed');
assert(viewer.includes("if (previewSrc?.startsWith('blob:') && previewSrc===localUrl)"),'a corrupt local preview must recover');
assert(thumbnail.includes('URL.revokeObjectURL(objectUrl)'),'do not retain private blob URLs');
assert(readFileSync('src/hooks/useLocalPhotoReadAccess.ts','utf8').includes('sameLocalPhotoVersion(item, authenticatedItem)'));
const galleryView=readFileSync('src/features/gallery/useGalleryCatalogView.ts','utf8');
assert(main.includes('useGalleryCatalogView({'),'App must wire the single read-only gallery hook');
assert(galleryView.includes('const childFolders = useMemo('),'folder navigation must reuse memory in the gallery owner');
assert(galleryView.includes('const visibleMedia = useMemo('),'media navigation must reuse memory in the gallery owner');
assert(sw.includes('const fresh = await fetch(req);'),'retain network-first global SW security');
assert(offlineCode.includes("const CACHE = 'hn-cloud-private-photos-v1'"),'single existing private cache');
assert(backend.includes("url.pathname === '/api/trash/delete'"),'permanent deletion remains separate');
const videoSources=readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoSources.kt','utf8');
assert(native.includes('NativeVideoSources.network(this, mediaCookie)') && videoSources.includes('LeastRecentlyUsedCacheEvictor'),'native video logic remains present');
assert.equal(events.download,0);
assert.equal(events.write,0);
console.log('PASS: preview cache-first online/offline, consent, account/version, missed/old copies, no original prefetch, unchanged folder/backend/SW/Android.');
