import { useEffect, useMemo, useRef, useState } from 'react';
import { recordCloudActivity, type CloudOperation } from '../../services/cloud-activity';
import { recordDiagnosticAction } from '../../services/cloud-diagnostics';
import '../../styles/ai/semantic-search.css';

interface SearchMedia {
  key: string; name: string; mimeType: string; size: number;
  folderKey: string | null; uploadedAt: string; md5Checksum?: string | null;
  driveModifiedAt?: string | null;
}
interface SearchFolder { key: string; name: string; parentKey: string | null }
interface SearchProps {
  visible: boolean;
  items: SearchMedia[];
  folders: SearchFolder[];
  onClose: () => void;
  onIndexingChange: (active: boolean) => void;
  canAutoSyncOnWifi: () => boolean;
  onOpenFolder: (key: string | null) => void;
}
type SearchResult = { key: string; score: number; kind: 'image' | 'poster' };
type Relevance = 'positive' | 'negative';

// Save corrections from the page, not the inference worker. A user may open
// an album immediately afterwards; hiding the screen terminates that worker.
function persistSemanticFeedback(id: string, key: string, relevant: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('hn_semantic_visual_search_v1', 2);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('vectors')) db.createObjectStore('vectors', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('feedback')) db.createObjectStore('feedback', { keyPath: 'id' });
    };
    open.onerror = () => reject(open.error ?? new Error('feedback_db_open_failed'));
    open.onblocked = () => reject(new Error('feedback_db_blocked'));
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => db.close();
      let settled = false;
      const done = (error?: unknown) => {
        if (settled) return;
        settled = true;
        db.close();
        if (error) reject(error);
        else resolve();
      };
      try {
        const tx = db.transaction('feedback', 'readwrite');
        const store = tx.objectStore('feedback');
        const get = store.get(id);
        get.onsuccess = () => {
          const old = get.result as { id: string; positive: string[]; negative: string[] } | undefined;
          const positive = (old?.positive ?? []).filter((item) => item !== key);
          const negative = (old?.negative ?? []).filter((item) => item !== key);
          (relevant ? positive : negative).push(key);
          store.put({ id, positive, negative });
        };
        tx.oncomplete = () => done();
        tx.onerror = tx.onabort = () => done(tx.error ?? new Error('feedback_write_failed'));
      } catch (error) {
        done(error);
      }
    };
  });
}

type WorkerReply =
  | { type: 'status'; ready: number; total: number }
  | { type: 'progress'; done: number; total: number; available: number; skipped: number; perMinute?: number }
  | { type: 'complete'; indexed: number; skipped: number; total: number }
  | { type: 'results'; results: SearchResult[]; queryId: string; feedback: Record<string, 'positive' | 'negative'> }
  | { type: 'feedbackSaved'; key: string; relevant: boolean }
  | { type: 'telemetry'; metric: CloudOperation }
  | { type: 'stage'; message: string }
  | { type: 'error'; message: string; code?: string; detail?: string }
  | { type: 'cleared' };

let activeSemanticWorker: Worker | null = null;
export function clearSemanticSearchIndex(): Promise<void> {
  activeSemanticWorker?.terminate();
  activeSemanticWorker = null;
  // Only the semantic-search database; the photo offline cache is separate.
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { resolve(); return; }
    const request = indexedDB.deleteDatabase('hn_semantic_visual_search_v1');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error || new Error('semantic_index_clear_failed'));
    request.onblocked = () => reject(new Error('semantic_index_blocked'));
  });
}

export default function SemanticSearch({ visible, items, folders, onClose, onIndexingChange, onOpenFolder, canAutoSyncOnWifi }: SearchProps) {
  const workerRef = useRef<Worker | null>(null);
  const safeItems = useMemo(() => items
    .filter((item) => item.mimeType.startsWith('image/') || item.mimeType.startsWith('video/'))
    .map(({ key, name, mimeType, size, uploadedAt, md5Checksum, driveModifiedAt }) =>
      ({ key, name, mimeType, size, uploadedAt, md5Checksum, driveModifiedAt })), [items]);
  const [count, setCount] = useState({ ready: 0, total: safeItems.length });
  const [busy, setBusy] = useState<'index' | 'search' | 'clear' | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0, skipped: 0, perMinute: 0 });
  const [stage, setStage] = useState('Preparado para crear tu índice visual.');
  const [error, setError] = useState('');
  const [diagnostic, setDiagnostic] = useState<{ code: string; detail: string } | null>(null);
  const [mode, setMode] = useState<'image' | 'text'>('image');
  const [query, setQuery] = useState('');
  const [imageInstruction, setImageInstruction] = useState('');
  const [reference, setReference] = useState<File | null>(null);
  const [showCloudPicker, setShowCloudPicker] = useState(false);
  const [cloudSearch, setCloudSearch] = useState('');
  const [cloudPicking, setCloudPicking] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [queryId, setQueryId] = useState('');
  const [votes, setVotes] = useState<Record<string, Relevance>>({});
  const feedbackWritesRef = useRef<Promise<void>>(Promise.resolve());
  const pendingFeedbackRef = useRef(0);
  const [feedbackStatus, setFeedbackStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [showMore, setShowMore] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const searchScreenRef = useRef<HTMLElement | null>(null);
  const savedScrollRef = useRef(0);

  useEffect(() => {
    if (visible && searchScreenRef.current) searchScreenRef.current.scrollTop = savedScrollRef.current;
  }, [visible]);

  useEffect(() => {
    if (!reference) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(reference);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [reference]);

  // A worker is created on opening this screen but does NOT load model weights.
  // Model inference starts only after the user's explicit action.
  function attachWorker(): Worker {
    const worker = new Worker(new URL('./semantic-search.worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = () => {
      recordDiagnosticAction('semanticError');
      onIndexingChange(false);
      setError('El motor de búsqueda se detuvo antes de terminar.');
      setDiagnostic({ code: 'WORKER_STOPPED', detail: 'El sistema detuvo el trabajador o no pudo cargar su código.' });
      setBusy(null);
    };
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      const msg = event.data;
      if (msg.type === 'telemetry') recordCloudActivity(msg.metric);
      if (msg.type === 'status') setCount({ ready: msg.ready, total: msg.total });
      if (msg.type === 'stage') setStage(msg.message);
      if (msg.type === 'progress') {
        setProgress({ done: msg.done, total: msg.total, skipped: msg.skipped, perMinute: msg.perMinute ?? 0 });
        setCount({ ready: msg.available, total: msg.total });
        setStage('Creando índice visual en este dispositivo…');
      }
      if (msg.type === 'complete') {
        recordDiagnosticAction('semanticComplete');
        onIndexingChange(false);
        setBusy(null);
        setCount({ ready: msg.indexed, total: msg.total });
        setStage(msg.skipped
          ? `Índice actualizado. ${msg.skipped} archivos sin miniatura; podrás reintentarlo.`
          : 'Índice visual al día.');
      }
      if (msg.type === 'results') {
        setBusy(null);
        setResults(msg.results);
        setQueryId(msg.queryId);
        setVotes(msg.feedback);
        setFeedbackStatus('idle');
        setShowMore(false);
        setSearched(true);
        setStage('Resultados ordenados por afinidad visual.');
      }
      if (msg.type === 'cleared') {
        setBusy(null); setResults([]); setSearched(false);
        setCount({ ready: 0, total: safeItems.length }); setStage('Índice local borrado.');
      }
      if (msg.type === 'error') {
        recordDiagnosticAction('semanticError');
        onIndexingChange(false);
        setBusy(null); setError(msg.message);
        setStage('Modelo detenido; revisa el diagnóstico a continuación.');
        setDiagnostic({ code: msg.code || 'UNCLASSIFIED', detail: msg.detail || 'El modelo no proporcionó detalles.' });
      }
    };
    workerRef.current = worker;
    activeSemanticWorker = worker;
    return worker;
  }
  // Keep the search session (reference, description and results) while navigating
  // inside the AI hub. Release the inference worker when the panel is hidden.
  useEffect(() => {
    if (!visible) {
      onIndexingChange(false);
      workerRef.current?.terminate();
      workerRef.current = null;
      activeSemanticWorker = null;
      setBusy(null);
      return;
    }
    if (!workerRef.current) {
      const worker = attachWorker();
      worker.postMessage({ type: 'status', items: safeItems });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  useEffect(() => () => {
    onIndexingChange(false);
    workerRef.current?.terminate();
    workerRef.current = null;
    activeSemanticWorker = null;
  }, []);

  const mediaByKey = useMemo(() => new Map(items.map((item) => [item.key, item])), [items]);
  const cloudCandidates = useMemo(() => {
    const term = cloudSearch.trim().toLocaleLowerCase('es-MX');
    return items.filter((item) =>
      item.mimeType.startsWith('image/') &&
      (!term || item.name.toLocaleLowerCase('es-MX').includes(term))
    ).slice(0, 72);
  }, [items, cloudSearch]);
  const foldersByKey = useMemo(() => new Map(folders.map((folder) => [folder.key, folder])), [folders]);
  function pathOf(folderKey: string | null) {
    if (!folderKey) return 'Álbumes / Raíz';
    const parents: string[] = [];
    const seen = new Set<string>();
    let key: string | null = folderKey;
    while (key && !seen.has(key)) {
      seen.add(key);
      const folder: SearchFolder | undefined = foldersByKey.get(key);
      if (!folder) { parents.unshift('Álbum desconocido'); break; }
      parents.unshift(folder.name);
      key = folder.parentKey;
    }
    return 'Álbumes / ' + parents.join(' / ');
  }
  function beginIndex() {
    setError('');
    setDiagnostic(null);
    if (!navigator.onLine || !canAutoSyncOnWifi()) {
      setError('Para crear el índice necesitamos Wi-Fi confirmado. Tus originales no se descargan.');
      return;
    }
    if (busy) return;
    setResults([]); setSearched(false); setProgress({ done: 0, total: safeItems.length, skipped: 0, perMinute: 0 });
    if (!workerRef.current) return;
    recordDiagnosticAction('semanticStart');
    onIndexingChange(true);
    setBusy('index');
    workerRef.current.postMessage({ type: 'index', items: safeItems });
  }
  function stopIndex() {
    recordDiagnosticAction('semanticPause');
    onIndexingChange(false);
    workerRef.current?.terminate();
    setBusy(null);
    setStage('Pausado. Las fotos ya indexadas se conservan; puedes continuar después.');
    const worker = attachWorker();
    worker.postMessage({ type: 'status', items: safeItems });
  }
  useEffect(() => {
    if (busy !== 'index') return;
    // A Wi-Fi-to-cellular handover pauses immediately on the next short
    // check. This timer exists ONLY during a user-started index operation.
    const timer = window.setInterval(() => {
      if (!navigator.onLine || !canAutoSyncOnWifi()) {
        stopIndex();
        setStage('Pausado: Wi-Fi desconectado. Continúa cuando vuelvas a conectarte.');
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [busy, canAutoSyncOnWifi]);

  async function chooseCloudReference(key: string) {
    if (cloudPicking) return;
    setCloudPicking(true);
    setError('');
    try {
      const response = await fetch('/api/media/' + encodeURIComponent(key) + '/thumbnail', {
        credentials: 'same-origin',
        cache: 'force-cache',
      });
      if (!response.ok) throw Error('thumbnail_fetch_failed');
      const blob = await response.blob();
      if (!blob.type.startsWith('image/') || blob.size > 15 * 1024 * 1024) {
        throw Error('thumbnail_not_supported');
      }
      const item = mediaByKey.get(key);
      const file = new File([blob], item?.name || 'referencia.jpg', { type: blob.type });
      setReference(file);
      setMode('image');
      setShowCloudPicker(false);
      setSearched(false);
    } catch {
      setError('No se pudo cargar esa referencia. Prueba con otra fotografía.');
    } finally {
      setCloudPicking(false);
    }
  }

  function runSearch() {
    // Never run two CLIP inference tasks at once: preserve Android memory.
    if (busy && busy !== 'index') return;
    if (count.ready === 0) {
      setError('La IA todavía está preparando la primera foto. Espera a que indique 1 o más archivos preparados.');
      return;
    }
    if (mode === 'image' && !reference) { setError('Selecciona una fotografía o captura de referencia.'); return; }
    if (mode === 'text' && !query.trim()) { setError('Escribe qué quieres encontrar.'); return; }
    setError(''); setDiagnostic(null);
    // Stop indexing and create one clean worker for the search. Vectors
    // already committed to IndexedDB survive; do not delete or re-index them.
    if (busy === 'index') {
      onIndexingChange(false);
      workerRef.current?.terminate();
      attachWorker();
    }
    setBusy('search'); setSearched(false); setShowMore(false);
    setStage(`Buscando entre ${count.ready} archivos preparados. Puedes continuar indexando después.`);
    // The next search must read only fully committed relevance feedback.
    void feedbackWritesRef.current.catch(() => undefined).then(() => {
      const worker = workerRef.current;
      if (!worker) {
        setBusy(null);
        setError('La búsqueda se cerró. Abre la pantalla para continuar.');
        return;
      }
      worker.postMessage({
        type: 'search', items: safeItems,
        query: mode === 'text' ? query.trim() : imageInstruction.trim(),
        image: mode === 'image' ? reference ?? undefined : undefined,
      });
    });
  }
  function markResult(key: string, relevant: boolean) {
    if (!queryId || busy) return;
    const value: Relevance = relevant ? 'positive' : 'negative';
    const previous = votes[key];
    // Immediate visual response; saving is independent of the AI worker.
    setVotes((current) => ({ ...current, [key]: value }));
    pendingFeedbackRef.current += 1;
    setFeedbackStatus('saving');
    const next = feedbackWritesRef.current.catch(() => undefined)
      .then(() => persistSemanticFeedback(queryId, key, relevant));
    feedbackWritesRef.current = next;
    void next.then(() => {
      pendingFeedbackRef.current -= 1;
      if (pendingFeedbackRef.current === 0) setFeedbackStatus('saved');
    }).catch(() => {
      pendingFeedbackRef.current -= 1;
      setFeedbackStatus('error');
      setVotes((current) => {
        if (current[key] !== value) return current;
        const restored = { ...current };
        if (previous === undefined) delete restored[key];
        else restored[key] = previous;
        return restored;
      });
    });
  }
  const strictResults = useMemo(() => {
    if (!results.length) return [];
    // Prefer precision: don't fill the screen with low-ranked, unrelated photos.
    // Relative CLIP scores are estimates, not calibrated probabilities.
    const threshold = Math.max(0.12, results[0].score - (mode === 'image' ? 0.04 : 0.035));
    return results.filter((hit) => hit.score >= threshold)
      .slice(0, 8)
      .filter((hit) => votes[hit.key] !== 'negative');
  }, [results, votes, mode]);
  const visibleResults = showMore
    ? results.filter((hit) => votes[hit.key] !== 'negative')
    : strictResults;

  function clearIndex() {
    if (busy) return;
    if (!window.confirm('¿Borrar únicamente el índice de búsqueda IA guardado en este teléfono? No se borrará ninguna fotografía.')) return;
    setBusy('clear'); setError('');
    workerRef.current?.postMessage({ type: 'clear' });
  }

  return (
    <section hidden={!visible} ref={searchScreenRef}
      onScroll={(event) => { if (visible) savedScrollRef.current = event.currentTarget.scrollTop; }}
      className="hnSemanticScreen" role="dialog" aria-modal="true" aria-label="Búsqueda visual IA">
      <div className="hnSemanticContent">
        <header className="hnSemanticHeader">
          <button type="button" onClick={onClose} aria-label="Volver a IA">‹</button>
          <div><small>HAVANA CLOUD 3 · IA LOCAL</small><h1>Búsqueda visual</h1></div>
        </header>
        <div className="hnSemanticIntro">
          <strong>Encuentra fotos usando otra foto o una descripción.</strong>
          <p>El modelo compara el contenido de las imágenes, no solo sus nombres. Tu foto de referencia no se envía a un servidor de IA.</p>
        </div>

        <div className="hnSemanticIndex">
          <div className="hnSemanticIndexTitle">
            <div><b>Índice de tu galería</b><small>{count.ready} de {count.total} archivos preparados</small></div>
            <span>{count.total ? Math.round(count.ready / count.total * 100) : 0}%</span>
          </div>
          <progress max={Math.max(1, count.total)} value={count.ready} />
          <p>{stage}</p>
          {busy === 'index' && <small>
            {progress.done} revisados · {progress.skipped} sin miniatura
            {progress.perMinute > 0 ? ` · aprox. ${progress.perMinute} archivos/min` : ''}
          </small>}
          <div className="hnSemanticActions">
            <button disabled={Boolean(busy) || !safeItems.length} onClick={beginIndex}>
              {count.ready ? 'CONTINUAR INDEXANDO' : 'PREPARAR BÚSQUEDA CON WI-FI'}
            </button>
            {busy === 'index' && <button className="secondary" onClick={stopIndex}>PAUSAR</button>}
          </div>
          <small>Solo al tocar preparar: el teléfono descarga un modelo abierto, que puede ocupar más de 150 MB, y analiza una miniatura por archivo. Puede tardar bastante; no requiere computadora ni servicios de pago. Los videos se buscan por su portada, no por todas sus escenas.</small>
        </div>

        <div className="hnSemanticQuery">
          <div className="hnSemanticMode" role="group" aria-label="Tipo de búsqueda">
            <button className={mode === 'image' ? 'active' : ''} onClick={() => setMode('image')}>Por imagen</button>
            <button className={mode === 'text' ? 'active' : ''} onClick={() => setMode('text')}>Por descripción</button>
          </div>
          {mode === 'image' ? (
            <div className="hnSemanticReferenceChoice">
              <label className="hnSemanticUpload">
                {previewUrl ? <img src={previewUrl} alt="Foto de referencia seleccionada"/> : <span>+ Elegir captura o foto del teléfono</span>}
                <input type="file" accept="image/*" onChange={(event) => {
                  const file = event.currentTarget.files?.[0] ?? null;
                  if (file && file.size > 15 * 1024 * 1024) {
                    setError('La imagen de referencia debe pesar menos de 15 MB.');
                    return;
                  }
                  setReference(file); setError(''); setSearched(false);
                }}/>
                {reference && <small>{reference.name}</small>}
              </label>
              <button type="button" className="hnSemanticCloudChoose"
                onClick={() => setShowCloudPicker((open) => !open)} aria-expanded={showCloudPicker}>
                {showCloudPicker ? 'CERRAR MIS FOTOS' : 'ELEGIR FOTO DE HAVANA CLOUD'}
              </button>
              {showCloudPicker && (
                <div className="hnSemanticCloudPicker">
                  <label htmlFor="hn-reference-filter">Busca por nombre una foto de tus álbumes</label>
                  <input id="hn-reference-filter" type="search" value={cloudSearch}
                    onChange={(event) => setCloudSearch(event.target.value)}
                    placeholder="Nombre de la fotografía..." />
                  <div className="hnSemanticCloudGrid">
                    {cloudCandidates.map((item) => (
                      <button type="button" key={item.key} disabled={cloudPicking}
                        onClick={() => void chooseCloudReference(item.key)}
                        aria-label={'Utilizar como referencia ' + item.name}>
                        <img src={'/api/media/' + encodeURIComponent(item.key) + '/thumbnail'}
                          alt="" loading="lazy" decoding="async" />
                        <small>{item.name}</small>
                      </button>
                    ))}
                  </div>
                  <small>
                    {cloudPicking ? 'Cargando referencia…'
                      : cloudCandidates.length
                        ? 'Mostrando hasta 72 fotos. Escribe un nombre para encontrar otras.'
                        : 'No hay fotografías con ese nombre.'}
                  </small>
                </div>
              )}
              <label className="hnSemanticInstruction">
                <span>¿Qué quieres encontrar? <small>(opcional)</small></span>
                <textarea value={imageInstruction}
                  onChange={(event) => setImageInstruction(event.target.value)}
                  placeholder="Ej.: Cielo naranja al atardecer, edificios al fondo."
                  rows={2} maxLength={240}
                  aria-label="Describe detalles adicionales para buscar con esta imagen"/>
                <small>No necesitas escribir “búscame fotos parecidas”: tu imagen ya es la referencia.</small>
              </label>
            </div>
          ) : (
            <>
              <textarea value={query} onChange={(event) => setQuery(event.target.value)}
                placeholder="Ejemplo: A trumpet player on stage with blue lights at night"
                rows={3} maxLength={240} aria-label="Describe lo que estás buscando" />
              <small>El modelo inicial CLIP entiende mejor las descripciones en inglés. Mejoraremos el español tras probarlo.</small>
            </>
          )}
          {busy === 'index' && count.ready > 0 && (
            <p className="hnSemanticPartialNotice">
              Ya puedes buscar entre {count.ready} archivos preparados. La indexación se pausará al buscar y podrás reanudarla después.
            </p>
          )}
          <button className="hnSemanticFind"
            disabled={(busy !== null && busy !== 'index') || count.ready === 0}
            onClick={runSearch}>
            {busy === 'search' ? 'BUSCANDO COINCIDENCIAS…'
              : mode === 'image' ? 'BUSCAR FOTOS PARECIDAS' : 'BUSCAR POR DESCRIPCIÓN'}
          </button>
        </div>
        {error && <div className="hnSemanticError" role="alert">
          <strong>{error}</strong>
          {diagnostic && <details className="hnSemanticDiagnostic">
            <summary>Ver diagnóstico técnico</summary>
            <p><b>Código:</b> {diagnostic.code}</p>
            <p><b>Detalle:</b> {diagnostic.detail}</p>
            <button type="button" onClick={() => {
              const value = 'HAVANA CLOUD 3 — IA VISUAL\\n' + diagnostic.code + '\\n' + diagnostic.detail;
              void navigator.clipboard?.writeText(value).catch(() => undefined);
            }}>COPIAR DIAGNÓSTICO</button>
          </details>}
        </div>}
        {searched && (
          <section className="hnSemanticResults" aria-live="polite">
            <h2>{visibleResults.length ? 'Fotos que mejor coinciden' : 'Sin coincidencias suficientemente claras'}</h2>
            <p>Buscamos entre {count.ready} de {count.total} archivos. Mostramos primero los resultados más cercanos, sin rellenar automáticamente con coincidencias débiles. Puedes ver más resultados si lo deseas.</p>
            <p className="hnSemanticFeedbackStatus" role="status">
              {feedbackStatus === 'saving' ? 'Guardando tus correcciones…'
                : feedbackStatus === 'saved' ? '✓ Correcciones guardadas en este teléfono.'
                : feedbackStatus === 'error' ? 'No se pudo guardar una corrección. Intenta marcarla de nuevo.'
                : 'Marca lo que sí y lo que no coincide. Las correcciones solo se aplican a esta misma búsqueda.'}
              {' '}({Object.values(votes).filter((value) => value === 'negative').length} descartadas, {Object.values(votes).filter((value) => value === 'positive').length} relevantes)
            </p>
            {visibleResults.map((hit) => {
              const item = mediaByKey.get(hit.key);
              if (!item) return null;
              return (
                <article key={hit.key} className="hnSemanticResult">
                  <img loading="lazy" decoding="async"
                    src={`/api/media/${encodeURIComponent(hit.key)}/thumbnail`} alt="" />
                  <div>
                    <b>{item.name}</b>
                    <small>{pathOf(item.folderKey)}</small>
                    <small>{hit.kind === 'poster' ? 'VIDEO · portada solamente' : 'FOTOGRAFÍA'} · Afinidad {hit.score.toFixed(2)}</small>
                    <button onClick={() => onOpenFolder(item.folderKey)}>ABRIR ÁLBUM</button>
                    <div className="hnSemanticVoteRow" role="group" aria-label={'¿Coincide ' + item.name + '?'}>
                      <button type="button" aria-pressed={votes[hit.key] === 'positive'}
                        className={votes[hit.key] === 'positive' ? 'chosen' : ''}
                        onClick={() => markResult(hit.key, true)}>✓ Sí corresponde</button>
                      <button type="button" onClick={() => markResult(hit.key, false)}>✕ No corresponde</button>
                    </div>
                  </div>
                </article>
              );
            })}
            {!showMore && results.filter((hit) => votes[hit.key] !== 'negative').length > strictResults.length && (
              <button className="hnSemanticMore" type="button" onClick={() => setShowMore(true)}>
                VER MÁS RESULTADOS
              </button>
            )}
            {showMore && (
              <button className="hnSemanticMore" type="button" onClick={() => setShowMore(false)}>
                MOSTRAR SOLO LOS MÁS PARECIDOS
              </button>
            )}
            <small className="hnSemanticLearnNote">«No corresponde» descarta esa foto para la misma referencia o descripción. «Sí corresponde» ayuda a priorizar fotos similares en esa búsqueda. No es entrenamiento general del modelo y puede seguir habiendo errores nuevos.</small>
          </section>
        )}
        <div className="hnSemanticFooter">
          <button onClick={clearIndex} disabled={Boolean(busy) || count.ready === 0}>Borrar solamente el índice de búsqueda IA</button>
          <small>Las fotos originales, Smart Offline Sync y los análisis actuales permanecen intactos.</small>
        </div>
      </div>
    </section>
  );
}
