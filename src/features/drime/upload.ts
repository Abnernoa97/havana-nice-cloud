import type { MediaRecord } from '../../services/media-types';
type Stage='creating'|'parts'|'small'|'small_pending'|'completing'|'bytes_complete'|'registering'|'remote_saved'|'verified'|'catalogued'|'aborting'|'aborted';
type Journal={id:string;stage:Stage;nextPart:number;chunkSize:number;item?:MediaRecord};
type Reply={selected?:boolean;journal?:Journal|null;error?:string};
const PREFIX='hn-drime-upload:v1:';
const PART=5*1024*1024;
const HEX=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9-]{36}$/i;
const sleep=(ms:number)=>new Promise<void>(resolve=>window.setTimeout(resolve,ms));

function hashFile(file:File):Promise<string>{
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./sha256.worker.ts',import.meta.url),{type:'module'});
    worker.onmessage=(event:MessageEvent<{hash?:string;error?:boolean}>)=>{
      worker.terminate();
      if(event.data.hash&&HEX.test(event.data.hash))resolve(event.data.hash);
      else reject(Error('drime_hash_failed'));
    };
    worker.onerror=()=>{worker.terminate();reject(Error('drime_hash_failed'));};
    worker.postMessage(file);
  });
}
async function digest(bytes:ArrayBuffer){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
async function request(path:string,body:unknown,timeout=180000):Promise<Reply>{
  const response=await fetch('/api/drime/upload/'+path,{
    method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(timeout),
  });
  const data=await response.json().catch(()=>null) as Reply|null;
  if(!response.ok||!data){
    const code=typeof data?.error==='string'&&/^drime_[a-z_]{1,80}$/.test(data.error)?' · '+data.error:'';
    throw Error('HTTP '+response.status+code);
  }
  return data;
}
function validJournal(j:Journal|null|undefined,id:string):j is Journal{
  return Boolean(j&&j.id===id&&j.chunkSize===PART&&Number.isSafeInteger(j.nextPart)&&j.nextPart>=1);
}
function pendingError(reason?:unknown){
  const detail=reason instanceof Error&&/^HTTP [45]\d\d(?: · drime_[a-z_]{1,80})?$/.test(reason.message)?' ('+reason.message+')':'';
  return Error('Drime: subida pendiente de confirmación'+detail+'. Se conserva la sesión; si necesitas reanudar, elige exactamente el mismo archivo.');
}

/** Optional provider injected by the App composition; no Google transport.
 * This namespace stores a recovery ID and checksum, never media bytes or credentials.
 */
export function createDrimeBatchUploader(folderKey:string|null,eventName:string){
  let capability:Promise<boolean>|undefined;
  let displayEnabled=false;
  // A metadata key is a recovery slot, NOT proof of identical content.
  // Serialize only collisions in this batch; unrelated files stay parallel.
  // Keep the v1 receipt format so interrupted older uploads can resume.
  const tails=new Map<string,Promise<void>>();
  const confirmed=new Map<string,Set<string>>();
  const enabled=()=>capability??=(async()=>{
    try{
      const r=await fetch('/api/drime/upload/capability',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(3000)});
      const d=r.ok?await r.json() as {enabled?:boolean;displayEnabled?:boolean}:null;
      displayEnabled=d?.displayEnabled===true;
      return d?.enabled===true;
    }catch{return false;}
  })();
  return async(file:File,onProgress:(bytes:number,retrying?:boolean)=>void):Promise<MediaRecord|null>=>{
    if(!/^(image|video)\//.test(file.type)||!/\.[a-z0-9]{1,16}$/i.test(file.name)||file.size<1||file.size>20_000_000_000)return null;
    // Locate pending work before checking capability or hashing the file. A
    // temporarily unavailable provider must not silently duplicate it in Google.
    const proof=await digest(new TextEncoder().encode(JSON.stringify([file.name,file.size,file.type,folderKey,eventName])).buffer);
    const localKey=PREFIX+proof;
    const previous=tails.get(proof)??Promise.resolve();
    const work=previous.then(async()=>{
      let existing:string|null;
      try{existing=window.localStorage.getItem(localKey);}catch{throw pendingError();}
      if(!await enabled()){
        if(existing!==null)throw pendingError();
        return null;
      }
      let sha256:string;
      try{sha256=await hashFile(file);}catch{if(existing!==null)throw pendingError();return null;}
      if(confirmed.get(proof)?.has(sha256))throw Error('Drime: archivo idéntico ya confirmado en este lote. No se duplicó.');
      let id:string,hadPending:boolean,receipt:string;
      try{
        const latest=window.localStorage.getItem(localKey);
        hadPending=latest!==null;
        if(hadPending){
          const saved=JSON.parse(latest!) as {id?:string;sha256?:string};
          if(!saved.id||!UUID.test(saved.id)||saved.sha256!==sha256)throw pendingError();
          id=saved.id;
        }else{id=crypto.randomUUID();}
        receipt=JSON.stringify({id,sha256});
        window.localStorage.setItem(localKey,receipt);
        if(window.localStorage.getItem(localKey)!==receipt)throw pendingError();
      }catch{throw pendingError();}
      const release=()=>{try{if(window.localStorage.getItem(localKey)===receipt)window.localStorage.removeItem(localKey);}catch{}};
      let j:Journal;
      try{
        const begin=await request('begin',{id,name:file.name,size:file.size,mime:file.type,sha256,folderKey,eventName});
        if(begin.selected===false&&!hadPending){release();return null;}
        if(!validJournal(begin.journal,id))throw pendingError();
        j=begin.journal;
        if(j.stage==='aborted'){release();throw Error('Drime: sesión cancelada sin subir el archivo.');}
        const count=Math.ceil(file.size/PART);
        if(j.nextPart>count+1)throw pendingError();
        if(j.stage==='small'||j.stage==='parts'){
          // Prepare only one next local fragment while the current one is in
          // flight. Network requests and durable acknowledgements stay serial.
          const prepare=async(n:number)=>{
            const start=(n-1)*PART,end=Math.min(file.size,start+PART);
            const bytes=await file.slice(start,end).arrayBuffer();
            if(bytes.byteLength!==end-start)throw pendingError();
            return {bytes,partHash:await digest(bytes)};
          };
          let prepared:Promise<{bytes:ArrayBuffer;partHash:string}|null>|null=null;
          for(let n=j.nextPart;n<=count;n++){
            const start=(n-1)*PART,end=Math.min(file.size,start+PART);
            const {bytes,partHash}=(prepared?await prepared:null)??await prepare(n);
            // Rejections are contained even if the current transfer fails.
            // No next-part upload or SQL operation is started here.
            prepared=n<count?prepare(n+1).catch(()=>null):null;
            let advanced=false;
            for(let attempt=0;attempt<2;attempt++){
              try{
                const r=await fetch('/api/drime/upload/part',{
                  method:'POST',credentials:'same-origin',signal:AbortSignal.timeout(60000),
                  headers:{'content-type':'application/octet-stream','x-drime-upload-id':id,'x-drime-part':String(n),'x-drime-sha256':partHash},
                  body:bytes,
                });
                const result=await r.json() as Reply;
                if(r.ok&&validJournal(result.journal,id)){j=result.journal;advanced=j.nextPart===n+1||j.stage==='remote_saved';if(advanced)break;}
              }catch{}
              const status=await request('status',{id},12000).catch(()=>null);
              if(!validJournal(status?.journal,id))break;
              j=status.journal;
              if(j.nextPart===n+1||j.stage==='remote_saved'){advanced=true;break;}
              if(j.stage!=='parts'||j.nextPart!==n||attempt===1)break;
              // Recheck after the server's 90s durable lease. A stale or
              // unavailable status cannot authorize a second PUT of the bytes.
              onProgress(start,true);await sleep(92000);
              const fresh=await request('status',{id},12000).catch(()=>null);
              if(!validJournal(fresh?.journal,id))break;
              j=fresh.journal;
              if(j.nextPart===n+1||j.stage==='remote_saved'){advanced=true;break;}
              if(j.stage!=='parts'||j.nextPart!==n)break;
            }
            if(!advanced)throw pendingError();
            onProgress(end);
          }
        }
        if(j.stage!=='catalogued'){
          if(!['parts','remote_saved','verified','bytes_complete','registering'].includes(j.stage))throw pendingError();
          const thumbnail=await import('./thumbnail').then(m=>m.createDrimeThumbnail(file)).catch(()=>undefined);
          let final:Reply|null;
          try{final=await request('finish',{id,thumbnail});}
          catch(error){
            final=await request('status',{id},12000).catch(()=>null);
            if(!validJournal(final?.journal,id)||final.journal.stage!=='catalogued')throw pendingError(error);
          }
          if(!validJournal(final?.journal,id))throw pendingError();
          j=final.journal;
        }
        if(j.stage!=='catalogued'||!j.item||j.item.storageProvider!=='drime'||j.item.key!=='drime:'+id||j.item.sha256Checksum!==sha256)throw pendingError();
        const hashes=confirmed.get(proof)??new Set<string>();
        hashes.add(sha256);confirmed.set(proof,hashes);
        release();onProgress(file.size);
        // The master is already confirmed; optional preview never changes its result.
        if(displayEnabled&&file.type.startsWith('image/')&&!j.item.drimeDisplayPreview){
          void import('./display-upload').then(m=>m.tryDisplayUpload(file,id,sha256)).catch(()=>{});
        }
        return j.item;
      }catch(error){
        // An ambiguous or selected Drime session is never retried via Google.
        if(error instanceof Error&&error.message.startsWith('Drime:'))throw error;
        throw pendingError(error);
      }
    });
    // Never let a failed transfer poison the next independent file. A
    // conflicting pending receipt still blocks it safely at the hash check.
    const tail=work.then(()=>undefined,()=>undefined);
    tails.set(proof,tail);
    void tail.then(()=>{if(tails.get(proof)===tail)tails.delete(proof);});
    return work;
  };
}
