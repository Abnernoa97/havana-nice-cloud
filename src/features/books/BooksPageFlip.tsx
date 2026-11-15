import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { PageFlip } from 'page-flip';
import '../../styles/books/st-page-flip.css';

type FlipEvent = { data: number | string };
type Point = { x: number; y: number };
type FlipEngine = {
  loadFromHTML: (pages: NodeListOf<HTMLElement> | HTMLElement[]) => void;
  flipNext: (corner: 'top' | 'bottom') => void;
  flipPrev: (corner: 'top' | 'bottom') => void;
  getCurrentPageIndex: () => number;
  getPageCollection: () => { getCurrentSpreadIndex: () => number; getSpreadIndexByPage: (index: number) => number };
  getBoundsRect: () => { left: number; top: number; pageWidth: number; height: number };
  getFlipController: () => { flip: (point: Point) => void };
  startUserTouch: (point: Point) => void;
  userMove: (point: Point, touch: boolean) => void;
  userStop: (point: Point) => void;
  on: (event: string, callback: (event: FlipEvent) => void) => void;
  destroy: () => void;
};
type TouchState = {
  id: number; x: number; y: number; at: number;
  corner: boolean; vertical: boolean; dragging: boolean;
};

/**
 * The very same StPageFlip 2.0.7 engine used in HAVANA NICE V2 and Quotes.
 * Adapted from V2's Android gesture corrections. Exactly one engine owns
 * paper geometry and shadows. No synthetic slice animation or image copies.
 */
export default function BooksPageFlip({ photoKeys }: { photoKeys: string[] }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sourceRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FlipEngine | null>(null);
  const busyRef = useRef(false);
  const touchRef = useRef<TouchState | null>(null);
  const [page, setPage] = useState(0);
  const [turning, setTurning] = useState(false);
  const [failed, setFailed] = useState(false);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [hasPrev, setHasPrev] = useState(false);
  const [hasNext, setHasNext] = useState(false);
  const signature = photoKeys.join('|');
  const total = photoKeys.length;

  // source is hidden. StPageFlip receives clones: React never reconciles
  // the library-owned DOM while a physical sheet is moving.
  const leaves = useMemo(() => (
    <>
      {photoKeys.map((key, index) => (
        <div key={key} className={'hnBookRealLeaf ' + (index === 0 ? 'hnBookRealCover' : 'hnBookRealPhoto')}
          data-density="soft">
          <img src={`/api/media/${encodeURIComponent(key)}/preview`}
            alt={'Foto ' + (index + 1)} loading={index < 3 ? 'eager' : 'lazy'}
            decoding="async" draggable={false} />
          <span className="hnBookRealSpine" aria-hidden="true" />
        </div>
      ))}
      {photoKeys.length === 1 && (
        <div className="hnBookRealLeaf hnBookRealBlank" aria-hidden="true" data-density="soft" />
      )}
    </>
  // The number/order of actual photos is the only structural dependency.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [signature]);

  const syncPosition = useCallback((engine: FlipEngine) => {
    const index = engine.getCurrentPageIndex();
    const collection = engine.getPageCollection();
    const spread = collection.getCurrentSpreadIndex();
    setPage(Math.max(0, Math.min(total - 1, index)));
    setHasPrev(spread > 0);
    setHasNext(spread < collection.getSpreadIndexByPage(Math.max(0, total - 1)));
  }, [total]);

  useEffect(() => {
    const mount = mountRef.current;
    const source = sourceRef.current;
    if (!mount || !source || total === 0) return;
    const host = document.createElement('div');
    host.className = 'hnBookRealHost';
    host.replaceChildren(...Array.from(source.children).map(node => node.cloneNode(true)));
    mount.replaceChildren(host);
    let engine: FlipEngine | null = null;
    try {
      engine = new PageFlip(host, {
        // Exact mobile-first geometry and timing from HAVANA V2.
        // A 220 px minimum forces one real page on narrow Android screens.
        width: 410, height: 580, size: 'stretch',
        minWidth: 220, maxWidth: 520, minHeight: 382, maxHeight: 735,
        drawShadow: true, maxShadowOpacity: 0.72,
        flippingTime: 650, usePortrait: true, autoSize: false,
        showCover: false, mobileScrollSupport: true, swipeDistance: 25,
        showPageCorners: window.matchMedia('(hover:hover) and (pointer:fine)').matches,
        disableFlipByClick: true,
      }) as FlipEngine;
      engine.loadFromHTML(host.querySelectorAll<HTMLElement>('.hnBookRealLeaf'));
      engineRef.current = engine;
      busyRef.current = false;
      setFailed(false);
      setPage(0);
      setTurning(false);
      syncPosition(engine);
      engine.on('flip', () => {
        if (engineRef.current === engine) syncPosition(engine);
      });
      engine.on('changeState', event => {
        if (engineRef.current !== engine) return;
        const busy = event.data === 'flipping';
        busyRef.current = busy;
        setTurning(busy);
      });
      engine.on('changeOrientation', event => {
        if (engineRef.current !== engine) return;
        setOrientation(event.data === 'landscape' ? 'landscape' : 'portrait');
        syncPosition(engine);
      });
    } catch (error) {
      console.error('Books: StPageFlip initialization failed', error);
      setFailed(true);
    }
    return () => {
      engineRef.current = null;
      busyRef.current = false;
      touchRef.current = null;
      if (engine) {
        try { engine.destroy(); } catch (error) { console.warn('Books: flip cleanup', error); }
      }
      mount.replaceChildren();
    };
  // One engine per book structure; changing page never remounts it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  // Predecode only nearby existing previews to avoid a network/render stall
  // at the moment a page curls. No new copies or independent caches.
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || failed) return;
    const images = mount.querySelectorAll<HTMLImageElement>('.hnBookRealPhoto img, .hnBookRealCover img');
    const start = Math.max(0, page - 1);
    const end = Math.min(images.length, page + 3);
    for (let index = start; index < end; index += 1) {
      const image = images.item(index);
      if (!image) continue;
      image.loading = 'eager';
      image.fetchPriority = index === page ? 'high' : 'auto';
      if (typeof image.decode === 'function') void image.decode().catch(() => {});
    }
  }, [page, signature, failed]);

  const changePage = useCallback((direction: 'next' | 'prev') => {
    const engine = engineRef.current;
    if (!engine || busyRef.current || total < 2) return;
    const collection = engine.getPageCollection();
    const spread = collection.getCurrentSpreadIndex();
    if (direction === 'next' && spread < collection.getSpreadIndexByPage(total - 1)) {
      engine.flipNext('bottom');
    } else if (direction === 'prev' && spread > 0) {
      // V2 fix: flipPrev hardcodes an x-coordinate outside a centered
      // portrait viewport. Point to the actual lower-left book corner.
      const rect = engine.getBoundsRect();
      engine.getFlipController().flip({ x: rect.left + 10, y: rect.top + rect.height - 2 });
    }
  }, [total]);

  const relativePoint = (x: number, y: number): Point => {
    const rect = mountRef.current?.querySelector('.stf__block')?.getBoundingClientRect();
    return { x: rect ? x - rect.left : 0, y: rect ? y - rect.top : 0 };
  };
  const pointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' || !event.isPrimary || busyRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    touchRef.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now(),
      vertical: false, dragging: false, corner: (x < .14 || x > .86) && (y < .23 || y > .77),
    };
  };
  const pointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const touch = touchRef.current;
    if (!touch || touch.id !== event.pointerId || touch.vertical || busyRef.current) return;
    const dx = Math.abs(event.clientX - touch.x);
    const dy = Math.abs(event.clientY - touch.y);
    if (dy > 10 && dy > dx * 1.15) { touch.vertical = true; return; }
    if (!touch.corner || dx < 12 || dx <= dy * 1.2) return;
    const engine = engineRef.current;
    if (!engine) return;
    if (!touch.dragging) {
      engine.startUserTouch(relativePoint(touch.x, touch.y));
      touch.dragging = true;
    }
    engine.userMove(relativePoint(event.clientX, event.clientY), true);
  };
  const pointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const touch = touchRef.current;
    touchRef.current = null;
    if (!touch || touch.id !== event.pointerId || touch.vertical || busyRef.current) return;
    if (touch.dragging) {
      const engine = engineRef.current;
      if (!engine) return;
      const dx = event.clientX - touch.x;
      const dy = event.clientY - touch.y;
      const width = event.currentTarget.getBoundingClientRect().width;
      const enough = Math.abs(dx) >= Math.min(54, Math.max(38, width * .1));
      const towardNext = touch.x > event.currentTarget.getBoundingClientRect().left + width * .5 && dx < 0;
      const towardPrev = touch.x < event.currentTarget.getBoundingClientRect().left + width * .5 && dx > 0;
      if (enough && Math.abs(dx) > Math.abs(dy) * 1.2 && (towardNext || towardPrev)) {
        // Advance the physical fold past the spine before releasing it.
        const rect = engine.getBoundsRect();
        const over = Math.max(14, Math.min(30, rect.pageWidth * .08));
        engine.userMove({
          x: rect.left + rect.pageWidth + (towardNext ? -over : over),
          y: relativePoint(event.clientX, event.clientY).y,
        }, true);
      }
      engine.userStop(relativePoint(event.clientX, event.clientY));
      return;
    }
    const dx = event.clientX - touch.x;
    const dy = event.clientY - touch.y;
    if (Math.abs(dx) >= 30 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      changePage(dx < 0 ? 'next' : 'prev');
      return;
    }
    if (Math.abs(dx) > 7 || Math.abs(dy) > 7 || performance.now() - touch.at > 650) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width) changePage((event.clientX - rect.left) / rect.width < (orientation === 'landscape' ? .5 : .24) ? 'prev' : 'next');
  };

  if (!total) {
    return <div className="hnBookRealEmpty">Este book aún no tiene fotografías.</div>;
  }

  return <>
    {failed ? (
      <div className="hnBookRealFallback" role="status">
        {photoKeys.map((key, index) => (
          <img key={key} src={`/api/media/${encodeURIComponent(key)}/preview`}
            alt={'Foto ' + (index + 1)} loading="lazy" />
        ))}
      </div>
    ) : (
      <div className="hnBooksStage hnBookRealStage"
        onTouchStartCapture={event => event.stopPropagation()}
        onTouchMoveCapture={event => event.stopPropagation()}
        onTouchEndCapture={event => event.stopPropagation()}
        onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
        onPointerCancel={event => {
          const touch = touchRef.current;
          touchRef.current = null;
          if (touch?.dragging) engineRef.current?.userStop(relativePoint(event.clientX, event.clientY));
        }}>
        <div className={'hnBookRealMount' + (turning ? ' isTurning' : '') +
          (page === 0 ? ' isClosed' : ' isOpen')} ref={mountRef} />
      </div>
    )}
    <div className="hnBookRealSource" ref={sourceRef} aria-hidden="true">{leaves}</div>
    {!failed && <div className="hnBooksPageControls">
      <button type="button" disabled={!hasPrev || turning} onClick={() => changePage('prev')} aria-label="Página anterior">‹</button>
      <span>{total ? page + 1 : 0} / {total}</span>
      <button type="button" disabled={!hasNext || turning} onClick={() => changePage('next')} aria-label="Página siguiente">›</button>
    </div>}
  </>;
}
