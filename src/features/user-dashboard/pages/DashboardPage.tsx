import { useState, useRef, useEffect, useCallback, Fragment } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import { GlassPanel } from '@/shared/components/GlassPanel';
import { GlassCard } from '@/shared/components/GlassCard';
import { Button } from '@/shared/components/Button';
import { Input } from '@/shared/components/Input';
import { ContinueWatchingRow } from '@/features/continue-watching/components/ContinueWatchingRow';
import { SimpleMediaRow } from '@/features/user-dashboard/components/SimpleMediaRow';
import { AvatarCropModal } from '@/features/user-dashboard/components/AvatarCropModal';
import { useWatchlist } from '@/features/watchlist/hooks/useWatchlist';
import { useFavorites } from '@/features/favorites/hooks/useFavorites';
import { useContinueWatching } from '@/features/continue-watching/hooks/useContinueWatching';
import { validateAvatarFile, uploadAvatar } from '@/features/user-dashboard/services/avatarService';
import { tmdbService } from '@/shared/services/tmdb';
import { usePremiumStore } from '@/features/premium/store/premiumStore';
import { getBackdropUrl, getFallbackBackdrop, getPosterUrl } from '@/shared/utils/imageHelpers';
import { Link } from 'react-router-dom';
import { cn } from '@/shared/utils/cn';
import { ROUTES } from '@/shared/constants/routes';
import { PREMIUM_DURATION_DAYS } from '@/shared/constants/api';
import { getDaysRemaining } from '@/features/payments/services/subscriptionService';
import type { MediaType } from '@/shared/types/common';

const PAYMENT_METHOD_LABEL: Record<string, string> = {
  flutterwave: 'Card (Flutterwave)',
  bank_transfer: 'Bank Transfer',
};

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

// ─── Premium Crown ───────────────────────────────────────
function PremiumCrown({ className }: { className?: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={cn('text-premium-light', className)}
    >
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}

// ─── Dashboard Page ──────────────────────────────────────
export default function DashboardPage() {
  const { user, updateProfile, logout } = useAuthStore();
  const premiumDisplayItems = usePremiumStore((state) => state.displayItems);
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [country, setCountry] = useState(user?.country ?? '');
  const [editingProfile, setEditingProfile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [avatarError, setAvatarError] = useState('');
  const [avatarCacheBuster, setAvatarCacheBuster] = useState(0);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  // Instant local preview shown the moment the user confirms the crop,
  // swapped out once the real upload finishes (or reverted if it fails).
  const [localAvatarPreview, setLocalAvatarPreview] = useState<string | null>(null);
  const [verifyLoading, setVerifyLoading] = useState<'send' | 'refresh' | null>(null);
  const [verifyMessage, setVerifyMessage] = useState('');
  const [verifyError, setVerifyError] = useState('');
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

  const handleSaveProfile = useCallback(async () => {
    if (!user) return;
    setSaving(true);
    setSaveError('');
    try {
      const { auth, db } = await import('@/shared/services/firebase');
      const { updateProfile: updateFirebaseProfile } = await import('firebase/auth');
      const { doc, updateDoc, serverTimestamp } = await import('firebase/firestore');

      if (auth.currentUser && displayName !== user.displayName) {
        await updateFirebaseProfile(auth.currentUser, { displayName });
      }

      const patch = {
        displayName,
        username: username.trim() || null,
        phone: phone.trim() || null,
        country: country.trim() || null,
      };
      await updateDoc(doc(db, 'users', user.uid), { ...patch, updatedAt: serverTimestamp() });
      updateProfile(patch);
      setEditingProfile(false);
    } catch (err) {
      console.error('[DashboardPage] profile save failed', err);
      setSaveError('Could not save changes. Please check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }, [user, displayName, username, phone, country, updateProfile]);

  const handleAvatarClick = () => fileInputRef.current?.click();

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;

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
    if (!user) return;

    // Show the cropped image immediately — no waiting on the network.
    // This is a local, in-memory URL pointing at the blob itself.
    const instantPreview = URL.createObjectURL(blob);
    setLocalAvatarPreview(instantPreview);

    setAvatarError('');
    setUploadingAvatar(true);
    setUploadProgress(0);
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
      setAvatarCacheBuster(Date.now());
    } catch (err) {
      console.error('[DashboardPage] avatar upload failed', err);
      const code = (err as { code?: string })?.code;
      const message =
        code === 'storage/unauthorized'
          ? 'You do not have permission to upload this. Please sign in again.'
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

  const handleSendVerification = async () => {
    setVerifyLoading('send');
    setVerifyError('');
    setVerifyMessage('');
    try {
      const { sendVerificationEmail } = await import('@/features/auth/services/emailVerificationService');
      await sendVerificationEmail();
      setVerifyMessage('Verification email sent — check your inbox.');
    } catch (err) {
      console.error('[DashboardPage] send verification email failed', err);
      setVerifyError('Could not send the verification email. Please try again shortly.');
    } finally {
      setVerifyLoading(null);
    }
  };

  const handleRefreshVerification = async () => {
    setVerifyLoading('refresh');
    setVerifyError('');
    setVerifyMessage('');
    try {
      const { refreshVerificationStatus } = await import('@/features/auth/services/emailVerificationService');
      const verified = await refreshVerificationStatus();
      updateProfile({ emailVerified: verified });
      setVerifyMessage(verified ? 'Email verified!' : 'Still not verified — check your inbox or spam folder.');
    } catch (err) {
      console.error('[DashboardPage] refresh verification status failed', err);
      setVerifyError('Could not check verification status. Please try again.');
    } finally {
      setVerifyLoading(null);
    }
  };

  const handleLogout = async () => {
    const { auth } = await import('@/shared/services/firebase');
    const { signOut } = await import('firebase/auth');
    await signOut(auth);
    logout();
  };

  const isPremium = user?.role === 'premium' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';
  const roleLabel = isAdmin ? 'Admin' : isPremium ? 'Premium Member' : 'Free Member';
  const daysRemaining = user?.subscriptionExpiryDate ? getDaysRemaining(user.subscriptionExpiryDate) : 0;
  const subscriptionActive = user?.subscriptionStatus === 'active';
  const progressPct = Math.min(100, Math.round((daysRemaining / PREMIUM_DURATION_DAYS) * 100));
  const memberSince = user?.createdAt
    ? user.createdAt.toDate().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : '—';

  // Compute stats
  const moviesWatched = continueWatchingItems.filter((i) => i.mediaType === 'movie').length;
  const tvEpisodesWatched = continueWatchingItems.filter((i) => i.mediaType === 'tv').length;
  const totalSeconds = continueWatchingItems.reduce((acc, i) => acc + (i.progress || 0), 0);
  const hoursStreamed = Math.round(totalSeconds / 3600);

  // Local blob preview takes priority — it renders instantly, with no network round trip.
  const avatarSrc = localAvatarPreview
    ? localAvatarPreview
    : user?.photoURL
      ? avatarCacheBuster
        ? `${user.photoURL}${user.photoURL.includes('?') ? '&' : '?'}v=${avatarCacheBuster}`
        : user.photoURL
      : null;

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

  const premiumRowItems = premiumDisplayItems.slice(0, 15).map((item) => ({
    id: String(item.id),
    mediaId: item.id,
    mediaType: (item as any).media_type ?? ('title' in item ? ('movie' as MediaType) : ('tv' as MediaType)),
    title: (item as any).title ?? (item as any).name ?? 'Unknown',
    posterPath: item.poster_path,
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
              isPremium ? 'ring-4 ring-premium/60' : 'ring-4 ring-white/90',
            )}
            aria-label="Change profile photo"
          >
            {avatarSrc ? (
              <img src={avatarSrc} alt={user?.displayName ?? 'Profile'} className="w-full h-full rounded-full object-cover" />
            ) : (
              <div
                className={cn(
                  'w-full h-full rounded-full flex items-center justify-center text-display-xl font-display font-bold',
                  isPremium ? 'bg-premium/20 text-premium-light' : 'bg-accent/20 text-accent-light',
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
              isPremium ? 'bg-premium border-premium-light/40' : 'bg-accent border-white/40',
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

          {/* Name + badges */}
          <div className="flex-1 min-w-0 pb-2">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-display-md sm:text-display-lg font-display font-bold text-text-primary">
                {user?.displayName || 'Your Profile'}
              </h1>
              {isPremium && <PremiumCrown className="text-premium-light" />}
            </div>

            {uploadingAvatar && <p className="text-body-sm text-text-muted mt-1 animate-pulse">Saving your new photo…</p>}
            {avatarError && <p className="text-body-sm text-red-400 mt-1">{avatarError}</p>}

            <div className="flex items-center gap-3 flex-wrap mt-2">
              {/* Role Badge */}
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-body-xs font-semibold uppercase tracking-wider',
                  isAdmin
                    ? 'bg-accent/20 text-accent-light border border-accent/30'
                    : isPremium
                      ? 'bg-premium/20 text-premium-light border border-premium/30'
                      : 'bg-glass-surface text-text-muted border border-glass-border',
                )}
              >
                {isPremium && <PremiumCrown />}
                {roleLabel}
              </span>

              {/* Premium Badge */}
              {isPremium && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-body-xs font-semibold bg-premium/15 text-premium-light border border-premium/30">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2z" /></svg>
                  Premium
                </span>
              )}

              <span className="text-body-sm text-text-muted">Member since {memberSince}</span>
              {user?.country && <span className="text-body-sm text-text-muted">· {user.country}</span>}

              {/* Email Verification Badge */}
              {user?.emailVerified ? (
                <span className="inline-flex items-center gap-1 text-body-sm text-success font-medium">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M22 11.08V12a10 10 0 11-5.93-9.14" /><path d="M22 4L12 14.01l-3-3" /></svg>
                  Email Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-body-sm text-premium-light font-medium">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
                  ⚠ Email Not Verified
                </span>
              )}
            </div>

            {/* Verification actions */}
            {!user?.emailVerified && (
              <div className="flex items-center gap-2 mt-3 flex-wrap">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleSendVerification}
                  isLoading={verifyLoading === 'send'}
                >
                  Send Verification Email
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleRefreshVerification}
                  isLoading={verifyLoading === 'refresh'}
                >
                  Refresh Status
                </Button>
                {verifyMessage && <span className="text-body-xs text-success">{verifyMessage}</span>}
                {verifyError && <span className="text-body-xs text-red-400">{verifyError}</span>}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 flex-shrink-0 pb-2">
            <Button
              variant="secondary"
              onClick={() => setEditingProfile((v) => !v)}
              className="flex items-center gap-2"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                <path d="M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
              Edit Profile
            </Button>
            <Button variant="ghost" onClick={handleLogout}>Sign Out</Button>
          </div>
        </div>

        {/* ── Edit Profile Panel ── */}
        {editingProfile && (
          <GlassPanel className="mb-6 border-premium/20 animate-fade-in">
            <h3 className="text-body font-semibold text-text-primary mb-4 flex items-center gap-2">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                <path d="M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
              Edit Profile
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <Input
                label="Display Name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your full name"
              />
              <Input
                label="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. jane_doe"
              />
              <Input
                label="Phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +234 800 000 0000"
              />
              <Input
                label="Country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="e.g. Nigeria"
              />
            </div>
            <div className="flex gap-3">
              <Button onClick={handleSaveProfile} isLoading={saving}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" /><path d="M17 21v-8H7v8" /><path d="M7 3v5h8" /></svg>
                Save Changes
              </Button>
              <Button variant="ghost" onClick={() => setEditingProfile(false)}>Cancel</Button>
            </div>
            {saveError && <p className="text-body-sm text-red-400 mt-3">{saveError}</p>}
          </GlassPanel>
        )}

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

          {/* ── Subscription + Profile Info Side-by-Side ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Subscription Card */}
            <GlassPanel className={cn(isPremium ? 'border-premium/30' : '', 'hover:shadow-glass-lg transition-shadow duration-normal')}>
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-body font-semibold text-text-primary flex items-center gap-2">
                  {isPremium && <PremiumCrown />}
                  {roleLabel.replace(' Member', '')} Plan
                </h2>
                {subscriptionActive && (
                  <span className="px-2.5 py-0.5 rounded-full text-body-xs font-medium bg-success/20 text-success border border-success/30">
                    Active
                  </span>
                )}
              </div>

              {subscriptionActive ? (
                <>
                  <div className="flex items-center gap-2 text-body-sm text-premium-light mb-4 bg-premium/10 rounded-glass px-3 py-2">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
                    <span className="font-semibold">{daysRemaining}</span> day{daysRemaining !== 1 ? 's' : ''} remaining
                  </div>
                  <dl className="grid grid-cols-2 gap-y-3 text-body-sm mb-4">
                    <dt className="text-text-muted">Start Date</dt>
                    <dd className="text-text-primary font-medium text-right">
                      {user?.subscriptionStartDate ? user.subscriptionStartDate.toDate().toLocaleDateString() : '—'}
                    </dd>
                    <dt className="text-text-muted">Renewal Date</dt>
                    <dd className="text-text-primary font-medium text-right">
                      {user?.subscriptionExpiryDate ? user.subscriptionExpiryDate.toDate().toLocaleDateString() : '—'}
                    </dd>
                    <dt className="text-text-muted">Payment Method</dt>
                    <dd className="text-text-primary font-medium text-right">
                      {user?.paymentMethod ? PAYMENT_METHOD_LABEL[user.paymentMethod] ?? user.paymentMethod : '—'}
                    </dd>
                  </dl>
                  <div className="h-2 rounded-full bg-glass-surface overflow-hidden mb-4">
                    <div
                      className="h-full rounded-full transition-all duration-cinematic"
                      style={{ width: `${progressPct}%`, background: 'linear-gradient(90deg, var(--color-premium), var(--color-premium-light))' }}
                    />
                  </div>
                </>
              ) : isAdmin ? (
                <div className="bg-accent/10 rounded-glass px-4 py-3 mb-4">
                  <p className="text-body-sm text-accent-light font-medium">
                    Admin accounts have full platform access, independent of any subscription.
                  </p>
                </div>
              ) : (
                <div className="bg-glass-surface rounded-glass px-4 py-3 mb-4">
                  <p className="text-body-sm text-text-secondary">
                    You're on the Free plan. Upgrade to unlock Premium titles and everything Premium has to offer.
                  </p>
                </div>
              )}

              {!isAdmin && (
                <div className="flex gap-3">
                  <Link to={ROUTES.UPGRADE} className="flex-1">
                    <Button variant={isPremium ? 'secondary' : 'primary'} fullWidth>
                      {isPremium ? 'Manage Subscription' : 'Upgrade to Premium'}
                    </Button>
                  </Link>
                  {isPremium && (
                    <Button variant="ghost" className="text-red-400 hover:text-red-300">
                      Cancel
                    </Button>
                  )}
                </div>
              )}
            </GlassPanel>

            {/* Profile Information Card */}
            <GlassPanel className="hover:shadow-glass-lg transition-shadow duration-normal">
              <h2 className="text-body font-semibold text-text-primary mb-5 flex items-center gap-2">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                Profile Information
              </h2>
              <div className="grid grid-cols-1 gap-y-3 text-body-sm">
                <ProfileInfoRow icon={<g><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" /><circle cx="12" cy="7" r="4" /></g>} label="Full Name" value={user?.displayName || '—'} />
                <ProfileInfoRow icon={<g><path d="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a3 3 0 11-6 0 3 3 0 016 0zm6 0a3 3 0 11-6 0 3 3 0 016 0z" /></g>} label="Username" value={user?.username || '—'} />
                <ProfileInfoRow icon={<g><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M2 7l10 6 10-6" /></g>} label="Email" value={user?.email || '—'} />
                <ProfileInfoRow icon={<g><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" /></g>} label="Phone" value={user?.phone || '—'} />
                <ProfileInfoRow icon={<g><path d="M2 12h20" /><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" /></g>} label="Country" value={user?.country || '—'} />
                <ProfileInfoRow icon={<PremiumCrown />} label="Account Type" value={roleLabel} valueClass={isPremium ? 'text-premium-light' : ''} />
                <ProfileInfoRow icon={<g><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></g>} label="Date Joined" value={memberSince} />
                <ProfileInfoRow icon={<g><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></g>} label="Status" value={user?.blocked ? 'Blocked' : 'Active'} valueClass={user?.blocked ? 'text-red-400' : 'text-success'} />
                <ProfileInfoRow
                  icon={<g><path d="M22 11.08V12a10 10 0 11-5.93-9.14" /><path d="M22 4L12 14.01l-3-3" /></g>}
                  label="Email Verified"
                  value={user?.emailVerified ? 'Verified' : 'Not Verified'}
                  valueClass={user?.emailVerified ? 'text-success' : 'text-text-muted'}
                />
              </div>
            </GlassPanel>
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

// ─── Profile Info Row ────────────────────────────────────
function ProfileInfoRow({
  icon,
  label,
  value,
  valueClass,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1 border-b border-glass-border last:border-b-0">
      <dt className="flex items-center gap-2.5 text-text-muted flex-shrink-0">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="flex-shrink-0">
          {icon}
        </svg>
        <span className="text-body-sm">{label}</span>
      </dt>
      <dd className={cn('font-medium truncate text-right max-w-[60%]', valueClass ?? 'text-text-primary')}>{value}</dd>
    </div>
  );
}