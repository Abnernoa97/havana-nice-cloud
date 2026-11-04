/** The canonical add menu; native picker, back history and uploads remain in App. */
export default function GalleryPlusMenu({
  uploading, onClose, onCreateFolder, onUpload,
}: {
  uploading: boolean;
  onClose: () => void;
  onCreateFolder: () => void;
  onUpload: () => void;
}) {
  return (
    <>
      <button
        type="button"
        className="fabMenuDismissLayer"
        aria-label="Cerrar menú de añadir"
        onClick={onClose}
      />
      <div className="fabMenu" role="menu" aria-label="Añadir">
        <button onClick={onCreateFolder}>CREAR CARPETA</button>
        <button onClick={onUpload} disabled={uploading}>
          {uploading ? 'SUBIENDO…' : 'SUBIR FOTO / VIDEO'}
        </button>
      </div>
    </>
  );
}
