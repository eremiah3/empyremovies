import { useState, useEffect, useCallback } from 'react';
import { Input } from '@/shared/components/Input';
import { Button } from '@/shared/components/Button';
import { GlassModal } from '@/shared/components/GlassModal';
import { GlassPanel } from '@/shared/components/GlassPanel';
import { Skeleton } from '@/shared/components/Skeleton';
import * as premiumAdminService from '@/features/premium/services/premiumAdminService';
import * as premiumSelectionService from '@/features/premium/services/premiumSelectionService';
import { usePremiumStore } from '@/features/premium/store/premiumStore';
import type { MediaType } from '@/shared/types/common';
import type { PremiumMovieDocument } from '@/features/premium/services/premiumAdminService';

type PremiumTier = 'individual' | 'featured' | 'vip';

const TIERS: PremiumTier[] = ['individual', 'featured', 'vip'];

export default function AdminPremiumPage() {
  const [movies, setMovies] = useState<PremiumMovieDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [tmdbId, setTmdbId] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>('movie');
  const [tier, setTier] = useState<PremiumTier>('individual');
  const [title, setTitle] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [formError, setFormError] = useState('');

  const [regenLoading, setRegenLoading] = useState(false);
  const [regenResult, setRegenResult] = useState<{ count: number; at: Date } | null>(null);
  const [regenError, setRegenError] = useState('');

  const fetchMovies = useCallback(async () => {
    try {
      setLoading(true);
      const data = await premiumAdminService.getPremiumMovies();
      setMovies(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load premium movies');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMovies();
  }, [fetchMovies]);

  const resetForm = () => {
    setTmdbId('');
    setMediaType('movie');
    setTier('individual');
    setTitle('');
    setExpiresAt('');
    setFormError('');
  };

  const handleAdd = async () => {
    const parsedId = Number(tmdbId);
    if (!tmdbId || Number.isNaN(parsedId) || parsedId <= 0) {
      setFormError('Enter a valid TMDB ID');
      return;
    }

    setActionLoading(true);
    setFormError('');
    try {
      await premiumAdminService.addPremiumMovie({
        tmdbId: parsedId,
        mediaType,
        tier,
        title: title.trim() || null,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
      });
      await fetchMovies();
      await usePremiumStore.getState().load();
      setShowAddModal(false);
      resetForm();
    } catch {
      setFormError('Failed to add premium title. Please try again.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRemove = async (movie: PremiumMovieDocument) => {
    setActionLoading(true);
    try {
      await premiumAdminService.removePremiumMovie(movie.tmdbId, movie.mediaType);
      await fetchMovies();
      await usePremiumStore.getState().load();
    } catch {
      setError('Failed to remove premium title');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRegenerate = async () => {
    setRegenLoading(true);
    setRegenError('');
    try {
      const items = await premiumSelectionService.regenerateNow();
      setRegenResult({ count: items.length, at: new Date() });
      await usePremiumStore.getState().load();
    } catch {
      setRegenError('Failed to regenerate the premium selection. Please try again.');
    } finally {
      setRegenLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6">
        <h1 className="text-display-md font-display font-semibold text-text-primary">Premium</h1>
        <p className="text-body-sm text-text-muted mt-1">
          Manual pins plus an algorithmic TMDB-scored selection
        </p>
      </div>

      <GlassPanel className="mb-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-body font-semibold text-text-primary">Algorithmic Premium Selection</h2>
            <p className="text-body-sm text-text-muted mt-1 max-w-lg">
              Scores trending, popular, top-rated, recent, now-playing, upcoming, and anime titles from TMDB and
              keeps the top 200 as Premium. Refreshes automatically in the background at most once a day — use
              this to force an immediate update.
            </p>
            {regenResult && (
              <p className="text-body-xs text-green-400 mt-2">
                Selected {regenResult.count} titles at {regenResult.at.toLocaleTimeString()}.
              </p>
            )}
            {regenError && <p className="text-body-xs text-red-400 mt-2">{regenError}</p>}
          </div>
          <Button variant="secondary" onClick={handleRegenerate} isLoading={regenLoading}>
            Regenerate Premium Selection
          </Button>
        </div>
      </GlassPanel>

      <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
        <div>
          <h2 className="text-body-lg font-display font-semibold text-text-primary">
            Curated Pins
          </h2>
          <p className="text-body-sm text-text-muted mt-1">
            {movies.length} title{movies.length !== 1 ? 's' : ''} manually pinned as premium
          </p>
        </div>
        <Button variant="primary" onClick={() => setShowAddModal(true)}>
          Add Premium Title
        </Button>
      </div>

      {error && (
        <div className="p-4 rounded-glass bg-red-500/10 border border-red-500/30 text-body-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-glass" />
          ))}
        </div>
      ) : movies.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-body text-text-muted">No premium titles yet</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-glass-lg border border-glass-border">
          <table className="w-full text-body-sm">
            <thead className="bg-glass-surface">
              <tr className="text-left text-text-muted text-body-xs uppercase tracking-wider">
                <th className="px-4 py-3 font-medium">Title</th>
                <th className="px-4 py-3 font-medium">Tier</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-glass-border">
              {movies.map((movie) => {
                const inactive = !premiumAdminService.isEntryCurrentlyActive(movie);
                return (
                  <tr key={movie.id} className="hover:bg-glass-surface/50 transition-colors duration-fast">
                    <td className="px-4 py-3">
                      <p className="font-medium text-text-primary truncate">
                        {movie.title || `TMDB #${movie.tmdbId}`}
                      </p>
                      <p className="text-body-xs text-text-muted truncate">
                        {movie.mediaType.toUpperCase()} · ID {movie.tmdbId}
                        {movie.expiresAt && ` · expires ${movie.expiresAt.toDate().toLocaleDateString()}`}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded text-body-xs font-medium bg-premium/20 text-premium-light capitalize">
                        {movie.tier}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {inactive ? (
                        <span className="px-2 py-0.5 rounded text-body-xs font-medium bg-red-500/20 text-red-400">Inactive</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-body-xs font-medium bg-green-500/20 text-green-400">Active</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="danger" size="sm" onClick={() => handleRemove(movie)} isLoading={actionLoading}>
                        Remove
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <GlassModal isOpen={showAddModal} onClose={() => { setShowAddModal(false); resetForm(); }} title="Add Premium Title" size="sm">
        <div className="space-y-4">
          <Input label="TMDB ID" type="number" placeholder="e.g. 550" value={tmdbId} onChange={(e) => setTmdbId(e.target.value)} />
          <div>
            <p className="block text-body-sm font-medium text-text-secondary mb-1.5">Media Type</p>
            <div className="flex gap-2">
              {(['movie', 'tv'] as const).map((option) => (
                <Button key={option} variant={mediaType === option ? 'primary' : 'secondary'} size="sm" onClick={() => setMediaType(option)}>
                  {option === 'movie' ? 'Movie' : 'TV Show'}
                </Button>
              ))}
            </div>
          </div>
          <div>
            <p className="block text-body-sm font-medium text-text-secondary mb-1.5">Tier</p>
            <div className="flex gap-2">
              {TIERS.map((option) => (
                <Button key={option} variant={tier === option ? 'primary' : 'secondary'} size="sm" onClick={() => setTier(option)}>
                  {option.charAt(0).toUpperCase() + option.slice(1)}
                </Button>
              ))}
            </div>
          </div>
          <Input label="Title (optional)" placeholder="e.g. Fight Club" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input label="Expires On (optional)" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          {formError && <p className="text-body-sm text-red-400">{formError}</p>}
          <Button fullWidth onClick={handleAdd} isLoading={actionLoading}>Add Title</Button>
        </div>
      </GlassModal>
    </div>
  );
}