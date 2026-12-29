import { useEffect, useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';
import type { OfflineProgress } from './engine';
import { formatFileSize } from '../../services/media-utilities';
import { inspectNativeRetention } from './native-retention-report';

const size = (n: number | null | undefined) => n == null ? 'No confirmado' : formatFileSize(n);

export default function NativeRetentionAuditPanel({mediaItems, overview, busy}: {
  mediaItems: MediaRecord[]; overview: OfflineProgress | null; busy: boolean;
}) {
  const [report, setReport] = useState<Awaited<ReturnType<typeof inspectNativeRetention>> | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const revision = useRef(0);
  // A prior scan must never be displayed against a changed catalog or sync run.
  useEffect(() => {
    revision.current++;
    setReport(null);
    setReviewing(false);
    return () => { revision.current++; };
  }, [mediaItems, overview, busy]);
  async function review() {
    if (busy || reviewing) return;
    const id = ++revision.current;
    setReport(null);
    setReviewing(true);
    try {
      const result = await inspectNativeRetention(mediaItems);
      if (revision.current === id) setReport(result);
    } finally {
      if (revision.current === id) setReviewing(false);
    }
  }

  const inventory = report?.inventory;
  const usage = report?.usage;
  return <div className="hnOfflineRetentionAudit" aria-label="Diagnóstico de fotos Android">
    <div className="hnOfflineActions">
      <button type="button" className="secondary" disabled={busy || reviewing} onClick={() => void review()}>
        {reviewing ? 'REVISANDO ANDROID…' : 'DIAGNOSTICAR COPIAS OFFLINE'}
      </button>
    </div>
    {report && <div className="hnOfflineRetentionResults" role="status">
      <strong>Almacenamiento privado Android · fotos y miniaturas</strong>
      {inventory ? <>
        <div><small>Archivos verificados: {inventory.verifiedFiles}</small></div>
        <div><small>Catálogo actual: {inventory.thumbnails} miniaturas · {inventory.photos} fotos · {size(inventory.bytes)}</small></div>
        <div><small>Otras copias verificadas: {inventory.otherVerified}</small></div>
      </> : <div><small>Inventario Android: no confirmado. No equivale a cero archivos.</small></div>}
      <div><small>Ocupación física: {size(usage?.used)} · reservas: {size(usage?.reserved)}</small></div>
      <div><small>Límite Android: {size(usage?.quota)} · espacio libre del teléfono: {size(usage?.available)}</small></div>
      {!usage && <div><small>Cuota Android: lectura no confirmada.</small></div>}
      <div><small>No descarga ni borra fotografías. No incluye videos ni audio.</small></div>
    </div>}
  </div>;
}
