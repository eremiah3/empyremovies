import { useState, useEffect } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import { GlassPanel } from '@/shared/components/GlassPanel';
import { Skeleton } from '@/shared/components/Skeleton';
import * as settingsService from '@/features/admin/services/settingsService';
import { APP_NAME, APP_DESCRIPTION, APP_VERSION } from '@/shared/constants/config';
import { FIREBASE_CONFIG, TMDB_API_KEY, FLUTTERWAVE_PUBLIC_KEY } from '@/shared/constants/api';

function maskKey(value: string): string {
  if (!value) return 'Not configured';
  if (value.length <= 6) return '••••••';
  return `${value.slice(0, 4)}${'•'.repeat(8)}${value.slice(-4)}`;
}

function ConfigRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-glass-border last:border-b-0">
      <span className="text-body-sm text-text-secondary">{label}</span>
      <span className="text-body-sm font-mono text-text-primary truncate max-w-[60%]">{value}</span>
    </div>
  );
}

export default function AdminSettingsPage() {
  const currentUser = useAuthStore((state) => state.user);
  const [maintenanceMode, setMaintenanceModeState] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    settingsService
      .getMaintenanceMode()
      .then(setMaintenanceModeState)
      .catch(() => setError('Failed to load settings'))
      .finally(() => setLoading(false));
  }, []);

  const handleToggle = async () => {
    if (!currentUser) return;
    const next = !maintenanceMode;
    setSaving(true);
    try {
      await settingsService.setMaintenanceMode(next, currentUser.uid);
      setMaintenanceModeState(next);
      setError(null);
    } catch {
      setError('Failed to update maintenance mode');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6">
        <h1 className="text-display-md font-display font-semibold text-text-primary">Settings</h1>
        <p className="text-body-sm text-text-muted mt-1">Platform configuration</p>
      </div>

      {error && (
        <div className="p-4 rounded-glass bg-red-500/10 border border-red-500/30 text-body-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      <GlassPanel className="mb-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-body font-semibold text-text-primary">Maintenance Mode</h2>
            <p className="text-body-sm text-text-muted mt-1 max-w-md">
              When enabled, non-admin users see a maintenance screen instead of the app. Admins retain full access.
            </p>
          </div>
          {loading ? (
            <Skeleton className="h-7 w-12 rounded-full" />
          ) : (
            <button
              type="button"
              onClick={handleToggle}
              disabled={saving}
              aria-pressed={maintenanceMode}
              aria-label="Toggle maintenance mode"
              className={`relative w-12 h-7 rounded-full transition-colors duration-fast flex-shrink-0 disabled:opacity-50 ${
                maintenanceMode ? 'bg-accent' : 'bg-glass-surface border border-glass-border'
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white transition-transform duration-fast ${
                  maintenanceMode ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          )}
        </div>
        {maintenanceMode && (
          <p className="text-body-xs text-premium-light mt-3">
            Maintenance mode is currently ON — regular users cannot access the app.
          </p>
        )}
      </GlassPanel>

      <GlassPanel>
        <h2 className="text-body font-semibold text-text-primary mb-1">Environment Configuration</h2>
        <p className="text-body-sm text-text-muted mb-4">
          These values are set via environment variables at build/deploy time and are shown here read-only.
        </p>
        <ConfigRow label="App Name" value={APP_NAME} />
        <ConfigRow label="App Description" value={APP_DESCRIPTION} />
        <ConfigRow label="App Version" value={APP_VERSION} />
        <ConfigRow label="Firebase Project" value={FIREBASE_CONFIG.projectId || 'Not configured'} />
        <ConfigRow label="TMDB API Key" value={maskKey(TMDB_API_KEY)} />
        <ConfigRow label="Flutterwave Public Key" value={maskKey(FLUTTERWAVE_PUBLIC_KEY)} />
        <ConfigRow label="Video Player" value="Videasy (player.videasy.net)" />
      </GlassPanel>
    </div>
  );
}
