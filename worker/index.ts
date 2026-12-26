import { SqlAudit } from './sql-audit';
import { DRIME_EDGE_PREFIX } from '../integrations/drime/edge-thumbnail';
import { getAppAccessPassword, isAuthenticated } from './auth/session';
import { json } from './http/response';
import { handleAuthRequest } from './auth/routes';
import { handleAudioRequest } from './audio/routes';
import type { Env } from './contracts/env';
import { googleStore } from './storage/lookup';
export { GoogleAccountStore } from './storage/rpc';
import { handleCatalogAdmin } from './catalog/admin-routes';
import { handleDrimeStorage } from './drime/storage-routes';
import { handleUsage } from './http/usage-routes';
import { handleCatalogRead } from './catalog/read-routes';
import { handleOpfsRoutes } from './opfs/routes';
import { handleGoogleStatus, handleGoogleAccounts, handleGoogleRefresh, handleGoogleOAuth } from './google/account-routes';
import { handleBooks } from './books/routes';
import { handleFolderRoutes } from './catalog/folder-routes';
import { handleTrashRoutes } from './catalog/trash-routes';
import { handleDuplicateRoutes } from './catalog/duplicate-routes';
import { handleSelectionRoutes } from './catalog/selection-routes';
import { handleMediaDelivery } from './media/delivery-routes';
import { handleDrimeUpload } from './drime/upload-routes';
import { handleNativeRegistration, handleGoogleUpload } from './google/upload-routes';
import { handleGoogleSync } from './google/sync-routes';

const httpSqlAudit=new SqlAudit();
export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if(url.pathname.startsWith(DRIME_EDGE_PREFIX))return new Response(null,{status:404,headers:{'cache-control':'private, no-store'}});
    const accessPassword = getAppAccessPassword(env);
    const authenticated = await isAuthenticated(request, env);

    const authResponse = await handleAuthRequest(request, url, accessPassword, authenticated, () => googleStore(env));
    if (authResponse) return authResponse;

    if (!authenticated) {
      return json({ error: 'authentication_required' }, { status: 401 });
    }
    httpSqlAudit.request(url,request.method,request.headers.has('range'),Date.now(),request.headers.get('x-hn-offline-sync')==='1');

    const path = url.pathname;
    if (path === '/api/catalog/maintenance' || path === '/api/catalog/events' || path === '/api/admin/catalog-history-status') {
      const response = await handleCatalogAdmin(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/storage/drime' || path.startsWith('/api/storage/drime/')) {
      const response = await handleDrimeStorage(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/admin/cloudflare-usage') {
      const response = await handleUsage(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/catalog/item' || path === '/api/bootstrap') {
      const response = await handleCatalogRead(request, url, env, ctx);
      if (response) return response;
    }
    if (path.startsWith('/api/opfs/')) {
      const response = await handleOpfsRoutes(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/oauth/google/status') {
      const response = await handleGoogleStatus(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/books') {
      const response = await handleBooks(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/google/accounts') {
      const response = await handleGoogleAccounts(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/folders' || path.startsWith('/api/folders/')) {
      const response = await handleFolderRoutes(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/media/delete' || path === '/api/trash' || path.startsWith('/api/trash/')) {
      const response = await handleTrashRoutes(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/media/duplicates') {
      const response = await handleDuplicateRoutes(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/media/group' || path === '/api/media/move') {
      const response = await handleSelectionRoutes(request, url, env, ctx);
      if (response) return response;
    }
    if (url.pathname === '/api/audio' || url.pathname.startsWith('/api/audio/')) {
      const audioResponse = await handleAudioRequest(request, url, env, googleStore);
      if (audioResponse) return audioResponse;
    }

    if (path === '/api/media' || /^\/api\/media\/[^/]+\/(?:content|display|preview|thumbnail)$/.test(path)) {
      const response = await handleMediaDelivery(request, url, env, ctx);
      if (response) return response;
    }
    if (path.startsWith('/api/drime/upload/')) {
      const response = await handleDrimeUpload(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/media/register') {
      const response = await handleNativeRegistration(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/google/auto-sync/baseline' || path === '/api/google/sync') {
      const response = await handleGoogleSync(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/google/accounts/refresh') {
      const response = await handleGoogleRefresh(request, url, env, ctx);
      if (response) return response;
    }
    if (path.startsWith('/api/google/upload/') || path.startsWith('/api/audio/upload/')) {
      const response = await handleGoogleUpload(request, url, env, ctx);
      if (response) return response;
    }
    if (path === '/api/oauth/google/start' || path === '/api/oauth/google/callback') {
      const response = await handleGoogleOAuth(request, url, env, ctx);
      if (response) return response;
    }

    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
