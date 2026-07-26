import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ThemeMode } from '@/shared/types/common';

interface ThemeState {
  mode: ThemeMode;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      mode: 'dark',

      toggleTheme: () =>
        set((state) => ({
          mode: state.mode === 'dark' ? 'light' : 'dark',
        })),

      setTheme: (mode) => set({ mode }),
    }),
    {
      name: 'etmovies-theme',
    },
  ),
);