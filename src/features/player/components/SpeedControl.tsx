import { useState, useRef, useEffect } from 'react';

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

interface SpeedControlProps {
  currentRate: number;
  onRateChange: (rate: number) => void;
}

export function SpeedControl({ currentRate, onRateChange }: SpeedControlProps) {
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

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 rounded-lg hover:bg-white/10 text-white/80 hover:text-white transition-colors text-body-xs font-medium"
        aria-label="Playback speed"
        title="Speed"
      >
        {currentRate}x
      </button>

      {isOpen && (
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 py-1.5 min-w-[80px] rounded-xl bg-surface-secondary/95 backdrop-blur-lg border border-glass-border shadow-glass-lg animate-fade-in">
          {SPEEDS.map((speed) => (
            <button
              key={speed}
              type="button"
              onClick={() => {
                onRateChange(speed);
                setIsOpen(false);
              }}
              className={`w-full px-3 py-1.5 text-body-xs text-center transition-colors hover:bg-white/10 ${
                speed === currentRate
                  ? 'text-premium-light font-bold'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              {speed}x
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

