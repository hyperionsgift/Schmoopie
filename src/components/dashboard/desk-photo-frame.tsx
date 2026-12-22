'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  FolderHeart,
  Maximize2,
  Pause,
  Play,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface DeskFramePhoto {
  id: string;
  url: string;
  title: string;
  subtitle?: string;
  dateLabel?: string;
  href?: string;
}

interface DeskPhotoFrameProps {
  photos: DeskFramePhoto[];
  onExpandPhoto?: (url: string) => void;
}

/**
 * Desktop-only digital picture frame styled like a real framed display on a desk,
 * smoothly rotating through collected couple photos from Albums, Feed, and Moments.
 */
export function DeskPhotoFrame({ photos, onExpandPhoto }: DeskPhotoFrameProps) {
  const [index, setIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (photos.length <= 1 || isPaused) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % photos.length);
    }, 14000);
    return () => clearInterval(timer);
  }, [photos.length, isPaused]);

  useEffect(() => {
    if (index >= photos.length && photos.length > 0) {
      setIndex(0);
    }
  }, [index, photos.length]);

  const current = photos.length > 0 ? photos[index % photos.length] : null;

  const goPrev = () => {
    if (photos.length === 0) return;
    setIndex((prev) => (prev - 1 + photos.length) % photos.length);
  };

  const goNext = () => {
    if (photos.length === 0) return;
    setIndex((prev) => (prev + 1) % photos.length);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
          <Sparkles className="h-3 w-3 text-primary" />
          Our Picture Frame
        </span>
        {photos.length > 0 && (
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {(index % photos.length) + 1} / {photos.length}
          </span>
        )}
      </div>

      {/* Physical Desk Frame Bezel */}
      <div className="group relative rounded-[26px] p-[10px] bg-gradient-to-br from-stone-700/80 via-stone-900 to-stone-800/90 shadow-[0_22px_50px_-14px_rgba(0,0,0,0.65)] ring-1 ring-white/15">
        {/* Inner gallery mat */}
        <div className="rounded-[18px] p-[6px] bg-gradient-to-b from-stone-100/95 to-stone-200/90 dark:from-zinc-900 dark:to-zinc-950 shadow-inner">
          <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[13px] bg-muted/40">
            {current ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={current.id}
                  src={current.url}
                  alt={current.title}
                  onClick={() => onExpandPhoto?.(current.url)}
                  className="h-full w-full object-cover cursor-pointer animate-in fade-in duration-1000"
                />

                {/* Subtle glass sheen */}
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/75 via-transparent to-white/10"
                  aria-hidden="true"
                />

                {/* Hover Controls */}
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  {photos.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setIsPaused((p) => !p)}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md hover:bg-black/80"
                      title={isPaused ? 'Resume slideshow' : 'Pause slideshow'}
                    >
                      {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    </button>
                  )}
                  {onExpandPhoto && (
                    <button
                      type="button"
                      onClick={() => onExpandPhoto(current.url)}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md hover:bg-black/80"
                      title="View full photo"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={goPrev}
                      className="absolute left-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/80"
                      aria-label="Previous photo"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/80"
                      aria-label="Next photo"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </>
                )}

                {/* Museum Placard Caption */}
                <div className="absolute inset-x-0 bottom-0 p-3.5 text-white">
                  {current.href ? (
                    <Link href={current.href} className="block group/link">
                      <p className="font-headline text-sm font-bold leading-snug line-clamp-1 group-hover/link:underline">
                        {current.title}
                      </p>
                      <p className="text-[11px] text-white/80 line-clamp-1 mt-0.5">
                        {[current.subtitle, current.dateLabel].filter(Boolean).join(' · ')}
                      </p>
                    </Link>
                  ) : (
                    <>
                      <p className="font-headline text-sm font-bold leading-snug line-clamp-1">
                        {current.title}
                      </p>
                      <p className="text-[11px] text-white/80 line-clamp-1 mt-0.5">
                        {[current.subtitle, current.dateLabel].filter(Boolean).join(' · ')}
                      </p>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center space-y-3 bg-gradient-to-br from-primary/15 via-background to-accent/15">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Camera className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <p className="font-headline text-base font-bold">Your Digital Frame</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Photos you post or save to albums automatically rotate right here on your desk.
                  </p>
                </div>
                <Button asChild size="sm" variant="outline" className="rounded-full text-xs">
                  <Link href="/dashboard/albums">
                    <FolderHeart className="h-3.5 w-3.5 mr-1.5 text-primary" />
                    Open Photo Albums
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Tiny progress bar indicator for multi-photo rotation */}
        {photos.length > 1 && (
          <div className="mt-2 flex items-center justify-center gap-1 px-2">
            {photos.slice(0, 8).map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setIndex(idx)}
                aria-label={`Show photo ${idx + 1}`}
                className={cn(
                  'h-1 rounded-full transition-all',
                  index % Math.min(photos.length, 8) === idx
                    ? 'w-5 bg-primary'
                    : 'w-1.5 bg-white/30 hover:bg-white/60'
                )}
              />
            ))}
          </div>
        )}
      </div>

      {/* Desk stand shadow illusion */}
      <div
        className="mx-auto h-2 w-4/5 rounded-full bg-black/25 blur-md"
        aria-hidden="true"
      />
    </div>
  );
}
