import { useState, useRef, useEffect, Fragment } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import { GlassCard } from '@/shared/components/GlassCard';
import { ContinueWatchingRow } from '@/features/continue-watching/components/ContinueWatchingRow';
import { SimpleMediaRow } from '@/features/user-dashboard/components/SimpleMediaRow';
import { AvatarCropModal } from '@/features/user-dashboard/components/AvatarCropModal';
import { useWatchlist } from '@/features/watchlist/hooks/useWatchlist';
import { useFavorites } from '@/features/favorites/hooks/useFavorites';
import { useContinueWatching } from '@/features/continue-watching/hooks/useContinueWatching';
import { blobToDataUrl, validateAvatarFile, uploadAvatar } from '@/features/user-dashboard/services/avatarService';
import { tmdbService } from '@/shared/services/tmdb';
import { getBackdropUrl, getFallbackBackdrop } from '@/shared/utils/imageHelpers';
import { Link } from 'react-router-dom';
import { cn } from '@/shared/utils/cn';
import { ROUTES } from '@/shared/constants/routes';
// import type { MediaType } from '@/shared/types/common';

// ─── Animated Counter ─────────────────────────────────────
function AnimatedCounter({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(0);
  const prevRef = useRef(0);
  const animRef = useRef<number | null>(null);

  useEffect(() => {
    const start = prevRef.current;
    const end = value;
    const duration = 800;
    const startTime = performance.now();

    function step(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(start + (end - start) * eased);
      setDisplay(current);
      if (progress < 1) {
        animRef.current = requestAnimationFrame(step);
      } else {
        prevRef.current = end;
      }
    }

    animRef.current = requestAnimationFrame(step);
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [value]);

  return <>{display}{suffix}</>;
}

// ─── Dashboard Page ──────────────────────────────────────
export default function DashboardPage() {
  const { user, localPhotoURL, setLocalPhotoURL, updateProfile } = useAuthStore();
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [avatarError, setAvatarError] = useState('');
  const [avatarNotice, setAvatarNotice] = useState('');
  const [avatarCacheBuster, setAvatarCacheBuster] = useState(0);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  // Instant local preview shown the moment the user confirms the crop,
  // swapped out once the real upload finishes (or reverted if it fails).
  const [localAvatarPreview, setLocalAvatarPreview] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { items: watchlistItems, loading: watchlistLoading } = useWatchlist();
  const { items: favoriteItems, loading: favoritesLoading } = useFavorites();
  const { items: continueWatchingItems, loading: continueWatchingLoading } = useContinueWatching();

  // Cinematic backdrop — use "Now Playing" for high-quality promotional backdrops
  useEffect(() => {
    let cancelled = false;
    tmdbService
      .getNowPlaying()
      .then((data) => {
        if (cancelled) return;
        const withBackdrop = data.results.filter((item) => item.backdrop_path);
        const pick = withBackdrop[Math.floor(Math.random() * Math.min(withBackdrop.length, 15))];
        if (pick) setBannerUrl(getBackdropUrl(pick.backdrop_path, 'original'));
      })
      .catch(() => {
        // Fallback: try popular movies
        tmdbService.getPopularMovies().then((data) => {
          if (cancelled) return;
          const withBackdrop = data.results.filter((item) => item.backdrop_path);
          const pick = withBackdrop[Math.floor(Math.random() * Math.min(withBackdrop.length, 10))];
          if (pick) setBannerUrl(getBackdropUrl(pick.backdrop_path, 'original'));
        }).catch(() => { });
      });
    return () => { cancelled = true; };
  }, []);

  const handleAvatarClick = () => fileInputRef.current?.click();

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationError = validateAvatarFile(file);
    if (validationError) {
      setAvatarError(validationError);
      return;
    }

    setAvatarError('');
    setCropSrc(URL.createObjectURL(file));
  };

  const handleCropCancel = () => {
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);
  };

  const handleCropConfirm = async (blob: Blob) => {
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);

    const instantPreview = URL.createObjectURL(blob);
    setLocalAvatarPreview(instantPreview);

    setAvatarError('');
    setAvatarNotice('');
    setUploadingAvatar(true);
    setUploadProgress(0);
    try {
      if (user) {
        try {
          const photoURL = await uploadAvatar(user.uid, blob, (percent) => {
            setUploadProgress(percent);
          });
          const { auth } = await import('@/shared/services/firebase');
          const { updateProfile: updateFirebaseProfile } = await import('firebase/auth');
          if (auth.currentUser) {
            await updateFirebaseProfile(auth.currentUser, { photoURL });
          }
          updateProfile({ photoURL });
          setLocalPhotoURL(null);
          setAvatarCacheBuster(Date.now());
          setAvatarNotice('Your profile photo is saved to your account.');
        } catch (err) {
          console.error('[DashboardPage] cloud avatar upload failed; saving locally', err);
          setLocalPhotoURL(await blobToDataUrl(blob));
          setAvatarNotice('Cloud upload failed. Your photo is saved on this device only.');
        }
      } else {
        const photoURL = await blobToDataUrl(blob);
        setLocalPhotoURL(photoURL);
        setAvatarNotice('Your profile photo is saved on this device only.');
      }
    } catch (err) {
      console.error('[DashboardPage] avatar upload failed', err);
      const code = (err as { code?: string })?.code;
      const message =
        code === 'storage/unauthorized'
          ? 'You do not have permission to upload this photo.'
          : code === 'storage/quota-exceeded'
            ? 'Storage quota exceeded. Please contact support.'
            : 'Upload failed. Please check your connection and try again.';
      setAvatarError(message);
    } finally {
      setUploadingAvatar(false);
      setUploadProgress(0);
      // Whether it succeeded or failed, the temporary blob preview is done its job:
      // on success the real photoURL takes over via avatarCacheBuster,
      // on failure we fall back to whatever avatar was there before.
      URL.revokeObjectURL(instantPreview);
      setLocalAvatarPreview(null);
    }
  };

  // Compute stats
  const moviesWatched = continueWatchingItems.filter((i) => i.mediaType === 'movie').length;
  const tvEpisodesWatched = continueWatchingItems.filter((i) => i.mediaType === 'tv').length;
  const totalSeconds = continueWatchingItems.reduce((acc, i) => acc + (i.progress || 0), 0);
  const hoursStreamed = Math.round(totalSeconds / 3600);

  // Local blob preview takes priority — it renders instantly, with no network round trip.
  const savedPhotoURL = localPhotoURL || user?.photoURL;
  const avatarSrc = localAvatarPreview || (savedPhotoURL
    ? user?.photoURL && avatarCacheBuster
      ? `${user.photoURL}${user.photoURL.includes('?') ? '&' : '?'}v=${avatarCacheBuster}`
      : savedPhotoURL
    : null);

  const watchlistRowItems = watchlistItems.map((item) => ({
    id: item.id,
    mediaId: item.mediaId,
    mediaType: item.mediaType,
    title: item.title,
    posterPath: item.posterPath,
  }));
  const favoriteRowItems = favoriteItems.map((item) => ({
    id: item.id,
    mediaId: item.mediaId,
    mediaType: item.mediaType,
    title: item.title,
    posterPath: item.posterPath,
  }));

  return (
    <div className="pb-12">
      {/* ── Cinematic Hero Banner ── */}
      <div className="relative h-64 sm:h-80 overflow-hidden bg-surface-secondary">
        <img
          src={bannerUrl ?? getFallbackBackdrop()}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover scale-105"
        />
        {/* Seamless gradient transition — no dividing line */}
        <div className="absolute inset-0 bg-gradient-to-t from-surface-dark via-surface-dark/40 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-surface-dark/80 via-surface-dark/10 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-b from-accent/8 via-transparent to-transparent" />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* ── Profile Header Overlapping Banner ── */}
        <div className="relative -mt-20 flex flex-col sm:flex-row sm:items-end gap-5 pb-8">
          {/* Avatar with camera button */}
          <button
            type="button"
            onClick={handleAvatarClick}
            className={cn(
              'group relative w-36 h-36 rounded-full flex-shrink-0 focus:outline-none',
              'shadow-glass-xl transition-transform duration-normal hover:scale-105',
              'ring-4 ring-white/90',
            )}
            aria-label="Change profile photo"
          >
            {avatarSrc ? (
              <img src={avatarSrc} alt={user?.displayName ?? 'Profile'} className="w-full h-full rounded-full object-cover" />
            ) : (
              <div
                className={cn(
                  'w-full h-full rounded-full flex items-center justify-center text-display-xl font-display font-bold',
                  'bg-accent/20 text-accent-light',
                )}
              >
                {user?.displayName?.charAt(0)?.toUpperCase() ?? 'U'}
              </div>
            )}
            {/* Hover overlay */}
            <div className="absolute inset-0 rounded-full bg-surface-overlay opacity-0 group-hover:opacity-100 transition-opacity duration-fast flex items-center justify-center backdrop-blur-sm">
              {uploadingAvatar ? (
                <div className="flex flex-col items-center gap-1.5">
                  <span className="w-7 h-7 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {uploadProgress > 0 && (
                    <div className="w-16 h-1 bg-white/20 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-premium-light rounded-full transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                  <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
              )}
            </div>
            {/* Camera button badge */}
            <span className={cn(
              'absolute bottom-1 right-1 w-9 h-9 rounded-full flex items-center justify-center shadow-glass-sm border-2',
              'bg-accent border-white/40',
            )}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            </span>
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
          {cropSrc && (
            <AvatarCropModal imageSrc={cropSrc} onCancel={handleCropCancel} onConfirm={handleCropConfirm} />
          )}

          {/* Profile name and photo status */}
          <div className="flex-1 min-w-0 pb-2">
            <h1 className="text-display-md sm:text-display-lg font-display font-bold text-text-primary">
              {user?.displayName || 'Your Profile'}
            </h1>
            {uploadingAvatar && <p className="text-body-sm text-text-muted mt-1 animate-pulse">Saving your new photo…</p>}
            {avatarError && <p className="text-body-sm text-red-400 mt-1">{avatarError}</p>}
            {avatarNotice && <p className="text-body-sm text-success mt-1">{avatarNotice}</p>}
          </div>
        </div>

        <div className="space-y-8">
          {/* ── 6 Premium Stat Cards ── */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard
              label="Movies Watched"
              value={moviesWatched}
              loading={continueWatchingLoading}
              icon={
                <path d="M8 5v14l11-7z" fill="currentColor" stroke="none" />
              }
              color="text-accent-light"
              chipBg="bg-accent/15"
            />
            <StatCard
              label="TV Episodes"
              value={tvEpisodesWatched}
              loading={continueWatchingLoading}
              icon={<Fragment><rect x="2" y="3" width="20" height="14" rx="2" stroke="currentColor" fill="none" /><path d="M8 21h8M12 17v4" stroke="currentColor" /></Fragment>}
              color="text-premium-light"
              chipBg="bg-premium/15"
            />
            <StatCard
              label="Hours Streamed"
              value={hoursStreamed}
              suffix="h"
              loading={continueWatchingLoading}
              icon={<Fragment><circle cx="12" cy="12" r="10" stroke="currentColor" fill="none" /><path d="M12 6v6l4 2" stroke="currentColor" /></Fragment>}
              color="text-success"
              chipBg="bg-success/15"
            />
            <StatCard
              label="Continue Watching"
              value={continueWatchingItems.length}
              loading={continueWatchingLoading}
              icon={<path d="M6 4a2 2 0 00-2 2v14l8-5 8 5V6a2 2 0 00-2-2H6z" stroke="currentColor" fill="none" />}
              color="text-blue-400"
              chipBg="bg-blue-400/15"
              linkTo={ROUTES.DASHBOARD}
            />
            <StatCard
              label="Favorites"
              value={favoriteItems.length}
              loading={favoritesLoading}
              icon={<path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" stroke="currentColor" fill="none" />}
              color="text-red-400"
              chipBg="bg-red-400/15"
              linkTo={ROUTES.FAVORITES}
            />
            <StatCard
              label="Watchlist"
              value={watchlistItems.length}
              loading={watchlistLoading}
              icon={<path d="M6 4a2 2 0 00-2 2v14l8-5 8 5V6a2 2 0 00-2-2H6z" stroke="currentColor" fill="none" />}
              color="text-premium-light"
              chipBg="bg-premium/15"
              linkTo={ROUTES.WATCHLIST}
            />
          </div>

          {/* ── Streaming Content Sections ── */}
          {/* Continue Watching */}
          <ContinueWatchingRow />

          {/* Watchlist */}
          <SimpleMediaRow
            title="My Watchlist"
            items={watchlistRowItems}
            loading={watchlistLoading}
            emptyMessage="Nothing in your watchlist yet."
            seeAllTo={ROUTES.WATCHLIST}
            badge={
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="text-accent-light">
                <path d="M6 4a2 2 0 00-2 2v14l8-5 8 5V6a2 2 0 00-2-2H6z" />
              </svg>
            }
          />

          {/* Favorites */}
          <SimpleMediaRow
            title="Favorites"
            items={favoriteRowItems}
            loading={favoritesLoading}
            emptyMessage="No favorites yet."
            seeAllTo={ROUTES.FAVORITES}
            badge={
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="text-red-400">
                <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
              </svg>
            }
          />
        </div>
      </div>
    </div>
  );
}

// ─── Stat Card Component ─────────────────────────────────
function StatCard({
  label,
  value,
  suffix = '',
  loading,
  icon,
  color,
  chipBg,
  linkTo,
}: {
  label: string;
  value: number;
  suffix?: string;
  loading: boolean;
  icon: React.ReactNode;
  color: string;
  chipBg: string;
  linkTo?: string;
}) {
  const content = (
    <GlassCard
      hover={!!linkTo}
      className="p-4 group transition-all duration-normal hover:-translate-y-0.5"
    >
      <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center mb-3 transition-transform duration-normal group-hover:scale-110', chipBg, color)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
          {icon}
        </svg>
      </div>
      {loading ? (
        <div className="h-8 w-14 rounded bg-glass-surface/50 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-glass-surface/50 via-glass-elevated/30 to-glass-surface/50" />
      ) : (
        <p className={cn('text-display-sm font-display font-bold', color)}>
          <AnimatedCounter value={value} suffix={suffix} />
        </p>
      )}
      <p className="text-body-xs text-text-muted mt-1 font-medium">{label}</p>
    </GlassCard>
  );

  return linkTo ? <Link to={linkTo}>{content}</Link> : content;
}
