import { useLayoutEffect, useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';
import type { OfflineProgress } from './engine';
import { formatFileSize } from '../../services/media-utilities';
import type { NativePhotoUsage } from './native-photo-port';
import { inspectNativeRetention } from './native-retention-report';

const size = (n: number | null | undefined) => n == null ? 'No confirmado' : formatFileSize(n);

export default function NativeRetentionAuditPanel({mediaItems, overview, busy, quotaScope, onUsageConfirmed}: {
  mediaItems: MediaRecord[]; overview: OfflineProgress | null; busy: boolean; quotaScope?: number;
  onUsageConfirmed: (usage: NativePhotoUsage | null) => void;
}) {
  const [report, setReport] = useState<Awaited<ReturnType<typeof inspectNativeRetention>> | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const revision = useRef(0);
  // A prior scan must never be displayed against a changed catalog or sync run.
  useLayoutEffect(() => {
    revision.current++;
    setReport(null);
    setReviewing(false);
    return () => { revision.current++; };
  }, [mediaItems, overview, busy, quotaScope, onUsageConfirmed]);
  async function review() {
    if (busy || reviewing) return;
    const id = ++revision.current;
    setReport(null);
    setReviewing(true);
    try {
      const result = await inspectNativeRetention(mediaItems);
      if (revision.current === id) {
        setReport(result);
        onUsageConfirmed(result.usage);
      }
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
        <div><small>Catálogo actual: {inventory.thumbnails} miniaturas · {inventory.photos} vistas de foto · {size(inventory.bytes)}</small></div>
        {inventory.photos > 0 && <details>
          <summary>Calidad de vistas de foto</summary>
          {([
            ['Coinciden con versión de pantalla Drime', inventory.quality.display],
            ['Coinciden con miniatura Drime', inventory.quality.small],
            ['Coinciden con original por SHA-256 y tamaño', inventory.quality.originalMatch],
            ['Calidad no confirmada (Google u otras vistas)', inventory.quality.unknown],
          ] as const).filter(([,count]) => count > 0).map(([label,count]) =>
            <div key={label}><small>{label}: {count}</small></div>)}
          <div><small>Una vista guardada no garantiza resolución original.</small></div>
        </details>}
        <div><small>Otras copias verificadas: {inventory.otherVerified}</small></div>
        {inventory.otherVerified > 0 && <details>
          <summary>Desglose de otras copias</summary>
          {([
            ['Vistas de cuadrícula', inventory.otherBreakdown.grid],
            ['Portadas de video', inventory.otherBreakdown.videoCover],
            ['Revisión distinta del catálogo', inventory.otherBreakdown.priorRevision],
            ['En papelera del catálogo', inventory.otherBreakdown.trashed],
            ['Cuenta distinta para la misma clave', inventory.otherBreakdown.otherAccount],
            ['Sin relación confirmada', inventory.otherBreakdown.unmatched],
          ] as const).filter(([, count]) => count > 0).map(([label, count]) =>
            <div key={label}><small>{label}: {count}</small></div>)}
          <div><small>Estas categorías no significan que los archivos sean duplicados.</small></div>
        </details>}
      </> : <div><small>Inventario Android: no confirmado. No equivale a cero archivos.</small></div>}
      <div><small>Ocupación física: {size(usage?.used)} · reservas: {size(usage?.reserved)}</small></div>
      <div><small>Límite Android: {size(usage?.quota)} · espacio libre del teléfono: {size(usage?.available)}</small></div>
      {!usage && <div><small>Cuota Android: lectura no confirmada.</small></div>}
      <div><small>No descarga ni borra fotografías. No incluye archivos de video ni audio completos.</small></div>
    </div>}
  </div>;
}
