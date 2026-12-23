import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { UserRole, SubscriptionStatus, PaymentMethod } from '@/shared/types/common';
import type { Timestamp } from 'firebase/firestore';

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  username: string | null;
  phone: string | null;
  country: string | null;
  role: UserRole;
  subscriptionStatus: SubscriptionStatus;
  subscriptionStartDate: Timestamp | null;
  subscriptionExpiryDate: Timestamp | null;
  paymentReference: string | null;
  paymentMethod: PaymentMethod | null;
  lastRenewalDate: Timestamp | null;
  blocked: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  emailVerified: boolean;
}

type SubscriptionFields = Pick<
  AuthUser,
  | 'role'
  | 'subscriptionStatus'
  | 'subscriptionStartDate'
  | 'subscriptionExpiryDate'
  | 'paymentReference'
  | 'paymentMethod'
  | 'lastRenewalDate'
>;

export interface AuthState {
  user: AuthUser | null;
  localPhotoURL: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  initialized: boolean;
  firestoreSyncError: string | null;

  setUser: (user: AuthUser | null) => void;
  setLocalPhotoURL: (photoURL: string | null) => void;
  setLoading: (loading: boolean) => void;
  setInitialized: (initialized: boolean) => void;
  updateSubscription: (fields: SubscriptionFields) => void;
  updateProfile: (
    data: Partial<Pick<AuthUser, 'displayName' | 'photoURL' | 'username' | 'phone' | 'country' | 'updatedAt' | 'emailVerified'>>,
  ) => void;
  setFirestoreSyncError: (error: string | null) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      localPhotoURL: null,
      isAuthenticated: false,
      isLoading: true,
      initialized: false,
      firestoreSyncError: null,

      setUser: (user) =>
        set({
          user,
          isAuthenticated: !!user,
          isLoading: false,
        }),

      setLocalPhotoURL: (localPhotoURL) => set({ localPhotoURL }),

      setLoading: (isLoading) => set({ isLoading }),

      setInitialized: (initialized) => set({ initialized }),

      updateSubscription: (fields) =>
        set((state) => ({
          user: state.user ? { ...state.user, ...fields } : null,
        })),

      updateProfile: (data) =>
        set((state) => ({
          user: state.user ? { ...state.user, ...data } : null,
        })),

      setFirestoreSyncError: (firestoreSyncError) => set({ firestoreSyncError }),

      logout: () =>
        set({
          user: null,
          isAuthenticated: false,
          isLoading: false,
        }),
    }),
    {
      name: 'etmovies-auth',
      partialize: (state) => ({
        user: state.user,
        localPhotoURL: state.localPhotoURL,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
);