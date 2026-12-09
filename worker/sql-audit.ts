// Diagnostic-only, bounded and anonymous. No storage, timers, network, or
// request payload logging. Counts represent logical KV operations/records,
// not Cloudflare's physical SQLite billing rows.
export type AuditScope='drive'|'drime'|'opfs'|'shared'|'audio'|'books'|'unknown';
type Entry={scope:AuditScope;operation:string;requests:number;repeatedGet:number;readKeys:number;writeKeys:number;deleteKeys:number};
export function storageAuditScope(name:string|undefined,scope:AuditScope):AuditScope{
 return name==='opfs-video-secondary'?'opfs':name==='drime-read-admission'?'drime':name==='primary'?scope:'unknown';
}
export function mediaAuditScope(key:string):AuditScope{return key.startsWith('drime:')?'drime':'drive';}
type MediaHint={key?:string;accountId?:string;storageProvider?:string};
export function mediaScanComposition(values:Iterable<unknown>){
 let driveRecords=0,drimeRecords=0,unknownRecords=0;
 for(const value of values){
  const row=value as MediaHint|null;
  if(!row||typeof row!=='object'){unknownRecords++;continue;}
  if(row.storageProvider==='drime'||row.accountId==='drime:primary'||row.key?.startsWith('drime:'))drimeRecords++;
  else if(typeof row.accountId==='string'&&row.accountId&&!row.accountId.startsWith('drime:'))driveRecords++;
  else unknownRecords++;
 }
 return {driveRecords,drimeRecords,unknownRecords};
}
export function auditRoute(path:string,method:string):{scope:AuditScope;operation:string}|null{
 const m=path.match(/^\/api\/media\/([^/]+)\/(thumbnail|preview|display|content)$/);
 if(m)return {scope:/^drime(?::|%3a)/i.test(m[1])?'drime':'drive',operation:'media-'+m[2]};
 if(path==='/api/bootstrap')return {scope:'shared',operation:'bootstrap'};
 if(path==='/api/catalog/item')return {scope:'shared',operation:'catalog-item'};
 if(path==='/api/media/duplicates')return {scope:'shared',operation:method==='POST'?'duplicates-upload':'duplicates-analysis'};
 if(path==='/api/media')return {scope:'shared',operation:'media-list'};
 if(path==='/api/catalog/events')return {scope:'shared',operation:'catalog-events'};
 if(/^\/api\/trash(?:\/|$)/.test(path))return {scope:'shared',operation:path==='/api/trash'?'trash-list':'trash-mutation'};
 if(/^\/api\/folders(?:\/|$)/.test(path))return {scope:'shared',operation:method==='GET'?'folder-list':'folder-mutation'};
 if(/^\/api\/(?:storage\/drime|drime\/upload)(?:\/|$)/.test(path)){
  const action=path.split('/').pop()||'';
  return {scope:'drime',operation:['begin','part','finish','status','abort','display','display-recover','diagnostics','cleanup','capability','test'].includes(action)?'drime-'+action:'drime-other'};
 }
 if(/^\/api\/opfs\//.test(path)){
  const action=path.split('/').pop()||'';
  return {scope:'opfs',operation:['list','audit','session','state','chunk','manifest','content','status','quota','start','callback'].includes(action)?'opfs-'+action:'opfs-other'};
 }
 if(/^\/api\/audio(?:\/|$)/.test(path))return {scope:'audio',operation:method==='GET'?'audio-read':'audio-mutation'};
 if(/^\/api\/books(?:\/|$)/.test(path))return {scope:'books',operation:method==='GET'?'books-read':'books-mutation'};
 if(path==='/api/google/sync')return {scope:'drive',operation:'drive-sync-page'};
 if(path==='/api/google/auto-sync/baseline')return {scope:'drive',operation:'drive-sync-baseline'};
 if(path==='/api/google/accounts/refresh')return {scope:'drive',operation:'drive-quota'};
 if(/^\/api\/google\/upload\//.test(path)||path==='/api/media/register')return {scope:'drive',operation:'drive-upload'};
 if(path==='/api/google/accounts')return {scope:'drive',operation:'drive-accounts'};
 if(/^\/api\/media\/(?:move|group|delete)$/.test(path))return {scope:'shared',operation:'media-mutation'};
 return null;
}
export class SqlAudit {
 private rows=new Map<string,Entry>();
 private recent=new Map<string,number>();
 private started=0;
 private events=0;
 constructor(private emit:(label:string,value:Record<string,unknown>)=>void=(label,value)=>console.info(label,value)){}
 private note(scope:AuditScope,operation:string,field:'requests'|'readKeys'|'writeKeys'|'deleteKeys',count:number,repeat=0,now=Date.now()){
  if(!Number.isSafeInteger(count)||count<0)return;
  if(this.events&&now-this.started>=30000)this.flush();
  if(!this.events)this.started=now;
  const key=scope+':'+operation;
  let row=this.rows.get(key);
  if(!row){row={scope,operation,requests:0,repeatedGet:0,readKeys:0,writeKeys:0,deleteKeys:0};this.rows.set(key,row);}
  row[field]+=count;row.repeatedGet+=repeat;this.events++;
  if(this.events>=128)this.flush();
 }
 point(scope:AuditScope,operation:string,kind:'readKeys'|'writeKeys'|'deleteKeys',count=1){
  try{this.note(scope,operation,kind,count);}catch{/* diagnostic never blocks app */}
 }
 scan(scope:AuditScope,operation:string,entries:ReadonlyMap<string,unknown>,bounded=false,media=false){
  try{this.emit('hn-sql-audit-scan',{scope,operation,records:entries.size,bounded,...(media?mediaScanComposition(entries.values()):{})});}catch{/* never affect storage */}
 }
 request(url:URL,method:string,range:boolean,now=Date.now(),offline=false){
  try{
   const route=auditRoute(url.pathname,method);if(!route)return;
   if(route.operation==='catalog-item'){
    const kind=url.searchParams.get('kind');
    if(kind==='audio')route.scope='audio';
    else if(kind==='photo'||kind==='video')route.scope=mediaAuditScope(url.searchParams.get('key')||'');
   }
   if(route.operation.startsWith('media-')&&['thumbnail','preview','display','content'].some(kind=>route.operation==='media-'+kind)){
    if(offline)route.operation+='-offline';
    if(route.scope==='drime'&&url.searchParams.has('drimeId'))route.operation+='-direct';
   }
   // Same resource within 10 seconds, within this isolate only. Range
   // requests and POST bodies are NOT labelled duplicate requests.
   let repeat=0;
   if(method==='GET'&&!range&&url.pathname.length<=1024){
    const prev=this.recent.get(url.pathname);
    if(prev!==undefined&&now-prev<=10000)repeat=1;
    this.recent.delete(url.pathname);this.recent.set(url.pathname,now);
    if(this.recent.size>512){const oldest=this.recent.keys().next().value;if(oldest!==undefined)this.recent.delete(oldest);}
   }
   this.note(route.scope,route.operation,'requests',1,repeat,now);
  }catch{/* never affect HTTP response */}
 }
 flush(){
  const rows=[...this.rows.values()];
  this.rows.clear();this.events=0;
  for(const row of rows){try{this.emit('hn-sql-audit-count',{...row});}catch{/* best effort */}}
 }
}
