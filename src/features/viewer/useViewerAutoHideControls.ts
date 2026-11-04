import { useEffect, type Dispatch, type SetStateAction } from 'react';

/** The viewer owns its existing hide-controls timer. No native player, history
 * or network behavior changes; the timeout is cleared on every dependency change.
 */
export default function useViewerAutoHideControls(
  mediaKey: string | undefined,
  isVideo: boolean,
  playing: boolean,
  setVisible: Dispatch<SetStateAction<boolean>>,
): void {
  useEffect(() => {
    if (!isVideo) return;
    if (!playing) {
      setVisible(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, 1700);
    return () => window.clearTimeout(timer);
  }, [playing, mediaKey, isVideo, setVisible]);
}
