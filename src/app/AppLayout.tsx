import { useState, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from '@/app/Sidebar';
import { TopBar } from '@/app/TopBar';
import { AnnouncementBanner } from '@/features/announcements/components/AnnouncementBanner';
import { useAuthStore } from '@/features/auth/store/authStore';
import * as settingsService from '@/features/admin/services/settingsService';
import { APP_NAME } from '@/shared/constants/config';

function MaintenanceScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-dark px-4">
      <div className="text-center max-w-md">
        <div className="inline-flex p-4 rounded-full bg-accent/15 mb-6">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="text-accent-light">
            <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z" />
          </svg>
        </div>
        <h1 className="text-display-md font-display font-bold text-text-primary">Down for Maintenance</h1>
        <p className="text-body text-text-muted mt-3">
          {APP_NAME} is undergoing scheduled maintenance. We'll be back shortly — thanks for your patience.
        </p>
      </div>
    </div>
  );
}

export function AppLayout() {
  const firestoreSyncError = useAuthStore((state) => state.firestoreSyncError);
  const setFirestoreSyncError = useAuthStore((state) => state.setFirestoreSyncError);
  const user = useAuthStore((state) => state.user);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState(false);

  useEffect(() => {
    return settingsService.subscribeMaintenanceMode(setMaintenanceMode);
  }, []);

  if (maintenanceMode && user?.role !== 'admin') {
    return <MaintenanceScreen />;
  }

  return (
    <div className="min-h-screen flex bg-surface-dark">
      <Sidebar isMobileOpen={mobileSidebarOpen} onCloseMobile={() => setMobileSidebarOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar onOpenMobileSidebar={() => setMobileSidebarOpen(true)} />

        <AnnouncementBanner />

        {firestoreSyncError && (
          <div className="bg-red-500/10 border-b border-red-500/30 text-red-400 text-body-sm px-4 py-2 flex items-center justify-between gap-4">
            <span>{firestoreSyncError}</span>
            <button
              type="button"
              onClick={() => setFirestoreSyncError(null)}
              className="text-red-400 hover:text-red-300 flex-shrink-0"
              aria-label="Dismiss"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}

        <main className="flex-1 min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
