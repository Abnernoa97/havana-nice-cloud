/** AI overview remains presentational; all inference runs only on a
 * direct user action in App's existing coordinator.
 */
interface AiOverviewCardProps {
  analyzedCount: number;
  total: number;
  percent: number;
  disabled: boolean;
  analyzingAll: boolean;
  onAnalyze: () => void;
}

export default function AiOverviewCard({
  analyzedCount, total, percent, disabled, analyzingAll, onAnalyze,
}: AiOverviewCardProps) {
  return (
    <section className="aiOverviewCard">
      <div className="aiOverviewTop">
        <div>
          <small>BIBLIOTECA INTELIGENTE</small>
          <strong>{analyzedCount} <i>de {total}</i></strong>
          <p>archivos estudiados visualmente</p>
        </div>
        <span>{percent}%</span>
      </div>
      <div className="aiProgressTrack"><span style={{ width: `${percent}%` }} /></div>
      <div className="aiPrivacyLine">
        <span>✦</span>
        <p>Análisis local en este dispositivo. Los originales permanecen en Google Drive.</p>
      </div>
      <button className="aiAnalyzeNow" onClick={onAnalyze} disabled={disabled}>
        {analyzingAll ? 'ANALIZANDO TODO…' : 'ANALIZAR TODO DE INICIO A FIN'}
      </button>
    </section>
  );
}
