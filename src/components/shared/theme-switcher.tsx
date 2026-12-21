'use client';

import { Check, Palette } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SCHMOOPIE_THEMES, useTheme } from '@/context/theme-context';

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  const active = SCHMOOPIE_THEMES.find((t) => t.id === theme) ?? SCHMOOPIE_THEMES[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-9 w-9 sm:w-auto sm:gap-2 rounded-full border-border/80 bg-card/70 backdrop-blur-md p-0 sm:px-3 shrink-0"
          title="Switch theme"
        >
          <span className="hidden sm:flex items-center -space-x-1">
            {active.swatches.slice(0, 2).map((hex, i) => (
              <span
                key={i}
                className="h-3.5 w-3.5 rounded-full ring-1 ring-border"
                style={{ backgroundColor: hex }}
              />
            ))}
          </span>
          <span className="hidden md:inline text-xs font-medium">{active.name}</span>
          <Palette className="h-4 w-4 text-primary sm:h-3.5 sm:w-3.5 sm:text-muted-foreground md:hidden" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-xs uppercase tracking-wider text-muted-foreground">
          Choose Theme
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {SCHMOOPIE_THEMES.map((option) => {
          const isSelected = option.id === theme;
          return (
            <DropdownMenuItem
              key={option.id}
              onClick={() => setTheme(option.id)}
              className="flex items-start gap-3 py-2.5 cursor-pointer"
            >
              <div className="flex items-center -space-x-1 mt-0.5 shrink-0">
                {option.swatches.map((hex, i) => (
                  <span
                    key={i}
                    className="h-4 w-4 rounded-full ring-1 ring-border shadow-sm"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{option.name}</span>
                  {isSelected && <Check className="h-4 w-4 text-primary shrink-0" />}
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                  {option.tagline}
                </p>
              </div>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
