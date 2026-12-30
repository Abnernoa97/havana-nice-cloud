import { readWorkerImplementation } from './helpers/worker-source.mjs';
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
  const backend=readWorkerImplementation();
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


// Execute the real authenticated route body with instrumented ports; no
// provider, private files or database is accessed by these synthetic cases.
function deliveryRoute(deps){
 const backend=readWorkerImplementation();
 const start=backend.indexOf('const mediaContentMatch = url.pathname.match(');
 const end=backend.indexOf("if (url.pathname === '/api/media/register'",start);
 assert.ok(start>backend.indexOf('if (!authenticated)')&&end>start);
 const code=stripTypeScriptTypes('async function route(request,url,env,ctx){'+backend.slice(start,end)+'return new Response(null,{status:404});}',{mode:'strip'});
 return new Function(...Object.keys(deps),code+';return route;')(...Object.values(deps));
}

test('SQL07F1 direct Drime original/derivative and Drive edge hit bypass SQL lookup',async()=>{
 let direct=0,derivatives=0,cacheHits=0,peek=0;
 const route=deliveryRoute({
  googleStore:()=>({getCachedDrimeReadableMedia:async()=>{peek++;return null;},getMedia:()=>{throw Error('unexpected SQL access');}}),
  drimeDirectIdentity:()=>({remoteId:'123',remoteHash:'abc',size:4}),
  drimeCatalogOriginal:()=>null,
  admitDrimeDelivery:async(_env,_kind,fn)=>fn(),
  deliverDrimeDirectOriginal:async(_service,params,range)=>{direct++;assert.equal(params.get('drimeId'),'123');assert.equal(range,'bytes=0-3');return new Response('test',{status:206});},
  directDrimeDerivative:async()=>{derivatives++;return new Response('jpeg',{headers:{'content-type':'image/jpeg'}});},
  caches:{default:{match:async()=>{cacheHits++;return new Response('cached');}}},
 });
 const run=(path,headers={})=>{const url=new URL(path,'https://fixture.invalid');return route(new Request(url,{headers}),url,{},{});};
 assert.equal((await run('/api/media/drime%3Afixture/content?drimeId=123&drimeHash=abc&drimeSize=4',{range:'bytes=0-3'})).status,206);
 for(const kind of ['thumbnail','preview','display'])assert.equal((await run('/api/media/drime%3Afixture/'+kind+'?drimeId=123')).status,200);
 const hit=await run('/api/media/drive-fixture/thumbnail?v=version1');assert.equal(hit.headers.get('x-hn-thumbnail-cache'),'HIT');
 assert.equal(direct,1);assert.equal(derivatives,3);assert.equal(cacheHits,1);assert.equal(peek,1);
});

test('SQL07F1 Google original range uses exact media and account lookups, no catalog enumeration',async()=>{
 let mediaReads=0,accountCalls=0,providerCalls=0;
 const route=deliveryRoute({
  googleStore:()=>({
   getMedia:async (key,kind)=>{mediaReads++;assert.equal(kind,'content');assert.equal(key,'video-fixture');return {key,accountId:'account-fixture',remoteId:'remote-fixture',mimeType:'video/mp4',name:'video.mp4'};},
   getGoogleDeliveryAccount:async id=>{accountCalls++;assert.equal(id,'account-fixture');return {refreshToken:'synthetic'};},
   listMedia:()=>{throw Error('unexpected scan');},listFolders:()=>{throw Error('unexpected scan');},
  }),
  isDrimeCatalogAccount:()=>false,
  refreshGoogleAccessToken:async()=> 'synthetic-token',
  fetch:async(url,init)=>{providerCalls++;assert.ok(url.includes('remote-fixture'));assert.equal(init.headers.get('range'),'bytes=0-3');return new Response('test',{status:206,headers:{'content-range':'bytes 0-3/10','content-type':'video/mp4','accept-ranges':'bytes'}});},
  preferredMediaContentType,preferredMediaAcceptRanges,mediaAttachmentDisposition,projectedDriveMediaResponseHeaders,
  json:(body,init)=>Response.json(body,init),
 });
 const url=new URL('https://fixture.invalid/api/media/video-fixture/content');
 const res=await route(new Request(url,{headers:{range:'bytes=0-3'}}),url,{},{});
 assert.equal(res.status,206);assert.equal(res.headers.get('content-range'),'bytes 0-3/10');assert.equal(await res.text(),'test');
 assert.equal(mediaReads,1);assert.equal(accountCalls,1);assert.equal(providerCalls,1);
});


test('SQL07F2 delivery telemetry labels existing point reads without additional storage operations',()=>{
 const w=readWorkerImplementation();
 const media=w.slice(w.indexOf('  async getMedia('),w.indexOf('  async updateMedia('));
 assert.match(media,/kind\?'delivery-'\+kind:'media-by-id','readKeys'/);
 assert.equal((media.match(/this.ctx.storage.get</g)||[]).length,1);
 const accounts=w.slice(w.indexOf('  async getStoredGoogleAccount('),w.indexOf('  // Preserve hidden Drive folder IDs'));
 assert.match(accounts,/delivery\?'delivery-account':'account-by-id','readKeys'/);
 assert.equal((accounts.match(/this.ctx.storage.get</g)||[]).length,1);
 assert.ok(accounts.indexOf('if(cached&&')<accounts.indexOf('await this.getStoredGoogleAccount(id,true)'));
 const start=w.indexOf('const mediaContentMatch = url.pathname.match('),end=w.indexOf("if (url.pathname === '/api/media/register'",start);
 const route=w.slice(start,end);
 for(const kind of ['content','preview','thumbnail'])assert.ok(route.includes("store.getMedia(mediaKey,'"+kind+"')"));
 assert.ok(route.indexOf('if (cachedThumbnail)')<route.indexOf("store.getMedia(mediaKey,'thumbnail')"));
 const audit=read('worker/sql-audit.ts');
 assert.doesNotMatch(audit,/\.storage\.|\bfetch\(/);
});

test('native Google preview witness uses one existing provider metadata request and no extra SQL lookup',async()=>{
 const route=read('worker/media/delivery-routes.ts');
 const preview=route.slice(route.indexOf('const mediaPreviewMatch'),route.indexOf('const mediaThumbnailMatch'));
 const js=stripTypeScriptTypes('async (request,url,env,ctx)=>{'+preview+'}',{mode:'strip'});
 const revision='2026-12-29T12:00:00Z';
 async function scenario(native,requested,remoteRevision){
  let lookups=0,accounts=0;
  const urls=[];
  const media={key:'g-key',accountId:'g-account',remoteId:'g-id',mimeType:'image/jpeg',driveModifiedAt:revision,storageProvider:'google-drive'};
  const store={async getMedia(){lookups++;return media},async getGoogleDeliveryAccount(){accounts++;return {refreshToken:'synthetic'}}};
  const fetch=async(url)=>{
   urls.push(url);
   if(url.startsWith('https://www.googleapis.com/'))return Response.json({thumbnailLink:'https://synthetic.invalid/img=s220',modifiedTime:remoteRevision});
   return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg','content-length':'4'}});
  };
  const handler=new Function('googleStore','refreshGoogleAccessToken','fetch','isDrimeCatalogAccount','json','preferredDrivePreviewUrl','drivePreviewQuality','isImagePreviewContentType','privateMediaPreviewHeaders',
    'return ('+js+')')( ()=>store,async()=>'synthetic-token',fetch,()=>false,(data,opts)=>Response.json(data,opts),preferredDrivePreviewUrl,drivePreviewQuality,isImagePreviewContentType,privateMediaPreviewHeaders);
  const url=new URL('https://synthetic.invalid/api/media/g-key/preview');url.searchParams.set('v',requested);
  const response=await handler(new Request(url,{headers:native?{'x-hn-native-photo':'1'}:{}}),url,{},{});
  return {response,urls,lookups,accounts};
 }
 const pass=await scenario(true,revision,revision);
 assert.equal(pass.response.status,200);
 assert.equal(pass.response.headers.get('x-hn-google-preview'),encodeURIComponent(JSON.stringify(['g-key','g-account','g-id',revision])));
 assert.equal(pass.lookups,1);assert.equal(pass.accounts,1);
 assert.equal(pass.urls.length,2);assert.match(pass.urls[0],/fields=thumbnailLink,modifiedTime$/);
 const drift=await scenario(true,revision,'different');
 assert.equal(drift.response.status,412);assert.equal(drift.urls.length,1);
 assert.equal(drift.response.headers.get('x-hn-google-preview'),null);
 const stale=await scenario(true,'older',revision);
 assert.equal(stale.response.status,412);assert.equal(stale.urls.length,0);
 const web=await scenario(false,'older','different');
 assert.equal(web.response.status,200);assert.equal(web.response.headers.get('x-hn-google-preview'),null);
 assert.match(web.urls[0],/fields=thumbnailLink$/);
});
