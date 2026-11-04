import type { ReactNode, RefObject, TouchEventHandler } from 'react';

/** One real section; no wrapper DOM, extra listeners, observers or scroll virtualization. */
export default function GalleryGrid({
  gridRef, viewModeClass, insideAlbum, hasAlbums, isEmpty, hasSearch,
  onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, children,
}: {
  gridRef: RefObject<HTMLElement | null>;
  viewModeClass: string;
  insideAlbum: boolean;
  hasAlbums: boolean;
  isEmpty: boolean;
  hasSearch: boolean;
  onTouchStart: TouchEventHandler<HTMLElement>;
  onTouchMove: TouchEventHandler<HTMLElement>;
  onTouchEnd: TouchEventHandler<HTMLElement>;
  onTouchCancel: TouchEventHandler<HTMLElement>;
  children: ReactNode;
}) {
  return (
    <section
      ref={gridRef}
      className={`contentCollection ${viewModeClass} ${insideAlbum ? 'insideAlbumCollection' : 'albumsCollection'} ${hasAlbums ? 'hasAlbums' : 'mediaOnly'}`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
    >
      {children}
      {isEmpty && (
        <div className="emptyCloud unifiedEmpty">
          <h2>{hasSearch ? 'Sin resultados' : insideAlbum ? 'Álbum vacío' : 'Tu nube está vacía'}</h2>
          <p>{hasSearch ? 'Prueba con otro nombre.' : 'Toca + para crear una carpeta o subir fotos y videos.'}</p>
        </div>
      )}
    </section>
  );
}
