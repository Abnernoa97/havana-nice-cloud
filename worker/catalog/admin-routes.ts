import { readNativeMaintenance, handleNativeMaintenance } from '../native-maintenance';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleCatalogAdmin(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region catalog-admin
    if(url.pathname==='/api/catalog/maintenance')return handleNativeMaintenance(request,q=>googleStore(env).readNativeMaintenance(q));

    if(url.pathname==='/api/admin/catalog-history-status'&&request.method==='GET'){
const headers={'cache-control':'private,no-store'};
try{return json({ready:await googleStore(env).durableArmReady()},{headers});}catch{return json({ready:false},{status:503,headers});}
}
    if(url.pathname==='/api/catalog/events'&&request.method==='GET'){
      if(request.headers.get('origin')!==url.origin||request.headers.get('upgrade')?.toLowerCase()!=='websocket'){
        return new Response(null,{status:403});
      }
      return googleStore(env).fetch(request);
    }

// endregion catalog-admin
    return null;
}

