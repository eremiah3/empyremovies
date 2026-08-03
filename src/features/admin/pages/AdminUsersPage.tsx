import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import { Input } from '@/shared/components/Input';
import { Button } from '@/shared/components/Button';
import { Skeleton } from '@/shared/components/Skeleton';
import { GlassModal } from '@/shared/components/GlassModal';
import * as adminService from '@/features/admin/services/adminService';
import type { UserDocument } from '@/shared/types/common';

function formatDate(timestamp: UserDocument['createdAt'] | null | undefined): string {
  if (!timestamp) return '—';
  return timestamp.toDate().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function AdminUsersPage() {
  const currentUser = useAuthStore((state) => state.user);
  const [users, setUsers] = useState<UserDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserDocument | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const data = searchQuery
        ? await adminService.searchUsers(searchQuery)
        : await adminService.getAllUsers();
      setUsers(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleToggleBlock = async (userId: string, blocked: boolean) => {
    if (!currentUser) return;
    setActionLoading(true);
    try {
      await adminService.toggleBlockUser(userId, !blocked);
      await fetchUsers();
      setSelectedUser(null);
    } catch {
      setError('Failed to update user');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRoleChange = async (userId: string, role: 'free' | 'premium' | 'admin') => {
    if (!currentUser) return;
    setActionLoading(true);
    try {
      await adminService.updateUserRole(userId, role);
      await fetchUsers();
      setSelectedUser(null);
    } catch {
      setError('Failed to update role');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetSubscription = async (userId: string) => {
    setActionLoading(true);
    try {
      await adminService.resetUserSubscription(userId);
      await fetchUsers();
      setActionMessage('Subscription reset — user moved to the Free plan.');
    } catch {
      setError('Failed to reset subscription');
    } finally {
      setActionLoading(false);
    }
  };

  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UserDocument | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const handleDeleteUser = async () => {
    if (!confirmDeleteUser) return;
    setDeleteLoading(true);
    try {
      await adminService.deleteUser(confirmDeleteUser.uid);
      setConfirmDeleteUser(null);
      setSelectedUser(null);
      setActionMessage('User permanently deleted.');
      await fetchUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user');
      setConfirmDeleteUser(null);
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-display-md font-display font-semibold text-text-primary">
            User Management
          </h1>
          <p className="text-body-sm text-text-muted mt-1">
            {users.length} user{users.length !== 1 ? 's' : ''}
          </p>
        </div>
      </div>

      <div className="max-w-md mb-6">
        <Input
          type="search"
          placeholder="Search by name or email..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {error && (
        <div className="p-4 rounded-glass bg-red-500/10 border border-red-500/30 text-body-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-glass" />
          ))}
        </div>
      ) : users.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-body text-text-muted">No users found</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-glass-lg border border-glass-border">
          <table className="w-full text-body-sm">
            <thead className="bg-glass-surface sticky top-0">
              <tr className="text-left text-text-muted text-body-xs uppercase tracking-wider">
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Subscription</th>
                <th className="px-4 py-3 font-medium">Join Date</th>
                <th className="px-4 py-3 font-medium">Last Login</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-glass-border">
              {users.map((user) => (
                <tr key={user.uid} className="hover:bg-glass-surface/50 transition-colors duration-fast">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {user.photoURL ? (
                        <img src={user.photoURL} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-accent/20 flex items-center justify-center text-body-sm font-semibold text-accent-light flex-shrink-0">
                          {user.displayName?.charAt(0)?.toUpperCase() ?? '?'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-text-primary truncate">{user.displayName || 'Unnamed'}</p>
                        <p className="text-body-xs text-text-muted truncate">{user.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded text-body-xs font-medium ${
                        user.role === 'admin'
                          ? 'bg-accent/20 text-accent-light'
                          : user.role === 'premium'
                            ? 'bg-premium/20 text-premium-light'
                            : 'bg-glass-surface text-text-secondary'
                      }`}
                    >
                      {user.role === 'admin' ? 'Admin' : user.role === 'premium' ? 'Premium' : 'Free'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-text-secondary">{formatDate(user.createdAt)}</td>
                  <td className="px-4 py-3 text-text-secondary">{formatDate(user.lastLoginAt)}</td>
                  <td className="px-4 py-3">
                    {user.blocked ? (
                      <span className="px-2 py-0.5 rounded text-body-xs font-medium bg-red-500/20 text-red-400">
                        Suspended
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-body-xs font-medium bg-success/20 text-success">
                        Active
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="ghost" size="sm" onClick={() => setSelectedUser(user)}>
                      View Profile
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* User Management Modal */}
      <GlassModal
        isOpen={!!selectedUser}
        onClose={() => { setSelectedUser(null); setActionMessage(null); }}
        title={selectedUser?.displayName ?? 'User'}
        size="sm"
      >
        {selectedUser && (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-body-sm text-text-secondary">
                <span className="text-text-primary">Email:</span> {selectedUser.email}
              </p>
              <p className="text-body-sm text-text-secondary">
                <span className="text-text-primary">Subscription:</span> {selectedUser.subscriptionStatus}
              </p>
              <p className="text-body-sm text-text-secondary">
                <span className="text-text-primary">Joined:</span> {formatDate(selectedUser.createdAt)}
              </p>
              <p className="text-body-sm text-text-secondary">
                <span className="text-text-primary">Last Login:</span> {formatDate(selectedUser.lastLoginAt)}
              </p>
              <p className="text-body-sm text-text-secondary">
                <span className="text-text-primary">Status:</span>{' '}
                {selectedUser.blocked ? 'Suspended' : 'Active'}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-body-sm font-medium text-text-primary">Change Role</p>
              <div className="flex gap-2">
                {(['free', 'premium', 'admin'] as const).map((role) => (
                  <Button
                    key={role}
                    variant={selectedUser.role === role ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => handleRoleChange(selectedUser.uid, role)}
                    isLoading={actionLoading}
                    disabled={selectedUser.role === role}
                  >
                    {role.charAt(0).toUpperCase() + role.slice(1)}
                  </Button>
                ))}
              </div>
            </div>

            {selectedUser.subscriptionStatus === 'active' && (
              <div className="space-y-2 pt-2 border-t border-glass-border">
                <p className="text-body-sm font-medium text-text-primary">Subscription</p>
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  onClick={() => handleResetSubscription(selectedUser.uid)}
                  isLoading={actionLoading}
                >
                  Reset Subscription
                </Button>
                {actionMessage && <p className="text-body-xs text-success">{actionMessage}</p>}
              </div>
            )}

            <div className="pt-2 border-t border-glass-border space-y-2">
              <Button
                variant={selectedUser.blocked ? 'primary' : 'danger'}
                fullWidth
                onClick={() => handleToggleBlock(selectedUser.uid, selectedUser.blocked)}
                isLoading={actionLoading}
              >
                {selectedUser.blocked ? 'Reactivate User' : 'Suspend User'}
              </Button>
              <div title="Permanently removes the user's account, all subscriptions, and related data.">
                <Button
                  variant="danger"
                  fullWidth
                  onClick={() => setConfirmDeleteUser(selectedUser)}
                  isLoading={actionLoading}
                >
                  Delete User
                </Button>
              </div>
            </div>
          </div>
        )}
      </GlassModal>

      {/* Delete Confirmation Modal */}
      <GlassModal
        isOpen={!!confirmDeleteUser}
        onClose={() => { if (!deleteLoading) setConfirmDeleteUser(null); }}
        title="Delete User"
        size="sm"
      >
        {confirmDeleteUser && (
          <div className="space-y-4">
            <p className="text-body text-text-secondary">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-text-primary">
                {confirmDeleteUser.displayName || confirmDeleteUser.email}
              </span>
              ? This will remove their account, Firebase Auth record, subscriptions, transactions, and all related data. This action cannot be undone.
            </p>
            <div className="flex gap-3">
              <Button variant="secondary" fullWidth onClick={() => setConfirmDeleteUser(null)} disabled={deleteLoading}>
                Cancel
              </Button>
              <Button variant="danger" fullWidth onClick={handleDeleteUser} isLoading={deleteLoading}>
                Yes, Delete
              </Button>
            </div>
          </div>
        )}
      </GlassModal>
    </div>
  );
}
