'use client';

import { useEffect, useState } from 'react';
import { isNativeMobileApp } from '@/lib/mobile-app';

export const APP_STORE_URL = 'https://apps.apple.com/us/app/schmoopie/id6853399677';
export const GOOGLE_PLAY_URL = 'https://play.google.com/store/apps/details?id=app.schmoopie.android';

/**
 * Renders official-style Apple App Store and Google Play download badges on the web
 * landing page. Automatically hidden inside native iOS/Android app shells.
 */
export function StoreDownloadBadges() {
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    setHidden(isNativeMobileApp());
  }, []);

  if (hidden) return null;

  return (
    <div className="mt-5 flex flex-wrap items-center justify-center md:justify-start gap-3">
      <a
        href={APP_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Download Schmoopie on the App Store"
        className="inline-flex items-center gap-2.5 rounded-xl border border-foreground/15 bg-black px-4 py-2 text-white shadow-sm transition hover:bg-black/85 hover:scale-[1.01] dark:border-white/20"
      >
        <svg className="h-6 w-6 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
        </svg>
        <span className="flex flex-col text-left leading-tight">
          <span className="text-[10px] font-medium text-white/80">Download on the</span>
          <span className="text-sm font-semibold tracking-tight">App Store</span>
        </span>
      </a>

      <a
        href={GOOGLE_PLAY_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Get Schmoopie on Google Play"
        className="inline-flex items-center gap-2.5 rounded-xl border border-foreground/15 bg-black px-4 py-2 text-white shadow-sm transition hover:bg-black/85 hover:scale-[1.01] dark:border-white/20"
      >
        <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M3.61 1.814L13.793 12 3.61 22.186a1.69 1.69 0 0 1-.428-1.132V2.946c0-.436.16-.834.428-1.132z" />
          <path fill="#34A853" d="M17.285 8.508L13.793 12l3.492 3.492 3.94-2.253c.704-.402.704-1.416 0-1.818l-3.94-2.913z" />
          <path fill="#FBBC04" d="M3.61 22.186L13.793 12l3.492 3.492-12.39 7.084a1.52 1.52 0 0 1-1.285-.39z" />
          <path fill="#EA4335" d="M17.285 8.508L4.895 1.424a1.52 1.52 0 0 0-1.285.39L13.793 12l3.492-3.492z" />
        </svg>
        <span className="flex flex-col text-left leading-tight">
          <span className="text-[10px] font-medium uppercase tracking-wide text-white/80">Get it on</span>
          <span className="text-sm font-semibold tracking-tight">Google Play</span>
        </span>
      </a>
    </div>
  );
}
