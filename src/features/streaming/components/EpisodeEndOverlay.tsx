import { useEffect, useState } from 'react';
import { Button } from '@/shared/components/Button';

const COUNTDOWN_SECONDS = 5;

interface AutoplayOverlayProps {
  mode: 'autoplay';
  nextEpisodeLabel: string;
  onPlayNext: () => void;
  onCancel: () => void;
}

interface SeasonCompleteOverlayProps {
  mode: 'season-complete';
  hasNextSeason: boolean;
  onNextSeason: () => void;
  onReplaySeason: () => void;
  onReturnToDetails: () => void;
}

type EpisodeEndOverlayProps = AutoplayOverlayProps | SeasonCompleteOverlayProps;

export function EpisodeEndOverlay(props: EpisodeEndOverlayProps) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-surface-overlay backdrop-blur-sm animate-fade-in">
      {props.mode === 'autoplay' ? (
        <AutoplayContent {...props} />
      ) : (
        <SeasonCompleteContent {...props} />
      )}
    </div>
  );
}

function AutoplayContent({ nextEpisodeLabel, onPlayNext, onCancel }: AutoplayOverlayProps) {
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);

  useEffect(() => {
    if (secondsLeft <= 0) {
      onPlayNext();
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft]);

  return (
    <div className="text-center px-6">
      <p className="text-body-sm text-text-muted uppercase tracking-wider mb-2">Up Next</p>
      <h3 className="text-display-sm font-display font-semibold text-text-primary mb-4">
        {nextEpisodeLabel}
      </h3>
      <p className="text-display-lg font-display font-bold text-accent-light mb-6">
        {secondsLeft}
      </p>
      <div className="flex items-center justify-center gap-3">
        <Button variant="primary" size="lg" onClick={onPlayNext}>
          Play Next Episode
        </Button>
        <Button variant="ghost" size="lg" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function SeasonCompleteContent({
  hasNextSeason,
  onNextSeason,
  onReplaySeason,
  onReturnToDetails,
}: SeasonCompleteOverlayProps) {
  return (
    <div className="text-center px-6">
      <h3 className="text-display-sm font-display font-semibold text-text-primary mb-6">
        Season Complete
      </h3>
      <div className="flex items-center justify-center gap-3 flex-wrap">
        {hasNextSeason && (
          <Button variant="primary" size="lg" onClick={onNextSeason}>
            Next Season
          </Button>
        )}
        <Button variant="secondary" size="lg" onClick={onReplaySeason}>
          Replay Season
        </Button>
        <Button variant="ghost" size="lg" onClick={onReturnToDetails}>
          Return to Details
        </Button>
      </div>
    </div>
  );
}
