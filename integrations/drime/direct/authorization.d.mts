export type DirectGeometry={size:number;partBytes:number;count:number};
export type DirectRemote={key:string;uploadId:string};
export type DirectPart={phase:'reserved'|'issued'|'confirmed';attempt:string;reservedAt:number;providerExpiresAt?:number;useBefore?:number;size?:number;etag?:string;sha256?:string|null;recovered?:boolean;confirmedAt?:number;expectedHash?:string;renewals?:number;renewal?:{attempt:string;at:number}};
export type DirectJournal={version:2;id:string;owner:string;sourceHash:string;geometry:DirectGeometry;remote:DirectRemote;approvedScope:string;stage:string;parts:Record<string,DirectPart>};
export type DirectGrant={partNumber:number;url:string;expectedBytes:number;providerExpiresAt:number;useBefore:number};
export type DirectTransaction=<T>(id:string,fn:(tx:{get():Promise<DirectJournal>;put(j:DirectJournal):Promise<void>})=>Promise<T>)=>Promise<T>;
export type DirectWindow={version:2;id:string;scope:string;key:string;uploadId:string;partBytes:number;attempt:string;grants:DirectGrant[]};
export function issueDirectWindow(input:{id:string;owner:string;numbers:number[];attempt:string;approvedScope:string;transaction:DirectTransaction;sign(remote:DirectRemote,numbers:number[]):Promise<unknown>;clock?:()=>number}):Promise<DirectWindow>;

export function verifyDirectSignedGrant(j:Pick<DirectJournal,'geometry'|'remote'|'approvedScope'>,grant:{partNumber:number;url:string},now:number):Promise<DirectGrant>;
