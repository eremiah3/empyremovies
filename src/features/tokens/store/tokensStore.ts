import { create } from 'zustand';

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:3001';

// ─── Constants ────────────────────────────────────────────

/** How many seconds of watch time earn 1 token. */
export const TOKEN_EARN_INTERVAL = 120;

interface TokenBalance {
  balance: number;
  earnedToday: number;
  earnRate: number;
  dailyCap: number;
}

interface WatchProgressResult {
  tokensEarned: number;
  totalEarned: number;
  earnedToday: number;
  dailyCapReached: boolean;
}

interface RedemptionResult {
  success: boolean;
  tokensRedeemed: number;
  premiumDurationDays: number;
  newBalance: number;
  message: string;
}

interface TokensState {
  balance: number;
  earnedToday: number;
  earnRate: number;
  dailyCap: number;
  loading: boolean;
  error: string | null;

  fetchBalance: () => Promise<void>;
  reportWatchProgress: (watchSeconds: number) => Promise<WatchProgressResult>;
  redeemTokens: () => Promise<RedemptionResult>;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { auth } = await import('@/shared/services/firebase');
  const user = auth.currentUser;
  if (!user) return {};
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

export const useTokensStore = create<TokensState>()((set, get) => ({
  balance: 0,
  earnedToday: 0,
  earnRate: 1,
  dailyCap: 200,
  loading: false,
  error: null,

  fetchBalance: async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_BASE}/api/tokens/balance`, { headers });
      if (!res.ok) {
        if (res.status === 401) return; // Not logged in
        throw new Error(`Failed to fetch balance: ${res.status}`);
      }
      const data: TokenBalance = await res.json();
      set({
        balance: data.balance,
        earnedToday: data.earnedToday,
        earnRate: data.earnRate,
        dailyCap: data.dailyCap,
        loading: false,
        error: null,
      });
    } catch (err) {
      // Suppress network errors (server may not be running)
      set({ loading: false, error: null });
    }
  },

  reportWatchProgress: async (watchSeconds: number) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_BASE}/api/tokens/watch-progress`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ watchSeconds }),
      });
      if (!res.ok) {
        throw new Error(`Failed to report watch progress: ${res.status}`);
      }
      const result: WatchProgressResult = await res.json();

      // Update local state with the result
      set({
        balance: result.totalEarned,
        earnedToday: result.earnedToday,
      });

      return result;
    } catch (err) {
      return {
        tokensEarned: 0,
        totalEarned: get().balance,
        earnedToday: get().earnedToday,
        dailyCapReached: get().earnedToday >= get().dailyCap,
      };
    }
  },

  redeemTokens: async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_BASE}/api/tokens/redeem`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error ?? `Redemption failed: ${res.status}`);
      }
      const result: RedemptionResult = await res.json();

      if (result.success) {
        set({ balance: result.newBalance });
      }

      return result;
    } catch (err) {
      return {
        success: false,
        tokensRedeemed: 0,
        premiumDurationDays: 0,
        newBalance: get().balance,
        message: err instanceof Error ? err.message : 'Redemption failed',
      };
    }
  },
}));
