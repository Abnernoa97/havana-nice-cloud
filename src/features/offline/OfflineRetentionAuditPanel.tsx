import { useState } from 'react';
import type { MediaRecord } from '../../services/media-types';
import type { NativeCatalogProbe } from './native-photo-port';
import type { OfflineRetentionReport } from './offline-retention-diagnostics';
import { requestPersistentOfflineStorage } from './storage-persistence';

const formatCount = (count: number) => count.toLocaleString('es-MX');
const formatStorage = (bytes: number | null) =>
  bytes == null ? 'No disponible' : (bytes / 1024 ** 2).toLocaleString('es-MX', {
    maximumFractionDigits: 1,
  }) + ' MB';

/**
 * Explicit, non-destructive evidence for one device. Never runs automatically
 * while the gallery loads and never changes photos, caches, IndexedDB or OPFS.
 */
export default function OfflineRetentionAuditPanel({ mediaItems }: { mediaItems: MediaRecord[] }) {
  const [report, setReport] = useState<OfflineRetentionReport | null>(null);
  const [nativeReport, setNativeReport] = useState<NativeCatalogProbe | null>(null);
  const [nativeError, setNativeError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [protectionResult, setProtectionResult] = useState('');

  async function review() {
    if (busy) return;
    setBusy(true); setError(''); setNativeReport(null); setNativeError(false);
    try {
      const { inspectNativePhotoCatalog } = await import('./native-photo-port');
      setNativeReport(await inspectNativePhotoCatalog());
    } catch {
      setNativeError(true);
    }
    try {
      const { inspectOfflineRetention } = await import('./offline-retention-diagnostics');
      setReport(await inspectOfflineRetention(mediaItems));
    } catch {
      setError('No se pudo leer el diagnóstico de este teléfono. No se modificó ninguna copia.');
    } finally {
      setBusy(false);
    }
  }

  async function protectStorage() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await requestPersistentOfflineStorage(navigator.storage);
      setProtectionResult(result === 'already' || result === 'granted'
        ? 'Almacenamiento persistente concedido por el navegador.'
        : result === 'denied'
          ? 'El navegador no concedió protección persistente. Las copias siguen sujetas a su política.'
          : 'Este entorno no ofrece la solicitud de protección persistente.');
      const { inspectOfflineRetention } = await import('./offline-retention-diagnostics');
      setReport(await inspectOfflineRetention(mediaItems));
    } catch {
      setError('No se pudo comprobar la protección. No se modificaron las copias.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="hnOfflineRetentionAudit" aria-label="Diagnóstico de conservación offline">
    <div className="hnOfflineActions">
      <button type="button" className="secondary" disabled={busy} onClick={() => { void review(); }}>
        {busy ? 'REVISANDO…' : 'DIAGNOSTICAR COPIAS OFFLINE'}
      </button>
    </div>
    {nativeReport && <div className="hnOfflineRetentionResults" role="status">
      <strong>Catálogo Android · solo lectura</strong>
      <div><small>Respuesta: {nativeReport.status === 'reply' ? 'recibida' :
        nativeReport.status === 'bridge_absent' ? 'puente Android no disponible' :
          nativeReport.status === 'local_blocked' ? 'lectura bloqueada localmente' : 'sin respuesta utilizable'}</small></div>
      <div><small>Duración: {nativeReport.elapsedMs} ms</small></div>
      {nativeReport.status === 'reply' && <>
        <div><small>ok: {nativeReport.ok == null ? 'no booleano / ausente' : String(nativeReport.ok)} ·
          busy: {nativeReport.busy == null ? 'no booleano / ausente' : String(nativeReport.busy)}</small></div>
        <div><small>ETag: {nativeReport.etagValid ? 'válido' : 'ausente / inválido'} ·
          SHA: {nativeReport.shaValid ? 'válido' : 'ausente / inválido'} ·
          partes: {nativeReport.parts ?? 'no entero / ausente'}</small></div>
        {nativeReport.ok === false && nativeReport.busy !== true && <div><small>
          Android no confirma el catálogo; la respuesta no especifica el motivo.
        </small></div>}
      </>}
    </div>}
    {nativeError && <div><small role="alert">No se pudo ejecutar la lectura del catálogo Android.</small></div>}
    {report && <div className="hnOfflineRetentionResults" role="status">
      <strong>Revisión de este teléfono (solo lectura)</strong>
      <div><small>Entorno: {report.environment} · {report.origin}</small></div>
      <div><small>Caché privada: {report.photoCachePresent ? 'presente' : 'ausente'} ·
        Registros IndexedDB: {report.indexedDbPresent === null ? 'no verificable' :
          report.indexedDbPresent ? 'base presente' : 'base ausente'}</small></div>
      <div><small>Archivos detectados en caché: {formatCount(report.physicalThumbnailKeys)} miniaturas ·
        {formatCount(report.physicalPreviewKeys)} fotografías</small></div>
      <div><small>Registros guardados: {formatCount(report.photoReceipts)} ·
        registros sin archivo: {formatCount(report.receiptsMissingCacheKeys)}</small></div>
      <div><small>Copias reconocidas para el catálogo actual: {formatCount(report.validThumbnails)} miniaturas ·
        {formatCount(report.validPreviews)} fotografías</small></div>
      <div><small>Versiones desactualizadas: {formatCount(report.obsoleteVersionReceipts)} ·
        archivos sin registro: {formatCount(report.cacheKeysWithoutReceipts)}</small></div>
      <div><small>Protección del almacenamiento: {report.persistence === 'protegido'
        ? 'PERSISTENTE' : report.persistence === 'no-protegido'
          ? 'NO CONCEDIDA' : 'NO DISPONIBLE'}</small></div>
      <div><small>Uso estimado de este origen: {formatStorage(report.originUsageBytes)} ·
        cuota estimada: {formatStorage(report.originQuotaBytes)}</small></div>
      {report.persistence === 'no-protegido' && <div className="hnOfflineActions">
        <button type="button" className="secondary" disabled={busy}
          onClick={() => { void protectStorage(); }}>SOLICITAR PROTECCIÓN DEL ALMACENAMIENTO</button>
      </div>}
      {protectionResult && <div><small>{protectionResult}</small></div>}
      <div><small>Esta revisión no descarga, elimina ni modifica fotografías.</small></div>
    </div>}
    {error && <div><small role="alert">{error}</small></div>}
  </div>;
}
