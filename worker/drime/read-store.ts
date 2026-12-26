import type { MediaRecord } from '../../src/services/media-types';
import { deliverDrimeThumbnail, deliverDrimeDisplay, deliverDrimeCatalogThumbnail } from '../../integrations/drime/delivery';
import { DrimeReadAdmission, DrimeThumbnailMemory } from '../../integrations/drime/read-admission';
import { classifyBootstrapStorageFailure } from '../bootstrap-catalog';
import { json } from '../http/response';
import { CatalogWriteStore } from '../catalog/write-store';

export class DrimeReadStore extends CatalogWriteStore {
// region drime-delivery
  private readonly drimeReadAdmission = new DrimeReadAdmission();
  private readonly drimeThumbnailMemory = new DrimeThumbnailMemory();
  private async readDrimeDerivative(media:MediaRecord,display:boolean,trustedCatalog=false):Promise<Response>{
    return this.drimeThumbnailMemory.read(media,async()=>{
      const retry=this.drimeReadAdmission.admit('thumbnail');
      if(retry>0)return json({error:'drime_read_deferred'},{status:429,headers:{'retry-after':String(retry),'cache-control':'private, no-store','x-hn-drime-admission':'local'}});
      const response=display
        ? await deliverDrimeDisplay(this.env.DRIME_STORAGE,media)
        : trustedCatalog ? await deliverDrimeCatalogThumbnail(this.env.DRIME_STORAGE,media) : await deliverDrimeThumbnail(this.env.DRIME_STORAGE,media);
      if(response.status===429)this.drimeReadAdmission.cooldown(Number(response.headers.get('retry-after')||60));
      else if(response.status===200)this.drimeReadAdmission.success();
      return response;
    },Date.now(),display);
  }
  async readDrimeThumbnail(media:MediaRecord,trustedCatalog=false):Promise<Response>{
    if(trustedCatalog)return this.readDrimeDerivative(media,false,true);
    return this.readDrimeDerivative(media,false);
  }
  async readDrimeDisplay(media:MediaRecord):Promise<Response>{
    return this.readDrimeDerivative(media,true);
  }
  async admitDrimeRead(kind: 'thumbnail'|'media'): Promise<number> { return this.drimeReadAdmission.admit(kind); }
  async noteDrimeReadCooldown(seconds: number): Promise<void> { this.drimeReadAdmission.cooldown(seconds); }
// endregion drime-delivery
// region drime-catalog-read
  async getCachedDrimeReadableMedia(key:string) {
    const generation=this.catalogRevisionJournal.drimeGeneration;
    return this.drimeReadCatalog.peek(key,generation,()=>this.catalogRevisionJournal.isDrimeQuiescent(generation));
  }

  async getDrimeReadableMedia(key:string) {
    const generation=this.catalogRevisionJournal.drimeGeneration;
    return this.drimeReadCatalog.read(key,generation,()=>this.catalogRevisionJournal.isDrimeQuiescent(generation),
      ()=>this.getMedia(key),error=>classifyBootstrapStorageFailure(error)==='daily_quota');
  }

// endregion drime-catalog-read
}
