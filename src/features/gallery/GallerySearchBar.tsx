/** Search controls only: catalog filtering and browser history remain owned by App. */
export default function GallerySearchBar({
  value,
  placeholder,
  onChange,
  onClear,
}: {
  value: string;
  placeholder: string;
  onChange: (nextValue: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="gallerySearchBar">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l4.5 4.5" />
      </svg>
      <input
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label="Buscar álbum o archivo"
      />
      {value && (
        <button onClick={onClear} aria-label="Borrar búsqueda">×</button>
      )}
    </div>
  );
}
