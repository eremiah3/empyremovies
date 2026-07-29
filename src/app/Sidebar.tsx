import type { ReactElement } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/features/auth/store/authStore';
import { ROUTES } from '@/shared/constants/routes';
import { Button } from '@/shared/components/Button';
import { InstallButton } from '@/shared/components/InstallButton';
import { TokenBalance } from '@/features/tokens/components/TokenBalance';
import { cn } from '@/shared/utils/cn';

interface NavItem {
  to: string;
  label: string;
  icon: (props: { className?: string }) => ReactElement;
}

function HomeIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M3 12l9-9 9 9" />
      <path d="M5 10v10a1 1 0 001 1h4v-6h4v6h4a1 1 0 001-1V10" />
    </svg>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.35-4.35" />
    </svg>
  );
}

function GridIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

function BookmarkIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2" />
      <rect x="9" y="3" width="6" height="4" rx="1" />
    </svg>
  );
}

function HeartIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
    </svg>
  );
}

function BellIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 01-3.46 0" />
    </svg>
  );
}

function LayoutIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 9h18M9 21V9" />
    </svg>
  );
}

function UsersIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
    </svg>
  );
}

function StarIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}

function CreditCardIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  );
}

function ReceiptIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M4 2h16v20l-3-2-3 2-3-2-3 2-3-2-1 2z" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </svg>
  );
}

function InboxIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.45 5.11L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.45-6.89A2 2 0 0016.76 4H7.24a2 2 0 00-1.79 1.11z" />
    </svg>
  );
}

function MegaphoneIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M3 11l18-5v12L3 13v-2z" />
      <path d="M11.6 16.8L13 21h-3l-1.5-4.6" />
    </svg>
  );
}

function BarChartIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M3 3v18h18" />
      <rect x="7" y="12" width="3" height="6" />
      <rect x="12" y="8" width="3" height="10" />
      <rect x="17" y="5" width="3" height="13" />
    </svg>
  );
}

function GearIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
    </svg>
  );
}

function LogoutIcon({ className }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

const NAV_ITEMS: NavItem[] = [
  { to: ROUTES.HOME, label: 'Home', icon: HomeIcon },
  { to: ROUTES.SEARCH, label: 'Search', icon: SearchIcon },
  { to: ROUTES.CATEGORIES, label: 'Categories', icon: GridIcon },
  { to: ROUTES.WATCHLIST, label: 'My Watchlist', icon: BookmarkIcon },
  { to: ROUTES.FAVORITES, label: 'Favorites', icon: HeartIcon },
  { to: ROUTES.NOTIFICATIONS, label: 'Notifications', icon: BellIcon },
];

const ADMIN_ITEMS: NavItem[] = [
  { to: ROUTES.ADMIN_OVERVIEW, label: 'Dashboard', icon: LayoutIcon },
  { to: ROUTES.ADMIN_USERS, label: 'Users', icon: UsersIcon },
  { to: ROUTES.ADMIN_PREMIUM, label: 'Premium', icon: StarIcon },
  { to: ROUTES.ADMIN_SUBSCRIPTIONS, label: 'Subscriptions', icon: CreditCardIcon },
  { to: ROUTES.ADMIN_PAYMENTS, label: 'Payments', icon: ReceiptIcon },
  { to: ROUTES.ADMIN_PAYMENT_REQUESTS, label: 'Payment Requests', icon: InboxIcon },
  { to: ROUTES.ADMIN_ANNOUNCEMENTS, label: 'Announcements', icon: MegaphoneIcon },
  { to: ROUTES.ADMIN_ANALYTICS, label: 'Analytics', icon: BarChartIcon },
  { to: ROUTES.ADMIN_SETTINGS, label: 'Settings', icon: GearIcon },
];

interface SidebarProps {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ isMobileOpen, onCloseMobile }: SidebarProps) {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const location = useLocation();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';
  const isPremium = user?.role === 'premium' || isAdmin;

  const handleLogout = async () => {
    const { auth } = await import('@/shared/services/firebase');
    const { signOut } = await import('firebase/auth');
    await signOut(auth);
    logout();
    onCloseMobile();
    navigate(ROUTES.LOGIN);
  };

  return (
    <>
      {/* Mobile backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 flex-shrink-0',
          'bg-surface-secondary border-r border-glass-border',
          'flex flex-col',
          'transition-transform duration-normal ease-glass',
          'lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
          isMobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <Link to={ROUTES.HOME} onClick={onCloseMobile} className="flex items-center gap-2 px-6 h-16 flex-shrink-0 border-b border-glass-border">
          <img src="/logo.png" alt="ETMovies logo" className="h-9 w-auto max-w-[140px] object-contain" />
        </Link>

        <nav className="flex-1 overflow-y-auto scrollbar-hide py-4 px-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = location.pathname === item.to;
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onCloseMobile}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-glass text-body-sm font-medium transition-colors duration-fast',
                  active
                    ? 'bg-accent/15 text-accent-light'
                    : 'text-text-secondary hover:text-text-primary hover:bg-glass-surface',
                )}
              >
<Icon className="flex-shrink-0" />
                {item.label}
              </Link>
            );
          })}

          {/* Install App Button */}
          <InstallButton />

          {/* Token Balance */}
          <TokenBalance />

          {isAdmin && (
            <>
              <p className="px-3 pt-4 pb-1 text-body-xs font-semibold uppercase tracking-wider text-text-muted">
                Admin
              </p>
              {ADMIN_ITEMS.map((item) => {
                const active = location.pathname === item.to;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={onCloseMobile}
                    className={cn(
                      'flex items-center gap-3 px-3 py-2.5 rounded-glass text-body-sm font-medium transition-colors duration-fast',
                      active
                        ? 'bg-accent/15 text-accent-light'
                        : 'text-text-secondary hover:text-text-primary hover:bg-glass-surface',
                    )}
                  >
                    <Icon className="flex-shrink-0" />
                    {item.label}
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-glass text-body-sm font-medium text-text-secondary hover:text-red-400 hover:bg-red-500/10 transition-colors duration-fast"
              >
                <LogoutIcon className="flex-shrink-0" />
                Logout
              </button>
            </>
          )}
        </nav>

        {!isPremium && (
          <div className="p-4 flex-shrink-0">
            <div className="rounded-glass-lg bg-gradient-to-br from-premium/20 to-accent/10 border border-premium/25 p-4">
              <div className="flex items-center gap-2 mb-1.5">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="text-premium-light">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
                <span className="text-body-sm font-semibold text-text-primary">Upgrade to Premium</span>
              </div>
              <p className="text-body-xs text-text-secondary mb-3">
                Unlock all premium movies and series, watch without limits.
              </p>
              <Link to={ROUTES.UPGRADE} onClick={onCloseMobile}>
                <Button variant="primary" size="sm" fullWidth>Upgrade Now</Button>
              </Link>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
