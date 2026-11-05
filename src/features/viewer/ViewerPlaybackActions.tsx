import { ViewerTimeline, ViewerBottomActions } from './ViewerControls';

interface ViewerPlaybackActionsProps {
  isVideo: boolean;
  visible: boolean;
  currentTime: number;
  duration: number;
  onSeek: (time: number) => void;
  onDetails: () => void;
  onDownload: () => void;
  onDelete: () => void;
}

/** One playback controls owner, with no media state or video ref duplication. */
export default function ViewerPlaybackActions({
  isVideo, visible, currentTime, duration, onSeek,
  onDetails, onDownload, onDelete,
}: ViewerPlaybackActionsProps) {
  return (
    <>
      {isVideo && (
        <ViewerTimeline visible={visible} currentTime={currentTime} duration={duration} onSeek={onSeek} />
      )}
      <ViewerBottomActions
        visible={visible}
        onDetails={onDetails}
        onDownload={onDownload}
        onDelete={onDelete}
      />
    </>
  );
}
