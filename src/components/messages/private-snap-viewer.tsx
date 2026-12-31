'use client';

import { useEffect, useRef, useState } from 'react';
import { Flame, ShieldCheck, X } from 'lucide-react';
import { setAndroidSecureScreen } from '@/lib/mobile-app';

export interface ActivePrivateSnap {
  messageId: string;
  dataUrl: string;
  durationSeconds: number;
  senderName: string;
  caption?: string;
}

interface PrivateSnapViewerProps {
  snap: ActivePrivateSnap | null;
  onClose: () => void;
}

/**
 * Full-screen press-and-hold single-view viewer used on Android builds with native FLAG_SECURE
 * active (hardware screenshot + screen recording blocked).
 */
export function PrivateSnapViewer({ snap, onClose }: PrivateSnapViewerProps) {
  const [isHolding, setIsHolding] = useState(false);
  const [remainingMs, setRemainingMs] = useState(0);
  const [hasEverHeld, setHasEverHeld] = useState(false);
  const closedRef = useRef(false);

  const handleClose = () => {
    if (closedRef.current) return;
    closedRef.current = true;
    setIsHolding(false);
    setAndroidSecureScreen(false);
    onClose();
  };

  useEffect(() => {
    if (!snap) return;
    closedRef.current = false;
    setIsHolding(false);
    setHasEverHeld(false);
    setRemainingMs(snap.durationSeconds * 1000);
    setAndroidSecureScreen(true);

    const onVisibility = () => {
      if (document.hidden) {
        handleClose();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      setAndroidSecureScreen(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap?.messageId]);

  useEffect(() => {
    if (!snap || !isHolding) return;
    const interval = setInterval(() => {
      setRemainingMs((prev) => {
        const next = Math.max(0, prev - 100);
        if (next <= 0) {
          clearInterval(interval);
          setTimeout(() => handleClose(), 0);
        }
        return next;
      });
    }, 100);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap?.messageId, isHolding]);

  if (!snap) return null;

  const totalMs = snap.durationSeconds * 1000;
  const pct = totalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)) : 0;
  const secondsLeft = Math.ceil(remainingMs / 1000);

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-black text-white select-none touch-none"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={() => {
        setIsHolding(true);
        setHasEverHeld(true);
      }}
      onPointerUp={() => setIsHolding(false)}
      onPointerCancel={() => setIsHolding(false)}
      onPointerLeave={() => setIsHolding(false)}
    >
      {/* Top Bar */}
      <div className="relative z-20 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 bg-gradient-to-b from-black/80 to-transparent">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/25 text-primary">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{snap.senderName}</p>
            <p className="text-[11px] text-white/70">Single view · Protected</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center justify-center min-w-[2.25rem] rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold tabular-nums">
            {secondsLeft}s
          </span>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              handleClose();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 transition"
            aria-label="Close Private Snap"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Countdown Progress Line */}
      <div className="relative z-20 h-1 w-full bg-white/15">
        <div
          className="h-full bg-gradient-to-r from-violet-400 via-fuchsia-400 to-amber-300 transition-[width] duration-100 ease-linear"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Image Canvas (revealed ONLY while holding) */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden p-2">
        {isHolding ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={snap.dataUrl}
            alt="Private Snap"
            draggable={false}
            className="max-h-full max-w-full object-contain pointer-events-none select-none rounded-xl"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-4 px-8 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-violet-500/30 to-fuchsia-500/30 ring-1 ring-white/20 shadow-2xl">
              <Flame className="h-10 w-10 text-fuchsia-300" />
            </div>
            <div className="space-y-1.5">
              <p className="text-lg font-bold tracking-tight">
                {hasEverHeld ? 'Keep Holding to View' : 'Press & Hold to View'}
              </p>
              <p className="text-xs text-white/70 max-w-xs leading-relaxed">
                This Private Snap is screenshot-protected and permanently erased once closed or when the timer ends.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Optional Caption */}
      {isHolding && snap.caption && (
        <div className="relative z-20 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 bg-gradient-to-t from-black/85 to-transparent text-center">
          <p className="inline-block rounded-2xl bg-black/55 px-4 py-2 text-sm font-medium text-white backdrop-blur-md">
            {snap.caption}
          </p>
        </div>
      )}
    </div>
  );
}
