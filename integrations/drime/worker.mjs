import { WorkerEntrypoint } from 'cloudflare:workers';

function diagnostic(reason, httpStatus) {
  // Fixed categories and status only: no body, URL, account identifiers or credentials.
  console.info('DRIME_QUOTA_RESULT', JSON.stringify({ reason, ...(Number.isInteger(httpStatus) ? { httpStatus } : {}) }));
  return { connected: false, error: reason };
}

function quotaBytes(value) {
  if (typeof value === 'string' && /^\d{1,16}$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

// Internal RPC only. No public request can access the provider or its token.
export default class DrimeStorage extends WorkerEntrypoint {
  fetch() { return new Response('Not found', { status: 404 }); }

  async getQuota() {
    const token = typeof this.env.DRIME_API_TOKEN === 'string' ? this.env.DRIME_API_TOKEN.trim() : '';
    if (!token) return diagnostic('not_configured');
    let response;
    try {
      response = await fetch('https://app.drime.cloud/api/v1/user/space-usage?workspaceId=0', {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        redirect: 'manual', signal: AbortSignal.timeout(12000),
      });
    } catch (error) {
      return diagnostic(error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network_error');
    }
    if (!response.ok) return diagnostic('provider_http_error', response.status);
    let data;
    try {
      data = await response.json();
    } catch {
      return diagnostic('invalid_json', response.status);
    }
    if (data?.status !== 'success') return diagnostic('unexpected_api_status', response.status);
    const usedBytes = quotaBytes(data.used), availableBytes = quotaBytes(data.available);
    if (usedBytes === null || availableBytes === null) return diagnostic('invalid_quota', response.status);
    console.info('DRIME_QUOTA_RESULT', JSON.stringify({ reason: 'connected', httpStatus: response.status }));
    return { connected: true, usedBytes, availableBytes };
  }
}
