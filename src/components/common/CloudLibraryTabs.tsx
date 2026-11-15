/** One shared navigation owner for Álbumes and Book. */
type Section = 'albums' | 'books';
export default function CloudLibraryTabs({
  active, onAlbums, onBooks,
}: {
  active: Section;
  onAlbums?: () => void;
  onBooks?: () => void;
}) {
  const entries = [
    { id: 'albums', label: 'Álbumes', onClick: onAlbums },
    { id: 'books', label: 'Book', onClick: onBooks },
  ] as const;

  return (
    <nav className="hnLibraryTabs" aria-label="Secciones de la nube">
      {entries.map(entry => active === entry.id
        ? <span key={entry.id} className="hnLibraryTab isActive" aria-current="page">{entry.label}</span>
        : <button key={entry.id} type="button" className="hnLibraryTab"
            onClick={entry.onClick}>{entry.label}</button>)}
    </nav>
  );
}
