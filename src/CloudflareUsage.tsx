import { useCallback, useEffect, useRef, useState } from 'react';
import './cloudflare-usage.css';
import { readCloudActivity } from './cloud-activity';

type Day = {
  date: string;
  rowsRead: number;
  rowsWritten: number;
  accountRowsRead: number;
  accountRowsWritten: number;
};
type Usage = {
  status: 'ready' | 'not_configured' | 'no_data' | 'error';
  updatedAt: string;
  resetAt: string;
  limits: { rowsRead: number; rowsWritten: number };
  days: Day[];
  reason?: string;
};
const format = (amount: number) => new Intl.NumberFormat('es-MX').format(amount);
const percentage = (value: number, limit: number) =>
  limit > 0 ? Math.round((value / limit) * 1000) / 10 : 0;
function level(value: number) {
  if (value >= 100) return 'critical';
  if (value >= 85) return 'warning';
  return 'normal';
}
function labelForLevel(levelName: string) {
  if (levelName === 'critical') return 'Límite alcanzado o superado';
  if (levelName === 'warning') return 'Consumo elevado';
  return 'Dentro del presupuesto gratuito';
}
function Metric({ label, count, limit, accountTotal }: {
  label: string; count: number; limit: number; accountTotal: number;
}) {
  const pct = percentage(accountTotal, limit);
  const risk = level(pct);
  return <div className="hnCloudMetric">
    <span>{label}</span>
    <strong>{format(count)}</strong>
    <small>HAVANA CLOUD · cuenta completa: {format(accountTotal)} / {format(limit)}</small>
    <div className="hnCloudMeter" role="progressbar" aria-label={'Cuota global: ' + label}
      aria-valuenow={Math.min(100, pct)} aria-valuemin={0} aria-valuemax={100}>
      <span className={'hnCloudMeterFill ' + risk} style={{ width: Math.min(pct, 100) + '%' }}/>
    </div>
    <b className={'hnCloudPercent ' + risk}>{pct.toFixed(1)}% de la cuota de la cuenta</b>
  </div>;
}

export default function CloudflareUsage() {
  const [open, setOpen] = useState(false);
  const [activity, setActivity] = useState(() => readCloudActivity());
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const lastAttempt = useRef(0);
  const inFlight = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const refresh = useCallback(async (force = false) => {
    if (inFlight.current || Date.now() - lastAttempt.current < (force ? 60_000 : 120_000)) return;
    inFlight.current = true;
    lastAttempt.current = Date.now();
    setLoading(true);
    setNetworkError('');
    try {
      const response = await fetch('/api/admin/cloudflare-usage', {
        method: 'GET', credentials: 'same-origin', cache: 'no-store',
      });
      if (!response.ok) throw new Error(response.status === 401
        ? 'La sesión terminó. Abre HAVANA CLOUD de nuevo.'
        : 'No se pudo consultar el servidor de métricas.');
      const json = await response.json() as Usage;
      if (!['ready', 'not_configured', 'no_data', 'error'].includes(json.status)) {
        throw new Error('La respuesta de Cloudflare no es válida.');
      }
      if (alive.current) setUsage(json);
    } catch (error) {
      if (alive.current) setNetworkError(error instanceof Error ? error.message : 'No hay conexión.');
    } finally {
      inFlight.current = false;
      if (alive.current) {
        setActivity(readCloudActivity());
        setLoading(false);
      }
    }
  }, []);
  useEffect(() => {
    if (!open) return;
    void refresh();
    // Only poll while this panel is visible; never run while AI is indexing
    // or while this component is unmounted. No background notifications.
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 5 * 60_000);
    return () => window.clearInterval(id);
  }, [open, refresh]);

  const currentDay = usage?.days?.find(d => d.date === new Date().toISOString().slice(0, 10));
  const yesterday = usage?.days?.find(d => d.date !== new Date().toISOString().slice(0, 10));
  const readPct = currentDay && usage ? percentage(currentDay.accountRowsRead, usage.limits.rowsRead) : 0;
  const writePct = currentDay && usage ? percentage(currentDay.accountRowsWritten, usage.limits.rowsWritten) : 0;
  const maxPct = Math.max(readPct, writePct);
  const risk = level(maxPct);
  return <section className="galaxyProfileSection hnCloudSection" aria-label="Monitor privado de Cloudflare">
    <h2>Consumo de Cloudflare</h2>
    <div className="hnCloudCard">
      <button className="hnCloudToggle" type="button"
        aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <span><b>Monitor de consumo SQL</b><small>Filas leídas, escritas y cuotas gratuitas</small></span>
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="hnCloudContent">
        <div className="hnCloudHeader">
          <div><b>Durable Objects · UTC</b><small>Solo lectura · cifras de Cloudflare Analytics</small></div>
          <button type="button" disabled={loading}
            onClick={() => { void refresh(true); }}>
            {loading ? 'Consultando…' : 'Actualizar'}
          </button>
        </div>
        {networkError && <p className="hnCloudNote" role="status">{networkError}</p>}
        {usage?.status === 'not_configured' && <p className="hnCloudNote" role="status">
          Monitor pendiente de conectar. Configura CF_ANALYTICS_TOKEN (secreto),
          CF_ANALYTICS_ACCOUNT_ID y CF_ANALYTICS_NAMESPACE_ID en Cloudflare.
          La galería y la IA siguen funcionando normalmente.
        </p>}
        {usage?.status === 'error' && <p className="hnCloudNote" role="alert">
          Cloudflare no entregó datos verificables ({usage.reason ?? 'sin detalle'}).
          No se mostrarán cifras inventadas.
        </p>}
        {usage?.status === 'no_data' && <p className="hnCloudNote" role="status">
          Aún no hay muestras para el intervalo consultado. Esto no equivale a consumo cero.
        </p>}
        {!usage && !networkError && <p className="hnCloudNote">Consultando…</p>}
        {usage?.status === 'ready' && currentDay && <>
          <div className={'hnCloudAlert ' + risk} role="status">
            <b>{labelForLevel(risk)}</b>
            <small>Alerta dentro de la aplicación · {maxPct.toFixed(1)}% máximo sobre cuotas compartidas</small>
          </div>
          <div className="hnCloudMetrics">
            <Metric label="Filas SQL leídas hoy" count={currentDay.rowsRead}
              accountTotal={currentDay.accountRowsRead} limit={usage.limits.rowsRead}/>
            <Metric label="Filas SQL escritas hoy" count={currentDay.rowsWritten}
              accountTotal={currentDay.accountRowsWritten} limit={usage.limits.rowsWritten}/>
          </div>
          <div className="hnCloudBreakdown">
            <strong>Resumen diario</strong>
            <small>HAVANA CLOUD / todas las aplicaciones de esta cuenta</small>
            <div>Hoy · {currentDay.date}: {format(currentDay.rowsRead)} / {format(currentDay.accountRowsRead)} lecturas</div>
            {yesterday && <div>Ayer · {yesterday.date}: {format(yesterday.rowsRead)} / {format(yesterday.accountRowsRead)} lecturas</div>}
          </div>
          <small>Cuota compartida entre todos los Durable Objects de la cuenta. El porcentaje no corresponde exclusivamente a HAVANA CLOUD.</small>
        </>}
        <div className="hnCloudBreakdown" aria-label="Diagnóstico local de operaciones">
          <strong>Solicitudes por operación · hoy UTC · este teléfono</strong>
          <small>Contadores locales desde esta versión; no son filas SQL facturadas.</small>
          <div>Miniaturas IA desde copia offline: {format(activity.counts.semanticLocalThumbnail)}</div>
          <div>Solicitudes fetch de miniaturas IA: {format(activity.counts.semanticOnlineThumbnail)}</div>
          <div>Cabeceras de caché: {format(activity.counts.semanticEdgeHit)} HIT · {format(activity.counts.semanticEdgeMiss)} MISS</div>
          <div>Miniaturas IA con error HTTP: {format(activity.counts.semanticFailedThumbnail)}</div>
          <div>Consultas Duplicados: {format(activity.counts.duplicateRequests)}</div>
          <div>Páginas de sincronización Drive: {format(activity.counts.driveSyncPageRequests)}</div>
          <div>Comprobaciones de catálogo: {format(activity.counts.bootstrapRequests)}</div>
          <div>Catálogo sin cambios (HTTP 304): {format(activity.counts.bootstrapNotModified)}</div>
          <div>Catálogo completo (HTTP 200): {format(activity.counts.bootstrapFullResponse)}</div>
          <div>Catálogo con error / sin respuesta: {format(activity.counts.bootstrapFailed)}</div>
          <div>Consultas sin versión ETag disponible: {format(activity.counts.bootstrapWithoutEtag)}</div>
          <strong>Cargas de recursos observadas en la galería</strong>
          <div>Miniaturas: {format(activity.counts.galleryThumbnailResources)}</div>
          <div>Vistas optimizadas: {format(activity.counts.galleryPreviewResources)}</div>
          <div>Originales (foto o video web): {format(activity.counts.galleryOriginalResources)}</div>
          <small>Cargas completadas observadas por PerformanceObserver: incluyen respuestas desde caché y no garantizan conteo exhaustivo en todas las versiones de Android WebView. No incluyen reproducción nativa de Media3 ni las cargas de otros teléfonos.</small>
          <small>Estos conteos incluyen posibles respuestas de caché HTTP del navegador; no equivalen a solicitudes cobradas. El SQL real se obtiene arriba de Cloudflare Analytics y no puede atribuirse con exactitud por operación: existen otros procesos, dos teléfonos y retraso de métricas.</small>
        </div>
        {usage && <p className="hnCloudFooter">
          {usage.status === 'ready' ? 'Consulta: ' + new Date(usage.updatedAt).toLocaleString('es-MX') + '. ' : ''}
          Reinicio diario: 00:00 UTC. Los datos pueden llegar con retraso.
          Los límites mostrados corresponden al plan gratuito, no verifican el plan contratado.
          Esta pantalla no envía notificaciones cuando está cerrada.
        </p>}
      </div>}
    </div>
  </section>;
}
