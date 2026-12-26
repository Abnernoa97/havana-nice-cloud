import { handleDrimeDiagnostics } from '../../integrations/drime/diagnostics';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleDrimeStorage(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region drime-storage
    if(url.pathname==='/api/storage/drime/cleanup'&&request.method==='POST'){
      const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
      if(request.headers.get('origin')!==url.origin)return json({error:'invalid_origin'},{status:403,headers});
      const body=await request.json().catch(()=>null) as {confirm?:string}|null;
      if(body?.confirm!=='cancel-stale-incomplete')return json({error:'confirmation_required'},{status:400,headers});
      try{return json(await googleStore(env).cleanupStaleDrimeUploads(),{headers});}
      catch{return json({error:'drime_cleanup_unconfirmed'},{status:503,headers});}
    }

    if (url.pathname === '/api/storage/drime/diagnostics' && request.method === 'POST') {
      return handleDrimeDiagnostics(request,url.origin,cursor=>googleStore(env).inspectDrimeUploads(cursor));
    }

    // Existing private session; no Google catalog read, token exposure or polling.
    if (url.pathname === '/api/storage/drime' && request.method === 'GET') {
      const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
      try {
        if (!env.DRIME_STORAGE) return json({ connected: false, error: 'not_configured' }, { status: 503, headers });
        const quota = await env.DRIME_STORAGE.getQuota() as { connected?: boolean; usedBytes?: number; totalBytes?: number; availableBytes?: number } | null;
        if (!quota?.connected || typeof quota.usedBytes !== 'number' || typeof quota.totalBytes !== 'number' || typeof quota.availableBytes !== 'number' ||
            !Number.isSafeInteger(quota.usedBytes) || !Number.isSafeInteger(quota.totalBytes) || !Number.isSafeInteger(quota.availableBytes) ||
            quota.usedBytes < 0 || quota.totalBytes < 0 || quota.availableBytes !== Math.max(0,quota.totalBytes-quota.usedBytes)) {
          return json({ connected: false, error: 'provider_unavailable' }, { status: 502, headers });
        }
        return json({ connected: true, usedBytes: quota.usedBytes, totalBytes:quota.totalBytes, availableBytes: quota.availableBytes, writeReady: env.DRIME_WRITE_ENABLED==='1' }, { headers });
      } catch {
        return json({ connected: false, error: 'provider_unavailable' }, { status: 502, headers });
      }
    }

    if (url.pathname === '/api/storage/drime/test' && request.method === 'POST') {
      const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
      if (request.headers.get('origin') !== url.origin ||
          !request.headers.get('content-type')?.startsWith('application/json')) {
        return json({ error: 'invalid_origin' }, { status: 403, headers });
      }
      try {
        if (!env.DRIME_STORAGE) return json({ ok: false, stage: 'configuration', cleaned: false }, { status: 503, headers });
        const result = await env.DRIME_STORAGE.testStorage() as { ok?: boolean; stage?: string; cleaned?: boolean } | null;
        const allowed = ['configuration', 'presign', 'transfer', 'register', 'download', 'integrity', 'verified'];
        const stage = result?.stage && allowed.includes(result.stage) ? result.stage : 'service';
        return json({ ok: result?.ok === true && stage === 'verified', stage, cleaned: result?.cleaned === true }, { headers });
      } catch {
        return json({ ok: false, stage: 'service', cleaned: false }, { status: 502, headers });
      }
    }

// endregion drime-storage
    return null;
}

