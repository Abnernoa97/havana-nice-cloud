import { SqlAudit, storageAuditScope, type AuditScope } from '../sql-audit';
import type { Env } from '../contracts/env';

export class StorageOwner {
  protected readonly ctx: DurableObjectState;
  protected readonly env: Env;
  private readonly sqlAudit: SqlAudit;
  constructor(ctx: DurableObjectState, env: Env, sqlAudit: SqlAudit) {
    this.ctx = ctx;
    this.env = env;
    this.sqlAudit = sqlAudit;
  }
// region audit
  private auditScope(scope:AuditScope):AuditScope{return storageAuditScope(this.ctx.id.name,scope);}
  protected auditScan(scope:AuditScope,operation:string,entries:ReadonlyMap<string,unknown>,bounded=false,media=false){
    this.sqlAudit.scan(this.auditScope(scope),operation,entries,bounded,media);
  }
  protected auditPoint(scope:AuditScope,operation:string,kind:'readKeys'|'writeKeys'|'deleteKeys',count=1){
    this.sqlAudit.point(this.auditScope(scope),operation,kind,count);
  }
// endregion audit
}
