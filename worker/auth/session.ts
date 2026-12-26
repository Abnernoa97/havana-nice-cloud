// Private session signing, verification and cookie ownership.
interface AccessPasswordConfig { APP_ACCESS_PASSWORD?: string; App_access_password?: string }

export const SESSION_COOKIE = 'hn_cloud_session';
const SESSION_SECONDS = 60 * 60 * 24 * 365;
const DEVICE_TOKEN_SECONDS = 60 * 60 * 24 * 365 * 5;
export const LOGIN_LIMIT = 5;
export const LOGIN_BLOCK_MS = 15 * 60 * 1000;
const encoder = new TextEncoder();


export function readCookie(request: Request, name: string) {
  const cookie = request.headers.get('cookie') ?? '';

  for (const part of cookie.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) {
      return decodeURIComponent(value.join('='));
    }
  }

  return null;
}

function constantTimeStringEqual(left: string, right: string) {
  if (left.length !== right.length) {
    return false;
  }

  let result = 0;
  for (let index = 0; index < left.length; index += 1) {
    result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }

  return result === 0;
}

export async function passwordMatches(candidate: string, expected: string) {
  const [candidateHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(candidate)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);

  const left = new Uint8Array(candidateHash);
  const right = new Uint8Array(expectedHash);

  let result = 0;
  for (let index = 0; index < left.length; index += 1) {
    result |= left[index] ^ right[index];
  }

  return result === 0;
}

function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

async function signSession(payload: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return base64Url(new Uint8Array(signature));
}

export async function createSessionCookie(secret: string) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = `v1.${expires}`;
  const signature = await signSession(payload, secret);
  const value = `${payload}.${signature}`;

  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_SECONDS}`;
}

export async function createDeviceToken(secret: string) {
  const expires = Math.floor(Date.now() / 1000) + DEVICE_TOKEN_SECONDS;
  const nonce = crypto.randomUUID();
  const payload = `d1.${expires}.${nonce}`;
  const signature = await signSession(payload, secret);
  return `${payload}.${signature}`;
}

export async function deviceTokenMatches(token: string, secret: string) {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'd1') return false;

  const expires = Number(parts[1]);
  if (!Number.isFinite(expires) || expires <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const expected = await signSession(payload, secret);
  return constantTimeStringEqual(parts[3], expected);
}


export function getAppAccessPassword(env: AccessPasswordConfig) {
  return env.APP_ACCESS_PASSWORD ?? env.App_access_password;
}

export async function isAuthenticated(request: Request, env: AccessPasswordConfig) {
  const accessPassword = getAppAccessPassword(env);

  if (!accessPassword) {
    return false;
  }

  const token = readCookie(request, SESSION_COOKIE);
  if (!token) {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return false;
  }

  const expires = Number(parts[1]);
  if (!Number.isFinite(expires) || expires <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const payload = `${parts[0]}.${parts[1]}`;
  const expected = await signSession(payload, accessPassword);
  return constantTimeStringEqual(parts[2], expected);
}

export function clearCookie(name: string) {
  return `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
