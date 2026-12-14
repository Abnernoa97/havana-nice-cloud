import { useEffect, useState } from 'react';
import { countDrimeReadLocators } from './drime-read-locator-audit';
import type { MediaRecord } from '../../services/media-types';
import { readParityMetrics } from '../../services/gallery-parity-metrics';
import {
  readCloudDiagnostics, saveCloudDiagnosticsNow,
  type DiagnosticsSnapshot, type DiagnosticAction, type DiagnosticRequest,
} from '../../services/cloud-diagnostics';
import { readCloudActivity, type CloudActivity, type CloudOperation } from '../../services/cloud-activity';

export const ACTION_LABELS: Record<DiagnosticAction, string> = {
  appLaunch: 'Inicios completos de la aplicación',
  foreground: 'Regresos a primer plano',
  openFolder: 'Carpetas abiertas',
  openPhoto: 'Fotografías abiertas',
  openVideoWeb: 'Videos abiertos (web)',
  openVideoNative: 'Videos abiertos (reproductor Android)',
  viewerSwipe: 'Cambios de imagen en el visor',
  uploadWebStart: 'Lotes de subida iniciados (web)',
  uploadWebDone: 'Lotes de subida finalizados (web)',
  uploadWebError: 'Lotes de subida con error (web)',
  uploadNativeSelected: 'Selector de subida Android abierto',
  uploadNativeDone: 'Lotes de subida Android finalizados',
  uploadNativeError: 'Lotes de subida Android con error',
  offlineSyncStart: 'Sincronizaciones offline iniciadas',
  offlineAutoSyncSkippedReady: 'Revisiones automáticas de fotos ya preparadas evitadas',
  driveSyncStart: 'Sincronizaciones Drive iniciadas',
  aiSimilarStart: 'Análisis de Similares iniciados',
  aiQualityStart: 'Análisis de Calidad iniciados',
  aiAllStart: 'Análisis completos iniciados',
  semanticStart: 'Indexaciones semánticas iniciadas',
  semanticPause: 'Indexaciones semánticas pausadas',
  semanticComplete: 'Indexaciones semánticas completadas',
  semanticError: 'Errores del motor de IA semántica',
  nativeVideoError: 'Errores detectados por el reproductor Android',
  webVideoError: 'Errores de video en el navegador',
  thumbnailError: 'Miniaturas que fallaron al cargarse',
  photoOriginalFallback: 'Fotos cuyo original se cargó como alternativa',
  videoThumbnailRetry: 'Reintentos de miniatura de video',
};
export const REQUEST_LABELS: Record<DiagnosticRequest, string> = {
  bootstrap: 'Catálogo completo / comprobación ETag',
  imageThumbnail: 'Miniaturas vía API',
  imagePreview: 'Previsualizaciones vía API',
  mediaContent: 'Originales y contenido multimedia vía API',
  offlineImage: 'Descargas para Smart Offline Sync',
  mediaMutation: 'Operaciones sobre fotos y videos',
  mediaList: 'Listados de multimedia',
  driveSync: 'Sincronización y búsqueda en Google Drive',
  driveQuota: 'Comprobación de espacio Google Drive',
  uploadSession: 'Inicio / fragmentos de subida',
  uploadConfirm: 'Registro final de una subida',
  uploadOther: 'Otras operaciones de subida',
  directGoogleUpload: 'Transferencia directa a Google',
  duplicateScan: 'Análisis de duplicados del servidor',
  accountAuth: 'Sesión y autenticación',
  albumOperation: 'Operaciones sobre álbumes',
  trashOperation: 'Papelera',
  analytics: 'Consulta del monitor Cloudflare',
  otherApi: 'Otras llamadas a API',
};
const issueLabel=(source:string)=>REQUEST_LABELS[source as DiagnosticRequest]??source;

type OfficialUsage = {
  status: string; updatedAt: string; resetAt: string;
  limits: {rowsRead: number; rowsWritten: number};
  days: Array<{date:string;rowsRead:number;rowsWritten:number;accountRowsRead:number;accountRowsWritten:number}>;
  reason?: string;
};
type Props = { official: OfficialUsage | null; activity: CloudActivity; mediaItems?:readonly MediaRecord[] };
const number = (x: number) => new Intl.NumberFormat('es-MX').format(x);
const diagnosticGroups: Array<{label:string;items:CloudOperation[]}> = [
  {label:'IA visual y caché',items:['semanticLocalThumbnail','semanticOnlineThumbnail','semanticEdgeHit','semanticEdgeMiss','semanticFailedThumbnail']},
  {label:'Catálogo y sincronización',items:['bootstrapRequests','bootstrapNotModified','bootstrapFullResponse','bootstrapDeltaResponse','bootstrapDeltaRejected','bootstrapWithoutEtag','bootstrapFullMatchingEtag','bootstrapFullChangedEtag','bootstrapFullMissingResponseEtag','bootstrapFailed','driveSyncPageRequests','duplicateRequests']},
  {label:'Galería: cargas observadas',items:['galleryLocalThumbnailHit','galleryLocalThumbnailMiss','galleryLocalThumbnailFallback','galleryLocalPreviewHit','galleryLocalPreviewMiss','galleryLocalPreviewFallback','galleryOriginalOnDemand','galleryThumbnailResources','galleryPreviewResources','galleryOriginalResources']},
];
const OLD_LABELS: Record<CloudOperation,string> = {
  semanticLocalThumbnail:'Miniaturas IA desde copia offline',
  semanticOnlineThumbnail:'Peticiones IA de miniaturas (trabajador)',
  semanticEdgeHit:'Respuesta miniatura IA: caché HIT',
  semanticEdgeMiss:'Respuesta miniatura IA: caché MISS',
  semanticFailedThumbnail:'Miniaturas IA con error HTTP',
  duplicateRequests:'Consultas de Duplicados',
  driveSyncPageRequests:'Páginas de sincronización Drive',
  bootstrapRequests:'Comprobaciones del catálogo',
  bootstrapNotModified:'Catálogo reutilizado (HTTP 304)',
  bootstrapFullResponse:'Catálogo completo (HTTP 2xx)',
  bootstrapDeltaResponse:'Catálogo incremental aceptado',
  bootstrapDeltaRejected:'Catálogo incremental rechazado (retorno completo)',
  bootstrapFailed:'Catálogo con fallo',
  bootstrapWithoutEtag:'Catálogo solicitado sin ETag conocido',
  bootstrapFullMatchingEtag:'Catálogo HTTP 2xx con ETag de respuesta IGUAL al enviado',
  bootstrapFullChangedEtag:'Catálogo HTTP 2xx con ETag de respuesta DIFERENTE al enviado',
  bootstrapFullMissingResponseEtag:'Catálogo HTTP 2xx sin ETag en la respuesta',
  galleryLocalThumbnailHit:'Miniaturas mostradas desde la memoria local',
  galleryLocalThumbnailMiss:'Miniaturas no preparadas (ruta online original)',
  galleryLocalThumbnailFallback:'Miniaturas locales ilegibles (recuperación online)',
  galleryThumbnailResources:'Miniaturas observadas por navegador',
  galleryLocalPreviewHit:'Fotografías abiertas desde la memoria del teléfono',
  galleryLocalPreviewMiss:'Vistas previas que necesitaron la nube',
  galleryLocalPreviewFallback:'Vistas previas locales ilegibles (recuperación remota)',
  galleryOriginalOnDemand:'Originales solicitados por zoom intencional',
  galleryPreviewResources:'Previsualizaciones observadas por navegador',
  galleryOriginalResources:'Originales web observados por navegador',
};
function rows<T extends string>(record: Record<T,string>): T[] { return Object.keys(record) as T[]; }
function makeReport(diagnostic:DiagnosticsSnapshot, historical:CloudActivity, official:OfficialUsage|null,mediaItems?:readonly MediaRecord[]):string {
  const locators=mediaItems?countDrimeReadLocators(mediaItems):null;
  const date = diagnostic.date;
  let nativeFrames='No disponible o sin observaciones en esta sesión.';
  try { nativeFrames=window.HavanaNativeDiagnostics?.getPlaybackMetrics?.() || nativeFrames; } catch { /* optional native report */ }
  const day = official?.days?.find(d => d.date === date);
  const yesterday = official?.days?.find(d => d.date !== date);
  return [
    'HAVANA CLOUD 3 — INFORME DE DIAGNÓSTICO',
    'Generado: ' + new Date().toISOString(),
    'UTC: ' + date,
    'Equipo: dispositivo donde se generó (datos locales de este equipo)',
    '',
    'CLOUDFLARE ANALYTICS — DATOS OFICIALES',
    'Estado: ' + (official?.status ?? 'No disponible'),
    'Consulta: ' + (official?.updatedAt ?? 'No disponible'),
    'SQL leídas (HAVANA CLOUD / cuenta): ' + (day ? day.rowsRead + ' / ' + day.accountRowsRead : 'Sin dato'),
    'SQL escritas (HAVANA CLOUD / cuenta): ' + (day ? day.rowsWritten + ' / ' + day.accountRowsWritten : 'Sin dato'),
    'Ayer, SQL leídas (HAVANA CLOUD / cuenta): ' + (yesterday ? yesterday.rowsRead + ' / ' + yesterday.accountRowsRead : 'Sin dato'),
    'Límites mostrados: ' + (official ? official.limits.rowsRead + ' lecturas / ' + official.limits.rowsWritten + ' escrituras diarias' : 'Sin dato'),
    '',
    'DRIME — LOCALIZADORES DEL CATÁLOGO CARGADO (SOLO LECTURA LOCAL)',
    ...(locators?[
      'Registros visibles Drime: '+locators.total,
      'Con ruta directa: '+locators.direct,
      'Sin ruta directa: '+locators.missing,
      'Sin miniatura propia pero con ruta directa: '+locators.directWithoutThumbnail,
      'Sin ruta directa (fotos / videos / otros): '+locators.images+' / '+locators.videos+' / '+locators.other,
      'Motivos de ruta faltante (pueden coincidir): proveedor/cuenta/clave '+locators.identityFields+'; ID '+locators.remoteIds+'; hash '+locators.hashes+'; tamaño '+locators.sizes,
      'Alcance: catálogo disponible en este teléfono; puede ser una versión anterior. No verifica archivos remotos ni certifica cobertura total.',
    ]:['Catálogo no suministrado al diagnóstico.']),
    '',
    'ACCIONES DEL USUARIO — ESTE EQUIPO',
    ...rows(ACTION_LABELS).map(key=>ACTION_LABELS[key] + ': ' + (diagnostic.actions[key] ?? 0)),
    '',
    'SOLICITUDES HTTP OBSERVADAS — ESTE EQUIPO',
    ...rows(REQUEST_LABELS).map(key=>{
      const s = diagnostic.requests[key];
      return REQUEST_LABELS[key] + ': ' + (s?.requests ?? 0) + ' intentos, ' +
        ((s?.http4xx ?? 0) + (s?.http5xx ?? 0) + (s?.networkErrors ?? 0)) +
        ' errores, ' + (s?.http304 ?? 0) + ' 304, ' + 
        (s && s.requests ? Math.round(s.totalMs / s.requests) : 0) + ' ms media observada';
    }),
    '',
    'OTROS CONTADORES — ESTE EQUIPO',
    ...diagnosticGroups.flatMap(g=>[g.label,...g.items.map(k=>OLD_LABELS[k] + ': ' + (historical.counts[k] ?? 0))]),
    '',
    'PARIDAD GOOGLE / DRIME — SESIÓN ACTUAL (hasta 128 muestras recientes por grupo)',
    ...readParityMetrics().map(r=>r.category+': '+r.count+' observaciones; n='+r.samples+'; P50 '+r.p50+' ms; P95 '+r.p95+' ms; max '+r.max+' ms'),
    'Tiempo de capa decodificada/recursos, no medición física de píxeles ni filas SQL. Datos solo en memoria.',
    'thumbnail-visible puede incluir espera del cargador diferido. browser-cache-indicated (transferSize=0) no prueba acceso a disco local; service-worker-indicated solo señala participación del SW.',
    'thumbnail-before-request / response-wait / response-body: fases opcionales de Resource Timing; no separan servidor, proveedor y SW. thumbnail-session-memory: capa cargada desde JPEG verificado en memoria. No se crean nuevas peticiones.',
    'DRIME fetch explícito: drime-queue = espera de admisión por intento (puede incluir reintentos); drime-thumbnail-fetch-headers = espera hasta cabeceras, incluyendo red, SW, servidor y proveedor; drime-thumbnail-fetch-body = lectura y ensamblado del cuerpo. Estas dos fases corresponden solo a miniaturas exitosas.',
    'edge-hit / edge-miss son indicaciones de cabecera del servidor, no mediciones de disco. drime-body conserva su alcance histórico (varios tipos de imagen y errores); thumbnail-visible mide la capa decodificada desde la asignación de src, no decodificación aislada.',
    'No sumar P50/P95 de categorías independientes ni comparar sus muestras como si fueran las mismas solicitudes. Categoría ausente = sin observaciones, no cero milisegundos.',
    '',
    'MEDIA3 ANDROID — TRANSICIÓN A PRIMER FOTOGRAMA (sesión del proceso)',
    nativeFrames,
    'Red puede incluir caché; los intentos interrumpidos y errores se separan. No es tiempo total desde pulsar abrir ni medición física de pantalla.',
    '',
    'ÚLTIMOS ERRORES ANONIMIZADOS — ESTE EQUIPO',
    ...(diagnostic.recentIssues.length
      ? diagnostic.recentIssues.map(e=>e.at + ' — ' + issueLabel(e.source) + ' — ' + e.status)
      : ['Ningún error capturado por el diagnóstico local.']),
    '',
    'INTERPRETACIÓN',
    '- Los contadores comenzaron al publicarse y abrirse esta versión; no reconstruyen actividad anterior.',
    '- Todas las llamadas fetch instrumentadas se clasifican por RUTA GENERAL, sin registrar URL, archivo, ID o credenciales.',
    '- El reproductor Android nativo y las solicitudes desde Web Workers pueden no aparecer en la tabla HTTP; sus acciones y algunas miniaturas IA tienen contadores específicos.',
    '- Resource Timing también cuenta caché y puede ser incompleto según el Android WebView.',
    '- Cloudflare Analytics agrega lecturas SQL de Durable Objects: no proporciona atribución exacta de filas SQL a cada clic o solicitud.',
    '- El monitor muestra solamente las métricas de SQL disponibles; no incluye automáticamente todas las cuotas Workers, Google Drive ni el tráfico de los otros dispositivos.',
  ].join('\n');
}
export default function UnifiedCloudDiagnostics({official,activity,mediaItems}:Props) {
  const [snapshot,setSnapshot]=useState(readCloudDiagnostics);
  const [expanded,setExpanded]=useState(true);
  const [message,setMessage]=useState('');
  const [manualCopy,setManualCopy]=useState('');
  const reload=()=>{
    saveCloudDiagnosticsNow();
    setSnapshot(readCloudDiagnostics());
    setMessage('Contadores locales actualizados; sin consumir nuevas filas SQL.');
  };
  useEffect(()=>{
    const refresh=()=>{
      if(document.visibilityState==='visible') setSnapshot(readCloudDiagnostics());
    };
    const interval=window.setInterval(refresh,10000);
    return ()=>window.clearInterval(interval);
  },[]);
  const issues=snapshot.recentIssues;
  const reqStats=rows(REQUEST_LABELS).map(k=>snapshot.requests[k]);
  const totalReq=reqStats.reduce((sum,s)=>sum+(s?.requests??0),0);
  const totalFailed=reqStats.reduce((sum,s)=>sum+(s?.http4xx??0)+(s?.http5xx??0)+(s?.networkErrors??0),0);
  const copy=async()=>{
    saveCloudDiagnosticsNow();
    const text=makeReport(readCloudDiagnostics(),readCloudActivity(),official,mediaItems);
    try{
      if(!navigator.clipboard?.writeText) throw new Error('clipboard_unavailable');
      await navigator.clipboard.writeText(text);
      setMessage('Informe copiado. Puedes pegarlo directamente en el chat.');
      setManualCopy('');
    }catch{
      setManualCopy(text);
      setMessage('El portapapeles no está disponible: mantén pulsado el texto de abajo para copiarlo.');
    }
  };
  return <div className="hnDiagPanel">
    <div className="hnDiagTitle">
      <div>
        <strong>DIAGNÓSTICO COMPLETO · ESTE TELÉFONO</strong>
        <small>Registro automático desde esta versión · Hoy UTC: {snapshot.date}</small>
      </div>
    </div>
    <div className="hnDiagSummary">
      <div><b>{number(snapshot.actions.appLaunch??0)}</b><span>Cargas de la app</span></div>
      <div><b>{number(totalReq)}</b><span>Llamadas HTTP registradas</span></div>
      <div><b>{number(totalFailed)}</b><span>Fallos HTTP/red</span></div>
      <div><b>{number((snapshot.actions.openPhoto??0)+(snapshot.actions.openVideoWeb??0)+(snapshot.actions.openVideoNative??0))}</b><span>Fotos/videos abiertos</span></div>
    </div>
    <div className="hnDiagButtons">
      <button type="button" onClick={reload}>Actualizar contadores</button>
      <button type="button" className="hnDiagPrimary" onClick={()=>void copy()}>Copiar informe completo</button>
      <button type="button" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>
        {expanded?'Ocultar tablas':'Mostrar todas las tablas'}
      </button>
    </div>
    {message&&<p role="status" className="hnDiagMessage">{message}</p>}
    {manualCopy&&<label className="hnDiagManual">Informe listo para seleccionar y copiar
      <textarea readOnly rows={9} value={manualCopy} onFocus={e=>e.currentTarget.select()}/>
    </label>}
    {expanded&&<>
      <h4>1. Acciones dentro de la aplicación</h4>
      <div className="hnDiagTableWrap">
        <table className="hnDiagTable"><thead><tr><th>Acción</th><th>Veces</th></tr></thead><tbody>
          {rows(ACTION_LABELS).map(k=><tr key={k}><td>{ACTION_LABELS[k]}</td><td>{number(snapshot.actions[k]??0)}</td></tr>)}
        </tbody></table>
      </div>
      <h4>2. Solicitudes al servidor por operación</h4>
      <small>Incluye códigos HTTP, errores y latencia promedio. Las cifras corresponden al navegador de este teléfono.</small>
      <div className="hnDiagTableWrap">
        <table className="hnDiagTable"><thead><tr><th>Operación</th><th>Peticiones</th><th>Errores</th><th>304</th><th>Media</th></tr></thead><tbody>
          {rows(REQUEST_LABELS).map(k=>{
            const s=snapshot.requests[k];
            return <tr key={k}>
              <td>{REQUEST_LABELS[k]}</td>
              <td>{number(s?.requests??0)}</td>
              <td className={(s?.http4xx??0)+(s?.http5xx??0)+(s?.networkErrors??0)?'hnDiagBad':''}>{number((s?.http4xx??0)+(s?.http5xx??0)+(s?.networkErrors??0))}</td>
              <td>{number(s?.http304??0)}</td>
              <td>{s?.requests?number(Math.round(s.totalMs/s.requests))+' ms':'—'}</td>
            </tr>;
          })}
        </tbody></table>
      </div>
      <h4>3. Miniaturas, caché e indexación</h4>
      <div className="hnDiagTableWrap">
        <table className="hnDiagTable"><thead><tr><th>Actividad observada</th><th>Veces</th></tr></thead><tbody>
          {diagnosticGroups.flatMap(group=>
            [{group:group.label,key:'heading'} as const,...group.items.map(k=>({group:group.label,key:k} as const))]
          ).map(({group,key})=>key==='heading'
            ?<tr key={group} className="hnDiagGroup"><th colSpan={2}>{group}</th></tr>
            :<tr key={key}><td>{OLD_LABELS[key]}</td><td>{number(activity.counts[key]??0)}</td></tr>)}
        </tbody></table>
      </div>
      <h4>4. Últimos errores detectados ({issues.length})</h4>
      {issues.length?<div className="hnDiagTableWrap"><table className="hnDiagTable">
        <thead><tr><th>Hora</th><th>Proceso</th><th>Tipo</th></tr></thead>
        <tbody>{issues.map((e,i)=><tr key={i}>
          <td>{new Date(e.at).toLocaleTimeString('es-MX')}</td><td>{issueLabel(e.source)}</td><td>{e.status}</td>
        </tr>)}</tbody>
      </table></div>:<p className="hnDiagMessage">Sin errores capturados por este teléfono desde que se activó el diagnóstico.</p>}
    </>}
    <small className="hnDiagDisclaimer">Las tablas no sustituyen los datos oficiales de Cloudflare que aparecen arriba. Los errores nativos de Android pueden mostrarse por separado. No se almacenan nombres de fotografías, enlaces privados, tokens ni contraseñas; las métricas quedan en este teléfono.</small>
  </div>;
}
