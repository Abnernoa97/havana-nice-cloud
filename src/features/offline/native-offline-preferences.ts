import { nativePreferenceMessage, NATIVE_PHOTO_QUOTAS } from './native-photo-port';
type Settings = {enabled:boolean;autoWifi:boolean;maxBytes:number;lastSyncedAt:string|null};

function validate(value:unknown):Settings {
  const v=value as Settings | null;
  if(!v||typeof v.enabled!=='boolean'||typeof v.autoWifi!=='boolean'||!NATIVE_PHOTO_QUOTAS.includes(v.maxBytes)||
    !(v.lastSyncedAt===null||(typeof v.lastSyncedAt==='string'&&Number.isFinite(Date.parse(v.lastSyncedAt)))))
    throw Error('native_preferences_invalid');
  return {enabled:v.enabled,autoWifi:v.autoWifi,maxBytes:v.maxBytes,lastSyncedAt:v.lastSyncedAt};
}
export async function readOrMigrateNativePreferences(readLegacy:()=>Promise<Partial<Settings>|undefined>):Promise<Settings>{
  const reply=await nativePreferenceMessage('preferences-read');
  if(reply.initialized===true)return validate(reply.settings);
  if(reply.initialized!==false)throw Error('native_preferences_unconfirmed');
  const legacy=await readLegacy();
  const settings=legacy?{
    enabled:legacy.enabled===true,autoWifi:legacy.autoWifi===true,
    maxBytes:NATIVE_PHOTO_QUOTAS.includes(legacy.maxBytes??0)?legacy.maxBytes!:2*1024**3,
    lastSyncedAt:typeof legacy.lastSyncedAt==='string'&&Number.isFinite(Date.parse(legacy.lastSyncedAt))?legacy.lastSyncedAt:null,
  }:null;
  const initialized=await nativePreferenceMessage('preferences-init',settings);
  if(initialized.initialized!==true)throw Error('native_preferences_unconfirmed');
  return validate(initialized.settings);
}
export async function writeNativePreferences(value:Settings):Promise<void>{
  const settings=validate(value);
  const reply=await nativePreferenceMessage('preferences-write',settings);
  if(reply.initialized!==true||JSON.stringify(validate(reply.settings))!==JSON.stringify(settings))
    throw Error('native_preferences_write_unconfirmed');
}
