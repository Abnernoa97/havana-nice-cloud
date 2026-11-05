import type { Dispatch, SetStateAction } from 'react';
import type { DuplicateGroup, DuplicateScanResponse } from '../../services/duplicate-types';
import type { MediaRecord } from '../../services/media-types';
import type { AiSimilarGroup } from './visual-analysis';
import { formatFileSize, formatReclaimableSpace } from '../../services/media-utilities';
import AiModuleDetailHeader from './AiModuleDetailHeader';
import AiModuleAnalyzeButton from './AiModuleAnalyzeButton';
import AiThumbnailImage from './AiThumbnailImage';

type AiExpanded = 'duplicates' | 'similar' | 'quality' | null;
interface AiReviewDetail {
  kind: 'duplicate' | 'similar' | 'quality';
  id: string;
  title: string;
  keys: string[];
  similarity?: number;
  reasonsByKey?: Record<string,string[]>;
}
interface AiModulesPanelProps {
  aiExpandedModule: AiExpanded;
  setAiExpandedModule: Dispatch<SetStateAction<AiExpanded>>;
  closeAiExpandedModule: () => void;
  duplicateGroups: DuplicateGroup[];
  duplicateBusy: boolean;
  duplicateScan: DuplicateScanResponse | null;
  exactReclaimable: number;
  duplicateKeepKeys: Record<string,string>;
  setDuplicateKeepKeys: Dispatch<SetStateAction<Record<string,string>>>;
  aiRunMode: 'all' | 'similar' | 'quality' | null;
  uploading: boolean;
  nativeUploadActive: boolean;
  aiSimilarGroups: AiSimilarGroup[];
  aiSimilarReviewHints: Map<string, {key:string;name:string;reason:string} | null>;
  aiModuleRunning: {similar:boolean;quality:boolean};
  aiModuleMessages: {similar:string;quality:string};
  aiScanMessage: string;
  aiScanning: boolean;
  qualityItems: Array<{item:MediaRecord;reasons:string[];score:number}>;
  analyzedCount: number;
  onAnalyzeDuplicates: () => void;
  onAnalyzeSimilar: () => void;
  onAnalyzeQuality: () => void;
  onTrashCopies: (group: DuplicateGroup) => void;
  openAiReviewDetail: (detail: AiReviewDetail) => void;
  onOpenSemanticSearch: () => void;
}

/** One AI tools grid. Every scan, deletion, selection and navigation side
 * effect stays in App; this component only displays props and invokes callbacks.
 */
export default function AiModulesPanel({
  aiExpandedModule, setAiExpandedModule, closeAiExpandedModule,
  duplicateGroups, duplicateBusy, duplicateScan, exactReclaimable,
  duplicateKeepKeys, setDuplicateKeepKeys, aiRunMode, uploading,
  nativeUploadActive, aiSimilarGroups, aiSimilarReviewHints,
  aiModuleRunning, aiModuleMessages, aiScanMessage, aiScanning,
  qualityItems, analyzedCount, onAnalyzeDuplicates, onAnalyzeSimilar,
  onAnalyzeQuality, onTrashCopies, openAiReviewDetail, onOpenSemanticSearch,
}: AiModulesPanelProps) {
  return (
                <div className="aiModuleGrid">
                  <div
                    className={`aiModuleCard active clickable ${aiExpandedModule === 'duplicates' ? 'expanded' : ''}`}
                    role={aiExpandedModule === 'duplicates' ? 'region' : 'button'}
                    aria-label={aiExpandedModule === 'duplicates' ? 'Duplicados exactos' : undefined}
                    tabIndex={aiExpandedModule === 'duplicates' ? -1 : 0}
                    onClick={() => {
                      if (aiExpandedModule !== 'duplicates') setAiExpandedModule('duplicates');
                    }}
                    onKeyDown={(event) => {
                      if (aiExpandedModule === 'duplicates' || event.target !== event.currentTarget) return;
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      setAiExpandedModule('duplicates');
                    }}
                  >
                    {aiExpandedModule === 'duplicates' && (
                      <AiModuleDetailHeader
                        eyebrow="COPIAS EXACTAS"
                        title="Duplicados"
                        onBack={closeAiExpandedModule}
                      />
                    )}

                    <div className="aiModuleSummary">
                      <span className="aiModuleIcon">≡</span>
                      <small>EXACTOS</small>
                      <b>Duplicados</b>
                      <strong>{duplicateGroups.length}</strong>
                      <p>
                        {duplicateBusy
                          ? duplicateScan
                            ? `${duplicateScan.checked} de ${duplicateScan.total} revisados`
                            : 'Analizando…'
                          : duplicateGroups.length
                            ? `${formatReclaimableSpace(exactReclaimable)} recuperables`
                            : duplicateScan ? 'Sin duplicados exactos' : 'Pulsa ANALIZAR DUPLICADOS para revisar'}
                      </p>
                      <AiModuleAnalyzeButton
                          onAnalyze={() => { onAnalyzeDuplicates(); }}
                          disabled={duplicateBusy || aiRunMode === 'all' || uploading || nativeUploadActive}
                          label={duplicateBusy ? 'ANALIZANDO DUPLICADOS…' : 'ANALIZAR DUPLICADOS'}
                        />
                    </div>

                    {aiExpandedModule === 'duplicates' && (
                      <div className="aiModulePanel" onClick={(event) => event.stopPropagation()}>
                        <div className="aiInlineSectionTitle">
                          <div>
                            <small>DUPLICADOS EXACTOS</small>
                            <b>{duplicateGroups.length} grupo{duplicateGroups.length === 1 ? '' : 's'}</b>
                          </div>
                          <span>{formatReclaimableSpace(exactReclaimable)}</span>
                        </div>

                        {duplicateGroups.length ? (
                          <div className="aiInlineDuplicateList">
                            {duplicateGroups.map((group, groupIndex) => {
                              const keepKey = duplicateKeepKeys[group.id] || group.items[0]?.key;
                              const copiesToTrash = group.items.filter((item) => item.key !== keepKey);
                              const reclaimable = copiesToTrash.reduce((sum, item) => sum + item.size, 0);
                              const cleaning = false;

                              return (
                                <article
                                  className="aiInlineDuplicateGroup aiReviewOpen"
                                  key={group.id}
                                  onClick={() => {
                                    const keys = group.items.map((item) => item.key);
                                    openAiReviewDetail({
                                      kind: 'duplicate',
                                      id: group.id,
                                      title: `${group.count} copias exactas`,
                                      keys,
                                    });
                                  }}
                                >
                                  <div className="aiInlineGroupTop">
                                    <div>
                                      <small>GRUPO {groupIndex + 1}</small>
                                      <b>{group.count} copias exactas</b>
                                    </div>
                                    <span>{formatReclaimableSpace(reclaimable)}</span>
                                  </div>

                                  <div className="aiInlineDuplicateCopies">
                                    {group.items.map((item) => {
                                      const keeping = item.key === keepKey;
                                      return (
                                        <button
                                          key={item.key}
                                          className={`aiInlineDuplicateRow ${keeping ? 'keeping' : ''}`}
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            setDuplicateKeepKeys((current) => ({
                                            ...current,
                                            [group.id]: item.key,
                                          }));
                                          }}
                                          disabled={cleaning}
                                        >
                                          <span className="aiInlineDuplicateThumb">
                                            <AiThumbnailImage mediaKey={item.key} />
                                            {item.mimeType.startsWith('video/') && <i>▶</i>}
                                          </span>
                                          <span className="aiInlineDuplicateMeta">
                                            <b>{item.name}</b>
                                            <small>{formatFileSize(item.size)} · {item.accountEmail}</small>
                                          </span>
                                          <span className={`duplicateKeepBadge ${keeping ? 'active' : ''}`}>
                                            {keeping ? 'CONSERVAR' : 'COPIA'}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>

                                  <button
                                    className="aiInlineTrashCopies"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      onTrashCopies(group);
                                    }}
                                    disabled={cleaning || !copiesToTrash.length}
                                  >
                                    {cleaning
                                      ? 'MOVIENDO…'
                                      : `ENVIAR ${copiesToTrash.length} COPIA${copiesToTrash.length === 1 ? '' : 'S'} A PAPELERA`}
                                  </button>
                                </article>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="aiInlineEmpty">
                            <span>✓</span>
                            <div>
                              <b>{duplicateBusy ? 'Analizando…' : 'Todo limpio'}</b>
                              <small>No hay duplicados exactos entre los archivos analizados.</small>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div
                    className={`aiModuleCard active clickable ${aiExpandedModule === 'similar' ? 'expanded' : ''}`}
                    role={aiExpandedModule === 'similar' ? 'region' : 'button'}
                    aria-label={aiExpandedModule === 'similar' ? 'Similares' : undefined}
                    tabIndex={aiExpandedModule === 'similar' ? -1 : 0}
                    onClick={() => {
                      if (aiExpandedModule !== 'similar') setAiExpandedModule('similar');
                    }}
                    onKeyDown={(event) => {
                      if (aiExpandedModule === 'similar' || event.target !== event.currentTarget) return;
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      setAiExpandedModule('similar');
                    }}
                  >
                    {aiExpandedModule === 'similar' && (
                      <AiModuleDetailHeader
                        eyebrow="COINCIDENCIAS VISUALES"
                        title="Similares"
                        onBack={closeAiExpandedModule}
                      />
                    )}

                    <div className="aiModuleSummary">
                      <span className="aiModuleIcon">◫</span>
                      <small>VISUAL</small>
                      <b>Similares</b>
                      <strong>{aiSimilarGroups.length}</strong>
                      <p>
                        {aiModuleRunning.similar
                          ? aiModuleMessages.similar || 'Analizando similares…'
                          : aiRunMode === 'all' && aiScanning
                            ? aiScanMessage || 'Analizando…'
                          : aiModuleMessages.similar || (aiSimilarGroups.length
                            ? 'Grupos para revisar'
                            : analyzedCount
                              ? 'Sin coincidencias cercanas'
                              : 'Esperando análisis')}
                      </p>
                      <AiModuleAnalyzeButton
                          onAnalyze={() => { onAnalyzeSimilar(); }}
                          disabled={aiModuleRunning.similar || aiRunMode === 'all' || uploading || nativeUploadActive}
                          label={aiModuleRunning.similar ? 'ANALIZANDO SIMILARES…' : 'ANALIZAR SIMILARES'}
                        />
                    </div>

                    {aiExpandedModule === 'similar' && (
                      <div className="aiModulePanel" onClick={(event) => event.stopPropagation()}>
                        <div className="aiInlineSectionTitle">
                          <div>
                            <small>ANÁLISIS VISUAL</small>
                            <b>Posibles similares</b>
                          </div>
                          <span>{aiSimilarGroups.length}</span>
                        </div>

                        {aiSimilarGroups.length ? (
                          <div className="aiSimilarList">
                            {aiSimilarGroups.slice(0, 30).map((group, groupIndex) => {
                              const suggestion = aiSimilarReviewHints.get(group.id) ?? null;
                              return (
                              <article
                                className="aiSimilarCard aiReviewOpen"
                                key={group.id}
                                onClick={() => openAiReviewDetail({
                                  kind: 'similar',
                                  id: group.id,
                                  title: `${group.items.length} archivos parecidos`,
                                  keys: group.items.map((item) => item.key),
                                  similarity: group.similarity,
                                })}
                              >
                                <div className="aiSimilarCardTop">
                                  <div>
                                    <small>GRUPO {groupIndex + 1}</small>
                                    <b>{group.items.length} archivos parecidos</b>
                                  </div>
                                  <span>{group.similarity}% visual</span>
                                </div>
                                {suggestion && (
                                  <div className="aiSimilarSuggestion">
                                    <small>✦ REVISAR PRIMERO · {suggestion.reason}</small>
                                    <b>{suggestion.name}</b>
                                  </div>
                                )}
                                <div className="aiSimilarThumbs">
                                  {group.items.slice(0, 4).map((item) => (
                                    <button
                                      key={item.key}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        openAiReviewDetail({
                                          kind: 'similar',
                                          id: group.id,
                                          title: `${group.items.length} archivos parecidos`,
                                          keys: group.items.map((entry) => entry.key),
                                          similarity: group.similarity,
                                        });
                                      }}
                                      aria-label={`Abrir ${item.name}`}
                                    >
                                      <AiThumbnailImage mediaKey={item.key} />
                                      {item.mimeType.startsWith('video/') && <i>▶</i>}
                                    </button>
                                  ))}
                                </div>
                                <div className="aiSimilarNames">
                                  {group.items.slice(0, 3).map((item) => (
                                    <span key={item.key}>
                                      <b>{item.name}</b>
                                      <small>{formatFileSize(item.size)}</small>
                                    </span>
                                  ))}
                                  {group.items.length > 3 && (
                                    <small>+{group.items.length - 3} más</small>
                                  )}
                                </div>
                              </article>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="aiInlineEmpty">
                            <span>✦</span>
                            <div>
                              <b>{aiScanning ? 'Analizando…' : 'Sin grupos similares'}</b>
                              <small>La IA seguirá revisando la biblioteca en segundo plano.</small>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div
                    className={`aiModuleCard active clickable ${aiExpandedModule === 'quality' ? 'expanded' : ''}`}
                    role={aiExpandedModule === 'quality' ? 'region' : 'button'}
                    aria-label={aiExpandedModule === 'quality' ? 'Calidad' : undefined}
                    tabIndex={aiExpandedModule === 'quality' ? -1 : 0}
                    onClick={() => {
                      if (aiExpandedModule !== 'quality') setAiExpandedModule('quality');
                    }}
                    onKeyDown={(event) => {
                      if (aiExpandedModule === 'quality' || event.target !== event.currentTarget) return;
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      setAiExpandedModule('quality');
                    }}
                  >
                    {aiExpandedModule === 'quality' && (
                      <AiModuleDetailHeader
                        eyebrow="FOTOS PARA REVISAR"
                        title="Calidad"
                        onBack={closeAiExpandedModule}
                      />
                    )}

                    <div className="aiModuleSummary">
                      <span className="aiModuleIcon">◎</span>
                      <small>CALIDAD</small>
                      <b>Revisar</b>
                      <strong>{qualityItems.length}</strong>
                      <p>
                        {aiModuleRunning.quality
                          ? aiModuleMessages.quality || 'Analizando calidad…'
                          : aiRunMode === 'all' && aiScanning
                            ? aiScanMessage || 'Analizando…'
                          : aiModuleMessages.quality || (qualityItems.length
                            ? 'Fotos con señales para revisar'
                            : analyzedCount
                              ? 'Sin alertas importantes'
                              : 'Esperando análisis')}
                      </p>
                      <AiModuleAnalyzeButton
                          onAnalyze={() => { onAnalyzeQuality(); }}
                          disabled={aiModuleRunning.quality || aiRunMode === 'all' || uploading || nativeUploadActive}
                          label={aiModuleRunning.quality ? 'ANALIZANDO CALIDAD…' : 'ANALIZAR CALIDAD'}
                        />
                    </div>

                    {aiExpandedModule === 'quality' && (
                      <div className="aiModulePanel" onClick={(event) => event.stopPropagation()}>
                        <div className="aiInlineSectionTitle">
                          <div>
                            <small>CALIDAD · SOLO REVISIÓN</small>
                            <b>Fotos para revisar</b>
                          </div>
                          <span>{qualityItems.length}</span>
                        </div>

                        {qualityItems.length ? (
                          <div className="aiQualityList">
                            {qualityItems.slice(0, 40).map(({ item, reasons }) => (
                              <button
                                className="aiQualityRow"
                                key={item.key}
                                onClick={() => openAiReviewDetail({
                                  kind: 'quality',
                                  id: item.key,
                                  title: 'Revisión de calidad',
                                  keys: [item.key],
                                  reasonsByKey: { [item.key]: reasons },
                                })}
                              >
                                <span className="aiQualityThumb">
                                  <AiThumbnailImage mediaKey={item.key} />
                                </span>
                                <span className="aiQualityMeta">
                                  <b>{item.name}</b>
                                  <small>{formatFileSize(item.size)}</small>
                                  <span className="aiQualityReasons">
                                    {reasons.map((reason) => <i key={reason}>{reason}</i>)}
                                  </span>
                                </span>
                                <span className="galaxySettingsChevron">›</span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="aiInlineEmpty">
                            <span>✓</span>
                            <div>
                              <b>{aiScanning ? 'Analizando calidad…' : 'Sin alertas importantes'}</b>
                              <small>La IA solo marca casos para revisar; nunca elimina por calidad.</small>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="aiModuleCard aiSemanticEntry"
                    onClick={() => { onOpenSemanticSearch(); }}
                    aria-label="Abrir búsqueda visual con IA"
                  >
                    <span className="aiModuleIcon">⌕</span>
                    <small>BÚSQUEDA VISUAL</small>
                    <b>Buscar con IA</b>
                    <p>Usa una imagen de referencia o describe lo que buscas.</p>
                  </button>

                  <div className="aiModuleCard future">
                    <span className="aiModuleIcon">◇</span>
                    <small>PRÓXIMA FASE</small>
                    <b>Organizar</b>
                    <p>Sugerir álbumes y grupos sin mover nada automáticamente.</p>
                  </div>
                </div>
  );
}
