import { useState, useRef, useEffect } from 'react';
import type { QualityOption } from '@/features/player/types';

interface QualityMenuProps {
  currentQuality: string | 'auto';
  availableQualities: QualityOption[];
  onQualityChange: (quality: string | 'auto') => void;
}

export function QualityMenu({
  currentQuality,
  availableQualities,
  onQualityChange,
}: QualityMenuProps) {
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

  if (availableQualities.length === 0) return null;

  const currentLabel = currentQuality === 'auto'
    ? 'Auto'
    : availableQualities.find((q) => q.value === currentQuality)?.label || currentQuality;

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 rounded-lg hover:bg-white/10 text-white/80 hover:text-white transition-colors text-body-xs font-medium"
        aria-label="Quality"
        title="Quality"
      >
        {currentLabel}
      </button>

      {isOpen && (
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 py-1.5 min-w-[120px] rounded-xl bg-surface-secondary/95 backdrop-blur-lg border border-glass-border shadow-glass-lg animate-fade-in">
          <button
            type="button"
            onClick={() => {
              onQualityChange('auto');
              setIsOpen(false);
            }}
            className={`w-full px-3 py-1.5 text-body-xs text-center transition-colors hover:bg-white/10 ${
              currentQuality === 'auto'
                ? 'text-premium-light font-bold'
                : 'text-white/70 hover:text-white'
            }`}
          >
            Auto
          </button>

          {availableQualities.map((q) => (
            <button
              key={q.value}
              type="button"
              onClick={() => {
                onQualityChange(q.value);
                setIsOpen(false);
              }}
              className={`w-full px-3 py-1.5 text-body-xs text-center transition-colors hover:bg-white/10 ${
                q.value === currentQuality
                  ? 'text-premium-light font-bold'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

