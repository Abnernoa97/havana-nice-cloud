import { readCloudflareUsage } from '../cloudflare-usage';
import { json } from './response';
import type { Env } from '../contracts/env';

export async function handleUsage(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region usage
    if (url.pathname === '/api/admin/cloudflare-usage' && request.method === 'GET') {
      // Authenticated usage; no DO read or private identifiers.
      const usage = await readCloudflareUsage(env, new Date(), url.searchParams.get('fresh') === '1');
      return json(usage, {
        headers: {
          'cache-control': 'private, no-store, max-age=0',
          'x-content-type-options': 'nosniff',
        },
      });
    }

// endregion usage
    return null;
}

