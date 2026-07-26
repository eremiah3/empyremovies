import { useState, useRef, useEffect } from 'react';
import type { SubtitleTrack } from '@/features/player/types';

interface SubtitleMenuProps {
  subtitleTracks: SubtitleTrack[];
  activeSubtitle: string | null;
  onSubtitleChange: (trackId: string | null) => void;
}

export function SubtitleMenu({
  subtitleTracks,
  activeSubtitle,
  onSubtitleChange,
}: SubtitleMenuProps) {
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

  if (subtitleTracks.length === 0) return null;

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`p-2 rounded-lg hover:bg-white/10 transition-colors ${
          activeSubtitle ? 'text-premium-light' : 'text-white/80 hover:text-white'
        }`}
        aria-label="Subtitles"
        title="Subtitles"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 6h18M3 12h12M3 18h6" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 py-1.5 min-w-[140px] rounded-xl bg-surface-secondary/95 backdrop-blur-lg border border-glass-border shadow-glass-lg animate-fade-in max-h-[200px] overflow-y-auto">
          <button
            type="button"
            onClick={() => {
              onSubtitleChange(null);
              setIsOpen(false);
            }}
            className={`w-full px-3 py-1.5 text-body-xs text-center transition-colors hover:bg-white/10 ${
              activeSubtitle === null
                ? 'text-premium-light font-bold'
                : 'text-white/70 hover:text-white'
            }`}
          >
            Off
          </button>

          {subtitleTracks.map((track) => (
            <button
              key={track.id}
              type="button"
              onClick={() => {
                onSubtitleChange(track.id);
                setIsOpen(false);
              }}
              className={`w-full px-3 py-1.5 text-body-xs text-center transition-colors hover:bg-white/10 ${
                track.id === activeSubtitle
                  ? 'text-premium-light font-bold'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              {track.language}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

