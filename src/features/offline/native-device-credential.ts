import { nativeCredentialMessage } from './native-photo-port';

const legacyKey='hn_trusted_device_token';
let generation=0;
export const credentialGeneration=()=>generation;
function assertCurrent(ticket:number){if(ticket!==generation)throw Error('native_credential_stale');}
/** The native record is authoritative once initialized, including revocation.
 * A legacy token is only a candidate for server verification, never local auth.
 */
export async function readDeviceCredential(ticket=generation):Promise<string|null>{
  assertCurrent(ticket);
  const reply=await nativeCredentialMessage('credential-read');
  assertCurrent(ticket);
  if(reply.initialized===true){
    if(reply.credential===null||typeof reply.credential==='string')return reply.credential;
    throw Error('native_credential_invalid');
  }
  if(reply.initialized!==false)throw Error('native_credential_unconfirmed');
  return window.localStorage.getItem(legacyKey);
}
export async function saveDeviceCredential(token:string,ticket=generation):Promise<void>{
  assertCurrent(ticket);
  await nativeCredentialMessage('credential-write',token);
  assertCurrent(ticket);
  try{window.localStorage.removeItem(legacyKey);}catch{/* Native ACK remains authoritative. */}
}
export async function revokeDeviceCredential():Promise<void>{
  generation++;
  await nativeCredentialMessage('credential-revoke');
  try{window.localStorage.removeItem(legacyKey);}catch{/* Native tombstone wins. */}
}

/** Adoption only after the existing live session check has succeeded.
 * The bearer itself is still verified by the server at device re-login. */
export async function migrateDeviceCredential(ticket=generation):Promise<void>{
  assertCurrent(ticket);
  const reply=await nativeCredentialMessage('credential-read');
  assertCurrent(ticket);
  if(reply.initialized!==false)return;
  const token=window.localStorage.getItem(legacyKey);
  if(token)await saveDeviceCredential(token,ticket);
}
