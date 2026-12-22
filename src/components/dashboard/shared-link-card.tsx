'use client';

import { useState } from 'react';
import { ExternalLink, Globe, Play, Video, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export interface SharedLinkData {
  url: string;
  title: string;
  description?: string | null;
  imageUrl?: string | null;
  siteName?: string | null;
  domain?: string | null;
  kind?: 'video' | 'article';
  embedUrl?: string | null;
}

interface SharedLinkCardProps {
  link: SharedLinkData;
  onRemove?: () => void;
  compact?: boolean;
}

export function SharedLinkCard({ link, onRemove, compact = false }: SharedLinkCardProps) {
  const [isPlayingEmbed, setIsPlayingEmbed] = useState(false);

  const displayDomain =
    link.siteName ||
    link.domain ||
    (() => {
      try {
        return new URL(link.url).hostname.replace(/^www\./, '');
      } catch {
        return 'Shared Link';
      }
    })();

  const isVideo = link.kind === 'video' || Boolean(link.embedUrl);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/70 bg-background/60 transition hover:border-primary/40">
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          title="Remove link"
          className="absolute top-2 right-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {isPlayingEmbed && link.embedUrl ? (
        <div className="relative aspect-video w-full bg-black">
          <iframe
            src={link.embedUrl}
            title={link.title || 'Shared video'}
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      ) : link.imageUrl ? (
        <div className={compact ? 'relative aspect-[16/7] w-full bg-muted overflow-hidden' : 'relative aspect-[16/9] w-full bg-muted overflow-hidden'}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={link.imageUrl}
            alt={link.title || 'Shared preview'}
            className="h-full w-full object-cover"
          />
          {link.embedUrl && !onRemove && (
            <button
              type="button"
              onClick={() => setIsPlayingEmbed(true)}
              className="absolute inset-0 flex items-center justify-center bg-black/35 hover:bg-black/45 transition group"
              aria-label="Play video"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl transition-transform group-hover:scale-110">
                <Play className="h-6 w-6 fill-current ml-0.5" />
              </span>
            </button>
          )}
        </div>
      ) : null}

      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        className="block p-3.5 space-y-1.5 hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <Badge variant="secondary" className="rounded-full text-[10px] py-0 gap-1">
            {isVideo ? <Video className="h-3 w-3 text-primary" /> : <Globe className="h-3 w-3 text-primary" />}
            <span className="truncate max-w-[200px]">{displayDomain}</span>
          </Badge>
          <ExternalLink className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        </div>
        <p className="font-headline text-sm sm:text-base font-bold leading-snug line-clamp-2 text-foreground">
          {link.title || link.url}
        </p>
        {link.description && !compact && (
          <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
            {link.description}
          </p>
        )}
      </a>
    </div>
  );
}
