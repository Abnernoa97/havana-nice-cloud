import type { inspectDrimeJournal } from './coordinator';

type DiagnosticPage={
  pageCount:number;
  nextCursor:string|null;
  reservedBytes:number;
  rows:ReturnType<typeof inspectDrimeJournal>[];
  stages:Record<string,number>;
  localChecks:{valid:boolean}[];
};

/** Explicit authenticated caller only. No provider calls, mutations, polling,
 * identity disclosure or unbounded inventory reads. */
export async function handleDrimeDiagnostics(request:Request,origin:string,readPage:()=>Promise<DiagnosticPage>):Promise<Response>{
  const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
  if(request.method!=='POST'||request.headers.get('origin')!==origin){
    return Response.json({error:'invalid_origin'},{status:403,headers});
  }
  try{
    const page=await readPage();
    const pending=page.rows.filter(row=>row.stage!=='catalogued'&&row.stage!=='aborted');
    return Response.json({
      pageCount:page.pageCount,
      hasMore:page.nextCursor!==null,
      reservedBytes:page.reservedBytes,
      pendingCount:pending.length,
      pendingBytes:pending.reduce((sum,row)=>sum+row.size,0),
      confirmedBytes:pending.reduce((sum,row)=>sum+row.confirmedBytes,0),
      stages:page.stages,
      fullyAcknowledged:page.localChecks.filter(row=>row.valid).length,
    },{headers});
  }catch{
    return Response.json({error:'drime_diagnostic_unavailable'},{status:503,headers});
  }
}
