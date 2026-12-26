// Google Drive HTTP transport; one token cache per Worker isolate.
export interface GoogleOAuthConfig { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string }

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

export async function exchangeAuthorizationCode(
  code: string,
  callback: string,
  env: GoogleOAuthConfig,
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
    scope?: string;
  }>;
}

const googleAccessTokenCache = new Map<string, { token: string; expiresAt: number }>();

export async function refreshGoogleAccessToken(refreshToken: string, env: GoogleOAuthConfig) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new Error('google_oauth_not_configured');
  }

  const cached = googleAccessTokenCache.get(refreshToken);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!response.ok) {
    googleAccessTokenCache.delete(refreshToken);
    throw new Error('google_refresh_failed');
  }

  const data = await response.json() as {
    access_token?: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    throw new Error('google_refresh_missing_access_token');
  }

  const ttlMs = Math.max(5 * 60_000, (Number(data.expires_in) || 3600) * 1000);
  googleAccessTokenCache.set(refreshToken, {
    token: data.access_token,
    expiresAt: Date.now() + ttlMs,
  });

  return data.access_token;
}

export async function generateFreshNativeGoogleId(accessToken: string): Promise<string> {
  const response = await fetch('https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive&type=files', {
    headers: { authorization: 'Bearer ' + accessToken },
  });
  if (!response.ok) throw new Error('google_upload_identity_failed');
  const data = await response.json() as { ids?: unknown };
  const id = Array.isArray(data.ids) && data.ids.length === 1 ? data.ids[0] : null;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(id)) throw new Error('google_upload_identity_invalid');
  return id;
}

export async function initiateDriveUpload(
  accessToken: string,
  fileName: string,
  mimeType: string,
  size: number,
  freshRemoteId?: string,
) {
  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType,md5Checksum,sha256Checksum,webViewLink',
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json; charset=UTF-8',
        'x-upload-content-type': mimeType || 'application/octet-stream',
        'x-upload-content-length': String(size),
      },
      body: JSON.stringify({
        name: fileName,
        mimeType: mimeType || 'application/octet-stream',
        ...(freshRemoteId ? { id: freshRemoteId } : {}),
      }),
    },
  );

  if (!response.ok) {
    throw new Error('google_upload_session_failed');
  }

  const sessionUrl = response.headers.get('location');
  if (!sessionUrl) {
    throw new Error('google_upload_session_missing_location');
  }

  return sessionUrl;
}

export async function getDriveAccount(accessToken: string) {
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

export async function getDriveFileMetadata(accessToken: string, remoteId: string) {
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(remoteId)}?fields=id,name,size,mimeType,createdTime,modifiedTime,trashed,md5Checksum,sha256Checksum&supportsAllDrives=true`,
    {
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!response.ok) {
    throw new Error(`google_drive_file_metadata_failed_${response.status}`);
  }

  return response.json() as Promise<{
    id?: string;
    name?: string;
    size?: string;
    mimeType?: string;
    createdTime?: string;
    modifiedTime?: string;
    trashed?: boolean;
    md5Checksum?: string;
    sha256Checksum?: string;
  }>;
}
