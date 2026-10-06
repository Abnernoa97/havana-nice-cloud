interface Env {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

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

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return json({ ok: true, service: 'havana-nice-cloud' });
    }

    if (url.pathname === '/api/oauth/google/status') {
      return json({
        configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        callback: `${url.origin}/api/oauth/google/callback`,
        scope: DRIVE_SCOPE,
      });
    }

    if (url.pathname === '/api/oauth/google/start') {
      if (!env.GOOGLE_CLIENT_ID) {
        return json(
          { error: 'google_oauth_not_configured' },
          { status: 503 },
        );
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
      const expectedState = readCookie(request, 'hn_google_oauth_state');
      const returnedState = url.searchParams.get('state');
      const errorCode = url.searchParams.get('error');
      const code = url.searchParams.get('code');

      if (errorCode) {
        return json({ error: 'google_authorization_denied', detail: errorCode }, { status: 400 });
      }

      if (!expectedState || !returnedState || expectedState !== returnedState) {
        return json({ error: 'invalid_oauth_state' }, { status: 400 });
      }

      if (!code) {
        return json({ error: 'missing_authorization_code' }, { status: 400 });
      }

      // Token exchange is intentionally not performed until the encrypted
      // server-side account store is bound. Never place refresh tokens in
      // browser storage or commit them to GitHub.
      return json(
        {
          ok: false,
          stage: 'callback_verified',
          message: 'Secure token storage must be configured before connecting accounts.',
        },
        { status: 503 },
      );
    }

    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
