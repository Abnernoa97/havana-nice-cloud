interface NativeVideoDiagnosticDialogProps {
  report: string | null;
  onCopy: () => void;
  onDismiss: () => void;
}

/** Renders the existing diagnostic sheet; does not start a new video player. */
export default function NativeVideoDiagnosticDialog({
  report, onCopy, onDismiss,
}: NativeVideoDiagnosticDialogProps) {
  if (!report) return null;
  return (
    <div className="videoDiagnosticBackdrop" role="dialog" aria-modal="true" aria-label="Diagnóstico del reproductor">
      <div className="videoDiagnosticSheet">
        <div className="videoDiagnosticHandle" aria-hidden="true" />
        <div className="videoDiagnosticHeader">
          <div>
            <strong>Diagnóstico del reproductor</strong>
            <small>Android detectó información útil del último cierre.</small>
          </div>
        </div>
        <pre>{report}</pre>
        <div className="videoDiagnosticActions">
          <button onClick={onCopy}>COPIAR</button>
          <button onClick={onDismiss}>OCULTAR</button>
        </div>
      </div>
    </div>
  );
}
