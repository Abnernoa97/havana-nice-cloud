import {useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import BookReader from './V2BookReader';
import type {BookPage} from './v2-book-media';
import readerCss from '../../styles/books/v2-reader.css?inline';

/** Runs the original Havana V2 reader inside isolated styles.
 * It remains lazy-loaded by BooksScreen and never changes photo caches.
 */
export default function BooksPageFlip({photoKeys}:{photoKeys:string[]}){
 const hostRef=useRef<HTMLDivElement|null>(null);
 const [surface,setSurface]=useState<ShadowRoot|null>(null);
 const pages=useMemo<BookPage[]>(()=>photoKeys.map((id,index)=>({
   id,url:'/api/media/'+encodeURIComponent(id)+'/preview',
   fit:index===0?'cover':'contain',position:index,published:true
 })),[photoKeys]);
 useEffect(()=>{
   const host=hostRef.current;
   if(host)setSurface(host.shadowRoot??host.attachShadow({mode:'open'}));
 },[]);
 return <div ref={hostRef} className="hnBooksV2Isolation">
  {surface&&createPortal(<>
   <style>{`
     :host{display:block;width:100%;min-width:0}
     *,*::before,*::after{box-sizing:border-box}
     .hn-native-book-shell{width:100%;max-width:100%;padding:0;margin:0;background:transparent;
       font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
     .hn-native-book-shell .hn-book-reader{box-sizing:border-box;width:100%;padding:0 4px}
     ${readerCss}
   `}</style>
   <main className="hn-native-book-shell"><BookReader pages={pages}/></main>
  </>,surface)}
 </div>;
}
