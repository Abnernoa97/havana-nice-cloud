type AiModuleAnalyzeButtonProps = {
  label: string;
  disabled: boolean;
  onAnalyze: () => void;
};

/** The same analysis action for the three nested AI module cards.
 * Own only markup and click propagation. The parent owns analysis, busy
 * flags and the shared upload lock. No state, effects or requests here.
 */
export default function AiModuleAnalyzeButton({
  label, disabled, onAnalyze,
}: AiModuleAnalyzeButtonProps) {
  return (
    <div className="aiModuleActions">
      <button
        className="aiModuleAnalyze"
        onClick={(event) => {
          event.stopPropagation();
          onAnalyze();
        }}
        disabled={disabled}
      >
        {label}
      </button>
    </div>
  );
}
