import { IncrementalSha256 } from './sha256';
self.onmessage=async(event:MessageEvent<Blob>)=>{
  try{
    const file=event.data;
    const hash=new IncrementalSha256();
    for(let offset=0;offset<file.size;offset+=1024*1024){
      hash.update(new Uint8Array(await file.slice(offset,offset+1024*1024).arrayBuffer()));
    }
    self.postMessage({hash:hash.digest()});
  }catch{self.postMessage({error:true});}
};
