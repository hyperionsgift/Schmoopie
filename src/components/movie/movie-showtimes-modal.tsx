'use client';

import { useEffect, useMemo, useState } from 'react';
import { addDays, format } from 'date-fns';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  Clock,
  ExternalLink,
  Film,
  Loader2,
  MapPin,
  MessageCircleHeart,
  Navigation,
  Phone,
  Search,
  Sparkles,
  Star,
  Ticket,
} from 'lucide-react';
import type {
  MovieTheaterInfo,
  NearbyTheater,
  TheaterShowtimesResult,
} from '@/app/actions/movie-theaters';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';

const LOCATION_STORAGE_KEY = 'schmoopie-theater-location';

interface MovieShowtimesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  movieTitle: string;
  theaterInfo?: MovieTheaterInfo | null;
}

export function MovieShowtimesModal({
  open,
  onOpenChange,
  movieTitle,
  theaterInfo,
}: MovieShowtimesModalProps) {
  const { user } = useUser();
  const { toast } = useToast();

  const dateOptions = useMemo(() => {
    const today = new Date();
    return [0, 1, 2, 3].map((offset) => {
      const dt = addDays(today, offset);
      return {
        iso: format(dt, 'yyyy-MM-dd'),
        label: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : format(dt, 'EEE, MMM d'),
        queryLabel: offset === 0 ? 'today' : format(dt, 'MMMM d'),
      };
    });
  }, []);

  const [selectedDateIso, setSelectedDateIso] = useState(dateOptions[0].iso);
  const [locationQuery, setLocationQuery] = useState('');
  const [theaters, setTheaters] = useState<NearbyTheater[]>([]);
  const [selectedTheater, setSelectedTheater] = useState<NearbyTheater | null>(null);
  const [isSearchingTheaters, setIsSearchingTheaters] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [theaterError, setTheaterError] = useState<string | null>(null);

  const [showtimesResult, setShowtimesResult] = useState<TheaterShowtimesResult | null>(null);
  const [isLoadingShowtimes, setIsLoadingShowtimes] = useState(false);
  const [isSendingToChat, setIsSendingToChat] = useState(false);

  const activeDate =
    dateOptions.find((d) => d.iso === selectedDateIso) || dateOptions[0];
  const displayTitle = theaterInfo?.canonicalTitle || movieTitle;

  // Restore saved location on open
  useEffect(() => {
    if (!open) return;
    setTheaterError(null);
    try {
      const saved = localStorage.getItem(LOCATION_STORAGE_KEY);
      if (saved && !locationQuery) {
        setLocationQuery(saved);
        runTextTheaterSearch(saved);
      }
    } catch {
      // Ignore storage access errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Load showtimes whenever a theater or date changes
  useEffect(() => {
    if (!open || !selectedTheater) {
      setShowtimesResult(null);
      return;
    }

    let cancelled = false;
    setIsLoadingShowtimes(true);

    fetch('/api/movies/showtimes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        movieTitle: displayTitle,
        theaterName: selectedTheater.name,
        theaterAddress: selectedTheater.address,
        theaterWebsite: selectedTheater.websiteUri,
        locationQuery: locationQuery || undefined,
        dateIso: activeDate.iso,
        dateLabel: activeDate.queryLabel,
      }),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error('Showtimes request failed');
        return (await r.json()) as TheaterShowtimesResult;
      })
      .then((res) => {
        if (!cancelled) setShowtimesResult(res);
      })
      .catch(() => {
        if (!cancelled) {
          setShowtimesResult({
            source: 'links-only',
            showtimes: [],
            links: {
              googleShowtimesUrl: `https://www.google.com/search?q=${encodeURIComponent(`${displayTitle} ${selectedTheater.name} showtimes ${activeDate.queryLabel}`)}`,
              fandangoUrl: `https://www.fandango.com/search?q=${encodeURIComponent(displayTitle)}&mode=all`,
              atomUrl: `https://www.atomtickets.com/search?query=${encodeURIComponent(displayTitle)}`,
              ...(selectedTheater.websiteUri ? { theaterWebsiteUrl: selectedTheater.websiteUri } : {}),
            },
            note: `Tap below to view live seat maps & buy tickets for ${displayTitle} at ${selectedTheater.name}.`,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingShowtimes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, selectedTheater, activeDate.iso, activeDate.queryLabel, displayTitle, locationQuery]);

  const runTextTheaterSearch = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) {
      setTheaterError('Enter a ZIP code or city to find nearby theaters.');
      return;
    }
    setIsSearchingTheaters(true);
    setTheaterError(null);
    try {
      localStorage.setItem(LOCATION_STORAGE_KEY, trimmed);
    } catch {
      // ignore
    }
    try {
      const response = await fetch('/api/movies/theaters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locationQuery: trimmed }),
      });
      const res = (await response.json().catch(() => ({}))) as {
        theaters?: NearbyTheater[];
        error?: string;
      };
      const found = Array.isArray(res.theaters) ? res.theaters : [];
      if (res.error) {
        setTheaterError(res.error);
        setTheaters([]);
        setSelectedTheater(null);
      } else {
        setTheaters(found);
        setSelectedTheater(found[0] ?? null);
        if (found.length === 0) {
          setTheaterError('No movie theaters found near that location. Try a nearby city or ZIP.');
        }
      }
    } catch {
      setTheaterError('Could not search theaters right now. Please try again.');
      setTheaters([]);
      setSelectedTheater(null);
    } finally {
      setIsSearchingTheaters(false);
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setTheaterError('Geolocation is not supported in this browser. Enter your ZIP code instead.');
      return;
    }
    setIsLocating(true);
    setTheaterError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const response = await fetch('/api/movies/theaters', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            }),
          });
          const res = (await response.json().catch(() => ({}))) as {
            theaters?: NearbyTheater[];
            error?: string;
          };
          const found = Array.isArray(res.theaters) ? res.theaters : [];
          if (res.error) {
            setTheaterError(res.error);
            setTheaters([]);
            setSelectedTheater(null);
          } else {
            setTheaters(found);
            setSelectedTheater(found[0] ?? null);
            if (found.length === 0) {
              setTheaterError('No theaters found within 15 miles. Try searching by city or ZIP.');
            }
          }
        } catch {
          setTheaterError('Could not search nearby theaters right now. Try entering your ZIP code.');
          setTheaters([]);
          setSelectedTheater(null);
        } finally {
          setIsLocating(false);
        }
      },
      () => {
        setTheaterError('Location permission denied. Enter your ZIP code or city below instead.');
        setIsLocating(false);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleShareToChat = async () => {
    if (!user?.uid || !user.partnerUid || !selectedTheater) return;
    setIsSendingToChat(true);
    try {
      const ticketLink =
        showtimesResult?.links.theaterWebsiteUrl ||
        showtimesResult?.links.googleShowtimesUrl ||
        selectedTheater.googleMapsUri ||
        '';
      const text = `🍿 Movie night idea: Let's see "${displayTitle}" at ${selectedTheater.name} (${activeDate.label})!${ticketLink ? `\nShowtimes & tickets: ${ticketLink}` : ''}`;

      await setDoc(doc(collection(db, 'messages')), {
        text,
        senderUid: user.uid,
        senderName: user.name || user.email || user.phoneNumber || 'Your partner',
        coupleId: user.coupleId ?? null,
        visibleTo: [user.uid, user.partnerUid],
        readBy: [user.uid],
        reactions: {},
        createdAt: serverTimestamp(),
      });

      toast({
        title: 'Sent to Couple Chat!',
        description: `Shared ${displayTitle} at ${selectedTheater.name} with your partner.`,
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'Could not share to chat',
      });
    } finally {
      setIsSendingToChat(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl bg-card border-primary/25 shadow-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            {theaterInfo?.status === 'in_theaters' && (
              <Badge className="schmoopie-cta rounded-full border-0 text-[11px]">
                <Sparkles className="h-3 w-3 mr-1" />
                In Theaters Now
              </Badge>
            )}
            {theaterInfo?.status === 'coming_soon' && (
              <Badge variant="secondary" className="rounded-full text-[11px]">
                <Calendar className="h-3 w-3 mr-1" />
                {theaterInfo.releaseDateLabel
                  ? `Opens ${theaterInfo.releaseDateLabel}`
                  : 'Coming Soon'}
              </Badge>
            )}
            {theaterInfo?.runtimeMinutes && (
              <Badge variant="outline" className="rounded-full text-[11px]">
                <Clock className="h-3 w-3 mr-1" />
                {theaterInfo.runtimeMinutes} min
              </Badge>
            )}
          </div>
          <DialogTitle className="font-headline text-2xl flex items-center gap-2">
            <Ticket className="h-5 w-5 text-primary shrink-0" />
            <span className="truncate">{displayTitle}</span>
          </DialogTitle>
          <DialogDescription>
            {theaterInfo?.overview ||
              'Pick a nearby theater, check showtimes, and grab tickets for date night.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 pt-2">
          {/* Date Picker */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              1. Pick a Day
            </p>
            <div className="flex flex-wrap gap-2">
              {dateOptions.map((d) => (
                <button
                  key={d.iso}
                  type="button"
                  onClick={() => setSelectedDateIso(d.iso)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                    selectedDateIso === d.iso
                      ? 'border-primary bg-primary/15 text-primary shadow-sm'
                      : 'border-border/80 bg-background/50 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Nearby Theater Finder */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              2. Find a Nearby Theater
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runTextTheaterSearch(locationQuery);
              }}
              className="flex flex-wrap sm:flex-nowrap gap-2"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full shrink-0 h-10 px-3.5"
                onClick={handleUseGps}
                disabled={isLocating || isSearchingTheaters}
              >
                {isLocating ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <MapPin className="h-4 w-4 mr-1.5 text-primary" />
                )}
                Near Me
              </Button>
              <Input
                value={locationQuery}
                onChange={(e) => setLocationQuery(e.target.value)}
                placeholder="Enter ZIP code or city (e.g., 53202 or Chicago)"
                className="flex-1 rounded-full h-10 bg-background/60"
              />
              <Button
                type="submit"
                size="sm"
                className="rounded-full h-10 px-4 shrink-0"
                disabled={isSearchingTheaters || isLocating}
              >
                {isSearchingTheaters ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Search className="h-4 w-4 mr-1.5" />
                    Search
                  </>
                )}
              </Button>
            </form>

            {theaterError && (
              <p className="text-xs text-destructive">{theaterError}</p>
            )}

            {theaters.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2 max-h-52 overflow-y-auto pr-1">
                {theaters.map((theater) => {
                  const isSelected = selectedTheater?.placeId === theater.placeId;
                  return (
                    <button
                      key={theater.placeId}
                      type="button"
                      onClick={() => setSelectedTheater(theater)}
                      className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? 'border-primary bg-primary/15 ring-1 ring-primary/40 shadow-sm'
                          : 'border-border/70 bg-background/40 hover:border-primary/40 hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex w-full items-start justify-between gap-2">
                        <p className="font-semibold text-sm leading-tight line-clamp-1">
                          {theater.name}
                        </p>
                        {typeof theater.distanceMiles === 'number' && (
                          <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                            {theater.distanceMiles} mi
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground line-clamp-1">
                        {theater.address}
                      </p>
                      {typeof theater.rating === 'number' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          {theater.rating.toFixed(1)}
                          {theater.userRatingCount
                            ? ` (${theater.userRatingCount.toLocaleString()})`
                            : ''}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Showtimes & Buy Tickets Panel */}
          {selectedTheater && (
            <div className="rounded-2xl border border-primary/30 bg-background/50 p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    3. Showtimes &amp; Tickets · {activeDate.label}
                  </p>
                  <h4 className="font-headline text-base font-bold mt-0.5">
                    {selectedTheater.name}
                  </h4>
                  <p className="text-xs text-muted-foreground">{selectedTheater.address}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {selectedTheater.phoneNumber && (
                    <Button asChild variant="ghost" size="sm" className="rounded-full h-8 px-2.5 text-xs">
                      <a href={`tel:${selectedTheater.phoneNumber.replace(/[^+\d]/g, '')}`}>
                        <Phone className="h-3.5 w-3.5 mr-1" />
                        Call
                      </a>
                    </Button>
                  )}
                  {selectedTheater.googleMapsUri && (
                    <Button asChild variant="ghost" size="sm" className="rounded-full h-8 px-2.5 text-xs">
                      <a href={selectedTheater.googleMapsUri} target="_blank" rel="noopener noreferrer">
                        <Navigation className="h-3.5 w-3.5 mr-1" />
                        Directions
                      </a>
                    </Button>
                  )}
                </div>
              </div>

              {isLoadingShowtimes ? (
                <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Checking live showtimes for {selectedTheater.name}...
                </div>
              ) : (
                <>
                  {showtimesResult && showtimesResult.showtimes.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">
                        Live Showtimes ({activeDate.label}):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {showtimesResult.showtimes.map((slot, idx) => (
                          <Button
                            key={`${slot.time}-${idx}`}
                            asChild
                            variant="outline"
                            size="sm"
                            className="rounded-xl border-primary/40 hover:bg-primary/15"
                          >
                            <a
                              href={
                                slot.ticketUrl ||
                                showtimesResult.links.theaterWebsiteUrl ||
                                showtimesResult.links.googleShowtimesUrl
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Clock className="h-3.5 w-3.5 mr-1.5 text-primary" />
                              <span className="font-semibold">{slot.time}</span>
                              {slot.format && slot.format !== 'Standard' && (
                                <span className="ml-1.5 text-[10px] text-muted-foreground">
                                  {slot.format}
                                </span>
                              )}
                            </a>
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  {showtimesResult?.note && (
                    <p className="text-xs text-muted-foreground">{showtimesResult.note}</p>
                  )}

                  {showtimesResult && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button asChild size="sm" className="schmoopie-cta rounded-full">
                        <a
                          href={showtimesResult.links.googleShowtimesUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Ticket className="h-3.5 w-3.5 mr-1.5" />
                          Showtimes &amp; Buy Tickets
                          <ExternalLink className="h-3 w-3 ml-1 opacity-80" />
                        </a>
                      </Button>

                      <Button asChild variant="outline" size="sm" className="rounded-full">
                        <a
                          href={showtimesResult.links.fandangoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Fandango
                          <ExternalLink className="h-3 w-3 ml-1 opacity-70" />
                        </a>
                      </Button>

                      <Button asChild variant="outline" size="sm" className="rounded-full">
                        <a
                          href={showtimesResult.links.atomUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Atom Tickets
                          <ExternalLink className="h-3 w-3 ml-1 opacity-70" />
                        </a>
                      </Button>

                      {showtimesResult.links.theaterWebsiteUrl && (
                        <Button asChild variant="outline" size="sm" className="rounded-full">
                          <a
                            href={showtimesResult.links.theaterWebsiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Film className="h-3.5 w-3.5 mr-1.5" />
                            Theater Box Office
                            <ExternalLink className="h-3 w-3 ml-1 opacity-70" />
                          </a>
                        </Button>
                      )}

                      {user?.partnerUid && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="rounded-full"
                          onClick={handleShareToChat}
                          disabled={isSendingToChat}
                        >
                          {isSendingToChat ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                          ) : (
                            <MessageCircleHeart className="h-3.5 w-3.5 mr-1.5 text-primary" />
                          )}
                          Share in Couple Chat
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Quick direct links even before picking a theater */}
          {!selectedTheater && (
            <div className="rounded-xl border border-dashed border-border/80 bg-background/30 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Search by ZIP/city or tap &ldquo;Near Me&rdquo; to pick a nearby theater.</span>
              <Button asChild variant="link" size="sm" className="h-auto p-0 text-xs">
                <a
                  href={`https://www.google.com/search?q=${encodeURIComponent(`${displayTitle} showtimes near me`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Quick Google Showtimes
                  <ExternalLink className="h-3 w-3 ml-1" />
                </a>
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
