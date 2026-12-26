import { googleQuotaChanged, type GoogleQuotaValues } from '../account-quota';
import type { StoredGoogleAccount } from '../contracts/records';
import { readCookie, clearCookie } from '../auth/session';
import { DRIVE_SCOPE, exchangeAuthorizationCode, refreshGoogleAccessToken, getDriveAccount } from './transport';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleGoogleStatus(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region google-status
    if (url.pathname === '/api/oauth/google/status') {
      return json({
        configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        callback: `${url.origin}/api/oauth/google/callback`,
        scope: DRIVE_SCOPE,
      });
    }

// endregion google-status
    return null;
}

export async function handleGoogleAccounts(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region google-accounts
    if (url.pathname === '/api/google/accounts') {
      return json({
        accounts: await googleStore(env).listGoogleAccounts(),
      });
    }

// endregion google-accounts
    return null;
}

export async function handleGoogleRefresh(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region google-refresh-http
        if (url.pathname === '/api/google/accounts/refresh' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { id?: string; ids?: unknown } | null;
      const store = googleStore(env);
      let ids: string[] | null = null;
      if (body?.ids !== undefined) {
        if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 64 ||
            body.ids.some(id => typeof id !== 'string' || !id || id.length > 256) ||
            body.id !== undefined) return json({ error: 'invalid_quota_targets' }, { status: 400 });
        ids = [...new Set(body.ids as string[])];
      } else if (body?.id) {
        if (typeof body.id !== 'string' || body.id.length > 256) return json({ error: 'invalid_quota_targets' }, { status: 400 });
        ids = [body.id];
      }
      // Targeted native requests no longer enumerate all stored credentials.
      const targets = ids ? await store.getStoredGoogleAccountsByIds(ids) : await store.listStoredGoogleAccounts();
      const observations: Array<{ account: StoredGoogleAccount; next: GoogleQuotaValues }> = [];

      for (const account of targets) {
        try {
          const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
          const about = await getDriveAccount(accessToken);
          const quotaLimit = about.storageQuota?.limit ? Number(about.storageQuota.limit) : null;
          const quotaUsage = about.storageQuota?.usage ? Number(about.storageQuota.usage) : null;

          const nextQuota = {
            quotaLimit: Number.isFinite(quotaLimit) ? quotaLimit : null,
            quotaUsage: Number.isFinite(quotaUsage) ? quotaUsage : null,
          };
          // Most foreground resumes return the same quota. An identical
          // Durable Object put would increment catalog revision, causing every
          // phone's next ETag check to download and scan the complete library.
          if (googleQuotaChanged(account, nextQuota)) {
            observations.push({ account, next: nextQuota });
          }
        } catch (error) {
          console.error('Google quota refresh failed', account.email, error);
        }
      }

      // A full refresh can include more than 64 accounts; bound each storage batch.
      // In normal use all changed accounts share exactly one revision.
      for (let offset = 0; offset < observations.length; offset += 64) {
        try {
          await store.applyGoogleQuotaObservations(observations.slice(offset, offset + 64));
        } catch (error) {
          console.error('Google quota observation commit failed', error);
        }
      }
      return json({
        accounts: await store.listGoogleAccounts(),
      });
    }

// endregion google-refresh-http
    return null;
}

export async function handleGoogleOAuth(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region google-oauth-http
    if (url.pathname === '/api/oauth/google/start') {
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
        return json({ error: 'google_oauth_not_configured' }, { status: 503 });
      }

      const state = crypto.randomUUID();
      const callback = `${url.origin}/api/oauth/google/callback`;
      const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth');

      authorization.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
      authorization.searchParams.set('redirect_uri', callback);
      authorization.searchParams.set('response_type', 'code');
      authorization.searchParams.set('scope', DRIVE_SCOPE);
      authorization.searchParams.set('access_type', 'offline');
      authorization.searchParams.set('prompt', 'consent');
      authorization.searchParams.set('include_granted_scopes', 'true');
      authorization.searchParams.set('state', state);

      const requestedAccountId = url.searchParams.get('accountId')?.trim();
      if (requestedAccountId) {
        const requestedAccount = await googleStore(env).getStoredGoogleAccount(requestedAccountId);
        if (requestedAccount?.email) {
          authorization.searchParams.set('login_hint', requestedAccount.email);
        }
      }

      const headers = new Headers({
        location: authorization.toString(),
        'cache-control': 'no-store',
      });

      headers.append(
        'set-cookie',
        `hn_google_oauth_state=${encodeURIComponent(state)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      );

      return new Response(null, { status: 302, headers });
    }

    if (url.pathname === '/api/oauth/google/callback') {
      const expectedState = readCookie(request, 'hn_google_oauth_state');
      const returnedState = url.searchParams.get('state');
      const errorCode = url.searchParams.get('error');
      const code = url.searchParams.get('code');

      if (errorCode) {
        return json(
          { error: 'google_authorization_denied', detail: errorCode },
          { status: 400 },
        );
      }

      if (!expectedState || !returnedState || expectedState !== returnedState) {
        return json({ error: 'invalid_oauth_state' }, { status: 400 });
      }

      if (!code) {
        return json({ error: 'missing_authorization_code' }, { status: 400 });
      }

      try {
        const callback = `${url.origin}/api/oauth/google/callback`;
        const token = await exchangeAuthorizationCode(code, callback, env);

        if (!token.refresh_token) {
          return json({ error: 'missing_google_refresh_token' }, { status: 400 });
        }

        const about = await getDriveAccount(token.access_token);
        const googleUser = about.user;

        if (!googleUser?.permissionId || !googleUser.emailAddress) {
          return json({ error: 'missing_google_account_identity' }, { status: 502 });
        }

        const quotaLimit = about.storageQuota?.limit
          ? Number(about.storageQuota.limit)
          : null;
        const quotaUsage = about.storageQuota?.usage
          ? Number(about.storageQuota.usage)
          : null;

        const store = googleStore(env);
        const previousAccount = await store.getStoredGoogleAccount(googleUser.permissionId);
        const grantedScope = token.scope || DRIVE_SCOPE;

        await store.upsertGoogleAccount({
          id: googleUser.permissionId,
          email: googleUser.emailAddress,
          displayName: googleUser.displayName ?? googleUser.emailAddress,
          refreshToken: token.refresh_token,
          quotaLimit: Number.isFinite(quotaLimit) ? quotaLimit : null,
          quotaUsage: Number.isFinite(quotaUsage) ? quotaUsage : null,
          connectedAt: previousAccount?.connectedAt ?? new Date().toISOString(),
          lastOAuthAuthorizationAt: new Date().toISOString(),
          driveScope: grantedScope,
          fullDriveAccess: grantedScope.split(/\s+/).includes(DRIVE_SCOPE),
          rootRemoteId: previousAccount?.rootRemoteId ?? null,
          lastSyncAt: previousAccount?.lastSyncAt ?? null,
        });

        const headers = new Headers({
          location: `/?google=connected&accountId=${encodeURIComponent(googleUser.permissionId)}`,
          'cache-control': 'no-store',
        });
        headers.append('set-cookie', clearCookie('hn_google_oauth_state'));

        return new Response(null, { status: 302, headers });
      } catch (error) {
        console.error('Google OAuth callback failed', error);

        const headers = new Headers({
          location: '/?google=error',
          'cache-control': 'no-store',
        });
        headers.append('set-cookie', clearCookie('hn_google_oauth_state'));

        return new Response(null, { status: 302, headers });
      }
    }

// endregion google-oauth-http
    return null;
}

