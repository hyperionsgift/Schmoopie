'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Star, Wine, Martini } from 'lucide-react';

interface RatingPickerProps {
  value: number;
  onChange: (value: number) => void;
  variant?: 'star' | 'wine' | 'cocktail';
  disabled?: boolean;
}

const LABELS: Record<number, string> = {
  0: 'Not rated',
  0.5: 'Skip it',
  1: 'Not for me',
  1.5: 'Meh',
  2: 'Okay',
  2.5: 'Decent',
  3: 'Good',
  3.5: 'Really good',
  4: 'Loved it',
  4.5: 'Amazing',
  5: 'All-time favorite',
};

export function RatingPicker({
  value,
  onChange,
  variant = 'star',
  disabled = false,
}: RatingPickerProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const activeValue = hovered ?? value;

  const Icon = variant === 'wine' ? Wine : variant === 'cocktail' ? Martini : Star;

  return (
    <div className="space-y-2">
      <div
        className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-muted/40 p-2"
        onMouseLeave={() => setHovered(null)}
      >
        {[1, 2, 3, 4, 5].map((index) => {
          const halfVal = index - 0.5;
          const fullVal = index;
          const isFull = activeValue >= fullVal;
          const isHalf = !isFull && activeValue >= halfVal;

          return (
            <div key={index} className="relative h-9 w-9 flex items-center justify-center">
              {/* Left half click target */}
              <button
                type="button"
                disabled={disabled}
                aria-label={`Rate ${halfVal} out of 5`}
                onMouseEnter={() => setHovered(halfVal)}
                onClick={() => onChange(halfVal)}
                className="absolute inset-y-0 left-0 w-1/2 z-10 cursor-pointer disabled:cursor-not-allowed"
              />
              {/* Right half click target */}
              <button
                type="button"
                disabled={disabled}
                aria-label={`Rate ${fullVal} out of 5`}
                onMouseEnter={() => setHovered(fullVal)}
                onClick={() => onChange(fullVal)}
                className="absolute inset-y-0 right-0 w-1/2 z-10 cursor-pointer disabled:cursor-not-allowed"
              />

              <div className="relative h-7 w-7 transition-transform duration-150 hover:scale-110">
                <Icon
                  className={cn(
                    'h-7 w-7 transition-colors',
                    isFull
                      ? 'text-amber-400 fill-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.45)]'
                      : 'text-muted-foreground/30'
                  )}
                />
                {isHalf && (
                  <div className="absolute inset-0 overflow-hidden w-1/2">
                    <Icon className="h-7 w-7 text-amber-400 fill-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.45)]" />
                  </div>
                )}
              </div>
            </div>
          );
        })}

        <div className="ml-2 flex items-center gap-2 border-l border-border/70 pl-3 pr-1">
          <span className="text-base font-bold tabular-nums text-foreground">
            {activeValue.toFixed(1)}
          </span>
          <span className="hidden sm:inline text-xs text-muted-foreground whitespace-nowrap">
            {LABELS[activeValue] ?? ''}
          </span>
        </div>
      </div>
    </div>
  );
}
