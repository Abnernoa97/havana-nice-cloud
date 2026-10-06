export type ProviderType='google-drive'|'cloudflare-r2'|'backblaze-b2'|'oracle-object-storage';
export interface StorageProvider{id:string;name:string;type:ProviderType;freeGB:number;status:'ready-to-connect'|'connected'}
export interface StorageAdapter {
  id: ProviderType;
  connect(): Promise<void>;
  disconnect(accountId:string): Promise<void>;
  getQuota(accountId:string): Promise<{used:number;limit:number}>;
  list(accountId:string,folderId?:string): Promise<unknown[]>;
  upload(accountId:string,file:File,folderId?:string): Promise<{remoteId:string}>;
  remove(accountId:string,remoteId:string): Promise<void>;
}
// Registry only. Credentials/tokens must live in backend secret storage, never here.
export const providers:StorageProvider[]=[
{id:'google-1',name:'Google Drive · Account 1',type:'google-drive',freeGB:15,status:'ready-to-connect'},
{id:'google-2',name:'Google Drive · Account 2',type:'google-drive',freeGB:15,status:'ready-to-connect'},
{id:'google-3',name:'Google Drive · Account 3',type:'google-drive',freeGB:15,status:'ready-to-connect'},
{id:'google-4',name:'Google Drive · Account 4',type:'google-drive',freeGB:15,status:'ready-to-connect'},
{id:'google-5',name:'Google Drive · Account 5',type:'google-drive',freeGB:15,status:'ready-to-connect'},
{id:'google-6',name:'Google Drive · Account 6',type:'google-drive',freeGB:15,status:'ready-to-connect'},
{id:'google-7',name:'Google Drive · Account 7',type:'google-drive',freeGB:15,status:'ready-to-connect'},
{id:'r2-1',name:'Cloudflare R2',type:'cloudflare-r2',freeGB:10,status:'ready-to-connect'},
{id:'b2-1',name:'Backblaze B2',type:'backblaze-b2',freeGB:10,status:'ready-to-connect'},
{id:'oracle-1',name:'Oracle Object Storage',type:'oracle-object-storage',freeGB:20,status:'ready-to-connect'}];
export const totalCapacityGB=providers.reduce((n,p)=>n+p.freeGB,0);
