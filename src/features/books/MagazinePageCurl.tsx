import { useEffect, useRef } from 'react';
import '../../styles/books/page-curl.css';

const STRIPS = 12;
const TURN_MS = 780;
const indices = Array.from({ length: STRIPS }, (_, index) => index);

interface Props {
  /** Preview already present in HAVANA CLOUD. Never downloads or stores another copy. */
  src: string | null;
  isCover: boolean;
  direction: -1 | 1;
  onFinish: () => void;
}

/**
 * One bendable magazine sheet, approximated with 12 connected 3D strips.
 * Coordinates are integrated across the sheet to avoid a rigid board rotation.
 * Photo aspect ratio is preserved and the same preview URL is reused.
 */
export default function MagazinePageCurl({ src, isCover, direction, onFinish }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stripRefs = useRef<(HTMLDivElement | null)[]>([]);
  const imageRefs = useRef<(HTMLImageElement | null)[]>([]);
  const shadeRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const width = root.clientWidth;
    const height = root.clientHeight;
    if (!width || !height) {
      finishRef.current();
      return;
    }
    const step = width / STRIPS;
    const insetLeft = isCover ? 0 : 18;
    const insetRight = isCover ? 0 : 9;
    const insetTop = isCover ? 0 : 7;
    const insetBottom = isCover ? 0 : 7;
    const imageWidth = Math.max(1, width - insetLeft - insetRight);
    const imageHeight = Math.max(1, height - insetTop - insetBottom);
    for (const index of indices) {
      const strip = stripRefs.current[index];
      const image = imageRefs.current[index];
      if (!strip) continue;
      strip.style.width = `${step + 0.7}px`;
      if (image) {
        image.style.width = `${imageWidth}px`;
        image.style.height = `${imageHeight}px`;
        image.style.left = `${insetLeft - index * step}px`;
        image.style.top = `${insetTop}px`;
      }
    }

    let frameId = 0;
    let start: number | null = null;
    let completed = false;
    const frame = (now: number) => {
      if (start === null) start = now;
      const progress = Math.min(1, (now - start) / TURN_MS);
      const eased = (1 - Math.cos(Math.PI * progress)) / 2;
      const spineAngle = -Math.PI * (direction === 1 ? eased : 1 - eased);
      const curl = (direction === 1 ? -0.78 : 0.78) * Math.sin(Math.PI * eased);

      // Each strip follows the previous strip's rotated edge.
      let x = 0;
      let z = 0;
      for (const index of indices) {
        const angle = spineAngle + curl * ((index + 0.5) / STRIPS);
        const strip = stripRefs.current[index];
        if (strip) strip.style.transform =
          `translate3d(${x.toFixed(2)}px,0,${z.toFixed(2)}px) rotateY(${angle.toFixed(4)}rad)`;
        const shade = shadeRefs.current[index];
        if (shade) {
          shade.style.opacity = (0.1 + 0.45 * Math.sin(Math.PI * eased) *
            Math.abs(Math.sin(angle)) * ((index + 1) / STRIPS)).toFixed(3);
        }
        x += step * Math.cos(angle);
        z -= step * Math.sin(angle);
      }

      if (progress < 1) {
        frameId = requestAnimationFrame(frame);
      } else if (!completed) {
        completed = true;
        finishRef.current();
      }
    };
    frameId = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(frameId); };
  }, [direction, isCover, src]);

  return <div ref={rootRef} className="hnMagazineCurl" aria-hidden="true">
    {indices.map(index => (
      <div key={index} className="hnMagazineStrip"
        ref={node => { stripRefs.current[index] = node; }}>
        <div className="hnMagazineFront">
          {src && <img src={src} alt="" draggable={false}
            className={isCover ? 'hnMagazineCoverImage' : 'hnMagazinePhoto'}
            ref={node => { imageRefs.current[index] = node; }} />}
          <span className="hnMagazineShade"
            ref={node => { shadeRefs.current[index] = node; }} />
        </div>
        <div className="hnMagazineReverse" />
      </div>
    ))}
  </div>;
}
