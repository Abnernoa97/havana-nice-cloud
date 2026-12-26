import { mergeGoogleQuotaObservation, type GoogleQuotaValues } from '../account-quota';
import { projectPublicGoogleAccounts, projectSortedStoredGoogleAccounts } from '../account-views';
import { writeTrackedCatalogRevision } from '../catalog-durable-history';
import type { StoredGoogleAccount, PublicGoogleAccount } from '../contracts/records';
import { ACCOUNT_PREFIX, CATALOG_REVISION_KEY } from '../storage/keys';
import { GalleryCore } from '../storage/gallery-core';

export class AccountStore extends GalleryCore {
// region accounts
  async upsertGoogleAccount(account: StoredGoogleAccount): Promise<void> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation(account.id.startsWith('drime:')?'all':'google-only');
    try {
      await this.writeFolderCatalog({[ACCOUNT_PREFIX+account.id]:account});
      this.auditPoint('drive','account-upsert','writeKeys');
    } finally { endCatalogMutation(); }
  }

  async getStoredGoogleAccountsByIds(ids: string[]): Promise<StoredGoogleAccount[]> {
    const keys = [...new Set(ids)].map(id => ACCOUNT_PREFIX + id);
    if (!keys.length) return [];
    const entries = await this.ctx.storage.get<StoredGoogleAccount>(keys);
    this.auditPoint('drive','account-batch','readKeys',keys.length);
    return projectSortedStoredGoogleAccounts(entries.values());
  }

  // Atomic quota batch preserves concurrent account edits.
  async applyGoogleQuotaObservations(observations: Array<{ account: StoredGoogleAccount; next: GoogleQuotaValues }>): Promise<void> {
    if (!observations.length) return;
    const changed = await this.ctx.storage.transaction(async tx => {
      const keys = [...new Set(observations.map(entry => ACCOUNT_PREFIX + entry.account.id))];
      const records = await tx.get<StoredGoogleAccount>(keys);
      const writes: Record<string, StoredGoogleAccount | string> = {};
      for (const { account, next } of observations) {
        const key = ACCOUNT_PREFIX + account.id;
        const merged = mergeGoogleQuotaObservation(records.get(key), account, next);
        if (merged) writes[key] = merged;
      }
      if (!Object.keys(writes).length) return null;
      const from = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
      const to = crypto.randomUUID();
      await tx.put(writes);
      if(this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1')await writeTrackedCatalogRevision(tx,CATALOG_REVISION_KEY,from,to,{media:[],accounts:Object.keys(writes).map(key=>key.slice(ACCOUNT_PREFIX.length))});
      else await tx.put(CATALOG_REVISION_KEY, to);
      return { from, to, accounts: Object.keys(writes).map(key => key.slice(ACCOUNT_PREFIX.length)) };
    });
    if (changed) {
      this.catalogRevisionJournal.record(changed.from, changed.to, { media: [], accounts: changed.accounts });
      this.notifyCatalogChanged();
    }
  }

  async listGoogleAccounts(): Promise<PublicGoogleAccount[]> {
    const entries = await this.ctx.storage.list({ prefix: ACCOUNT_PREFIX });
    this.auditScan('drive','list-google-accounts',entries);

    const records = Array.from(entries.values()).map((value) => value as StoredGoogleAccount);
    return projectPublicGoogleAccounts(records);
  }

  async listStoredGoogleAccounts(): Promise<StoredGoogleAccount[]> {
    const entries = await this.ctx.storage.list({ prefix: ACCOUNT_PREFIX });
    this.auditScan('drive','list-stored-google-accounts',entries);

    const records = Array.from(entries.values()).map((value) => value as StoredGoogleAccount);
    return projectSortedStoredGoogleAccounts(records);
  }

  async getStoredGoogleAccount(id: string,delivery=false): Promise<StoredGoogleAccount | null> {
    this.auditPoint('drive',delivery?'delivery-account':'account-by-id','readKeys');
    return await this.ctx.storage.get<StoredGoogleAccount>(`${ACCOUNT_PREFIX}${id}`) ?? null;
  }

  private readonly googleDeliveryAccounts = new Map<string,{refreshToken:string;generation:number;expires:number}>();
  async getGoogleDeliveryAccount(id:string):Promise<{refreshToken:string}|null>{
    const generation=this.catalogRevisionJournal.generation;
    const now=Date.now();
    const cached=this.googleDeliveryAccounts.get(id);
    if(cached&&cached.generation===generation&&cached.expires>now&&this.catalogRevisionJournal.isQuiescent(generation))return {refreshToken:cached.refreshToken};
    this.googleDeliveryAccounts.delete(id);
    const account=await this.getStoredGoogleAccount(id,true);
    if(!account)return null;
    if(this.catalogRevisionJournal.isQuiescent(generation)){
      if(this.googleDeliveryAccounts.size>=32)this.googleDeliveryAccounts.clear();
      this.googleDeliveryAccounts.set(id,{refreshToken:account.refreshToken,generation,expires:now+30_000});
    }
    return {refreshToken:account.refreshToken};
  }

// endregion accounts
}
