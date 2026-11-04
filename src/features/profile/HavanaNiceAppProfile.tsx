import {useRef,useState} from 'react';
import '../../styles/profile/havana-nice-app-profile.css';

type SpaceStatus={space:'havana-nice-app';photoCount:number;videoCount:number;
 totalBytes:number;state:'reserved';uploadEnabled:false};
const formatBytes=(n:number)=>n===0?'0 B':n<1024**2?(n/1024).toFixed(1)+' KB':
 n<1024**3?(n/1024**2).toFixed(1)+' MB':(n/1024**3).toFixed(2)+' GB';

// A reserved, read-only place for HAVANA NICE APP inside the existing
// authenticated HAVANA CLOUD Profile. No new account, Drive folder, stored
// media, cloud requests or permissions are created by rendering this panel.
export default function HavanaNiceAppProfile() {
  const [space,setSpace]=useState<SpaceStatus|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const inFlight=useRef(false);
  const readSpace=async()=>{
    if(inFlight.current)return;
    inFlight.current=true;
    setLoading(true);setError('');
    try{
      const response=await fetch('/api/havana-nice-app/status',{
        method:'GET',credentials:'same-origin',cache:'no-store'
      });
      if(!response.ok)throw new Error('unavailable');
      const data=await response.json() as Partial<SpaceStatus>;
      if(data.space!=='havana-nice-app'||data.state!=='reserved'||
         data.uploadEnabled!==false||
         ![data.photoCount,data.videoCount,data.totalBytes].every(
           n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0))
        throw new Error('invalid status');
      setSpace(data as SpaceStatus);
    }catch{
      setSpace(null);setError('No se pudo verificar el espacio privado.');
    }finally{setLoading(false);inFlight.current=false;}
  };
  return (
    <section className="galaxyProfileSection hnAppProfileSection" aria-label="HAVANA NICE APP">
      <h2>Aplicaciones</h2>
      <details className="hnAppProfileCard"
        onToggle={event=>{if(event.currentTarget.open)void readSpace();}}>
        <summary className="hnAppProfileEntry">
          <span className="hnAppProfileIcon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
              strokeLinecap="round" strokeLinejoin="round">
              <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
              <circle cx="9" cy="10" r="1.5" />
              <path d="m5 17 5.5-5 3.2 2.8 2.6-2.4 3.2 3.3" />
            </svg>
          </span>
          <span className="hnAppProfileTitle">
            <strong>HAVANA NICE APP</strong>
            <small>Espacio privado para las fotos y videos del Chat</small>
          </span>
          <span className="hnAppProfileArrow" aria-hidden="true">⌄</span>
        </summary>
        <div className="hnAppProfileBody">
          <div className="hnAppProfileStatus" role="status">
            <span className="hnAppProfileStatusDot" aria-hidden="true" />
            <span>Integración privada en preparación</span>
          </div>
          <p>
            Aquí se administrarán únicamente los archivos que HAVANA NICE APP envíe
            a través de HAVANA CLOUD. No se mezclan con tu biblioteca personal.
          </p>
          <div className="hnAppProfileCategories" aria-label="Tipos de archivo reservados">
            <div>
              <span aria-hidden="true">▧</span>
              <strong>Fotografías</strong>
              <small>{space?space.photoCount+' en el registro privado':'Pendiente de conectar'}</small>
            </div>
            <div>
              <span aria-hidden="true">▹</span>
              <strong>Videos</strong>
              <small>{space?space.videoCount+' en el registro privado':'Pendiente de conectar'}</small>
            </div>
          </div>
          <div className="hnAppProfileUsage">
            <span>Espacio utilizado por HAVANA NICE APP</span>
            <strong>{loading?'Consultando…':space?formatBytes(space.totalBytes):'Aún sin medición'}</strong>
          </div>
          {error&&<p className="hnAppProfileError" role="status">{error}</p>}
          {space&&<small className="hnAppProfileDisclaimer">
            Cifras verificadas en el registro privado. Las transferencias aún están desactivadas.
          </small>}
          <small className="hnAppProfileDisclaimer">
            Las subidas, la lectura y el borrado desde la aplicación siguen
            desactivados hasta completar y validar la conexión privada.
            Este apartado no crea carpetas ni modifica archivos de Google Drive.
          </small>
        </div>
      </details>
    </section>
  );
}
