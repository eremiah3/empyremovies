import { useEffect, useRef } from 'react';
import { parseVideasyMessage, isEndedEvent, type VideasyPlayerEvent } from '@/features/streaming/services/videasyService';

interface UseVideasyPlayerEventsParams {
  enabled: boolean;
  onProgress?: (event: VideasyPlayerEvent) => void;
  onEnded?: () => void;
}

// Best-effort listener for Videasy's (unverified) postMessage telemetry.
// If Videasy never sends anything, onProgress/onEnded simply never fire —
// every other player feature is built to work without this.
export function useVideasyPlayerEvents({ enabled, onProgress, onEnded }: UseVideasyPlayerEventsParams) {
  const onProgressRef = useRef(onProgress);
  const onEndedRef = useRef(onEnded);

  useEffect(() => {
    onProgressRef.current = onProgress;
    onEndedRef.current = onEnded;
  });

  useEffect(() => {
    if (!enabled) return;

    function handleMessage(event: MessageEvent) {
      const parsed = parseVideasyMessage(event);
      if (!parsed) return;

      onProgressRef.current?.(parsed);
      if (isEndedEvent(parsed)) {
        onEndedRef.current?.();
      }
    }

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [enabled]);
}
