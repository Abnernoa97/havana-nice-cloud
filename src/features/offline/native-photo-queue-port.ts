import { parseNativePhotoCauses, type NativePhotoCauses } from './native-photo-causes';
import { nativePhotoQueueMessage } from './native-photo-port';
export type NativeQueueOverview={photoCount:number;thumbnailsReady:number;previewsReady:number;storedBytes:number};
type QueueProgress={causes?:NativePhotoCauses;quality?:{total:number;attempted:number;confirmed:number;active:boolean};overview?:NativeQueueOverview;state:string;total:number;attempted:number;confirmed:number;missing:number;unverified:number;reason?:string|null};
type Message=typeof nativePhotoQueueMessage;
const delay=()=>new Promise<void>(resolve=>setTimeout(resolve,800));
/** A client ticket is known before start. Missing ACK never authorizes another
 * start or the old web downloader. Any uncertain termination requests pause. */
export async function runNativePhotoQueue(revision:string,automatic:boolean,signal:AbortSignal,
    current:()=>boolean,onProgress:(progress:QueueProgress)=>void,
    message:Message=nativePhotoQueueMessage,wait:()=>Promise<void>=delay,deviceLocal=false):Promise<QueueProgress>{
  if((!deviceLocal&&!/^[A-Za-z0-9_-]{1,128}$/.test(revision))||signal.aborted||!current())throw Error('native_queue_revision');
  let runId=crypto.randomUUID();
  const etag='"hn-catalog-'+revision+'"', prefix=deviceLocal?'photo-device-':'photo-queue-';
  const pause=()=>message({op:prefix+'pause',runId}).catch(()=>null);
  const abort=()=>{void pause();};
  signal.addEventListener('abort',abort,{once:true});
  let finished=false;
  try{
    const request={op:prefix+'start',runId,wifiOnly:automatic,...(deviceLocal?{}:{etag})};
    let start=await message(request);
    // Retry only a confirmed busy response, never an uncertain start.
    if(deviceLocal)for(let attempt=0;start?.busy&&attempt<12&&!signal.aborted&&current();attempt++){
      await wait();
      if(signal.aborted||!current())break;
      start=await message(request);
    }
    // ACK can be lost; query the same ticket, never start twice. A reopened
    // page can attach only to a ticket returned by the device-scoped bridge.
    if(start&&(!start.ok||!start.runId||(!deviceLocal&&start.runId!==runId)||
      (deviceLocal&&!/^[a-f0-9-]{36}$/.test(start.runId))))throw Error('native_queue_start_denied');
    if(deviceLocal&&start?.ok)runId=start.runId!;
    let misses=0,paused=false,pausedPolls=0;
    while(true){
      if((signal.aborted||!current())&&!paused){paused=true;await pause();}
      const reply=await message({op:prefix+'status',runId});
      if(reply?.ok&&reply.runId===runId){
        const {state,total,attempted,confirmed,missing,unverified,reason}=reply;
        const counts=[total,attempted,confirmed,missing,unverified];
        if(!counts.every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0)||
          attempted!>total!||confirmed!+missing!+unverified!>attempted!||
          !['running','complete','partial','paused','superseded','busy'].includes(state??''))throw Error('native_queue_status_invalid');
        // Older native clients do not provide a cumulative inventory. Never
        // manufacture it from this session's confirmed task count.
        const o=reply.overview as Partial<NativeQueueOverview>|null|undefined;
        const overview=o&&[o.photoCount,o.thumbnailsReady,o.previewsReady,o.storedBytes].every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0)&&
          o.photoCount!<=200000&&o.thumbnailsReady!<=o.photoCount!&&o.previewsReady!<=o.photoCount!&&
          o.storedBytes!<=(o.thumbnailsReady!+o.previewsReady!)*15*1024*1024 ? o as NativeQueueOverview : undefined;
        const q=[reply.qualityTotal,reply.qualityAttempted,reply.qualityConfirmed];
        const quality=q.every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=8)&&
          reply.qualityConfirmed!<=reply.qualityAttempted!&&reply.qualityAttempted!<=reply.qualityTotal!&&
          typeof reply.qualityActive==='boolean' ? {total:reply.qualityTotal!,attempted:reply.qualityAttempted!,
            confirmed:reply.qualityConfirmed!,active:reply.qualityActive}:undefined;
        const causes=parseNativePhotoCauses(reply.causes,attempted!,missing!,unverified!);
        const progress={...(causes?{causes}:{}),state:state!,total:total!,attempted:attempted!,confirmed:confirmed!,missing:missing!,unverified:unverified!,reason,...(overview?{overview}: {}),...(quality?{quality}: {})};
        onProgress(progress);misses=0;
        if(state!=='running'){finished=true;return progress;}
      }else if(++misses>=3)throw Error('native_queue_status_unconfirmed');
      if(paused&&++pausedPolls>=60)throw Error('native_queue_pause_unconfirmed');
      await wait();
    }
  }finally{
    signal.removeEventListener('abort',abort);
    if(!finished)await pause();
  }
}
