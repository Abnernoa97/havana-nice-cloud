import { validDirectPilotGeometry } from '../../integrations/drime/upload-admission';
import { handleDirectV2Request } from '../../integrations/drime/direct/control';
import { nativeDrimeAllowsNew } from '../../integrations/drime/native-admission';
import { seedDrimeEdgeThumbnail } from '../../integrations/drime/edge-thumbnail';
import { DRIME_PART_BYTES, validDrimeSpec, type DrimeUploadSpec } from '../../integrations/drime/coordinator';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleDrimeUpload(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region drime-upload-http
    if(url.pathname==='/api/drime/upload/direct-v2')return handleDirectV2Request(request,env.DRIME_WRITE_ENABLED==='1'&&env.DRIME_NATIVE_WRITE_ENABLED==='1'&&env.DRIME_DIRECT_V2_ENABLED==='1',googleStore(env));
    if (url.pathname === '/api/drime/upload/capability' && request.method === 'GET') {
      const enabled=env.DRIME_WRITE_ENABLED==='1'&&Boolean(env.DRIME_STORAGE);
      return json({enabled,nativeEnabled:enabled&&env.DRIME_NATIVE_WRITE_ENABLED==='1',directEnabled:enabled&&env.DRIME_NATIVE_WRITE_ENABLED==='1'&&env.DRIME_DIRECT_V2_ENABLED==='1',displayEnabled:enabled&&env.DRIME_DISPLAY_PREVIEW_ENABLED==='1'},{headers:{'cache-control':'private, no-store'}});
    }
    if (url.pathname.startsWith('/api/drime/upload/') && request.method === 'POST') {
      const headers={'cache-control':'private, no-store'};
      if(env.DRIME_WRITE_ENABLED!=='1'||!env.DRIME_STORAGE)return json({error:'drime_upload_unavailable'},{status:503,headers});
      if(request.headers.get('origin')!==url.origin)return json({error:'invalid_origin'},{status:403,headers});
      const store=googleStore(env);
      const path=url.pathname;
      if(path==='/api/drime/upload/recovery-check'){
        if(request.headers.get('x-havana-native-drime')!=='1')return json({error:'invalid_native_request'},{status:400,headers});
        const body=await request.json().catch(()=>null) as Omit<DrimeUploadSpec,'sha256'>|null;
        const spec=body?{...body,sha256:'0'.repeat(64)}:null;
        if(!spec||!validDrimeSpec(spec))return json({ready:false,reason:'invalid_file'},{headers});
        const mode=url.searchParams.get('direct');
        if(mode==='primary'){
          const enabled=env.DRIME_DIRECT_V2_ENABLED==='1'&&env.DRIME_NATIVE_WRITE_ENABLED==='1';
          const result=enabled&&validDirectPilotGeometry(spec.size,DRIME_PART_BYTES)
            ?await store.checkDrimeRecovery(spec,false)
            :{ready:false,reason:enabled?'invalid_file':'disabled'};
          return json({...result,primary:true},{headers});
        }
        if(mode)return json(env.DRIME_DIRECT_V2_ENABLED==='1'&&env.DRIME_NATIVE_WRITE_ENABLED==='1'&&validDirectPilotGeometry(spec.size,DRIME_PART_BYTES)?await store.checkDrimeRecovery(spec,mode!=='recovery'):{ready:false,reason:'disabled'},{headers});
        if(!nativeDrimeAllowsNew(env.DRIME_NATIVE_WRITE_ENABLED,env.DRIME_NATIVE_PILOT_MIB,spec.size))return json({ready:false,reason:'native_limit_or_disabled'},{headers});
        return json(await store.checkDrimeRecovery(spec),{headers});
      }
      if(path==='/api/drime/upload/begin'){
        const spec=await request.json().catch(()=>null) as DrimeUploadSpec|null;
        if(!spec||!validDrimeSpec(spec))return json({error:'invalid_drime_upload'},{status:400,headers});
        const nativeRequest=request.headers.get('x-havana-native-drime')==='1';
        const nativePilotAllowsNew=nativeDrimeAllowsNew(env.DRIME_NATIVE_WRITE_ENABLED,env.DRIME_NATIVE_PILOT_MIB,spec.size);
        if(nativeRequest&&!nativePilotAllowsNew&&!await store.getDrimeUpload(spec.id))return json({selected:false},{headers});
        const preferDrime=nativeRequest&&request.headers.get('x-havana-drime-recovery')==='1';
        const resumeOnly=nativeRequest&&request.headers.get('x-havana-drime-resume-only')==='1';
        const result=resumeOnly?await store.beginDrimeUpload(spec,true,true):preferDrime?await store.beginDrimeUpload(spec,true):await store.beginDrimeUpload(spec);
        return json(result,{status:result.error?409:200,headers});
      }
      if(path==='/api/drime/upload/display'){
        if(env.DRIME_DISPLAY_PREVIEW_ENABLED!=='1')return json({status:'rejected'},{status:404,headers});
        const id=request.headers.get('x-drime-upload-id')||'';
        const sha=request.headers.get('x-drime-sha256')||'';
        const expected=Number(request.headers.get('content-length'));
        if(!/^[a-f0-9-]{36}$/i.test(id)||!/^[a-f0-9]{64}$/.test(sha)||request.headers.get('content-type')!=='image/jpeg'||!Number.isSafeInteger(expected)||expected<12||expected>1024*1024||!request.body)return json({status:'rejected'},{status:400,headers});
        const journal=await store.getDrimeUpload(id);
        if(journal?.stage!=='catalogued'||journal.item?.key!=='drime:'+id||journal.item.sha256Checksum!==sha)return json({status:'rejected'},{status:409,headers});
        const bytes=new Uint8Array(expected);let offset=0;const reader=request.body.getReader();
        try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>expected)return json({status:'rejected'},{status:400,headers});bytes.set(value,offset);offset+=value.length;}}
        finally{await reader.cancel().catch(()=>{});}
        if(offset!==expected)return json({status:'rejected'},{status:400,headers});
        return json(await store.finishDrimeDisplayPreview('drime:'+id,sha,bytes.buffer),{headers});
      }
      if(path==='/api/drime/upload/part'){
        const id=request.headers.get('x-drime-upload-id')||'';
        const part=Number(request.headers.get('x-drime-part'));
        const hash=request.headers.get('x-drime-sha256')||'';
        const expected=Number(request.headers.get('content-length'));
        if(!Number.isSafeInteger(expected)||expected<=0||expected>5*1024*1024||!request.body)return json({error:'invalid_drime_part'},{status:400,headers});
        const reader=request.body.getReader();
        const bytes=new Uint8Array(expected);let offset=0;
        try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>expected)return json({error:'invalid_drime_part'},{status:400,headers});bytes.set(value,offset);offset+=value.length;}}
        finally{await reader.cancel().catch(()=>{});}
        if(offset!==expected)return json({error:'invalid_drime_part'},{status:400,headers});
        const result=await store.putDrimeUploadPart(id,part,bytes.buffer,hash);
        return json(result,{status:result.error?409:200,headers});
      }
      if(path==='/api/drime/upload/display-recover'){
        if(env.DRIME_DISPLAY_PREVIEW_ENABLED!=='1')return json({status:'rejected'},{status:404,headers});
        const id=request.headers.get('x-drime-upload-id')||'';
        const sha=request.headers.get('x-drime-sha256')||'';
        if(!/^[a-f0-9-]{36}$/i.test(id)||!/^[a-f0-9]{64}$/.test(sha)||request.body!==null)return json({status:'rejected'},{status:400,headers});
        return json(await store.recoverDrimeDisplayPreview(id,sha),{headers});
      }
      const body=await request.json().catch(()=>null) as {id?:string;thumbnail?:string}|null;
      const id=typeof body?.id==='string'?body.id:'';
      if(path==='/api/drime/upload/status')return json({journal:await store.getDrimeUpload(id)},{headers});
      if(path==='/api/drime/upload/finish'){
        const result=await store.finishDrimeUpload(id,body?.thumbnail);
        if(!result.error&&result.journal?.stage==='catalogued'&&result.journal.item&&body?.thumbnail){
          ctx.waitUntil(seedDrimeEdgeThumbnail(caches.default,url.origin,result.journal.item,body.thumbnail));
        }
        return json(result,{status:result.error?409:200,headers});
      }
      if(path==='/api/drime/upload/abort')return json(await store.abortDrimeUpload(id),{headers});
      return json({error:'not_found'},{status:404,headers});
    }

// endregion drime-upload-http
    return null;
}

