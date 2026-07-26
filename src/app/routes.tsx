import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ROUTES } from '@/shared/constants/routes';
import { AppLayout } from '@/app/AppLayout';
import { AuthGuard } from '@/features/auth/components/AuthGuard';
import { GuestGuard } from '@/features/auth/components/GuestGuard';
import { RoleGuard } from '@/features/auth/components/RoleGuard';

// ─── Page Components (lazy-loaded) ───────────────────────
const HomePage = lazy(() => import('@/features/home/components/HomePage'));
const SearchPage = lazy(() => import('@/features/search/components/SearchPage'));
const CategoriesPage = lazy(() => import('@/features/search/components/CategoriesPage'));
const CategoryListingPage = lazy(() => import('@/features/search/components/CategoryListingPage'));
const MovieDetailsPage = lazy(() => import('@/features/movie-details/components/MovieDetailsPage'));
const TVDetailsPage = lazy(() => import('@/features/movie-details/components/TVDetailsPage'));
const WatchlistPage = lazy(() => import('@/features/watchlist/components/WatchlistPage'));
const FavoritesPage = lazy(() => import('@/features/favorites/components/FavoritesPage'));
const DashboardPage = lazy(() => import('@/features/user-dashboard/pages/DashboardPage'));
const NotificationsPage = lazy(() => import('@/features/notifications/components/NotificationsPage'));
const LoginPage = lazy(() => import('@/features/auth/components/LoginPage'));
const SignUpPage = lazy(() => import('@/features/auth/components/SignUpPage'));
const ForgotPasswordPage = lazy(() => import('@/features/auth/components/ForgotPasswordPage'));
const UpgradePage = lazy(() => import('@/features/payments/pages/UpgradePage'));
const AdminOverviewPage = lazy(() => import('@/features/admin/pages/AdminOverviewPage'));
const AdminUsersPage = lazy(() => import('@/features/admin/pages/AdminUsersPage'));
const AdminPremiumPage = lazy(() => import('@/features/admin/pages/AdminPremiumPage'));
const AdminSubscriptionsPage = lazy(() => import('@/features/admin/pages/AdminSubscriptionsPage'));
const AdminPaymentLedgerPage = lazy(() => import('@/features/admin/pages/AdminPaymentLedgerPage'));
const AdminPaymentsPage = lazy(() => import('@/features/admin/pages/AdminPaymentsPage'));
const AdminAnnouncementsPage = lazy(() => import('@/features/admin/pages/AdminAnnouncementsPage'));
const AdminAnalyticsPage = lazy(() => import('@/features/admin/pages/AdminAnalyticsPage'));
const AdminSettingsPage = lazy(() => import('@/features/admin/pages/AdminSettingsPage'));

// ─── Loading Fallback ────────────────────────────────────
function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        <p className="text-text-muted text-body-sm">Loading...</p>
      </div>
    </div>
  );
}

interface LazyPageProps {
  Component: LazyExoticComponent<ComponentType>;
}

function LazyPage({ Component }: LazyPageProps) {
  return (
    <Suspense fallback={<PageLoader />}>
      <Component />
    </Suspense>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      {/* ─── Public (Guest-only) Routes ─── */}
      <Route element={<GuestGuard />}>
        <Route path={ROUTES.LOGIN} element={<LazyPage Component={LoginPage} />} />
        <Route path={ROUTES.SIGNUP} element={<LazyPage Component={SignUpPage} />} />
        <Route path={ROUTES.FORGOT_PASSWORD} element={<LazyPage Component={ForgotPasswordPage} />} />
      </Route>

      {/* ─── Protected Routes (with App Layout) ─── */}
      <Route element={<AuthGuard />}>
        <Route element={<AppLayout />}>
          {/* All authenticated users */}
          <Route path={ROUTES.HOME} element={<LazyPage Component={HomePage} />} />
          <Route path={ROUTES.SEARCH} element={<LazyPage Component={SearchPage} />} />
          <Route path={ROUTES.CATEGORIES} element={<LazyPage Component={CategoriesPage} />} />
          <Route path={ROUTES.CATEGORY} element={<LazyPage Component={CategoryListingPage} />} />
          <Route path={ROUTES.MOVIE_DETAILS} element={<LazyPage Component={MovieDetailsPage} />} />
          <Route path={ROUTES.TV_DETAILS} element={<LazyPage Component={TVDetailsPage} />} />
          <Route path={ROUTES.WATCHLIST} element={<LazyPage Component={WatchlistPage} />} />
          <Route path={ROUTES.FAVORITES} element={<LazyPage Component={FavoritesPage} />} />
          <Route path={ROUTES.DASHBOARD} element={<LazyPage Component={DashboardPage} />} />
          <Route path={ROUTES.NOTIFICATIONS} element={<LazyPage Component={NotificationsPage} />} />
          <Route path={ROUTES.UPGRADE} element={<LazyPage Component={UpgradePage} />} />

          {/* Admin only */}
          <Route element={<RoleGuard allowedRoles={['admin']} />}>
            <Route path={ROUTES.ADMIN_OVERVIEW} element={<LazyPage Component={AdminOverviewPage} />} />
            <Route path={ROUTES.ADMIN_USERS} element={<LazyPage Component={AdminUsersPage} />} />
            <Route path={ROUTES.ADMIN_PREMIUM} element={<LazyPage Component={AdminPremiumPage} />} />
            <Route path={ROUTES.ADMIN_SUBSCRIPTIONS} element={<LazyPage Component={AdminSubscriptionsPage} />} />
            <Route path={ROUTES.ADMIN_PAYMENTS} element={<LazyPage Component={AdminPaymentLedgerPage} />} />
            <Route path={ROUTES.ADMIN_PAYMENT_REQUESTS} element={<LazyPage Component={AdminPaymentsPage} />} />
            <Route path={ROUTES.ADMIN_ANNOUNCEMENTS} element={<LazyPage Component={AdminAnnouncementsPage} />} />
            <Route path={ROUTES.ADMIN_ANALYTICS} element={<LazyPage Component={AdminAnalyticsPage} />} />
            <Route path={ROUTES.ADMIN_SETTINGS} element={<LazyPage Component={AdminSettingsPage} />} />
          </Route>
        </Route>
      </Route>

      {/* ─── Catch-all ─── */}
      <Route path="*" element={<Navigate to={ROUTES.HOME} replace />} />
    </Routes>
  );
}