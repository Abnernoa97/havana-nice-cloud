import type { inspectDrimeJournal } from './coordinator';

type DiagnosticPage={
  pageCount:number;
  cleanupEligible:number;
  nextCursor:string|null;
  reservedBytes:number;
  rows:(Omit<ReturnType<typeof inspectDrimeJournal>,'stage'>&{stage:string;thumbnailPendingBytes?:number})[];
  stages:Record<string,number>;
  localChecks:{valid:boolean}[];
};

/** Explicit authenticated caller only. No provider calls, mutations, polling,
 * identity disclosure or unbounded inventory reads. */
export async function handleDrimeDiagnostics(request:Request,origin:string,readPage:(cursor:string|null)=>Promise<DiagnosticPage>):Promise<Response>{
  const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
  if(request.method!=='POST'||request.headers.get('origin')!==origin){
    return Response.json({error:'invalid_origin'},{status:403,headers});
  }
  try{
    // Explicit read-only audit: at most ten existing 50-row pages.
    const direct=new URL(request.url).searchParams.get('scope')==='direct';
    const page=await readPage(direct?'direct':null);
    let pagesReviewed=1,reservationChanged=false;
    const seen=new Set<string>();
    while(page.nextCursor!==null&&pagesReviewed<10){
      const cursor=page.nextCursor;
      if(seen.has(cursor))throw Error('diagnostic_cursor_repeated');
      seen.add(cursor);
      const next=await readPage(cursor);
      pagesReviewed++;
      reservationChanged ||= next.reservedBytes!==page.reservedBytes;
      page.reservedBytes=next.reservedBytes;
      page.pageCount+=next.pageCount;
      page.cleanupEligible+=next.cleanupEligible;
      page.rows.push(...next.rows);
      page.localChecks.push(...next.localChecks);
      for(const [stage,count] of Object.entries(next.stages))page.stages[stage]=(page.stages[stage]??0)+count;
      page.nextCursor=next.nextCursor;
    }
    const pending=page.rows.filter(row=>row.stage!=='catalogued'&&row.stage!=='aborted');
    return Response.json({
      ...(direct?{scope:'direct',pendingThumbnails:page.rows.filter(row=>(row.thumbnailPendingBytes??0)>0).length,pendingThumbnailBytes:page.rows.reduce((sum,row)=>sum+(row.thumbnailPendingBytes??0),0)}:{}),pageCount:page.pageCount,pagesReviewed,reservationChanged,
      cleanupEligible:page.cleanupEligible,
      hasMore:page.nextCursor!==null,
      reservedBytes:page.reservedBytes,
      pendingCount:pending.length,
      pendingBytes:pending.reduce((sum,row)=>sum+row.size,0),
      confirmedBytes:pending.reduce((sum,row)=>sum+row.confirmedBytes,0),
      stages:page.stages,
      pendingStages:Object.entries(pending.reduce<Record<string,{count:number;bytes:number;confirmedBytes:number;olderThan24h:number}>>((groups,row)=>{
        const g=groups[row.stage]??(groups[row.stage]={count:0,bytes:0,confirmedBytes:0,olderThan24h:0});
        g.count++;g.bytes+=row.size;g.confirmedBytes+=row.confirmedBytes;
        if(Number.isFinite(row.updatedAt)&&Date.now()-row.updatedAt>=86400000)g.olderThan24h++;
        return groups;
      },{})).map(([stage,summary])=>({stage,...summary})),
      fullyAcknowledged:page.localChecks.filter(row=>row.valid).length,
    },{headers});
  }catch{
    return Response.json({error:'drime_diagnostic_unavailable'},{status:503,headers});
  }
}
