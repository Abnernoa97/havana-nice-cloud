import { WorkerEntrypoint } from 'cloudflare:workers';

// Internal RPC only. No public request can access the provider or its token.
export default class DrimeStorage extends WorkerEntrypoint {
  fetch() { return new Response('Not found', { status: 404 }); }

  async getQuota() {
    if (!this.env.DRIME_API_TOKEN) return { connected: false, error: 'not_configured' };
    try {
      const response = await fetch('https://app.drime.cloud/api/v1/user/space-usage?workspaceId=0', {
        headers: { Authorization: 'Bearer ' + this.env.DRIME_API_TOKEN, Accept: 'application/json' },
        redirect: 'error', signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) return { connected: false, error: 'provider_unavailable' };
      const data = await response.json();
      if (data.status !== 'success' || !Number.isSafeInteger(data.used) || !Number.isSafeInteger(data.available) || data.used < 0 || data.available < 0) {
        return { connected: false, error: 'invalid_response' };
      }
      return { connected: true, usedBytes: data.used, availableBytes: data.available };
    } catch {
      return { connected: false, error: 'provider_unavailable' };
    }
  }
}
