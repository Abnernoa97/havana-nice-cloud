import { useEffect, type RefObject } from 'react';

// Activity is a timestamp only; never collect gesture coordinates, keystrokes,
// media or account content. Manual Drive synchronization remains immediate.
export default function useDriveInteractionActivity(lastUserInteractionRef: RefObject<number>): void {
  useEffect(() => {
    const noteInteraction = () => { lastUserInteractionRef.current = Date.now(); };
    document.addEventListener('pointerdown', noteInteraction, { passive: true });
    document.addEventListener('keydown', noteInteraction);
    return () => {
      document.removeEventListener('pointerdown', noteInteraction);
      document.removeEventListener('keydown', noteInteraction);
    };
  }, [lastUserInteractionRef]);
}
