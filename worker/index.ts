import { DurableObject } from 'cloudflare:workers';

interface AccessIdentity {
  email?: string;
  name?: string;
}

type AccessExecutionContext = ExecutionContext & {
  access?: {
    getIdentity(): Promise<AccessIdentity | null>;
  };
};

interface StoredGoogleAccount {
  id: string;
  email: string;
  displayName: string;
  refreshToken: string;
  quotaLimit: number | null;
  quotaUsage: number | null;
  connectedAt: string;
}

interface PublicGoogleAccount {
  id: string;
  email: string;
  displayName: string;
  quotaLimit: number | null;
  quotaUsage: number | null;
  connectedAt: string;
}

interface Env {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_ACCOUNTS: DurableObjectNamespace<GoogleAccountStore>;
}

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const ACCOUNT_PREFIX = 'google:';

export class GoogleAccountStore extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  async upsertGoogleAccount(account: StoredGoogleAccount): Promise<void> {
    await this.ctx.storage.put(`${ACCOUNT_PREFIX}${account.id}`, account);
  }

  async listGoogleAccounts(): Promise<PublicGoogleAccount[]> {
    const entries = await this.ctx.storage.list({ prefix: ACCOUNT_PREFIX });

    return Array.from(entries.values())
      .map((value) => value as StoredGoogleAccount)
      .map(({ refreshToken: _refreshToken, ...account }) => account)
      .sort((a, b) => a.email.localeCompare(b.email));
  }
}

function json(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store');

  return new Response(JSON.stringify(data), {
    ...init,
    headers,
  });
}

function readCookie(request: Request, name: string) {
  const cookie = request.headers.get('cookie') ?? '';

  for (const part of cookie.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) {
      return decodeURIComponent(value.join('='));
    }
  }

  return null;
}

function googleStore(env: Env) {
  return env.GOOGLE_ACCOUNTS.getByName('primary');
}

async function accessIdentity(ctx: ExecutionContext) {
  const access = (ctx as AccessExecutionContext).access;

  if (!access) {
    return null;
  }

  return access.getIdentity();
}

function clearOAuthState(headers: Headers) {
  headers.append(
    'set-cookie',
    'hn_google_oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0',
  );
}

async function exchangeAuthorizationCode(
  code: string,
  callback: string,
  env: Env,
) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new Error('google_oauth_not_configured');
  }

  const body = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: callback,
    grant_type: 'authorization_code',
  });

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  if (!response.ok) {
    throw new Error('google_token_exchange_failed');
  }

  return response.json() as Promise<{
    access_token: string;
    refresh_token?: string;
  }>;
}

async function getDriveAccount(accessToken: string) {
  const response = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=user,storageQuota',
    {
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!response.ok) {
    throw new Error('google_drive_about_failed');
  }

  return response.json() as Promise<{
    user?: {
      displayName?: string;
      emailAddress?: string;
      permissionId?: string;
    };
    storageQuota?: {
      limit?: string;
      usage?: string;
    };
  }>;
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    const identity = await accessIdentity(ctx);

    if (url.pathname === '/api/health') {
      return json({ ok: true, service: 'havana-nice-cloud' });
    }

    if (url.pathname === '/api/oauth/google/status') {
      return json({
        configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        privateAccess: Boolean(identity?.email),
        callback: `${url.origin}/api/oauth/google/callback`,
        scope: DRIVE_SCOPE,
      });
    }

    if (url.pathname === '/api/google/accounts') {
      if (!identity?.email) {
        return json({ error: 'private_access_required' }, { status: 401 });
      }

      return json({
        accounts: await googleStore(env).listGoogleAccounts(),
      });
    }

    if (url.pathname === '/api/oauth/google/start') {
      if (!identity?.email) {
        return json({ error: 'private_access_required' }, { status: 401 });
      }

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
      if (!identity?.email) {
        return json({ error: 'private_access_required' }, { status: 401 });
      }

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

        await googleStore(env).upsertGoogleAccount({
          id: googleUser.permissionId,
          email: googleUser.emailAddress,
          displayName: googleUser.displayName ?? googleUser.emailAddress,
          refreshToken: token.refresh_token,
          quotaLimit: Number.isFinite(quotaLimit) ? quotaLimit : null,
          quotaUsage: Number.isFinite(quotaUsage) ? quotaUsage : null,
          connectedAt: new Date().toISOString(),
        });

        const headers = new Headers({
          location: '/?google=connected',
          'cache-control': 'no-store',
        });
        clearOAuthState(headers);

        return new Response(null, { status: 302, headers });
      } catch (error) {
        console.error('Google OAuth callback failed', error);

        const headers = new Headers({
          location: '/?google=error',
          'cache-control': 'no-store',
        });
        clearOAuthState(headers);

        return new Response(null, { status: 302, headers });
      }
    }

    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
