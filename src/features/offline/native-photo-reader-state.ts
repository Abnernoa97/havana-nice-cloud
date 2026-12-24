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
export function discardNativePhotoManifest(pending:Promise<Manifest|null>):void {
  if (manifest === pending) manifest = null;
}
