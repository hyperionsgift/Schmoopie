'use client';

import { cn } from '@/lib/utils';

interface SchmoopieLogoProps {
  className?: string;
}

export function SchmoopieLogo({ className }: SchmoopieLogoProps) {
  return (
    <div
      className={cn(
        'schmoopie-cta flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm',
        className
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" fill="none" className="h-[72%] w-[72%]">
        <path
          d="M44.5 19.8C42.6 15.2 37.5 12.5 31.4 12.5C23.5 12.5 18 16.8 18 23C18 29.4 23.6 31.8 31.2 33.4C38.4 35 41.5 36.8 41.5 41C41.5 45 37.5 48.1 31.4 48.1C25.3 48.1 21.1 45.2 19.3 41"
          stroke="currentColor"
          strokeWidth="7.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="46.8" cy="16.2" r="3" fill="currentColor" fillOpacity="0.9" />
      </svg>
    </div>
  );
}
