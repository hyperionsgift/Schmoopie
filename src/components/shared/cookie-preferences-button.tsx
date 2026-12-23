'use client';

import { openCookiePreferences } from '@/lib/consent';

export function CookiePreferencesButton({ className = '' }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => openCookiePreferences()}
      className={className || 'hover:text-foreground transition-colors'}
    >
      Cookie Preferences
    </button>
  );
}
