export type NativePhotoReply = { capacityDenied?: boolean; bytes?: number; ready?:number; total?:number; skipped?:number; inventoryVersion?:number; id: string; ok: boolean; mime?: string; data?: string; quota?: number; used?: number; reserved?: number; busy?: boolean; hours?: number; job?: string | null; state?: string; items?: unknown };
type Bridge = { postMessage(message: string): void; onmessage: ((event: MessageEvent<string>) => void) | null };
let serial = 0;
const pending = new Map<string, (reply: NativePhotoReply | null) => void>();
export function nativePhotoBridge(): Bridge | undefined {
  return typeof window === 'undefined' ? undefined :
    (window as Window & { HavanaNativePhotos?: Bridge }).HavanaNativePhotos;
}
export function sendNativePhoto(request: Record<string, unknown>, timeout: number): Promise<NativePhotoReply | null> {
  const target = nativePhotoBridge();
  if (!target) return Promise.resolve(null);
  return new Promise(resolve => {
    const id = 'photo-' + (++serial);
    const finish = (reply: NativePhotoReply | null) => { clearTimeout(timer); pending.delete(id); resolve(reply); };
    const timer = setTimeout(() => finish(null), timeout);
    pending.set(id, finish);
    target.onmessage = event => {
      try { const reply = JSON.parse(event.data) as NativePhotoReply; pending.get(reply.id)?.(reply); } catch { /* miss */ }
    };
    try { target.postMessage(JSON.stringify({ ...request, id })); } catch { finish(null); }
  });
}
