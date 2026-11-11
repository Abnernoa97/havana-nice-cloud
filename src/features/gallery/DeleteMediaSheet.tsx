/** Confirm selection deletion without duplicating the delete API, history or selection state. */
export default function DeleteMediaSheet({
  selectedCount, deletingMedia, onClose, onConfirm, description,
}: {
  selectedCount: number;
  deletingMedia: boolean;
  /** AUDIO reuses the same confirmation UI without altering gallery copy. */
  description?: string;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <div
      className="deleteMediaBackdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Confirmar borrado"
      onClick={onClose}
    >
      <div className="deleteMediaSheet" onClick={(event) => event.stopPropagation()}>
        <div className="deleteMediaHandle" aria-hidden="true" />
        <div className="deleteMediaIcon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M8 9v8M12 9v8M16 9v8" />
            <path d="M5 6h14M9 6l1-2h4l1 2M7 6l1 14h8l1-14" />
          </svg>
        </div>
        <h2>
          {selectedCount === 1
            ? '¿Mover este archivo a Papelera?'
            : `¿Mover ${selectedCount} archivos a Papelera?`}
        </h2>
        <p>
          {description ?? 'Dejarán de aparecer en la galería y pasarán a la Papelera. Puedes restaurarlos después.'}
        </p>
        <div className="deleteMediaActions">
          <button onClick={onClose} disabled={deletingMedia}>
            CANCELAR
          </button>
          <button
            className="danger"
            onClick={() => void onConfirm()}
            disabled={deletingMedia}
          >
            {deletingMedia ? 'MOVIENDO…' : 'MOVER A PAPELERA'}
          </button>
        </div>
      </div>
    </div>
  );
}
