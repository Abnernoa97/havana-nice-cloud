import type { MediaRecord } from '../../services/media-types';
import { formatFileSize, formatReclaimableSpace } from '../../services/media-utilities';
import AiThumbnailImage from './AiThumbnailImage';

interface ReviewDetail {
  kind: 'duplicate' | 'similar' | 'quality';
  title: string;
  similarity?: number;
  reasonsByKey?: Record<string,string[]>;
}
interface AiReviewScreenProps {
  detail: ReviewDetail;
  items: MediaRecord[];
  rows: Array<{item: MediaRecord; hnPath: string; drive: {accountEmail: string; folderPath: string; remoteId: string}}>;
  selectedKeys: string[];
  selectableCount: number;
  selectedSet: Set<string>;
  protectedKey: string | null;
  maxBytes: number;
  selectedBytes: number;
  allSelected: boolean;
  similarGroupFullySelected: boolean;
  suggestion: {key:string;name:string;reason:string} | null;
  onBack: () => void;
  onSelectAll: () => void;
  onToggle: (key: string) => void;
  onDelete: () => void;
}

/** Detail view only: no Drive calls, worker startup, history changes or deletion.
 * App still computes the protected copy and owns all selection mutations.
 */
export default function AiReviewScreen({
  detail, items, rows, selectedKeys, selectableCount, selectedSet, protectedKey, maxBytes,
  selectedBytes, allSelected, similarGroupFullySelected, suggestion,
  onBack, onSelectAll, onToggle, onDelete,
}: AiReviewScreenProps) {
  return (
          <section className="aiReviewScreen" aria-label="Análisis detallado">
            <div className="aiReviewContent">
              <header className="aiReviewHeader">
                <button className="galleryBack" onClick={onBack} aria-label="Volver">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M15 4.5 7.5 12 15 19.5" />
                  </svg>
                </button>
                <div>
                  <small>
                    {detail.kind === 'duplicate'
                      ? 'DUPLICADO EXACTO'
                      : detail.kind === 'similar'
                        ? 'SIMILITUD VISUAL'
                        : 'CALIDAD'}
                  </small>
                  <h1>{detail.title}</h1>
                </div>
                <button
                  className="aiReviewSelectAll"
                  onClick={onSelectAll}
                  disabled={!selectableCount}
                >
                  {allSelected ? 'NINGUNO' : 'TODO'}
                </button>
              </header>

              <section className="aiReviewSummary">
                <span>
                  <b>{items.length}</b>
                  <small>Archivos</small>
                </span>
                <span>
                  <b>{formatReclaimableSpace(items.reduce((sum, item) => sum + item.size, 0))}</b>
                  <small>Peso total</small>
                </span>
                <span>
                  <b>{formatReclaimableSpace(maxBytes)}</b>
                  <small>Más pesado</small>
                </span>
                {typeof detail.similarity === 'number' && (
                  <span>
                    <b>{detail.similarity}%</b>
                    <small>Similitud</small>
                  </span>
                )}
              </section>

              {detail.kind === 'similar' && (
                <p className="aiReviewSimilarityNote">
                  {suggestion
                    ? `✦ Revisa primero "${suggestion.name}": ${suggestion.reason.toLowerCase()}.`
                    : 'Compara las fotos antes de elegir qué conservar.'}
                  {' '}Es una sugerencia técnica, no una evaluación artística.
                  Conserva al menos una foto del grupo.
                </p>
              )}

              {protectedKey && (
                <p className="aiReviewKeepNotice">
                  <span aria-hidden="true">✓</span>
                  Una copia de este grupo permanece protegida. Puedes seleccionar las demás.
                </p>
              )}

              <div className="aiReviewFiles">
                {rows.map(({ item, drive, hnPath }) => {
                  const isProtected = protectedKey === item.key;
                  const selected = selectedSet.has(item.key) && !isProtected;
                  const qualityReasons = detail.reasonsByKey?.[item.key] ?? [];
                  const isHeaviest = item.size === maxBytes && items.length > 1;

                  return (
                    <article className={`aiReviewFileCard ${selected ? 'selected' : ''}`} key={item.key}>
                      <button
                        className="aiReviewFileSelect"
                        onClick={() => onToggle(item.key)}
                        disabled={isProtected}
                        aria-label={isProtected
                          ? 'Copia protegida: se conservará'
                          : selected ? 'Quitar selección' : 'Seleccionar archivo'}
                      >
                        <span className="aiReviewPreview">
                          <AiThumbnailImage mediaKey={item.key} />
                          {item.mimeType.startsWith('video/') && <i>▶</i>}
                          <em>{selected || isProtected ? '✓' : ''}</em>
                        </span>

                        <span className="aiReviewPrimary">
                          <b>{item.name}</b>
                          <small>
                            {item.mimeType.startsWith('video/') ? 'VIDEO' : 'FOTO'} · {formatFileSize(item.size)}
                          </small>
                          <span>
                            {isProtected && <i className="aiProtectedBadge">CONSERVAR · COPIA PROTEGIDA</i>}
                            {suggestion?.key === item.key && (
                              <i className="aiSuggestedBadge">✦ REVISAR PRIMERO</i>
                            )}
                            {isHeaviest && <i className="aiHeaviestBadge">MÁS PESADO</i>}
                            {qualityReasons.map((reason) => (
                              <i className="aiQualityBadge" key={reason}>{reason}</i>
                            ))}
                          </span>
                        </span>
                      </button>

                      <div className="aiReviewData">
                        <div>
                          <small>HAVANA NICE CLOUD</small>
                          <b>{hnPath}</b>
                        </div>
                        <div>
                          <small>GOOGLE DRIVE · CUENTA</small>
                          <b>{drive.accountEmail}</b>
                        </div>
                        <div>
                          <small>GOOGLE DRIVE · CARPETA</small>
                          <b>{drive.folderPath}</b>
                        </div>
                        <div>
                          <small>DRIVE ID</small>
                          <code>{drive.remoteId}</code>
                        </div>
                        <div>
                          <small>FECHA</small>
                          <b>
                            {new Date(item.uploadedAt).toLocaleString('es-MX', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </b>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className={`aiReviewBottomBar ${selectedKeys.length ? 'visible' : ''}`}>
                <div>
                  <b>{selectedKeys.length} seleccionado{selectedKeys.length === 1 ? '' : 's'}</b>
                  <small>
                    {similarGroupFullySelected
                      ? 'Desmarca una foto para conservarla.'
                      : formatReclaimableSpace(selectedBytes)}
                  </small>
                </div>
                <button
                  onClick={onDelete}
                  disabled={!selectedKeys.length || similarGroupFullySelected}
                >
                  {similarGroupFullySelected ? 'CONSERVA UNA' : 'BORRAR'}
                </button>
              </div>
            </div>
          </section>
  );
}
