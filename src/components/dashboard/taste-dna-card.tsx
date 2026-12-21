'use client';

import Link from 'next/link';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ArrowRight,
  Gamepad2,
  GlassWater,
  MapPin,
  Sparkles,
  Utensils,
  Wine,
} from 'lucide-react';

export interface TasteDnaSummary {
  wineCount: number;
  cocktailCount: number;
  restaurantCount: number;
  checkinCount: number;
  gameCount: number;
  topTags: string[];
  topCities: string[];
  favoriteSpot?: string | null;
}

interface TasteDnaCardProps {
  summary: TasteDnaSummary;
  isPaired: boolean;
  onCheckIn?: () => void;
}

export function TasteDnaCard({ summary, isPaired, onCheckIn }: TasteDnaCardProps) {
  const totalLogged =
    summary.wineCount +
    summary.cocktailCount +
    summary.restaurantCount +
    summary.checkinCount +
    summary.gameCount;

  return (
    <Card className="schmoopie-glass rounded-3xl overflow-hidden">
      <CardHeader className="pb-2.5 flex flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-4 w-4 text-primary shrink-0" />
          <h2 className="font-headline text-base font-bold truncate">
            {isPaired ? 'Our Taste DNA' : 'My Taste DNA'}
          </h2>
        </div>
        <Badge variant="secondary" className="rounded-full text-[10px] tabular-nums shrink-0">
          {totalLogged} logged
        </Badge>
      </CardHeader>

      <CardContent className="space-y-3.5">
        {totalLogged === 0 ? (
          <p className="text-xs text-muted-foreground leading-relaxed">
            {isPaired
              ? 'Log wines, spots, check-ins, and game nights to build your shared Taste DNA.'
              : 'Do you! Check in at favorite spots or log wines, food, and movies—Schmoopie quietly builds your personal Taste DNA over time.'}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div className="rounded-2xl bg-background/50 border border-border/60 py-2 px-1">
                <Utensils className="h-3.5 w-3.5 mx-auto text-emerald-400 mb-0.5" />
                <p className="text-xs font-bold tabular-nums">{summary.restaurantCount}</p>
                <p className="text-[10px] text-muted-foreground">Spots</p>
              </div>
              <div className="rounded-2xl bg-background/50 border border-border/60 py-2 px-1">
                <MapPin className="h-3.5 w-3.5 mx-auto text-primary mb-0.5" />
                <p className="text-xs font-bold tabular-nums">{summary.checkinCount}</p>
                <p className="text-[10px] text-muted-foreground">Check-Ins</p>
              </div>
              <div className="rounded-2xl bg-background/50 border border-border/60 py-2 px-1">
                <Wine className="h-3.5 w-3.5 mx-auto text-rose-400 mb-0.5" />
                <p className="text-xs font-bold tabular-nums">
                  {summary.wineCount + summary.cocktailCount}
                </p>
                <p className="text-[10px] text-muted-foreground">Drinks</p>
              </div>
              <div className="rounded-2xl bg-background/50 border border-border/60 py-2 px-1">
                <Gamepad2 className="h-3.5 w-3.5 mx-auto text-amber-400 mb-0.5" />
                <p className="text-xs font-bold tabular-nums">{summary.gameCount}</p>
                <p className="text-[10px] text-muted-foreground">Games</p>
              </div>
            </div>

            {summary.topTags.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-muted-foreground">Top Vibes &amp; Tastes</p>
                <div className="flex flex-wrap gap-1.5">
                  {summary.topTags.slice(0, 6).map((tag) => (
                    <Badge
                      key={tag}
                      variant="secondary"
                      className="rounded-full text-[10px] py-0.5 bg-primary/10 text-primary border border-primary/20"
                    >
                      {tag}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {summary.topCities.length > 0 && (
              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <MapPin className="h-3 w-3 text-primary shrink-0" />
                <span className="truncate">Frequent areas: {summary.topCities.slice(0, 3).join(' · ')}</span>
              </p>
            )}
          </>
        )}

        <div className="flex flex-col gap-2 pt-1">
          {onCheckIn && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full text-xs w-full"
              onClick={onCheckIn}
            >
              <MapPin className="h-3.5 w-3.5 mr-1.5 text-primary" />
              Check In Somewhere
            </Button>
          )}

          {/* STRICTLY HIDDEN WHEN PAIRED */}
          {!isPaired && (
            <Button
              asChild
              size="sm"
              variant="ghost"
              className="rounded-full text-xs w-full text-primary hover:bg-primary/10 justify-between px-3"
            >
              <Link href="/dashboard/discover">
                <span className="inline-flex items-center gap-1.5">
                  <GlassWater className="h-3.5 w-3.5" />
                  Opt into Find My Schmoopie
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
