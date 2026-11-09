import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('worker/media-delivery-projections.ts');
const {
  isMediaCatalogQuotaFailure,
  mediaCatalogRetryAfterSeconds,
  preferredMediaContentType,
  preferredMediaAcceptRanges,
  mediaAttachmentDisposition,
  projectedDriveMediaResponseHeaders,
  preferredDrivePreviewUrl,
  drivePreviewQuality,
  isImagePreviewContentType,
  privateMediaPreviewHeaders,
} = await import('data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, {mode:'strip'})).toString('base64'));

test('cleanup 01: catalog quota errors map only to existing quota categories', () => {
  for (const message of ['FREE TIER exceeded', 'daily 123 limit','exceeded service limit',
    'quota exhausted','row.read.limit hit','ROW.WRITE.LIMIT hit']) {
    assert.equal(isMediaCatalogQuotaFailure(new Error(message)), true, message);
  }
  assert.equal(isMediaCatalogQuotaFailure(new Error('connection reset')), false);
  assert.equal(isMediaCatalogQuotaFailure('quota exceeded'), false);
  assert.equal(isMediaCatalogQuotaFailure(null), false);
});

test('cleanup 02: retry hint rounds up to UTC midnight with a 60-second floor', () => {
  const noon = new Date('2026-11-09T12:00:00.000Z');
  assert.equal(mediaCatalogRetryAfterSeconds(noon, noon.getTime()), 43200);
  const late = new Date('2026-11-09T23:59:59.500Z');
  assert.equal(mediaCatalogRetryAfterSeconds(late, late.getTime()), 60);
  const midday = new Date('2026-11-09T12:00:00.200Z');
  assert.equal(mediaCatalogRetryAfterSeconds(midday, midday.getTime()), 43200);
});

test('cleanup 03: catalog content type keeps precedence and all legacy fallbacks', () => {
  assert.equal(preferredMediaContentType('video/mp4','image/jpeg'),'video/mp4');
  assert.equal(preferredMediaContentType('', 'image/jpeg'),'image/jpeg');
  assert.equal(preferredMediaContentType('', null),'application/octet-stream');
  assert.equal(preferredMediaContentType(undefined, null),'application/octet-stream');
});

test('cleanup 04: accept-ranges remains bytes for older Drive responses', () => {
  assert.equal(preferredMediaAcceptRanges('none'),'none');
  assert.equal(preferredMediaAcceptRanges('bytes'),'bytes');
  assert.equal(preferredMediaAcceptRanges(''),'bytes');
  assert.equal(preferredMediaAcceptRanges(null),'bytes');
});

test('cleanup 05: downloaded filename escapes quotes and CRLF exactly as before', () => {
  assert.equal(mediaAttachmentDisposition('my "album".jpg'),
    'attachment; filename="my _album_.jpg"');
  assert.equal(mediaAttachmentDisposition('a\r\nb.jpg'),
    'attachment; filename="a__b.jpg"');
  assert.equal(mediaAttachmentDisposition('añó; x.jpg'),
    'attachment; filename="añó; x.jpg"');
  assert.equal(mediaAttachmentDisposition(''),'attachment; filename=""');
});

test('cleanup 06: only four allowlisted Drive headers are forwarded in order', () => {
  const input = new Headers({
    'content-length':'100','content-range':'bytes 0-99/250',
    'etag':'"etag-1"','last-modified':'Wed, 01 Jan 2025 00:00:00 GMT',
    'set-cookie':'private-value','x-drive-debug':'secret',
  });
  assert.deepEqual(projectedDriveMediaResponseHeaders(input),[
    ['content-length','100'],['content-range','bytes 0-99/250'],
    ['etag','"etag-1"'],['last-modified','Wed, 01 Jan 2025 00:00:00 GMT'],
  ]);
  assert.deepEqual(projectedDriveMediaResponseHeaders(new Headers()),[]);
  assert.equal(input.get('set-cookie'),'private-value');
});

test('cleanup 07: preview enlargement targets the old matching suffix only', () => {
  assert.equal(preferredDrivePreviewUrl('https://drive.test/a=s220'),
    'https://drive.test/a=s1600');
  assert.equal(preferredDrivePreviewUrl('https://drive.test/a=s220?x=1'),
    'https://drive.test/a=s1600?x=1');
  assert.equal(preferredDrivePreviewUrl('https://drive.test/a=s220&x=1'),
    'https://drive.test/a=s1600&x=1');
  assert.equal(preferredDrivePreviewUrl('https://drive.test/a=s220/other'),
    'https://drive.test/a=s220/other');
  assert.equal(preferredDrivePreviewUrl('https://drive.test/a'),
    'https://drive.test/a');
});

test('cleanup 08: resolution labels preserve success, default and fallback', () => {
  assert.equal(drivePreviewQuality(true,false),'requested-1600');
  assert.equal(drivePreviewQuality(false,false),'drive-default');
  assert.equal(drivePreviewQuality(true,true),'drive-fallback');
  assert.equal(drivePreviewQuality(false,true),'drive-fallback');
});

test('cleanup 09: image MIME check handles original case-insensitive matching', () => {
  assert.equal(isImagePreviewContentType('image/jpeg'),true);
  assert.equal(isImagePreviewContentType('IMAGE/png'),true);
  assert.equal(isImagePreviewContentType('image/'),true);
  assert.equal(isImagePreviewContentType('video/mp4'),false);
  assert.equal(isImagePreviewContentType('text/plain'),false);
  assert.equal(isImagePreviewContentType(''),false);
});

test('cleanup 10: preview headers remain private and quality-tagged', () => {
  const h=privateMediaPreviewHeaders('image/jpeg','requested-1600','4500');
  assert.equal(h.get('content-type'),'image/jpeg');
  assert.equal(h.get('cache-control'),'private, max-age=86400, no-transform');
  assert.equal(h.get('x-content-type-options'),'nosniff');
  assert.equal(h.get('x-hn-preview-quality'),'requested-1600');
  assert.equal(h.get('vary'),'Cookie');
  assert.equal(h.get('content-length'),'4500');
  assert.equal(privateMediaPreviewHeaders('image/png','drive-fallback',null)
    .has('content-length'),false);
});

test('server retains authentication, Google range proxy and edge-thumbnail cache owner', () => {
  const backend=read('worker/index.ts');
  const start=backend.indexOf("const mediaContentMatch = url.pathname.match(");
  const end=backend.indexOf("if (url.pathname === '/api/media/register'",start);
  assert.ok(start>0 && end>start);
  const s=backend.slice(start,end);
  const all=[
    'mediaCatalogRetryAfterSeconds(new Date(), Date.now())',
    'isMediaCatalogQuotaFailure(error)',
    'preferredMediaContentType(media.mimeType',
    "preferredMediaAcceptRanges(driveResponse.headers.get('accept-ranges'))",
    'mediaAttachmentDisposition(media.name)',
    'projectedDriveMediaResponseHeaders(driveResponse.headers)',
    'preferredDrivePreviewUrl(metadata.thumbnailLink)',
    'drivePreviewQuality(enlarged, false)',
    'drivePreviewQuality(enlarged, true)',
    'isImagePreviewContentType(mimeType)',
    'privateMediaPreviewHeaders(',
    "request.headers.get('range')",
    'return new Response(driveResponse.body, {',
    'const thumbnailCache = caches.default;',
    'const cachedThumbnail = await thumbnailCache.match(thumbnailCacheKey)',
    'thumbnailCache.put(',
  ];
  for(const snippet of all)assert.ok(s.includes(snippet),'lost delivery owner: '+snippet);
  assert.ok(source.includes("['content-length', 'content-range', 'etag', 'last-modified']"),
    'the helper must preserve all original partial-content forwarded headers');
  assert.ok(backend.indexOf('if (!authenticated)') < start);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});
