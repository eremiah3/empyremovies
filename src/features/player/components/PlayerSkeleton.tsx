export function PlayerSkeleton() {
  return (
    <div className="relative aspect-video w-full rounded-glass-xl overflow-hidden bg-surface-dark">
      {/* Shimmer background */}
      <div className="absolute inset-0 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-surface-dark via-glass-surface/20 to-surface-dark" />

      {/* Center content */}
      <div className="relative z-10 flex flex-col items-center justify-center h-full px-6">
        {/* Cinematic loader */}
        <div className="relative w-16 h-16 flex items-center justify-center mb-4">
          {/* Outer ring */}
          <div className="absolute inset-0 rounded-full border-2 border-premium/20 animate-spin-slow" />
          {/* Middle ring (counter-rotating) */}
          <div className="absolute inset-1.5 rounded-full border-2 border-premium/30 border-t-premium animate-spin-medium" />
          {/* Inner ring */}
          <div className="absolute inset-3 rounded-full border border-accent/30 border-t-accent animate-spin-fast" />
          {/* Expanding ring */}
          <div className="absolute inset-0 rounded-full border border-premium/30 animate-ring-expand" />
          {/* Center play icon */}
          <div className="relative z-10 animate-pulse-glow">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" className="text-premium">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
        </div>

        <div className="w-48 h-4 rounded bg-glass-surface/50 animate-shimmer mb-2" />
        <div className="w-36 h-3 rounded bg-glass-surface/30 animate-shimmer" />
      </div>
    </div>
  );
}

