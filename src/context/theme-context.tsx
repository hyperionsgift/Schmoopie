'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { auth, db } from '@/lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';

export type SchmoopieTheme = 'neo-glass' | 'candlelit' | 'boutique';

export const SCHMOOPIE_THEMES: Array<{
  id: SchmoopieTheme;
  name: string;
  tagline: string;
  isDark: boolean;
  swatches: [string, string, string];
}> = [
  {
    id: 'neo-glass',
    name: 'Neo-Glass 2030',
    tagline: 'Spatial obsidian, frosted liquid glass & luminous violet-champagne',
    isDark: true,
    swatches: ['#0A0A12', '#8B5CF6', '#F5D0A9'],
  },
  {
    id: 'candlelit',
    name: 'Candlelit Editorial',
    tagline: 'Velvet midnight plum, warm champagne gold & editorial serif',
    isDark: true,
    swatches: ['#140F1C', '#E6B980', '#C06C84'],
  },
  {
    id: 'boutique',
    name: 'Warm Boutique Journal',
    tagline: 'Sunlit cream linen, deep wine burgundy & botanical sage',
    isDark: false,
    swatches: ['#FAF6F0', '#6D213C', '#5B7553'],
  },
];

const STORAGE_KEY = 'schmoopie-theme';
const DEFAULT_THEME: SchmoopieTheme = 'neo-glass';

function isValidTheme(val: unknown): val is SchmoopieTheme {
  return val === 'neo-glass' || val === 'candlelit' || val === 'boutique';
}

function applyThemeToDom(theme: SchmoopieTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  if (theme === 'boutique') {
    root.classList.remove('dark');
  } else {
    root.classList.add('dark');
  }
}

interface ThemeContextValue {
  theme: SchmoopieTheme;
  setTheme: (next: SchmoopieTheme, persistToCloud?: boolean) => void;
  cycleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<SchmoopieTheme>(DEFAULT_THEME);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const initial: SchmoopieTheme = isValidTheme(saved) ? saved : DEFAULT_THEME;
      setThemeState(initial);
      applyThemeToDom(initial);
    } catch {
      applyThemeToDom(DEFAULT_THEME);
    }
  }, []);

  const setTheme = (next: SchmoopieTheme, persistToCloud = true) => {
    setThemeState(next);
    applyThemeToDom(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage restrictions
    }

    if (persistToCloud && auth.currentUser) {
      updateDoc(doc(db, 'users', auth.currentUser.uid), {
        'preferences.theme': next,
      }).catch(() => {
        // non-blocking preference sync
      });
    }
  };

  const cycleTheme = () => {
    const order: SchmoopieTheme[] = ['neo-glass', 'candlelit', 'boutique'];
    const idx = order.indexOf(theme);
    const next = order[(idx + 1) % order.length];
    setTheme(next, true);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, cycleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
