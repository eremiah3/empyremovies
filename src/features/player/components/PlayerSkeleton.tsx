export function PlayerSkeleton() {
  return (
    <div className="relative aspect-video w-full rounded-glass-xl overflow-hidden bg-surface-dark">
      {/* Shimmer background */}
      <div className="absolute inset-0 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-surface-dark via-glass-surface/20 to-surface-dark" />

      {/* Center content */}
      <div className="relative z-10 flex flex-col items-center justify-center h-full px-6">
        {/* Spinner */}
        <div className="relative w-12 h-12 mb-4">
          <div className="absolute inset-0 rounded-full border-2 border-premium/20" />
          <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-premium animate-spin" />
        </div>

        <div className="w-48 h-4 rounded bg-glass-surface/50 animate-shimmer mb-2" />
        <div className="w-36 h-3 rounded bg-glass-surface/30 animate-shimmer" />
      </div>
    </div>
  );
}

