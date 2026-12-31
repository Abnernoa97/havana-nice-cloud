import type { LocalPhotoRecord } from './receipt-policy';

type Manifest = Map<string,LocalPhotoRecord>;
let manifest: Promise<Manifest|null>|null = null;
let epoch = 0;

export const nativePhotoReadEpoch = () => epoch;
export function resetNativePhotoReader(): void {
  manifest = null;
  epoch++;
}
export function readNativePhotoManifest(load:()=>Promise<Manifest|null>):Promise<Manifest|null>{
  return manifest ??= load();
}
/** Reuse the exact catalog just admitted from Android. A logout/reset or an
 * already-started reader owns its own epoch; never overwrite it. */
export function primeNativePhotoManifest(index:Manifest, expectedEpoch:number):boolean {
  if(expectedEpoch!==epoch || manifest!==null)return false;
  manifest=Promise.resolve(index);
  return true;
}
export function discardNativePhotoManifest(pending:Promise<Manifest|null>):void {
  if (manifest === pending) manifest = null;
}
