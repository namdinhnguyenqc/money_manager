/**
 * TrọCare Mobile — Persistent Light / Dark Theme Store
 * Syncs with localStorage on web (zero flash) and AsyncStorage on native.
 */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'trocare_theme_mode';

function readInitialWebTheme(): ThemeMode {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage access errors
  }
  return 'light';
}

interface ThemeState {
  mode: ThemeMode;
  isDark: boolean;
  hydrated: boolean;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  hydrate: () => Promise<void>;
}

const initialMode = readInitialWebTheme();

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: initialMode,
  isDark: initialMode === 'dark',
  hydrated: Platform.OS === 'web',

  setMode: (mode: ThemeMode) => {
    set({ mode, isDark: mode === 'dark', hydrated: true });
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, mode);
      } catch {}
    } else {
      AsyncStorage.setItem(THEME_STORAGE_KEY, mode).catch(() => {});
    }
  },

  toggleMode: () => {
    const next: ThemeMode = get().mode === 'dark' ? 'light' : 'dark';
    get().setMode(next);
  },

  hydrate: async () => {
    if (Platform.OS === 'web') {
      const webMode = readInitialWebTheme();
      set({ mode: webMode, isDark: webMode === 'dark', hydrated: true });
      return;
    }
    try {
      const saved = await AsyncStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') {
        set({ mode: saved, isDark: saved === 'dark', hydrated: true });
        return;
      }
    } catch {}
    set({ hydrated: true });
  },
}));
