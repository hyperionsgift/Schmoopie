'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

interface UseScrollDirectionOptions {
  /** Minimum downward delta (px) required before hiding the nav. */
  hideThreshold?: number;
  /** Minimum upward delta (px) required before revealing the nav. */
  showThreshold?: number;
  /** Always keep nav visible when scrollY is above this top zone (px). */
  topZone?: number;
  /** Force nav visible (e.g., while a menu/drawer is open). */
  disabled?: boolean;
}

export function useScrollDirection({
  hideThreshold = 14,
  showThreshold = 8,
  topZone = 56,
  disabled = false,
}: UseScrollDirectionOptions = {}): boolean {
  const pathname = usePathname();
  const [isVisible, setIsVisible] = useState(true);
  const lastScrollY = useRef(0);
  const ticking = useRef(false);

  // Always reveal navigation on route change
  useEffect(() => {
    setIsVisible(true);
    lastScrollY.current = typeof window !== 'undefined' ? window.scrollY : 0;
  }, [pathname]);

  useEffect(() => {
    if (disabled) {
      setIsVisible(true);
      return;
    }

    lastScrollY.current = window.scrollY;

    const handleScroll = () => {
      if (ticking.current) return;
      ticking.current = true;

      window.requestAnimationFrame(() => {
        const currentY = Math.max(0, window.scrollY);
        const delta = currentY - lastScrollY.current;

        if (currentY <= topZone) {
          setIsVisible(true);
          lastScrollY.current = currentY;
        } else if (delta >= hideThreshold) {
          setIsVisible(false);
          lastScrollY.current = currentY;
        } else if (delta <= -showThreshold) {
          setIsVisible(true);
          lastScrollY.current = currentY;
        }

        ticking.current = false;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [hideThreshold, showThreshold, topZone, disabled]);

  return disabled ? true : isVisible;
}
