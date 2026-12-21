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
      <svg viewBox="0 0 64 64" fill="none" className="h-[74%] w-[74%]">
        <path
          d="M42.8 18.2C40.8 13.8 36.8 12.0 31.8 12.0C24.8 12.0 20.2 15.6 20.2 20.8C20.2 26.6 25.6 28.8 32.8 30.9C40.4 33.1 45.6 35.9 45.6 42.2C45.6 48.2 39.8 52.2 31.4 52.2C24.2 52.2 19.2 49.0 17.2 44.2"
          stroke="currentColor"
          strokeWidth="7.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M49.8 9.8L51.0 13.2L54.4 14.4L51.0 15.6L49.8 19.0L48.6 15.6L45.2 14.4L48.6 13.2Z"
          fill="currentColor"
          fillOpacity="0.95"
        />
      </svg>
    </div>
  );
}
