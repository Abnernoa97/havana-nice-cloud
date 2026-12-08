import {DRIME_BACKFILL_MAX_PAGES,DRIME_BACKFILL_MAX_ROWS,validDrimeBackfillCursor} from '../../../integrations/drime/persistent-backfill-policy';
const countKeys=['createdVisible','createdHidden','verifiedVisible','verifiedHidden','pending','conflict','invalid','other'] as const;
type Counts=Record<typeof countKeys[number],number>;
export type DrimeBackfillProgress={processed:number;counts:Counts;cursor:string|null;status:'idle'|'paused'|'complete'|'blocked'|'disabled'|'quota'|'error'};
export function initialDrimeBackfill():DrimeBackfillProgress{
 return {processed:0,counts:{createdVisible:0,createdHidden:0,verifiedVisible:0,verifiedHidden:0,pending:0,conflict:0,invalid:0,other:0},cursor:null,status:'idle'};
}
/** User-initiated bounded work only, no timer, persistence, or automatic retries.
 * Completion only means a prefix scan ended; full audit/certification required. */
export async function runDrimeBackfillBatch(previous:DrimeBackfillProgress,send:(cursor:string|null)=>Promise<Response>,progress:(value:DrimeBackfillProgress)=>void):Promise<DrimeBackfillProgress>{
 let state={...previous,counts:{...previous.counts},status:'paused' as DrimeBackfillProgress['status']};
 const stop=(status:DrimeBackfillProgress['status'])=>({...state,status});
 if(previous.status==='complete'||previous.status==='blocked')return previous;
 try{
  for(let n=0;n<DRIME_BACKFILL_MAX_PAGES;n++){
   const response=await send(state.cursor);
   const data=await response.json() as {status?:string;error?:string;processed?:number;counts?:Partial<Counts>;nextCursor?:unknown};
   if(response.status===403&&data.error==='drime_read_index_backfill_disabled')return stop('disabled');
   if(response.status===429&&data.error==='drime_backfill_budget_unavailable')return stop('quota');
   if(!response.ok||data.status!=='ok'&&data.status!=='interrupted'||!Number.isSafeInteger(data.processed)||data.processed!<0||data.processed!>DRIME_BACKFILL_MAX_ROWS||
      !data.counts||!validDrimeBackfillCursor(data.nextCursor)||countKeys.some(k=>!Number.isSafeInteger(data.counts![k])||data.counts![k]!<0)||
      countKeys.reduce((n,k)=>n+data.counts![k]!,0)!==data.processed)return stop('error');
   const counts=data.counts as Counts;
   if(data.nextCursor!==null&&data.nextCursor<= (state.cursor??'')&&data.status!=='interrupted')return stop('error');
   state={processed:state.processed+data.processed!,counts:{...state.counts},cursor:data.nextCursor,status:'paused'};
   for(const k of countKeys)state.counts[k]+=counts[k];
   progress(state);
   if(counts.pending||counts.conflict||counts.invalid||counts.other)return stop('blocked');
   if(data.status==='interrupted')return stop('error');
   if(data.nextCursor===null)return stop('complete');
  }
  return state;
 }catch{return stop('error');}
}
