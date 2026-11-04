import type { ReactNode } from 'react';

/** Fullscreen viewer uses the same single dialog root without nested scroll layers. */
export default function ViewerScreenFrame({children}: {children: ReactNode}) {
  return (
    <div className="mediaViewerScreen" role="dialog" aria-modal="true" aria-label="Visor de fotos y videos">
      {children}
    </div>
  );
}
