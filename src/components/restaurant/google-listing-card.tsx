'use client';

import { useMemo, useState } from 'react';
import type { GooglePlaceListing } from '@/app/actions/google-places';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  CalendarCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Star,
  UtensilsCrossed,
} from 'lucide-react';

interface GoogleListingCardProps {
  listing: GooglePlaceListing;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  compact?: boolean;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function GoogleListingCard({
  listing,
  onRefresh,
  isRefreshing = false,
  compact = false,
}: GoogleListingCardProps) {
  const [showAllHours, setShowAllHours] = useState(false);
  const [showMap, setShowMap] = useState(false);

  const todayName = useMemo(() => WEEKDAYS[new Date().getDay()], []);

  const todayHours = useMemo(() => {
    if (!listing.weekdayDescriptions || listing.weekdayDescriptions.length === 0) return null;
    const match = listing.weekdayDescriptions.find((line) =>
      line.toLowerCase().startsWith(todayName.toLowerCase())
    );
    return match || listing.weekdayDescriptions[0];
  }, [listing.weekdayDescriptions, todayName]);

  const phoneHref = useMemo(() => {
    const raw = listing.internationalPhoneNumber || listing.nationalPhoneNumber;
    if (!raw) return null;
    const cleaned = raw.replace(/[^+\d]/g, '');
    return cleaned ? `tel:${cleaned}` : null;
  }, [listing.internationalPhoneNumber, listing.nationalPhoneNumber]);

  const mapEmbedUrl = useMemo(() => {
    const query = [listing.displayName, listing.formattedAddress]
      .filter(Boolean)
      .join(', ');
    if (!query) return null;
    return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  }, [listing.displayName, listing.formattedAddress]);

  const reservationHref =
    listing.reservationUrl || (listing.reservable ? listing.googleMapsUri : undefined);
  const reservationLabel = listing.reservationUrl
    ? listing.reservationProvider && listing.reservationProvider !== 'Website'
      ? `Reserve (${listing.reservationProvider})`
      : 'Reserve a Table'
    : listing.reservable
      ? 'Reserve on Google'
      : null;

  const isTemporarilyClosed = listing.businessStatus === 'CLOSED_TEMPORARILY';
  const isPermanentlyClosed = listing.businessStatus === 'CLOSED_PERMANENTLY';

  return (
    <Card className="schmoopie-glass rounded-2xl overflow-hidden">
      <CardHeader className={compact ? 'pb-3' : 'pb-4'}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2 font-headline text-lg">
                <MapPin className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate">Google Business Listing</span>
              </CardTitle>
              {listing.primaryTypeDisplayName && (
                <Badge variant="secondary" className="rounded-full text-[11px] font-medium">
                  {listing.primaryTypeDisplayName}
                </Badge>
              )}
              {isTemporarilyClosed && (
                <Badge variant="destructive" className="rounded-full text-[11px]">
                  Temporarily Closed
                </Badge>
              )}
              {isPermanentlyClosed && (
                <Badge variant="destructive" className="rounded-full text-[11px]">
                  Permanently Closed
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {typeof listing.rating === 'number' && (
                <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {listing.rating.toFixed(1)}
                  {typeof listing.userRatingCount === 'number' && (
                    <span className="font-normal text-muted-foreground">
                      ({listing.userRatingCount.toLocaleString()} Google reviews)
                    </span>
                  )}
                </span>
              )}
              {listing.priceLevel && (
                <span className="font-semibold text-foreground">{listing.priceLevel}</span>
              )}
            </div>
          </div>

          {onRefresh && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="shrink-0 rounded-full h-8 px-2.5 text-xs"
              title="Refresh Google listing info"
            >
              {isRefreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 mr-1" />
              )}
              Refresh
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Address */}
        {listing.formattedAddress && (
          <div className="flex items-start gap-2.5 text-sm">
            <MapPin className="h-4 w-4 shrink-0 text-muted-foreground mt-0.5" />
            <span className="text-foreground/90 leading-snug">{listing.formattedAddress}</span>
          </div>
        )}

        {/* Business Hours */}
        {todayHours && (
          <div className="rounded-xl border border-border/70 bg-background/40 p-3 space-y-2">
            <button
              type="button"
              onClick={() => setShowAllHours((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left text-sm"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Clock className="h-4 w-4 shrink-0 text-primary" />
                <span className="font-medium truncate">{todayHours}</span>
              </div>
              {listing.weekdayDescriptions && listing.weekdayDescriptions.length > 1 && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                  {showAllHours ? 'Hide hours' : 'All hours'}
                  {showAllHours ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </span>
              )}
            </button>

            {showAllHours && listing.weekdayDescriptions && (
              <ul className="space-y-1 border-t border-border/60 pt-2 text-xs">
                {listing.weekdayDescriptions.map((line) => {
                  const isToday = line.toLowerCase().startsWith(todayName.toLowerCase());
                  return (
                    <li
                      key={line}
                      className={
                        isToday
                          ? 'font-semibold text-primary'
                          : 'text-muted-foreground'
                      }
                    >
                      {line}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Quick Actions: Call, Menu, Reserve, Website, Directions */}
        <div className="flex flex-wrap gap-2">
          {phoneHref && listing.nationalPhoneNumber && (
            <Button asChild variant="outline" size="sm" className="rounded-full">
              <a href={phoneHref}>
                <Phone className="h-3.5 w-3.5 mr-1.5 text-primary" />
                {listing.nationalPhoneNumber}
              </a>
            </Button>
          )}

          {listing.menuUrl && (
            <Button asChild variant="outline" size="sm" className="rounded-full">
              <a href={listing.menuUrl} target="_blank" rel="noopener noreferrer">
                <UtensilsCrossed className="h-3.5 w-3.5 mr-1.5 text-primary" />
                Menu
                <ExternalLink className="h-3 w-3 ml-1 opacity-70" />
              </a>
            </Button>
          )}

          {reservationHref && reservationLabel && (
            <Button asChild size="sm" className="schmoopie-cta rounded-full">
              <a href={reservationHref} target="_blank" rel="noopener noreferrer">
                <CalendarCheck className="h-3.5 w-3.5 mr-1.5" />
                {reservationLabel}
                <ExternalLink className="h-3 w-3 ml-1 opacity-80" />
              </a>
            </Button>
          )}

          {listing.websiteUri && (
            <Button asChild variant="outline" size="sm" className="rounded-full">
              <a href={listing.websiteUri} target="_blank" rel="noopener noreferrer">
                <Globe className="h-3.5 w-3.5 mr-1.5" />
                Website
                <ExternalLink className="h-3 w-3 ml-1 opacity-70" />
              </a>
            </Button>
          )}

          {listing.googleMapsUri && (
            <Button asChild variant="outline" size="sm" className="rounded-full">
              <a href={listing.googleMapsUri} target="_blank" rel="noopener noreferrer">
                <Navigation className="h-3.5 w-3.5 mr-1.5" />
                Directions
                <ExternalLink className="h-3 w-3 ml-1 opacity-70" />
              </a>
            </Button>
          )}

          {!compact && mapEmbedUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-full"
              onClick={() => setShowMap((v) => !v)}
            >
              <MapIcon className="h-3.5 w-3.5 mr-1.5" />
              {showMap ? 'Hide Map' : 'Show Map'}
            </Button>
          )}
        </div>

        {/* Embedded Google Map */}
        {!compact && showMap && mapEmbedUrl && (
          <div className="overflow-hidden rounded-xl border border-border/80 bg-muted/30">
            <iframe
              title={`Google Map for ${listing.displayName}`}
              src={mapEmbedUrl}
              className="h-56 w-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
