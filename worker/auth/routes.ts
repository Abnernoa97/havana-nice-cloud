import { SESSION_COOKIE, readCookie, passwordMatches, createSessionCookie, createDeviceToken, deviceTokenMatches, clearCookie } from './session';
import { json } from '../http/response';

interface LoginStore {
  canAttemptLogin(key: string): Promise<number>;
  recordLoginFailure(key: string): Promise<void>;
  clearLoginFailures(key: string): Promise<void>;
}

/** Public health and authentication endpoints; no private catalogue access. */
export async function handleAuthRequest(
  request: Request, url: URL, accessPassword: string | undefined,
  authenticated: boolean, getStore: () => LoginStore,
): Promise<Response | null> {
    if (url.pathname === '/api/health') {
      return json({ ok: true, service: 'havana-nice-cloud', catalogProtocol: 'etag-v1' });
    }

    if (url.pathname === '/api/auth/status') {
      const headers = new Headers();

      // Ordinary status checks must not rotate the exact session token
      // bound to native offline receipts. Renew only near expiry.
      if (authenticated && accessPassword) {
        const token = readCookie(request, SESSION_COOKIE);
        const expires = Number(token?.split('.')[1]);
        if (Number.isFinite(expires) && expires - Math.floor(Date.now() / 1000) <= 7 * 86400) {
          headers.append('set-cookie', await createSessionCookie(accessPassword));
        }
      }

      return json(
        {
          configured: Boolean(accessPassword),
          authenticated,
        },
        { headers },
      );
    }

    if (url.pathname === '/api/auth/device' && request.method === 'POST') {
      if (!accessPassword) {
        return json({ error: 'app_access_not_configured' }, { status: 503 });
      }

      const body = await request.json().catch(() => null) as { token?: string } | null;
      const valid = Boolean(
        body?.token &&
        await deviceTokenMatches(body.token, accessPassword),
      );

      if (!valid) {
        return json({ error: 'invalid_device_token' }, { status: 401 });
      }

      const headers = new Headers();
      headers.append('set-cookie', await createSessionCookie(accessPassword));
      // Native photo queue must not use a pre-protocol Worker. This opt-in
      // acknowledgement is issued only after the existing device proof;
      // legacy device login, cookies, JSON and storage remain unchanged.
      if (request.headers.get('x-hn-native-photo-queue') === 'v1') {
        headers.set('x-hn-native-photo-queue', 'v1');
      }

      return json(
        {
          ok: true,
          deviceToken: await createDeviceToken(accessPassword),
        },
        { headers },
      );
    }

    if (url.pathname === '/api/auth/login' && request.method === 'POST') {
      if (!accessPassword) {
        return json({ error: 'app_access_not_configured' }, { status: 503 });
      }

      const clientKey = request.headers.get('cf-connecting-ip') ?? 'unknown';
      const store = getStore();
      const blockedFor = await store.canAttemptLogin(clientKey);

      if (blockedFor > 0) {
        return json(
          { error: 'too_many_attempts', retryAfterSeconds: Math.ceil(blockedFor / 1000) },
          { status: 429 },
        );
      }

      const body = await request.json().catch(() => null) as { password?: string } | null;
      const valid = Boolean(
        body?.password &&
        await passwordMatches(body.password, accessPassword),
      );

      if (!valid) {
        await store.recordLoginFailure(clientKey);
        return json({ error: 'invalid_password' }, { status: 401 });
      }

      await store.clearLoginFailures(clientKey);

      const headers = new Headers();
      headers.append('set-cookie', await createSessionCookie(accessPassword));

      return json(
        {
          ok: true,
          deviceToken: await createDeviceToken(accessPassword),
        },
        { headers },
      );
    }

    if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
      const headers = new Headers();
      headers.append('set-cookie', clearCookie(SESSION_COOKIE));
      return json({ ok: true }, { headers });
    }

    return null;
}
