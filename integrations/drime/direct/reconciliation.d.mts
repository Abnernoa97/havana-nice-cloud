import type {DirectTransaction,DirectRemote,DirectWindow} from './authorization.mjs';
export type DirectReceipt={part:number;size:number;etag:string;sha256:string;attempt?:string};
export type DirectConfirmed=Omit<DirectReceipt,'sha256'>&{sha256:string|null;recovered:boolean};
export type DirectReconciled={status:'reconciled'|'conflict'|'pending';confirmed:DirectConfirmed[];missing:{part:number;phase:'issued'|'reserved';providerExpiresAt:number|null;retryAllowed:false}[];released?:number[];renewable?:{part:number;attempt:string;notBefore:number;remaining:number}[];contentVerified:false};
export function reconcileDirect(input:{id:string;owner:string;transaction:DirectTransaction;list(remote:DirectRemote):Promise<unknown>;receipts?:DirectReceipt[];intents?:number[];clock?:()=>number}):Promise<DirectReconciled>;

export function renewMissingDirectPart(input:{id:string;owner:string;part:number;attempt:string;expectedHash:string;transaction:DirectTransaction;list(remote:DirectRemote):Promise<unknown>;sign(remote:DirectRemote,numbers:number[]):Promise<unknown>;clock?:()=>number}):Promise<DirectWindow>;
