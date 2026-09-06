import { useState, useRef, useEffect } from 'react';
import type { AudioTrackOption } from '@/features/player/hooks/useHLSPlayer';

interface AudioMenuProps {
  audioTracks: AudioTrackOption[];
  currentAudioTrack: number;
  onAudioTrackChange: (trackIndex: number) => void;
}

/**
 * Manual audio-track picker. Only renders when a stream actually offers
 * more than one audio track — for single-track sources (the vast majority)
 * there's nothing to choose, so the button doesn't clutter the controls bar.
 */
export function AudioMenu({
  audioTracks,
  currentAudioTrack,
  onAudioTrackChange,
}: AudioMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Nothing to pick between — hide the control entirely.
  if (audioTracks.length <= 1) return null;

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`p-2 rounded-lg hover:bg-white/10 transition-colors ${
          isOpen ? 'text-premium-light' : 'text-white/80 hover:text-white'
        }`}
        aria-label="Audio track"
        title="Audio"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 9v6h4l5 5V4L7 9H3z" />
          <path d="M16 8a4 4 0 010 8" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute bottom-full right-0 mb-2 py-1.5 min-w-[140px] rounded-xl bg-surface-secondary/95 backdrop-blur-lg border border-glass-border shadow-glass-lg animate-fade-in max-h-[200px] overflow-y-auto">
          {audioTracks.map((track) => (
            <button
              key={track.index}
              type="button"
              onClick={() => {
                onAudioTrackChange(track.index);
                setIsOpen(false);
              }}
              className={`w-full px-3 py-1.5 text-body-xs text-left transition-colors hover:bg-white/10 ${
                track.index === currentAudioTrack
                  ? 'text-premium-light font-bold'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              {track.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}