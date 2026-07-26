import { useState, useEffect } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import * as announcementService from '@/features/announcements/services/announcementService';
import type { AnnouncementDocument } from '@/shared/types/common';

const DISMISSED_KEY = 'et_dismissed_announcements';

function getDismissed(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(DISMISSED_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function markDismissed(id: string): void {
  sessionStorage.setItem(DISMISSED_KEY, JSON.stringify([...getDismissed(), id]));
}

// Shows the highest-priority active announcement targeted at the current
// user's role. Dismissal is per browser session — it comes back on the next
// visit, or immediately if an admin publishes a new one.
export function AnnouncementBanner() {
  const user = useAuthStore((state) => state.user);
  const [announcement, setAnnouncement] = useState<AnnouncementDocument | null>(null);

  useEffect(() => {
    if (!user) {
      setAnnouncement(null);
      return;
    }
    let cancelled = false;
    announcementService
      .getActiveAnnouncements(user.role)
      .then((list) => {
        if (cancelled) return;
        const dismissed = getDismissed();
        setAnnouncement(list.find((a) => !dismissed.includes(a.id)) ?? null);
      })
      .catch(() => {
        if (!cancelled) setAnnouncement(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!announcement) return null;

  const handleDismiss = () => {
    markDismissed(announcement.id);
    setAnnouncement(null);
  };

  return (
    <div className="relative overflow-hidden border-b border-glass-border bg-gradient-to-r from-accent/15 via-glass-surface to-premium/10">
      {announcement.bannerUrl && (
        <img src={announcement.bannerUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-20" />
      )}
      <div className="relative px-4 sm:px-6 py-3 flex items-center gap-3">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          className="text-accent-light flex-shrink-0"
        >
          <path d="M3 11l18-5v12L3 13v-2z" />
          <path d="M11.6 16.8L13 21h-3l-1.5-4.6" />
        </svg>
        <div className="min-w-0 flex-1 truncate">
          <span className="text-body-sm font-semibold text-text-primary">{announcement.title}</span>
          <span className="text-body-sm text-text-secondary ml-2">{announcement.content}</span>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss announcement"
          className="text-text-muted hover:text-text-primary flex-shrink-0"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
