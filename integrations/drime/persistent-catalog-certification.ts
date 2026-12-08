import type {MediaRecord} from '../../src/services/media-types';
import type {FolderRecord} from '../../src/services/folder-types';
import {DrimeCatalogHead} from './persistent-catalog-head';
import {DrimeIndexCoverageAudit,type AuditBucket,type CanonicalPage} from './persistent-catalog-coverage';
import {DrimeCatalogStageSessionOwner} from './persistent-catalog-stage';

const MAX_AGE=15*60_000;
type Ports={
 revision:()=>Promise<string>;
 generation:()=>number;
 current:(revision:string,generation:number)=>Promise<boolean>;
 canonicalPage:CanonicalPage;
 snapshot:()=>Promise<{revision:string;items:MediaRecord[];folders:FolderRecord[]}|null>;
 prefix:string;
};
type Session={token:string;epoch:string;revision:string;generation:number;expires:number;phase:'audit'|'stage';inner:string;visible:number};
/** Explicit shadow-only candidate certification. No client snapshot,
 * cursors, counts or manifest digest. Index audit and stage must share the
 * original durable epoch and canonical revision. All writers must already
 * use the same fence, and other maintenance must be disabled by the caller.
 * This is not an activation credential and does not change delivery mode. */
export class DrimeCatalogCertificationOwner{
 private audit=new DrimeIndexCoverageAudit();
 private stage=new DrimeCatalogStageSessionOwner();
 private session:Session|null=null;
 private busy=false;
 async start(bucket:AuditBucket,ports:Ports){
  if(this.busy||this.session&&Date.now()<this.session.expires)return {status:'busy' as const};
  this.busy=true;this.session=null;
  this.audit=new DrimeIndexCoverageAudit();this.stage=new DrimeCatalogStageSessionOwner();
  try{
   const head=new DrimeCatalogHead(bucket),generation=ports.generation(),revision=await ports.revision();
   if(!await ports.current(revision,generation))return {status:'stale' as const};
   const epoch=await head.capture();
   if(!epoch||!await ports.current(revision,generation))return {status:'stale' as const};
   const started=await this.audit.start(bucket,ports.revision);
   if(started.status!=='started'||started.revision!==revision||await head.auditEpoch()!==epoch||!await ports.current(revision,generation))return {status:'stale' as const};
   const token=crypto.randomUUID();
   this.session={token,epoch,revision,generation,expires:Date.now()+MAX_AGE,phase:'audit',inner:started.token,visible:0};
   return {status:'started' as const,token,revision};
  }finally{this.busy=false;}
 }
 async step(bucket:AuditBucket,token:string,ports:Ports){
  if(this.busy)return {status:'busy' as const};
  const s=this.session;
  if(!s||s.token!==token)return {status:'unknown' as const};
  this.busy=true;
  const stop=(reason:string)=>{this.session=null;return {status:'blocked' as const,reason};};
  try{
   const head=new DrimeCatalogHead(bucket);
   const current=async()=>Date.now()<s.expires&&await head.auditEpoch()===s.epoch&&await ports.current(s.revision,s.generation)&&await head.auditEpoch()===s.epoch;
   if(!await current())return stop('revision_changed');
   if(s.phase==='audit'){
    const result=await this.audit.step(bucket,s.inner,ports.canonicalPage,ports.revision,ports.prefix);
    if(!await current())return stop('revision_changed');
    if(result.status==='page')return {status:'audit_page' as const,phase:result.phase,counts:result.counts};
    if(result.status!=='verified'||result.revision!==s.revision)return stop(result.status==='blocked'?result.reason:'audit_incomplete');
    s.visible=result.counts.visible;
    const staged=await this.stage.start(async()=>{
     const snapshot=await ports.snapshot();
     if(!snapshot||snapshot.revision!==s.revision||!await this.audit.verifySnapshot(s.revision,s.epoch,snapshot.items))return null;
     return snapshot;
    },ports.generation,async(r,g)=>r===s.revision&&g===s.generation&&await current());
    if(staged.status!=='started'||staged.media!==s.visible||!await current())return stop('snapshot_coverage_mismatch');
    s.phase='stage';s.inner=staged.token;
    return {status:'stage_started' as const,pages:staged.pages,media:staged.media,folders:staged.folders};
   }
   const staged=await this.stage.step(bucket,s.inner,async(r,g)=>r===s.revision&&g===s.generation&&await current());
   if(staged.status==='page')return {status:'stage_page' as const,completed:staged.completed,pages:staged.pages};
   if(staged.status!=='staged'||staged.media!==s.visible||staged.revision!==s.revision||!await current())return stop('stage_incomplete');
   // Only the original epoch can publish. No input from client except its
   // opaque session token. Production read/index gates remain independent.
   if(!await head.publish(s.epoch,{revision:staged.revision,sha256:staged.sha256}))return stop('publication_conflict');
   this.session=null;
   return {status:'certified_shadow' as const,revision:staged.revision,media:staged.media,folders:staged.folders,pages:staged.pages};
  }catch{return stop('certification_unavailable');}
  finally{this.busy=false;}
 }
}
