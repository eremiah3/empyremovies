import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '@/features/auth/store/authStore';
import { ROUTES } from '@/shared/constants/routes';
import type { UserRole } from '@/shared/types/common';

interface RoleGuardProps {
  allowedRoles: UserRole[];
}

export function RoleGuard({ allowedRoles }: RoleGuardProps) {
  const user = useAuthStore((state) => state.user);

  if (!user) {
    return <Navigate to={ROUTES.LOGIN} replace />;
  }

  if (user.blocked) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-surface-dark p-4">
        <div className="text-center max-w-md">
          <h1 className="text-display-sm font-display text-red-400 mb-4">Access Denied</h1>
          <p className="text-body text-text-secondary">
            Your account has been blocked. Please contact support for more information.
          </p>
        </div>
      </div>
    );
  }

  if (!allowedRoles.includes(user.role)) {
    // If premium is required but user is free, redirect to upgrade
    if (allowedRoles.includes('premium') && user.role === 'free') {
      return <Navigate to={ROUTES.DASHBOARD} replace />;
    }
    return <Navigate to={ROUTES.HOME} replace />;
  }

  return <Outlet />;
}