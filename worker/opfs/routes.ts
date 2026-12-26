import { handleOpfsVideoRequest } from '../opfs-video-api';
import { videoSourceProof } from '../../src/services/video-source-identity';
import { readCookie, clearCookie } from '../auth/session';
import { DRIVE_SCOPE, exchangeAuthorizationCode, refreshGoogleAccessToken, initiateDriveUpload, getDriveAccount, getDriveFileMetadata } from '../google/transport';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleOpfsRoutes(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region opfs
    // OPFS secondary Google Drive: separate namespace; never mix with primary.
    if (url.pathname === '/api/opfs/google/status') {
      const accounts = await env.GOOGLE_ACCOUNTS.getByName('opfs-video-secondary').listGoogleAccounts();
      const account = accounts[0];
      return json({ linked: Boolean(account), email: account?.email ?? null, configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) }, { headers: { 'cache-control': 'no-store' } });
    }

    // Live, read-only storage quota for the OPFS secondary Google account.
    // Never query or mutate the primary gallery account to populate this bar.
    if (url.pathname === '/api/opfs/google/quota' && request.method === 'GET') {
      const accounts = await env.GOOGLE_ACCOUNTS.getByName('opfs-video-secondary').listStoredGoogleAccounts();
      if (accounts.length !== 1) {
        return json({ error: 'secondary_account_not_connected' }, { status: 409, headers: { 'cache-control': 'private, no-store' } });
      }
      try {
        const accessToken = await refreshGoogleAccessToken(accounts[0].refreshToken, env);
        const about = await getDriveAccount(accessToken);
        const limit = Number(about.storageQuota?.limit);
        const usage = Number(about.storageQuota?.usage);
        if (!about.storageQuota?.limit || !about.storageQuota?.usage ||
            !Number.isSafeInteger(limit) || limit <= 0 ||
            !Number.isSafeInteger(usage) || usage < 0) {
          return json({ error: 'secondary_quota_unavailable' }, { status: 503, headers: { 'cache-control': 'private, no-store' } });
        }
        return json({
          email: accounts[0].email,
          usedBytes: usage,
          totalBytes: limit,
          freeBytes: Math.max(0, limit - usage),
          checkedAt: new Date().toISOString(),
        }, { headers: { 'cache-control': 'private, no-store' } });
      } catch (error) {
        console.error('Secondary Drive quota refresh failed', error);
        return json({ error: 'secondary_quota_refresh_failed' }, { status: 502, headers: { 'cache-control': 'private, no-store' } });
      }
    }

    if (url.pathname === '/api/opfs/google/start') {
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return json({ error: 'google_oauth_not_configured' }, { status: 503 });
      const state = crypto.randomUUID();
      const callback = `${url.origin}/api/opfs/google/callback`;
      const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authorization.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
      authorization.searchParams.set('redirect_uri', callback);
      authorization.searchParams.set('response_type', 'code');
      authorization.searchParams.set('scope', DRIVE_SCOPE);
      authorization.searchParams.set('access_type', 'offline');
      authorization.searchParams.set('prompt', 'consent select_account');
      authorization.searchParams.set('state', state);
      const headers = new Headers({ location: authorization.toString(), 'cache-control': 'no-store' });
      headers.append('set-cookie', `hn_opfs_oauth_state=${encodeURIComponent(state)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
      return new Response(null, { status: 302, headers });
    }

    if (url.pathname === '/api/opfs/google/callback') {
      const expected = readCookie(request, 'hn_opfs_oauth_state');
      const returned = url.searchParams.get('state');
      const code = url.searchParams.get('code');
      if (!expected || !returned || expected !== returned || !code) return json({ error: 'invalid_opfs_oauth_response' }, { status: 400 });
      try {
        const token = await exchangeAuthorizationCode(code, `${url.origin}/api/opfs/google/callback`, env);
        if (!token.refresh_token) return json({ error: 'missing_google_refresh_token' }, { status: 400 });
        const about = await getDriveAccount(token.access_token);
        const googleUser = about.user;
        if (!googleUser?.permissionId || !googleUser.emailAddress) return json({ error: 'missing_google_account_identity' }, { status: 502 });
        const store = env.GOOGLE_ACCOUNTS.getByName('opfs-video-secondary');
        const existing = await store.listGoogleAccounts();
        if (existing.length && existing[0].id !== googleUser.permissionId) return json({ error: 'opfs_account_already_linked' }, { status: 409 });
        await store.upsertGoogleAccount({
          id: googleUser.permissionId, email: googleUser.emailAddress,
          displayName: googleUser.displayName ?? googleUser.emailAddress,
          refreshToken: token.refresh_token,
          quotaLimit: about.storageQuota?.limit ? Number(about.storageQuota.limit) : null,
          quotaUsage: about.storageQuota?.usage ? Number(about.storageQuota.usage) : null,
          connectedAt: new Date().toISOString(), lastOAuthAuthorizationAt: new Date().toISOString(),
          driveScope: token.scope || DRIVE_SCOPE, fullDriveAccess: true,
        });
        const headers = new Headers({ location: '/?opfs=connected', 'cache-control': 'no-store' });
        headers.append('set-cookie', clearCookie('hn_opfs_oauth_state'));
        return new Response(null, { status: 302, headers });
      } catch (error) {
        console.error('OPFS Google OAuth callback failed', error);
        const headers = new Headers({ location: '/?opfs=error', 'cache-control': 'no-store' });
        headers.append('set-cookie', clearCookie('hn_opfs_oauth_state'));
        return new Response(null, { status: 302, headers });
      }
    }

    // Separate compressed-video uploads never touch the primary catalog.
    if (url.pathname.startsWith('/api/opfs/video/')) {
      const response = await handleOpfsVideoRequest(
        request, url,
        env.GOOGLE_ACCOUNTS.getByName('opfs-video-secondary'),
        {
          accessToken: (refreshToken) => refreshGoogleAccessToken(refreshToken, env),
          initiateUpload: initiateDriveUpload,
          quota: getDriveAccount,
          metadata: getDriveFileMetadata,
          sourceProof: async sourceKey => {
            const item=await googleStore(env).getMedia(sourceKey);
            return item ? videoSourceProof(item) : null;
          },
          sourceAllowed: async (sourceKey) => {
            const item = await googleStore(env).getMedia(sourceKey);
            return Boolean(item && !item.trashedAt && item.mimeType.startsWith('video/'));
          },
        },
      );
      if (response) return response;
    }

// endregion opfs
    return null;
}

