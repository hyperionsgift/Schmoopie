'use client';

import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Link2, Loader2, Search, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectedGif {
  url: string;
  previewUrl?: string;
  title?: string;
}

interface GifPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectGif: (gif: SelectedGif) => void;
}

const QUICK_CATEGORIES = [
  { label: 'Trending', query: '' },
  { label: 'Love ❤️', query: 'love' },
  { label: 'Miss You', query: 'miss you' },
  { label: 'Cheers 🥂', query: 'cheers wine' },
  { label: 'Date Night', query: 'date night' },
  { label: 'Laugh 😂', query: 'laughing' },
  { label: 'Hungry 🍕', query: 'hungry food' },
  { label: 'Celebrate 🎉', query: 'celebration' },
  { label: 'Aww 🥹', query: 'cute hug' },
  { label: 'Game Night', query: 'winning dance' },
];

export function GifPickerDialog({
  open,
  onOpenChange,
  onSelectGif,
}: GifPickerDialogProps) {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('');
  const [gifs, setGifs] = useState<Array<{ id: string; title: string; url: string; previewUrl: string }>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [customUrl, setCustomUrl] = useState('');

  useEffect(() => {
    if (!open) return;

    const effectiveQuery = query.trim() || activeCategory;
    let cancelled = false;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(
          `/api/gifs/search?q=${encodeURIComponent(effectiveQuery)}&limit=24`,
          { signal: controller.signal }
        );
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        const list = Array.isArray(data?.gifs) ? data.gifs : [];
        setGifs(list);
        if (list.length === 0) {
          setErrorMsg('No GIFs found for that search. Try another keyword or paste a GIF link below.');
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== 'AbortError') {
          setErrorMsg('Could not load GIFs right now. Try again or paste a GIF link.');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }, query.trim() ? 320 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, activeCategory]);

  const handleAttachCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customUrl.trim();
    if (!cleaned) return;
    const normalized = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    onSelectGif({ url: normalized, previewUrl: normalized, title: 'GIF' });
    setCustomUrl('');
    setShowUrlInput(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl bg-card border-primary/25 shadow-2xl">
        <DialogHeader>
          <DialogTitle className="font-headline text-xl flex items-center gap-2">
            <span className="inline-flex items-center justify-center rounded-lg bg-primary/15 px-2 py-0.5 text-xs font-extrabold tracking-wider text-primary border border-primary/30">
              GIF
            </span>
            Pick a GIF
          </DialogTitle>
          <DialogDescription>
            Search animated GIFs or tap a vibe below to add instant personality.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 pt-1">
          {/* Search Bar */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search GIFs (e.g., cheers, happy dance, love)..."
                className="pl-9 rounded-full bg-background/60 h-10"
                autoFocus
              />
            </div>
            <Button
              type="button"
              variant={showUrlInput ? 'secondary' : 'outline'}
              size="sm"
              className="rounded-full h-10 px-3 shrink-0 text-xs"
              onClick={() => setShowUrlInput((v) => !v)}
              title="Paste a direct GIF URL"
            >
              <Link2 className="h-3.5 w-3.5 mr-1.5 text-primary" />
              URL
            </Button>
          </div>

          {/* Optional Direct GIF URL input */}
          {showUrlInput && (
            <form
              onSubmit={handleAttachCustomUrl}
              className="flex items-center gap-2 rounded-2xl border border-primary/30 bg-primary/5 p-2"
            >
              <Input
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="Paste any direct .gif or .webp URL..."
                className="h-8 text-xs rounded-full bg-background/80"
              />
              <Button
                type="submit"
                size="sm"
                className="schmoopie-cta rounded-full h-8 px-3 text-xs shrink-0"
                disabled={!customUrl.trim()}
              >
                Use GIF
              </Button>
            </form>
          )}

          {/* Quick Vibe Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {QUICK_CATEGORIES.map((cat) => {
              const isSelected = !query.trim() && activeCategory === cat.query;
              return (
                <button
                  key={cat.label}
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setActiveCategory(cat.query);
                  }}
                  className={cn(
                    'shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition',
                    isSelected
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border/70 bg-background/40 text-muted-foreground hover:text-foreground hover:border-primary/40'
                  )}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Animated GIF Grid */}
          <div className="min-h-[260px] max-h-[380px] overflow-y-auto pr-1">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-16 gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <span>Finding GIFs...</span>
              </div>
            ) : errorMsg && gifs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center space-y-2 px-4">
                <Sparkles className="h-7 w-7 text-primary/50" />
                <p className="text-sm text-muted-foreground">{errorMsg}</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {gifs.map((gif) => (
                  <button
                    key={gif.id}
                    type="button"
                    onClick={() => {
                      onSelectGif({
                        url: gif.url,
                        previewUrl: gif.previewUrl,
                        title: gif.title,
                      });
                      onOpenChange(false);
                    }}
                    className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-border/60 bg-muted/40 focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={gif.previewUrl}
                      alt={gif.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white/90 backdrop-blur-sm">
                      GIF
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
