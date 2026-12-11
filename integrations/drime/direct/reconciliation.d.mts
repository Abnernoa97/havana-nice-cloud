import type {DirectTransaction,DirectRemote} from './authorization.mjs';
export type DirectReceipt={part:number;size:number;etag:string;sha256:string};
export type DirectConfirmed=Omit<DirectReceipt,'sha256'>&{sha256:string|null;recovered:boolean};
export type DirectReconciled={status:'reconciled'|'conflict';confirmed:DirectConfirmed[];missing:{part:number;phase:'issued'|'reserved';providerExpiresAt:number|null;retryAllowed:false}[];released?:number[];contentVerified:false};
export function reconcileDirect(input:{id:string;owner:string;transaction:DirectTransaction;list(remote:DirectRemote):Promise<unknown>;receipts?:DirectReceipt[];clock?:()=>number}):Promise<DirectReconciled>;
