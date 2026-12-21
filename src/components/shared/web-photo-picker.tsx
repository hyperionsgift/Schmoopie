'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Check, ImageOff, Loader2, Search, Sparkles } from 'lucide-react';
import {
  searchWebImages,
  type ImageSearchCategory,
  type WebImageCandidate,
} from '@/app/actions/image-search';
import { cn } from '@/lib/utils';

interface WebPhotoPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialQuery: string;
  category: ImageSearchCategory;
  mode: 'prompt-on-save' | 'pick';
  isSaving?: boolean;
  onAccept: (imageUrl: string) => void | Promise<void>;
  onSkip?: () => void | Promise<void>;
}

export function WebPhotoPicker({
  open,
  onOpenChange,
  initialQuery,
  category,
  mode,
  isSaving = false,
  onAccept,
  onSkip,
}: WebPhotoPickerProps) {
  const [query, setQuery] = useState(initialQuery);
  const [images, setImages] = useState<WebImageCandidate[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [failedUrls, setFailedUrls] = useState<Set<string>>(new Set());
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [provider, setProvider] = useState<'google' | 'openverse-wiki'>('openverse-wiki');

  const runSearch = useCallback(
    async (searchText: string) => {
      const trimmed = searchText.trim();
      if (!trimmed) {
        setImages([]);
        setHasSearched(true);
        return;
      }
      setIsSearching(true);
      setFailedUrls(new Set());
      setSelectedIndex(0);
      try {
        const res = await searchWebImages({ query: trimmed, category });
        setImages(res.images);
        setProvider(res.provider);
      } catch (err) {
        console.error('Web image search failed:', err);
        setImages([]);
      } finally {
        setIsSearching(false);
        setHasSearched(true);
      }
    },
    [category]
  );

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
      setHasSearched(false);
      runSearch(initialQuery);
    }
  }, [open, initialQuery, runSearch]);

  const validImages = images.filter((img) => !failedUrls.has(img.url));
  const activeImage = validImages[selectedIndex] ?? validImages[0] ?? null;

  const handleImageError = (url: string) => {
    setFailedUrls((prev) => {
      const next = new Set(prev);
      next.add(url);
      return next;
    });
    setSelectedIndex(0);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !isSaving && onOpenChange(nextOpen)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-headline text-xl">
            <Sparkles className="h-5 w-5 text-primary" />
            {mode === 'prompt-on-save'
              ? 'Use a photo from the web?'
              : 'Find a photo from the web'}
          </DialogTitle>
          <DialogDescription>
            {mode === 'prompt-on-save'
              ? "You didn't upload a photo. Accept a match below to save it permanently to your catalog, or skip."
              : 'Search for a photo and accept one to attach it before saving.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Refine photo search..."
              className="pl-9"
              disabled={isSearching || isSaving}
            />
          </div>
          <Button type="submit" variant="secondary" disabled={isSearching || isSaving || !query.trim()}>
            {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Search'}
          </Button>
        </form>

        <div className="space-y-3">
          {isSearching ? (
            <div className="flex h-60 flex-col items-center justify-center gap-2 rounded-lg border bg-muted/30">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Searching for photos...</p>
            </div>
          ) : activeImage ? (
            <>
              <div className="relative flex h-60 w-full items-center justify-center overflow-hidden rounded-lg border bg-muted/20">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeImage.url}
                  alt={activeImage.title}
                  className="max-h-full max-w-full object-contain"
                  onError={() => handleImageError(activeImage.url)}
                />
                <Badge
                  variant="secondary"
                  className="absolute bottom-2 right-2 bg-background/85 backdrop-blur-sm text-xs"
                >
                  {activeImage.source}
                </Badge>
              </div>
              <p className="truncate text-xs text-muted-foreground" title={activeImage.title}>
                {activeImage.title}
              </p>

              {validImages.length > 1 && (
                <div className="grid grid-cols-6 gap-2">
                  {validImages.map((img, idx) => {
                    const isSelected = img.url === activeImage.url;
                    return (
                      <button
                        key={img.url}
                        type="button"
                        onClick={() => setSelectedIndex(idx)}
                        disabled={isSaving}
                        className={cn(
                          'relative aspect-square overflow-hidden rounded-md border-2 bg-muted/30 transition-all',
                          isSelected
                            ? 'border-primary ring-2 ring-primary/30'
                            : 'border-transparent hover:border-muted-foreground/40'
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.thumbnailUrl}
                          alt={img.title}
                          className="h-full w-full object-cover"
                          onError={() => handleImageError(img.url)}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : hasSearched ? (
            <div className="flex h-52 flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/20 px-4 text-center">
              <ImageOff className="h-10 w-10 text-muted-foreground/60" />
              <p className="text-sm font-medium">No matching photos found</p>
              <p className="text-xs text-muted-foreground">
                Try simplifying the search above (e.g., just the wine, cocktail, or venue name)
                {provider === 'openverse-wiki' ? '.' : '.'}
              </p>
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
          {mode === 'prompt-on-save' && onSkip ? (
            <Button
              type="button"
              variant="ghost"
              onClick={onSkip}
              disabled={isSaving}
            >
              Save Without Photo
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
          )}

          <Button
            type="button"
            disabled={!activeImage || isSearching || isSaving}
            onClick={() => activeImage && onAccept(activeImage.url)}
          >
            {isSaving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving Photo...
              </>
            ) : (
              <>
                <Check className="mr-2 h-4 w-4" />
                {mode === 'prompt-on-save' ? 'Accept & Save' : 'Use This Photo'}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
