import { useEffect, useMemo, useRef, useState } from 'react';
import type { MediaRecord, LocalThumbnailPermission } from '../../services/media-types';
import { MAX_BOOK_PHOTOS, type BookRecord } from '../../services/book-types';
import GalleryThumbnail from '../gallery/GalleryThumbnail';
import CloudLibraryTabs from '../../components/common/CloudLibraryTabs';
import MagazinePageCurl from './MagazinePageCurl';
import { listBooks, saveBook } from './book-api';
import '../../styles/books/screen.css';

export type BookRoute = 'library' | 'editor' | 'reader';
interface Props {
  route: BookRoute;
  bookId: string | null;
  mediaItems: MediaRecord[];
  localMode: LocalThumbnailPermission;
  authenticatedCatalog: Map<string, MediaRecord> | null;
  onBack: () => void;
  onAlbums: () => void;
  onNavigate: (route: BookRoute, id?: string | null, replace?: boolean) => void;
}

/** Books never modify the media catalog, originals, OPFS or photo cache. */
export default function BooksScreen({ route, bookId, mediaItems, localMode,
  authenticatedCatalog, onBack, onAlbums, onNavigate }: Props) {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [keys, setKeys] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(60);
  const [page, setPage] = useState(0);
  const [flipping, setFlipping] = useState<{ from: number; to: number; direction: -1 | 1 } | null>(null);
  const flipLocked = useRef(false);
  const swipeX = useRef<number | null>(null);

  const photos = useMemo(() => mediaItems.filter(media =>
    media.mimeType.startsWith('image/') && !media.trashedAt && !media.driveTrashed), [mediaItems]);
  const photosByKey = useMemo(() => new Map(photos.map(photo => [photo.key, photo])), [photos]);
  const selected = useMemo(() => new Set(keys), [keys]);
  const book = books.find(item => item.id === bookId);
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('es');
    return query ? photos.filter(photo =>
      (photo.name + ' ' + photo.eventName).toLocaleLowerCase('es').includes(query)) : photos;
  }, [photos, search]);

  useEffect(() => {
    let live = true;
    void listBooks().then(result => { if (live) setBooks(result); })
      .catch(() => { if (live) setError('No se pudo cargar Books. Comprueba tu conexión.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (route === 'editor') {
      const original = books.find(item => item.id === bookId);
      setName(original?.name ?? '');
      setKeys(original?.mediaKeys ?? []);
      setSearch('');
      setVisibleCount(60);
    }
    if (route === 'reader') { setPage(0); setFlipping(null); flipLocked.current = false; }
    setError('');
    // Route transitions intentionally own draft resets, not background list refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, bookId]);

  function thumb(photo: MediaRecord | undefined) {
    return photo
      ? <GalleryThumbnail item={photo} localMode={localMode} authenticatedItem={authenticatedCatalog?.get(photo.key)} />
      : <span className="hnBookEmptyCover">BOOK</span>;
  }
  function toggle(key: string) {
    setKeys(previous => {
      if (previous.includes(key)) return previous.filter(item => item !== key);
      if (previous.length === MAX_BOOK_PHOTOS) {
        setError('Límite de 150 fotos por book.');
        return previous;
      }
      setError('');
      return [...previous, key];
    });
  }
  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= keys.length) return;
    setKeys(previous => {
      const next = [...previous];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }
  async function save() {
    if (saving) return;
    if (!name.trim()) { setError('Escribe el nombre del book.'); return; }
    setSaving(true); setError('');
    try {
      const saved = await saveBook({ id: bookId ?? undefined, name: name.trim(), mediaKeys: keys });
      setBooks(previous => [saved, ...previous.filter(item => item.id !== saved.id)]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      onNavigate('reader', saved.id, true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el book.');
    } finally { setSaving(false); }
  }
  const pages = book?.mediaKeys ?? [];
  function photoPage(index: number) {
    const image = photosByKey.get(pages[index] ?? '');
    return (
      <div className={index === 0 ? 'hnBookFace hnBookCover' : 'hnBookFace hnBookLeaf'}>
        {image
          ? <img loading="eager" src={`/api/media/${encodeURIComponent(image.key)}/preview`} alt={image.name} />
          : <div className="hnBooksBlankPage">
              {pages.length ? 'Foto no disponible' : 'Este book aún no tiene fotos'}
            </div>}
        <span className="hnBookSpine" aria-hidden="true" />
      </div>
    );
  }
  function turn(direction: -1 | 1) {
    if (flipLocked.current || !pages.length) return;
    const next = page + direction;
    if (next < 0 || next >= pages.length) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPage(next);
      return;
    }
    flipLocked.current = true;
    setFlipping({ from: page, to: next, direction });
  }
  function finishTurn() {
    if (!flipping) return;
    setPage(flipping.to);
    setFlipping(null);
    flipLocked.current = false;
  }
  // The cover is page 1. Turning it reveals interior page 2, not a second cover.
  const visiblePage = flipping ? (flipping.direction === 1 ? flipping.to : flipping.from) : page;
  const turningPage = flipping ? (flipping.direction === 1 ? flipping.from : flipping.to) : -1;

  return <section className="hnBooksScreen" aria-label="Books">
    <header className="hnBooksHeader">
      <CloudLibraryTabs active="books" onAlbums={onAlbums} />
      {route !== 'library' && <button className="hnBooksBack" type="button" onClick={onBack} aria-label="Volver">‹</button>}
    </header>

    {route === 'library' && <div className="hnBooksBody">
      {loading && <p className="hnBooksHint">Cargando Books…</p>}
      {!loading && books.length === 0 && <div className="hnBooksWelcome">
        <div className="hnBooksWelcomeIcon" aria-hidden="true">B</div>
        <h2>Tus Books</h2>
        <p>Una nueva forma de guardar recuerdos con las fotos de tu nube.</p>
      </div>}
      <div className="hnBooksGrid">{books.map(item => <button
        className="hnBooksTile" type="button" key={item.id} onClick={() => onNavigate('reader', item.id)}>
        <span className="hnBooksTileCover">{thumb(photosByKey.get(item.mediaKeys[0] ?? ''))}<i aria-hidden="true" /></span>
        <strong>{item.name}</strong>
        <small>{item.mediaKeys.length} fotos</small>
      </button>)}</div>
      {!loading && <button type="button" className="hnBooksFab" onClick={() => onNavigate('editor')}>
        <span aria-hidden="true">+</span> Crear book
      </button>}
    </div>}

    {route === 'editor' && <div className="hnBooksBody hnBooksEditor">
      <h2>{bookId ? 'Editar book' : 'Crear book'}</h2>
      <label className="hnBooksField">Nombre del book
        <input autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)}
          placeholder="Ej. Atardeceres" />
      </label>
      <div className="hnBooksPickerHeading"><strong>Agregar fotos de tu nube</strong><span>{keys.length} / {MAX_BOOK_PHOTOS}</span></div>
      {keys.length > 0 && <div className="hnBooksSelected" aria-label="Orden de las páginas">
        {keys.map((key, index) => <div className="hnBooksChosenRow" key={key}>
          <span>{index + 1}</span><span className="hnBooksChosenName">{photosByKey.get(key)?.name ?? 'Foto no disponible'}</span>
          <button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Mover foto antes">↑</button>
          <button type="button" disabled={index === keys.length - 1} onClick={() => move(index, 1)} aria-label="Mover foto después">↓</button>
          <button type="button" onClick={() => toggle(key)} aria-label="Quitar foto">×</button>
        </div>)}
      </div>}
      <input className="hnBooksSearch" type="search" value={search}
        onChange={event => { setSearch(event.target.value); setVisibleCount(60); }}
        placeholder="Buscar fotografías" aria-label="Buscar fotografías en la nube" />
      <div className="hnBooksPhotoGrid">{filtered.slice(0, visibleCount).map(photo =>
        <button type="button" className={'hnBooksPhotoPick' + (selected.has(photo.key) ? ' chosen' : '')}
          key={photo.key} onClick={() => toggle(photo.key)} aria-pressed={selected.has(photo.key)}
          aria-label={(selected.has(photo.key) ? 'Quitar ' : 'Agregar ') + photo.name}>
          {thumb(photo)}
          {selected.has(photo.key) && <span className="hnBooksCheck" aria-hidden="true">✓</span>}
        </button>)}</div>
      {filtered.length > visibleCount && <button type="button" className="hnBooksMore"
        onClick={() => setVisibleCount(count => count + 60)}>Mostrar más fotos</button>}
      {!filtered.length && <p className="hnBooksHint">No se encontraron fotos.</p>}
      <div className="hnBooksEditorActions"><button type="button" className="hnBooksSave"
        disabled={saving} onClick={() => { void save(); }}>{saving ? 'Guardando…' : bookId ? 'Guardar cambios' : 'Crear book'}</button></div>
    </div>}

    {route === 'reader' && <div className="hnBooksBody hnBooksReader">
      <h2>{book?.name ?? 'Book'}</h2>
      <div className="hnBooksStage"
        onTouchStart={event => { swipeX.current = event.touches[0]?.clientX ?? null; }}
        onTouchEnd={event => {
          const start = swipeX.current;
          swipeX.current = null;
          const end = event.changedTouches[0]?.clientX;
          if (start !== null && end !== undefined && Math.abs(end - start) >= 50) turn(end < start ? 1 : -1);
        }}>
        <div className="hnBooksPageStack">
          <div className="hnBooksPageBack" aria-hidden="true" />
          <div className="hnBooksPageRest">{photoPage(visiblePage)}</div>
          {flipping && (
            <MagazinePageCurl
              direction={flipping.direction}
              isCover={turningPage === 0}
              src={photosByKey.has(pages[turningPage] ?? '')
                ? `/api/media/${encodeURIComponent(pages[turningPage])}/preview` : null}
              onFinish={finishTurn}
            />
          )}
        </div>
      </div>
      <div className="hnBooksPageControls">
        <button type="button" disabled={page <= 0 || Boolean(flipping)} onClick={() => turn(-1)} aria-label="Página anterior">‹</button>
        <span>{pages.length ? (flipping?.to ?? page) + 1 : 0} / {pages.length}</span>
        <button type="button" disabled={page >= pages.length - 1 || Boolean(flipping)} onClick={() => turn(1)} aria-label="Página siguiente">›</button>
      </div>
      {book && <button type="button" className="hnBooksMore" onClick={() => onNavigate('editor', book.id)}>Editar fotos y orden</button>}
    </div>}
    {error && <p className="hnBooksError" role="alert">{error}</p>}
  </section>;
}
