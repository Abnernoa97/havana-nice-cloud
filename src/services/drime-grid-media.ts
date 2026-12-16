// Read a bounded prefix from the authenticated media route for a *visible*
// missing preview only. Never accept a server ignoring Range or returning
// bytes for another size. No storage, provider credentials or writes.
const KiB = 1024;
const PHOTO_PREFIX = 96 * KiB;
const VIDEO_PREFIX = 1536 * KiB;
const VIDEO_METADATA = 1024 * KiB;
const PHOTO_LIMIT = 32 * 1024 * KiB;

export class GridRateLimit extends Error {
  readonly wait:number;
  constructor(response:Response) {
    super('grid_rate_limit');
    const seconds=Number(response.headers.get('retry-after')||60);
    this.wait=1000*(Number.isFinite(seconds)?Math.min(3600,Math.max(1,seconds)):60);
  }
}

type Source = {url:string; size:number; mime:string};
type Bytes = Uint8Array<ArrayBuffer>;

async function slice(source:Source, start:number, end:number, signal:AbortSignal):Promise<Bytes> {
  const length=end-start;
  if (signal.aborted || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start<0 || length<1 || end>source.size || length>PHOTO_LIMIT) throw Error('invalid_slice');
  const response=await fetch(source.url, {
    credentials:'same-origin', mode:'same-origin', redirect:'error', cache:'no-store', signal,
    headers:{Range:'bytes='+start+'-'+(end-1)}
  });
  const mime=response.headers.get('content-type')?.split(';')[0].toLowerCase();
  const declared=response.headers.get('content-length');
  const body=response.body;
  if (response.status!==206 || !body || mime!==source.mime ||
      response.headers.get('content-range')!=='bytes '+start+'-'+(end-1)+'/'+source.size ||
      (declared!==null && Number(declared)!==length)) {
    await body?.cancel().catch(()=>{});
    if (response.status===429) throw new GridRateLimit(response);
    throw Error('unexpected_slice');
  }
  const bytes=new Uint8Array(length);
  const reader=body.getReader();
  try {
    let offset=0;
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      if (offset+value.length>length || signal.aborted) throw Error('oversized_slice');
      bytes.set(value,offset);
      offset+=value.length;
    }
    if (offset!==length) throw Error('incomplete_slice');
    return bytes;
  } finally { await reader.cancel().catch(()=>{}); }
}

// A camera JPEG often contains its own small image in EXIF IFD1.
// Follow offset and length *inside* the APP1 segment, never scan for a
// coincidental JPEG signature or use an offset from outside the segment.
export function embeddedJpeg(bytes:Bytes):Blob|undefined {
  const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if (bytes.length<4 || header.getUint16(0)!==0xffd8) return;
  for (let pos=2;pos+4<=bytes.length && bytes[pos]===255;) {
    const marker=bytes[pos+1], length=header.getUint16(pos+2);
    const end=pos+2+length;
    if (marker===0xda || marker===0xd9 || length<2 || end>bytes.length) return;
    if (marker===0xe1 && length>=16 && header.getUint32(pos+4)===0x45786966 && header.getUint16(pos+8)===0) {
      const t=pos+10;
      const view=new DataView(bytes.buffer,bytes.byteOffset+t,end-t);
      const order=view.getUint16(0),little=order===0x4949;
      const u16=(x:number)=>view.getUint16(x,little);
      const u32=(x:number)=>view.getUint32(x,little);
      if ((!little && order!==0x4d4d) || u16(2)!==42) return;
      const first=u32(4);
      if (first<8 || first+2>view.byteLength) return;
      const next=first+2+12*u16(first);
      if (next+4>view.byteLength) return;
      const second=u32(next);
      if (second<8 || second+2>view.byteLength) return;
      const stop=second+2+12*u16(second);
      if (stop>view.byteLength) return;
      let offset=0,size=0;
      for (let i=second+2;i<stop;i+=12) {
        if (u16(i+2)!==4 || u32(i+4)!==1) continue;
        if (u16(i)===0x201) offset=u32(i+8);
        if (u16(i)===0x202) size=u32(i+8);
      }
      if (offset<8 || size<4 || offset+size>view.byteLength ||
          view.getUint16(offset)!==0xffd8 || view.getUint16(offset+size-2)!==0xffd9) return;
      return new Blob([bytes.subarray(t+offset,t+offset+size)],{type:'image/jpeg'});
    }
    pos=end;
  }
}

// MP4/MOV cameras can put the moov index after a multi-gigabyte mdat.
// Keep the original sample offsets, shorten only the *temporary* media box
// and append the bounded index. The actual movie is never rewritten.
function box(bytes:Bytes,pos:number) {
  if (pos+8>bytes.length) return;
  const view=new DataView(bytes.buffer,bytes.byteOffset+pos,bytes.length-pos);
  const type=String.fromCharCode(...bytes.subarray(pos+4,pos+8));
  const big=view.getUint32(0)===1;
  if (big && view.byteLength<16) return;
  const size=big?Number(view.getBigUint64(8)):view.getUint32(0);
  if (!Number.isSafeInteger(size) || size<(big?16:8)) return;
  return {type,size,big};
}

async function videoSample(source:Source, first:Bytes, signal:AbortSignal):Promise<Blob> {
  const make=(parts:BlobPart[])=>new Blob(parts,{type:source.mime});
  if (first.length===source.size || !/^(video\/mp4|video\/quicktime|video\/3gpp)$/.test(source.mime)) return make([first]);
  for (let pos=0;pos<first.length;) {
    const entry=box(first,pos);
    if (!entry || entry.type==='moov') break;
    const tail=pos+entry.size;
    if (entry.type==='mdat' && tail>first.length && tail<source.size) {
      const index=await slice(source,tail,Math.min(source.size,tail+VIDEO_METADATA),signal);
      for (let at=0;at<index.length;) {
        const atom=box(index,at);
        if (!atom || at+atom.size>index.length) break;
        if (atom.type==='moov') {
          const head=new DataView(first.buffer,first.byteOffset+pos);
          if (entry.big) head.setBigUint64(8,BigInt(first.length-pos));
          else head.setUint32(0,first.length-pos);
          return make([first,index.subarray(at,at+atom.size)]);
        }
        at+=atom.size;
      }
      break;
    }
    pos=tail;
  }
  return make([first]);
}

export async function readGridSample(source:Source,signal:AbortSignal):Promise<Blob|undefined> {
  const {mime,size,url}=source;
  if (!/^\/api\/media\/drime%3A[^/?#]+\/content\?drimeId=\d+&drimeHash=[A-Za-z0-9_-]+&drimeSize=\d+$/i.test(url) ||
      !Number.isSafeInteger(size) || size<4 || !url.endsWith('drimeSize='+size)) return;
  if (/^video\/(mp4|webm|quicktime|3gpp|x-matroska)$/.test(mime)) {
    const first=await slice(source,0,Math.min(size,VIDEO_PREFIX),signal);
    return videoSample(source,first,signal);
  }
  if (!/^image\/(jpeg|png|webp|avif|heic|heif|gif|bmp)$/.test(mime)) return;
  if (mime==='image/jpeg' && size>PHOTO_PREFIX) {
    const first=await slice(source,0,PHOTO_PREFIX,signal);
    const preview=embeddedJpeg(first);
    if (preview) return preview;
    if (size>PHOTO_LIMIT) return;
    const rest=await slice(source,first.length,size,signal);
    return new Blob([first,rest],{type:mime});
  }
  if (size<=PHOTO_LIMIT) return new Blob([await slice(source,0,size,signal)],{type:mime});
}
