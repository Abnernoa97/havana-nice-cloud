import { isMediaCatalogQuotaFailure, mediaCatalogRetryAfterSeconds, preferredMediaContentType, preferredMediaAcceptRanges, mediaAttachmentDisposition, projectedDriveMediaResponseHeaders, preferredDrivePreviewUrl, drivePreviewQuality, isImagePreviewContentType, privateMediaPreviewHeaders } from '../media-delivery-projections';
import type { MediaRecord } from '../../src/services/media-types';
import { deliverDrimeMedia, deliverDrimeDirectOriginal, deliverDrimeDirectThumbnail, drimeDirectIdentity, drimeCatalogOriginal } from '../../integrations/drime/delivery';
import { deliverDrimeEdgeThumbnail, readDrimeCachedSnapshot, directDrimeDerivativeReceipt, matchingDrimeThumbnail } from '../../integrations/drime/edge-thumbnail';
import { drimeCatalogUnavailableResponse } from '../../integrations/drime/read-catalog-memory';
import { isDrimeCatalogAccount } from '../catalog-views';
import { refreshGoogleAccessToken } from '../google/transport';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

// region media-helpers
async function admitDrimeDelivery(env: Env, kind: 'thumbnail'|'media', read: () => Promise<Response>): Promise<Response> {
  // Dedicated instance of the existing DO class; memory only, no catalog scans or SQL writes.
  const admission = env.GOOGLE_ACCOUNTS.getByName('drime-read-admission');
  const retry = await admission.admitDrimeRead(kind);
  if(retry > 0) return json({error:'drime_read_deferred'},{status:429,headers:{'retry-after':String(retry),'cache-control':'private, no-store','x-hn-drime-admission':'local'}});
  const response = await read();
  if(response.status===429) await admission.noteDrimeReadCooldown(Number(response.headers.get('retry-after') || 60));
  return response;
}

/** Authenticated derivative: edge cache first; provider on miss, without SQL. */
async function directDrimeDerivative(request:Request,url:URL,mediaKey:string,env:Env,ctx:ExecutionContext,display=false):Promise<Response|null>{
 const nativeGrid=request.headers.get('x-hn-drime-native-grid')==='1';
 const identity=drimeDirectIdentity(url.searchParams);
 if(!identity)return nativeGrid||['drimeId','drimeHash','drimeSize'].some(k=>url.searchParams.has(k))?json({error:'invalid_drime_source'},{status:400,headers:{'cache-control':'private, no-store'}}):null;
 const media=directDrimeDerivativeReceipt(request,url,mediaKey,identity,display);
 if(media===false)return json({error:'invalid_drime_source'},{status:400,headers:{'cache-control':'private, no-store'}});
 if(nativeGrid){
  if(display||!url.pathname.endsWith('/thumbnail')||media)return json({error:'invalid_drime_grid_source'},{status:400,headers:{'cache-control':'private, no-store'}});
  return admitDrimeDelivery(env,'thumbnail',()=>deliverDrimeDirectThumbnail(env.DRIME_STORAGE,url.searchParams,true));
 }
 if(media){
  return deliverDrimeEdgeThumbnail(caches.default,url.origin,media,async()=>{
   const admission=env.GOOGLE_ACCOUNTS.getByName('drime-read-admission');
   if(display)return admission.readDrimeDisplay(media);
   const cached=await Promise.resolve().then(()=>googleStore(env).getCachedDrimeReadableMedia(mediaKey)).catch(()=>null);
   const trusted=matchingDrimeThumbnail(media,cached);
   return trusted?admission.readDrimeThumbnail(trusted,true):admission.readDrimeThumbnail(media);
  },task=>ctx.waitUntil(task),display,request);
 }
 if(display)return json({error:'invalid_drime_display_source'},{status:400,headers:{'cache-control':'private, no-store'}});
 return admitDrimeDelivery(env,'thumbnail',()=>deliverDrimeDirectThumbnail(env.DRIME_STORAGE,url.searchParams));
}

// endregion media-helpers
export async function handleMediaDelivery(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region media-http
    if (url.pathname === '/api/media') {
      return json({
        items: await googleStore(env).listMedia('media-list'),
      });
    }

    const mediaContentMatch = url.pathname.match(/^\/api\/media\/([^/]+)\/content$/);
    if (mediaContentMatch && request.method === 'GET') {
      const mediaKey = decodeURIComponent(mediaContentMatch[1]);
      if(mediaKey.startsWith('drime:')&&url.searchParams.get('trash')==='1'){
        try{
          const media=await googleStore(env).getDrimeTrashReadableMedia(mediaKey);
          if(!media)return json({error:'drime_trash_read_unavailable'},{status:404,headers:{'cache-control':'private, no-store'}});
          return await admitDrimeDelivery(env,'media',()=>deliverDrimeMedia(env.DRIME_STORAGE,media,request.headers.get('range'),url.searchParams.get('download')==='1'));
        }catch{return json({error:'drime_trash_read_pending'},{status:503,headers:{'cache-control':'private, no-store'}});}
      }
      // Explicit direct provider locator. Authenticated shared-owner workspace
      // reads do not need the HAVANA SQL catalog. Never use it for Google.
      if(mediaKey.startsWith('drime:')&&['drimeId','drimeHash','drimeSize'].some(k=>url.searchParams.has(k))) {
        const identity=drimeDirectIdentity(url.searchParams);
        const cached=identity?await Promise.resolve().then(()=>googleStore(env).getCachedDrimeReadableMedia(mediaKey)).catch(()=>null):null;
        const original=drimeCatalogOriginal(cached,identity);
        return await admitDrimeDelivery(env,'media',()=>original
          ? deliverDrimeMedia(env.DRIME_STORAGE,original,request.headers.get('range'),url.searchParams.get('download')==='1')
          : deliverDrimeDirectOriginal(env.DRIME_STORAGE,url.searchParams,request.headers.get('range'),url.searchParams.get('download')==='1'));
      }
      const store = googleStore(env);

      // Catalog errors return 503 without altering offline copies.
      let media: MediaRecord | null;
      let account: {refreshToken:string} | null;
      try {
        if(mediaKey.startsWith('drime:')){
          const resolved=await store.getDrimeReadableMedia(mediaKey);
          if(resolved.unavailable)return drimeCatalogUnavailableResponse(resolved);
          if(resolved.missing)return json({error:'media_not_found'},{status:404,headers:{'cache-control':'private, no-store'}});
          // Legacy fallback only for existing ineligible records (including trash).
          media=resolved.record??await store.getMedia(mediaKey,'content');
        }else media = await store.getMedia(mediaKey,'content');
        if (!media) return json({ error: 'media_not_found' }, { status: 404 });
        if (media.storageProvider === 'drime' || isDrimeCatalogAccount(media.accountId)) {
          return await admitDrimeDelivery(env,'media',()=>deliverDrimeMedia(env.DRIME_STORAGE, media!, request.headers.get('range'), url.searchParams.get('download') === '1'));
        }
        account = await store.getGoogleDeliveryAccount(media.accountId);
        if (!account) return json({ error: 'storage_account_not_found' }, { status: 404 });
      } catch (error) {
        console.error('Media source Durable Object lookup failed', error);
        const quota = isMediaCatalogQuotaFailure(error);
        const reason = quota ? 'daily_quota' : 'storage_unavailable';
        const retrySeconds = mediaCatalogRetryAfterSeconds(new Date(), Date.now());
        return json(
          { error: 'media_catalog_unavailable', reason },
          { status: 503, headers: { 'retry-after': String(quota ? retrySeconds : 60), 'cache-control': 'no-store' } },
        );
      }

      try {
        const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
        const driveHeaders = new Headers({
          authorization: `Bearer ${accessToken}`,
        });
        const requestedRange = request.headers.get('range');
        if (requestedRange) {
          driveHeaders.set('range', requestedRange);
        }

        const driveResponse = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?alt=media`,
          { headers: driveHeaders },
        );

        if (!driveResponse.ok || !driveResponse.body) {
          return json({ error: 'media_fetch_failed' }, { status: 502 });
        }

        const headers = new Headers();
        headers.set('content-type', preferredMediaContentType(media.mimeType, driveResponse.headers.get('content-type')));
        headers.set('cache-control', 'private, max-age=3600, no-transform');
        headers.set('accept-ranges', preferredMediaAcceptRanges(driveResponse.headers.get('accept-ranges')));

        if (url.searchParams.get('download') === '1') {
          headers.set('content-disposition', mediaAttachmentDisposition(media.name));
        }

        for (const [name, value] of projectedDriveMediaResponseHeaders(driveResponse.headers)) {
          headers.set(name, value);
        }

        return new Response(driveResponse.body, {
          status: driveResponse.status,
          headers,
        });
      } catch (error) {
        console.error('Media proxy failed', media.key, error);
        return json({ error: 'media_fetch_failed' }, { status: 502 });
      }
    }


    // HD retains its separate receipt and edge identity. Authenticated direct
    // sources must supply the exact HD descriptor; no catalog read on that path.
    const drimeDisplayMatch=url.pathname.match(/^\/api\/media\/([^/]+)\/display$/);
    if(drimeDisplayMatch&&request.method==='GET'){
      const mediaKey=decodeURIComponent(drimeDisplayMatch[1]);
      if(!mediaKey.startsWith('drime:'))return new Response(null,{status:404,headers:{'cache-control':'private, no-store'}});
      const direct=await directDrimeDerivative(request,url,mediaKey,env,ctx,true);
      if(direct)return direct;
      const result=await googleStore(env).getDrimeReadableMedia(mediaKey).catch(()=>({record:null,unavailable:true}));
      if(result.unavailable)return drimeCatalogUnavailableResponse(result);
      const media=result.record;
      if(!media||media.storageProvider!=='drime'||media.accountId!=='drime:primary'||media.trashedAt||media.driveTrashed||!media.drimeDisplayPreview)return new Response(null,{status:404,headers:{'cache-control':'private, no-store'}});
      return deliverDrimeEdgeThumbnail(caches.default,url.origin,media,()=>env.GOOGLE_ACCOUNTS.getByName('drime-read-admission').readDrimeDisplay(media),task=>ctx.waitUntil(task),true,request);
    }

    // Intermediate display-resolution JPEG/PNG preview. The URL is protected by
    // the same session authentication as originals; never store private bytes
    // in the shared Cloudflare cache. Browsers may privately cache the response.
    const mediaPreviewMatch = url.pathname.match(/^\/api\/media\/([^/]+)\/preview$/);
    if (mediaPreviewMatch && request.method === 'GET') {
      const mediaKey = decodeURIComponent(mediaPreviewMatch[1]);
      if(mediaKey.startsWith('drime:')){
        const direct=await directDrimeDerivative(request,url,mediaKey,env,ctx);
        if(direct)return direct;
        const result=await googleStore(env).getDrimeReadableMedia(mediaKey).catch(()=>({record:null,unavailable:true}));
        if(result.unavailable){
          if('quota' in result&&result.quota===true){
            const cached=await readDrimeCachedSnapshot(caches.default,url.origin,mediaKey,request);
            if(cached)return cached;
          }
          return drimeCatalogUnavailableResponse(result);
        }
        const media=result.record;
        if(!media)return json({error:'media_not_found'},{status:404});
        if(!media.mimeType.startsWith('image/'))return new Response(null,{status:415});
        return await deliverDrimeEdgeThumbnail(caches.default,url.origin,media,()=>env.GOOGLE_ACCOUNTS.getByName('drime-read-admission').readDrimeThumbnail(media),task=>ctx.waitUntil(task),false,request);
      }
      const store = googleStore(env);
      const media = await store.getMedia(mediaKey,'preview');
      if (!media) return json({ error: 'media_not_found' }, { status: 404 });
      if (!media.mimeType.startsWith('image/')) {
        return json({ error: 'preview_only_for_images' }, { status: 415 });
      }
      if (media.storageProvider === 'drime' || isDrimeCatalogAccount(media.accountId)) {
        return await deliverDrimeEdgeThumbnail(caches.default,url.origin,media,()=>env.GOOGLE_ACCOUNTS.getByName('drime-read-admission').readDrimeThumbnail(media),task=>ctx.waitUntil(task));
      }
      const account = await store.getGoogleDeliveryAccount(media.accountId);
      if (!account) return json({ error: 'storage_account_not_found' }, { status: 404 });

      try {
        const token = await refreshGoogleAccessToken(account.refreshToken, env);
        const authorization = { authorization: `Bearer ${token}` };
        // Candidate native sync only: same provider request, one extra metadata field,
        // no additional D1 query, no change of the existing online preview contract.
        const nativePhoto = request.headers.get('x-hn-native-photo')==='1';
        const revision = nativePhoto ? url.searchParams.get('v') : null;
        if(nativePhoto&&(!revision||!(/^[A-Za-z0-9_:.+\-]{1,128}$/).test(revision)||
          revision!==media.driveModifiedAt||media.trashedAt||media.driveTrashed)){
          return new Response(null,{status:412,headers:{'cache-control':'private, no-store'}});
        }
        const fields=nativePhoto?'thumbnailLink,modifiedTime':'thumbnailLink';
        const metadataResult = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?fields=${fields}`,
          { headers: authorization },
        );
        if (!metadataResult.ok) {
          return json({ error: 'preview_metadata_failed' }, { status: 502 });
        }
        const metadata = await metadataResult.json() as { thumbnailLink?: string; modifiedTime?:string };
        if(nativePhoto&&metadata.modifiedTime!==revision){
          return new Response(null,{status:412,headers:{'cache-control':'private, no-store'}});
        }
        if (!metadata.thumbnailLink) {
          return json({ error: 'preview_unavailable' }, { status: 404 });
        }

        // Google documents =s220 thumbnails. Larger sizes are a best-effort
        // convention, not a documented API guarantee. Never expose this URL
        // to the browser: it is short-lived and requires Google credentials.
        const requested = preferredDrivePreviewUrl(metadata.thumbnailLink);
        const enlarged = requested !== metadata.thumbnailLink;
        let imageResponse = await fetch(requested, { headers: authorization });
        let resolution = drivePreviewQuality(enlarged, false);

        if ((!imageResponse.ok || !imageResponse.body) && enlarged) {
          imageResponse = await fetch(metadata.thumbnailLink, { headers: authorization });
          resolution = drivePreviewQuality(enlarged, true);
        }
        if (!imageResponse.ok || !imageResponse.body) {
          return json({ error: 'preview_fetch_failed' }, { status: 502 });
        }
        const mimeType = imageResponse.headers.get('content-type') || 'image/jpeg';
        if (!isImagePreviewContentType(mimeType)) {
          return json({ error: 'invalid_preview_content_type' }, { status: 502 });
        }
        const headers = privateMediaPreviewHeaders(
          mimeType, resolution, imageResponse.headers.get('content-length'),
        );
        if(nativePhoto){
          headers.set('cache-control','private, no-store');
          headers.set('x-hn-google-preview',
            encodeURIComponent(JSON.stringify([media.key,media.accountId,media.remoteId,revision])));
        }
        return new Response(imageResponse.body, { status: 200, headers });
      } catch (error) {
        console.error('Display preview failed', media.key, error);
        return json({ error: 'preview_fetch_failed' }, { status: 502 });
      }
    }

    const mediaThumbnailMatch = url.pathname.match(/^\/api\/media\/([^/]+)\/thumbnail$/);
    if (mediaThumbnailMatch && request.method === 'GET') {
      const mediaKey = decodeURIComponent(mediaThumbnailMatch[1]);
      if(mediaKey.startsWith('drime:')&&url.searchParams.get('trash')==='1'){
        try{
          const media=await googleStore(env).getDrimeTrashReadableMedia(mediaKey);
          if(!media)return json({error:'drime_trash_read_unavailable'},{status:404,headers:{'cache-control':'private, no-store'}});
          // The same bounded provider derivative; do not download originals
          // for grid tiles or authorize a new active-gallery cache receipt.
          return await env.GOOGLE_ACCOUNTS.getByName('drime-read-admission').readDrimeThumbnail(media);
        }catch{return json({error:'drime_trash_read_pending'},{status:503,headers:{'cache-control':'private, no-store'}});}
      }
      // Reserved Drime gallery keys bypass the Google edge-cache namespace.
      if (mediaKey.startsWith('drime:')) {
        const direct=await directDrimeDerivative(request,url,mediaKey,env,ctx);
        if(direct)return direct;
        const result=await googleStore(env).getDrimeReadableMedia(mediaKey).catch(()=>({record:null,unavailable:true}));
        if(result.unavailable){
          if('quota' in result&&result.quota===true){
            const cached=await readDrimeCachedSnapshot(caches.default,url.origin,mediaKey,request);
            if(cached)return cached;
          }
          return drimeCatalogUnavailableResponse(result);
        }
        const media=result.record;
        if(!media)return json({error:'media_not_found'},{status:404});
        return await deliverDrimeEdgeThumbnail(caches.default,url.origin,media,()=>env.GOOGLE_ACCOUNTS.getByName('drime-read-admission').readDrimeThumbnail(media),task=>ctx.waitUntil(task),false,request);
      }
      const thumbnailCache = caches.default;
      // Preserve existing versioned edge keys; retry is diagnostic only.
      const requestedVersion = url.searchParams.get('v');
      const cacheVersion = requestedVersion &&
        requestedVersion.length <= 128 &&
        /^[A-Za-z0-9_:.+\-]+$/.test(requestedVersion)
        ? requestedVersion : null;
      const thumbnailCacheKey = new Request(
        `${url.origin}/__hn_thumb_cache/${encodeURIComponent(mediaKey)}${cacheVersion ? `?v=${encodeURIComponent(cacheVersion)}` : ''}`,
        { method: 'GET' },
      );
      const cachedThumbnail = await thumbnailCache.match(thumbnailCacheKey);

      const nativeThumbnail = request.headers.get('x-hn-native-photo')==='1';
      if (cachedThumbnail && (!nativeThumbnail || (cacheVersion && cachedThumbnail.headers.has('x-hn-google-thumb')))) {
        const headers = new Headers(cachedThumbnail.headers);
        headers.set('x-hn-thumbnail-cache', 'HIT');
        return new Response(cachedThumbnail.body, {
          status: cachedThumbnail.status,
          headers,
        });
      }

      const store = googleStore(env);
      const media = await store.getMedia(mediaKey,'thumbnail');

      if (!media) {
        return json({ error: 'media_not_found' }, { status: 404 });
      }

      if(nativeThumbnail&&(!cacheVersion||cacheVersion!==media.driveModifiedAt||media.trashedAt||media.driveTrashed)){
        return new Response(null,{status:412,headers:{'cache-control':'private, no-store'}});
      }
      if (media.storageProvider === 'drime' || isDrimeCatalogAccount(media.accountId)) {
        return json({ error: 'drime_thumbnail_identity_unverified' }, { status: 502, headers: { 'cache-control': 'no-store' } });
      }
      const account = await store.getGoogleDeliveryAccount(media.accountId);
      if (!account) {
        return json({ error: 'storage_account_not_found' }, { status: 404 });
      }

      try {
        const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
        // One fallback for the three thumbnail failure branches. Never cache
        // original bytes at the edge; preserve existing response headers.
        const legacyTrashedImageFallback = async (): Promise<Response | null> => {
          if (!media.trashedAt || !media.mimeType.startsWith('image/')) return null;
          const original = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?alt=media`,
            { headers: { authorization: `Bearer ${accessToken}` } },
          );
          if (!original.ok || !original.body) return null;
          return new Response(original.body, {
            status: 200,
            headers: {
              'content-type': media.mimeType || 'image/jpeg',
              'cache-control': 'private, max-age=3600',
              'x-hn-thumbnail-cache': 'LEGACY-ORIGINAL',
            },
          });
        };
        const metadataResponse = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?fields=thumbnailLink,mimeType,modifiedTime`,
          {
            headers: {
              authorization: `Bearer ${accessToken}`,
            },
          },
        );

        if (!metadataResponse.ok) {
          const legacyOriginal = await legacyTrashedImageFallback();
          if (legacyOriginal) return legacyOriginal;
          return json({ error: 'thumbnail_metadata_failed' }, { status: 502 });
        }

        const metadata = await metadataResponse.json() as {
          thumbnailLink?: string;
          mimeType?: string;
          modifiedTime?: string;
        };

        if(nativeThumbnail&&metadata.modifiedTime!==cacheVersion){
          return new Response(null,{status:412,headers:{'cache-control':'private, no-store'}});
        }
        if (!metadata.thumbnailLink) {
          const legacyOriginal = await legacyTrashedImageFallback();
          if (legacyOriginal) return legacyOriginal;
          return new Response(null, { status: 404 });
        }

        const thumbnailResponse = await fetch(metadata.thumbnailLink, {
          headers: {
            authorization: `Bearer ${accessToken}`,
          },
        });

        if (!thumbnailResponse.ok || !thumbnailResponse.body) {
          const legacyOriginal = await legacyTrashedImageFallback();
          if (legacyOriginal) return legacyOriginal;
          return new Response(null, { status: 404 });
        }

        const headers = new Headers();
        headers.set(
          'content-type',
          thumbnailResponse.headers.get('content-type') || 'image/jpeg',
        );
        headers.set('cache-control', 'public, max-age=86400, s-maxage=604800, immutable');
        headers.set('x-hn-thumbnail-cache', 'MISS');
        if(cacheVersion&&cacheVersion===media.driveModifiedAt&&cacheVersion===metadata.modifiedTime&&!media.trashedAt&&!media.driveTrashed)headers.set('x-hn-google-thumb',encodeURIComponent(JSON.stringify([media.key,media.accountId,media.remoteId,cacheVersion])));
        const contentLength = thumbnailResponse.headers.get('content-length');
        if (contentLength) headers.set('content-length', contentLength);

        const response = new Response(thumbnailResponse.body, {
          status: 200,
          headers,
        });

        ctx.waitUntil(
          thumbnailCache.put(
            thumbnailCacheKey,
            new Response(response.clone().body, {
              status: 200,
              headers: response.headers,
            }),
          ),
        );

        return response;
      } catch (error) {
        console.error('Thumbnail proxy failed', media.key, error);
        return new Response(null, { status: 404 });
      }
    }

// endregion media-http
    return null;
}

