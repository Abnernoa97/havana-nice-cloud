const VIEW_OPTIONS = [
  { density: 0, label: 'Lista' },
  { density: 1, label: 'Grande' },
  { density: 2, label: 'Mediana' },
  { density: 3, label: 'Pequeña' },
] as const;

/** Presentational One UI density menu; App remains the only history owner. */
export default function GalleryViewMenu({
  density,
  onChange,
  onClose,
  onAddSeparator,
}: {
  density: number;
  onChange: (nextDensity: (typeof VIEW_OPTIONS)[number]['density']) => void;
  onClose: () => void;
  onAddSeparator?: () => void;
}) {
  return (
    <>
      <button
        type="button"
        className="contextMenuDismissLayer"
        aria-label="Cerrar opciones de vista"
        onClick={onClose}
      />
      <div className="galleryViewMenu" role="menu" aria-label="Vista">
        {VIEW_OPTIONS.map((option) => (
          <button
            key={option.density}
            className={density === option.density ? 'active' : ''}
            onClick={() => onChange(option.density)}
          >
            <span>{option.label}</span>
            <i aria-hidden="true">{density === option.density ? '✓' : ''}</i>
          </button>
        ))}
        {onAddSeparator && <button type="button" onClick={onAddSeparator}><span>Separar</span><i aria-hidden="true">—</i></button>}
      </div>
    </>
  );
}
