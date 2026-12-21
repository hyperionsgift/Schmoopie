'use client';

import { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import { useToast } from '@/hooks/use-toast';
import {
  buildGoogleCalendarQuickAddUrl,
  downloadIcsEvent,
  EVENT_CATEGORY_META,
  pushEventToGoogleCalendarApi,
  type CoupleEvent,
  type CoupleEventCategory,
  type EventDraft,
} from '@/lib/calendar-sync';
import { trackEvent } from '@/lib/analytics';
import { sendPartnerPushNotification } from '@/lib/notifications';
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
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  CalendarPlus,
  Download,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Store,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface VisitedVenueOption {
  key: string;
  name: string;
  subtitle: string;
  address?: string;
}

interface PlaceSearchResult {
  placeId: string;
  name: string;
  address: string;
  rating?: number | null;
  primaryType?: string | null;
}

interface EventEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialDraft?: Partial<EventDraft> | null;
  editingEvent?: CoupleEvent | null;
  /** When true, saves as a counter-proposal asking the partner to confirm the new time/date/venue */
  proposeMode?: boolean;
  onSaved?: (savedEvent: {
    id: string;
    title: string;
    startDate: Date;
    location?: string | null;
    wasProposal?: boolean;
  }) => void;
}

function defaultDateYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function EventEditorDialog({
  open,
  onOpenChange,
  initialDraft,
  editingEvent,
  proposeMode = false,
  onSaved,
}: EventEditorDialogProps) {
  const { user } = useUser();
  const { toast } = useToast();

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(defaultDateYmd());
  const [startTime, setStartTime] = useState('19:00');
  const [endTime, setEndTime] = useState('20:30');
  const [allDay, setAllDay] = useState(false);
  const [location, setLocation] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [venuePlaceId, setVenuePlaceId] = useState('');
  const [notes, setNotes] = useState('');
  const [proposalNote, setProposalNote] = useState('');
  const [category, setCategory] = useState<CoupleEventCategory>('date_night');
  const [alsoPushGoogle, setAlsoPushGoogle] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Visited venues dropdown & live local place search
  const [visitedVenues, setVisitedVenues] = useState<VisitedVenueOption[]>([]);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<PlaceSearchResult[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationStatus, setLocationStatus] = useState<string | null>(null);

  // Load couple's previously visited restaurants & bars when dialog opens
  useEffect(() => {
    if (!open || !user?.uid) return;
    let cancelled = false;

    const loadVisited = async () => {
      try {
        const [restSnap, cockSnap] = await Promise.all([
          getDocs(query(collection(db, 'restaurants'), where('visibleTo', 'array-contains', user.uid))),
          getDocs(query(collection(db, 'cocktails'), where('visibleTo', 'array-contains', user.uid))),
        ]);

        const map = new Map<string, VisitedVenueOption>();
        restSnap.docs.forEach((d) => {
          const data = d.data();
          const name = String(data.venueName || '').trim();
          if (!name) return;
          const sub = [data.locationCity, data.locationState].filter(Boolean).join(', ');
          map.set(name.toLowerCase(), {
            key: `rest-${d.id}`,
            name,
            subtitle: sub || 'Visited Restaurant',
            address: data.googlePlace?.formattedAddress || sub || undefined,
          });
        });

        cockSnap.docs.forEach((d) => {
          const data = d.data();
          const name = String(data.venueName || '').trim();
          if (!name || map.has(name.toLowerCase())) return;
          const sub = [data.locationCity, data.locationState].filter(Boolean).join(', ');
          map.set(name.toLowerCase(), {
            key: `bar-${d.id}`,
            name,
            subtitle: sub ? `${sub} · Bar` : 'Visited Bar',
            address: sub || undefined,
          });
        });

        if (!cancelled) {
          setVisitedVenues(
            Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
          );
        }
      } catch {
        // non-critical
      }
    };

    loadVisited();
    return () => {
      cancelled = true;
    };
  }, [open, user?.uid]);

  useEffect(() => {
    if (!open) return;
    setPlaceQuery('');
    setPlaceResults([]);
    setProposalNote('');

    if (editingEvent) {
      const start = editingEvent.startAt?.toDate?.() || new Date();
      const end = editingEvent.endAt?.toDate?.() || new Date(start.getTime() + 90 * 60 * 1000);
      setTitle(editingEvent.title || '');
      setDate(
        `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(
          start.getDate()
        ).padStart(2, '0')}`
      );
      setStartTime(
        `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`
      );
      setEndTime(
        `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`
      );
      setAllDay(Boolean(editingEvent.allDay));
      setLocation(editingEvent.location || '');
      setVenueAddress(editingEvent.venueAddress || '');
      setVenuePlaceId(editingEvent.venuePlaceId || '');
      setNotes(editingEvent.notes || '');
      setCategory(editingEvent.category || 'date_night');
      setAlsoPushGoogle(false);
    } else if (initialDraft) {
      setTitle(initialDraft.title || '');
      setDate(initialDraft.date || defaultDateYmd());
      setStartTime(initialDraft.startTime || '19:00');
      setEndTime(initialDraft.endTime || '20:30');
      setAllDay(Boolean(initialDraft.allDay));
      setLocation(initialDraft.location || '');
      setVenueAddress('');
      setVenuePlaceId('');
      setNotes(initialDraft.notes || '');
      setCategory(initialDraft.category || 'date_night');
      setAlsoPushGoogle(false);
    } else {
      setTitle('');
      setDate(defaultDateYmd());
      setStartTime('19:00');
      setEndTime('20:30');
      setAllDay(false);
      setLocation('');
      setVenueAddress('');
      setVenuePlaceId('');
      setNotes('');
      setCategory('date_night');
      setAlsoPushGoogle(false);
    }
  }, [open, editingEvent, initialDraft]);

  const handleRequestLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationStatus('Location is not supported in this browser.');
      return;
    }
    setIsLocating(true);
    setLocationStatus('Requesting location permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocationStatus('Using your current location for nearby venues.');
        setIsLocating(false);
      },
      (err) => {
        setLocationStatus(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied — you can still search by city or venue name.'
            : 'Could not determine location — search by name or city instead.'
        );
        setIsLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const handleSearchPlaces = async () => {
    const q = placeQuery.trim();
    if (q.length < 2) return;
    const current = auth.currentUser;
    if (!current) return;

    setIsSearchingPlaces(true);
    try {
      const token = await current.getIdToken();
      const res = await fetch('/api/places/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          query: q,
          ...(userCoords ? { lat: userCoords.lat, lng: userCoords.lng } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not search places.');
      }
      setPlaceResults(data.places || []);
      if (!data.places || data.places.length === 0) {
        toast({ title: 'No places matched', description: 'Try adding a city name or typing the venue manually.' });
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Place Search Failed',
        description: err?.message || 'Try typing the venue name manually.',
      });
    } finally {
      setIsSearchingPlaces(false);
    }
  };

  const buildDates = () => {
    const [y, m, d] = date.split('-').map((n) => parseInt(n, 10));
    const [sh, sm] = startTime.split(':').map((n) => parseInt(n, 10));
    const [eh, em] = endTime.split(':').map((n) => parseInt(n, 10));

    const startDate = new Date(
      y || new Date().getFullYear(),
      (m || 1) - 1,
      d || 1,
      allDay ? 9 : sh || 0,
      allDay ? 0 : sm || 0,
      0
    );
    let endDate = new Date(
      y || new Date().getFullYear(),
      (m || 1) - 1,
      d || 1,
      allDay ? 17 : eh || 0,
      allDay ? 0 : em || 0,
      0
    );
    if (!allDay && endDate <= startDate) {
      endDate = new Date(startDate.getTime() + 90 * 60 * 1000);
    }
    return { startDate, endDate };
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      toast({ variant: 'destructive', title: 'Add a title for this event.' });
      return;
    }

    setIsSaving(true);
    try {
      const { startDate, endDate } = buildDates();
      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      const displayLocation = location.trim() || null;

      let googleCalendarEventId: string | null = editingEvent?.googleCalendarEventId || null;
      let googleCalendarHtmlLink: string | null = editingEvent?.googleCalendarHtmlLink || null;

      if (alsoPushGoogle) {
        try {
          const synced = await pushEventToGoogleCalendarApi({
            title: trimmedTitle,
            startDate,
            endDate,
            allDay,
            location: venueAddress || displayLocation,
            notes: notes.trim() || null,
          });
          googleCalendarEventId = synced.id;
          googleCalendarHtmlLink = synced.htmlLink;
          trackEvent('calendar_synced_google');
        } catch (syncErr: any) {
          toast({
            variant: 'destructive',
            title: 'Saved to Schmoopie (Google Sync Skipped)',
            description:
              syncErr?.message ||
              'You can still export to Google Calendar or .ics right from the event card.',
          });
        }
      }

      let savedId = editingEvent?.id || '';
      const myName = user.name || 'Schmoopie';

      if (editingEvent) {
        const updatePayload: Record<string, any> = {
          title: trimmedTitle,
          startAt: Timestamp.fromDate(startDate),
          endAt: Timestamp.fromDate(endDate),
          allDay,
          location: displayLocation,
          venueAddress: venueAddress.trim() || null,
          venuePlaceId: venuePlaceId || null,
          notes: notes.trim() || null,
          category,
          googleCalendarEventId,
          googleCalendarHtmlLink,
        };

        if (proposeMode && user.partnerUid) {
          updatePayload.rsvpStatus = 'counter_proposed';
          updatePayload.awaitingResponseFromUid = user.partnerUid;
          updatePayload.confirmedByUids = [user.uid];
          updatePayload.lastProposedByUid = user.uid;
          updatePayload.lastProposedByName = myName;
          updatePayload.proposalNote = proposalNote.trim() || null;
        }

        await updateDoc(doc(db, 'couple_events', editingEvent.id), updatePayload);

        if (proposeMode && user.partnerUid) {
          await addDoc(collection(db, 'notifications'), {
            recipientUid: user.partnerUid,
            senderUid: user.uid,
            senderName: myName,
            type: 'calendar_proposal',
            message: `${myName} proposed a new time/venue for "${trimmedTitle}"`,
            href: '/dashboard/calendar',
            read: false,
            createdAt: serverTimestamp(),
          }).catch(() => {});
          sendPartnerPushNotification({
            title: `${myName} proposed a change`,
            body: `New time or venue suggested for "${trimmedTitle}"`,
            href: '/dashboard/calendar',
          });
        }
      } else {
        const isPaired = Boolean(user.partnerUid);
        const ref = await addDoc(collection(db, 'couple_events'), {
          title: trimmedTitle,
          startAt: Timestamp.fromDate(startDate),
          endAt: Timestamp.fromDate(endDate),
          allDay,
          location: displayLocation,
          venueAddress: venueAddress.trim() || null,
          venuePlaceId: venuePlaceId || null,
          notes: notes.trim() || null,
          category,
          rsvpStatus: isPaired ? 'pending' : 'confirmed',
          awaitingResponseFromUid: isPaired ? user.partnerUid : null,
          confirmedByUids: [user.uid],
          lastProposedByUid: user.uid,
          lastProposedByName: myName,
          proposalNote: null,
          googleCalendarEventId,
          googleCalendarHtmlLink,
          sourceMessageId: initialDraft?.sourceMessageId || null,
          createdByUid: user.uid,
          createdByName: myName,
          visibleTo,
          coupleId: user.coupleId || null,
          createdAt: serverTimestamp(),
        });
        savedId = ref.id;
        trackEvent('calendar_event_created', { category, has_location: Boolean(displayLocation) });

        if (user.partnerUid) {
          await addDoc(collection(db, 'notifications'), {
            recipientUid: user.partnerUid,
            senderUid: user.uid,
            senderName: myName,
            type: 'calendar_invite',
            message: `${myName} invited you to "${trimmedTitle}" — tap to accept or suggest a new time!`,
            href: '/dashboard/calendar',
            read: false,
            createdAt: serverTimestamp(),
          }).catch(() => {});
          sendPartnerPushNotification({
            title: `Date Invite from ${myName} 💜`,
            body: `"${trimmedTitle}" — tap to confirm or suggest a new time/venue.`,
            href: '/dashboard/calendar',
          });
        }
      }

      toast({
        title: proposeMode
          ? 'New Time/Venue Proposed!'
          : editingEvent
            ? 'Event Updated!'
            : user.partnerUid
              ? 'Sent to Partner for Confirmation!'
              : 'Added to Couple Calendar!',
        description: proposeMode
          ? `Your updated plan for "${trimmedTitle}" was sent to your partner to confirm.`
          : googleCalendarEventId
            ? `"${trimmedTitle}" is saved and synced to your Google Calendar.`
            : `"${trimmedTitle}" is now on your shared calendar.`,
      });

      onSaved?.({
        id: savedId,
        title: trimmedTitle,
        startDate,
        location: displayLocation,
        wasProposal: proposeMode,
      });
      onOpenChange(false);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Save Event',
        description: err?.message || 'Please try again.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickGoogleOpen = () => {
    const { startDate, endDate } = buildDates();
    const url = buildGoogleCalendarQuickAddUrl({
      title: title.trim() || 'Schmoopie Date',
      startDate,
      endDate,
      allDay,
      location: venueAddress || location.trim() || null,
      notes: notes.trim() || null,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleQuickIcs = () => {
    const { startDate, endDate } = buildDates();
    downloadIcsEvent({
      title: title.trim() || 'Schmoopie Date',
      startDate,
      endDate,
      allDay,
      location: venueAddress || location.trim() || null,
      notes: notes.trim() || null,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-lg bg-card border-primary/25 shadow-2xl"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-headline text-2xl">
            {proposeMode ? (
              <RefreshCw className="h-5 w-5 text-primary" />
            ) : (
              <CalendarPlus className="h-5 w-5 text-primary" />
            )}
            {proposeMode
              ? 'Propose New Time, Date or Venue'
              : editingEvent
                ? 'Edit Event'
                : 'Plan & Invite Partner'}
          </DialogTitle>
          <DialogDescription>
            {proposeMode
              ? 'Adjust the date, time, or spot and send it right back to your partner to confirm.'
              : 'Your partner will be asked to confirm—or they can suggest a new time or place.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4 pt-1">
          <div className="space-y-1.5">
            <Label htmlFor="cal-title">What are you planning?</Label>
            <Input
              id="cal-title"
              placeholder="e.g., Lunch at Odd Duck, Movie Night, Weekend Getaway"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSaving}
              required
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(EVENT_CATEGORY_META) as CoupleEventCategory[]).map((key) => {
              const meta = EVENT_CATEGORY_META[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategory(key)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-xs font-medium transition',
                    category === key
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border/70 text-muted-foreground hover:text-foreground'
                  )}
                >
                  {meta.emoji} {meta.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cal-date">Date</Label>
              <Input
                id="cal-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={isSaving}
                required
              />
            </div>
            {!allDay && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="cal-start">Start</Label>
                  <Input
                    id="cal-start"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    disabled={isSaving}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cal-end">End</Label>
                  <Input
                    id="cal-end"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    disabled={isSaving}
                  />
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
            <span className="text-xs font-medium">All-day event</span>
            <Switch checked={allDay} onCheckedChange={setAllDay} disabled={isSaving} />
          </div>

          {/* Venue Picker: Visited Venues Dropdown + Local Google Places Search + Manual Input */}
          <div className="space-y-3 rounded-2xl border border-border/70 bg-background/40 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="cal-location" className="flex items-center gap-1.5 text-xs font-semibold">
                <MapPin className="h-3.5 w-3.5 text-primary" />
                Venue / Place (Optional)
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 rounded-full px-2.5 text-[11px] text-primary"
                onClick={handleRequestLocation}
                disabled={isLocating}
              >
                {isLocating ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : (
                  <LocateFixed className="h-3 w-3 mr-1" />
                )}
                {userCoords ? 'Location On' : 'Use My Location'}
              </Button>
            </div>

            {locationStatus && (
              <p className="text-[11px] text-muted-foreground">{locationStatus}</p>
            )}

            {/* Dropdown of previously visited restaurants & bars */}
            {visitedVenues.length > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <Store className="h-3 w-3" />
                  Pick from your visited spots:
                </span>
                <Select
                  value=""
                  onValueChange={(val) => {
                    const found = visitedVenues.find((v) => v.key === val);
                    if (found) {
                      setLocation(found.name);
                      setVenueAddress(found.address || '');
                      setVenuePlaceId('');
                    }
                  }}
                >
                  <SelectTrigger className="h-9 text-xs bg-card">
                    <SelectValue placeholder="Choose a visited restaurant or bar..." />
                  </SelectTrigger>
                  <SelectContent>
                    {visitedVenues.map((v) => (
                      <SelectItem key={v.key} value={v.key}>
                        {v.name} — {v.subtitle}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Local Google Places Search */}
            <div className="space-y-2">
              <span className="text-[11px] text-muted-foreground">
                Or search local venues:
              </span>
              <div className="flex gap-2">
                <Input
                  value={placeQuery}
                  onChange={(e) => setPlaceQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSearchPlaces();
                    }
                  }}
                  placeholder={
                    userCoords
                      ? 'Search nearby (e.g., sushi, coffee, cinema)...'
                      : 'Search venue + city (e.g., Odd Duck Milwaukee)...'
                  }
                  className="h-9 text-xs bg-card"
                  disabled={isSearchingPlaces}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 rounded-lg px-3 shrink-0"
                  onClick={handleSearchPlaces}
                  disabled={isSearchingPlaces || placeQuery.trim().length < 2}
                >
                  {isSearchingPlaces ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>

              {placeResults.length > 0 && (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {placeResults.map((p) => (
                    <button
                      key={p.placeId}
                      type="button"
                      onClick={() => {
                        setLocation(p.name);
                        setVenueAddress(p.address);
                        setVenuePlaceId(p.placeId);
                        setPlaceResults([]);
                        setPlaceQuery('');
                      }}
                      className="w-full text-left rounded-xl border border-border/70 bg-card px-3 py-2 hover:border-primary/50 hover:bg-muted/40 transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold truncate">{p.name}</p>
                        {p.rating && (
                          <Badge variant="secondary" className="text-[10px] py-0 gap-0.5 shrink-0">
                            <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                            {p.rating.toFixed(1)}
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {p.primaryType ? `${p.primaryType} · ` : ''}
                        {p.address}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Selected / Custom Venue Field */}
            <div className="space-y-1 pt-1 border-t border-border/50">
              <Input
                id="cal-location"
                placeholder="Selected venue or type any place (or leave blank)"
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                  setVenueAddress('');
                  setVenuePlaceId('');
                }}
                className="h-9 text-xs bg-card"
                disabled={isSaving}
              />
              {venueAddress && (
                <p className="text-[11px] text-muted-foreground truncate px-1">
                  {venueAddress}
                </p>
              )}
            </div>
          </div>

          {proposeMode && (
            <div className="space-y-1.5">
              <Label htmlFor="cal-proposal-note">Message to Partner (Optional)</Label>
              <Input
                id="cal-proposal-note"
                placeholder="e.g., How about 7:30 instead? Or let's try this spot!"
                value={proposalNote}
                onChange={(e) => setProposalNote(e.target.value)}
                disabled={isSaving}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="cal-notes">Event Notes (Optional)</Label>
            <Textarea
              id="cal-notes"
              placeholder="Reservation confirmation, outfit vibe, ideas..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-[60px] resize-none"
              disabled={isSaving}
            />
          </div>

          <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Post directly to Google Calendar
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Pushes this event out to your Google Calendar automatically.
                </p>
              </div>
              <Switch
                checked={alsoPushGoogle}
                onCheckedChange={setAlsoPushGoogle}
                disabled={isSaving}
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1 border-t border-border/50">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 rounded-full text-[11px]"
                onClick={handleQuickGoogleOpen}
              >
                <ExternalLink className="h-3 w-3 mr-1" />
                Open in Google Cal
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 rounded-full text-[11px]"
                onClick={handleQuickIcs}
              >
                <Download className="h-3 w-3 mr-1" />
                Apple / Outlook (.ics)
              </Button>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving} className="schmoopie-cta rounded-full px-6">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              {proposeMode
                ? 'Send Counter-Proposal'
                : editingEvent
                  ? 'Save Changes'
                  : user?.partnerUid
                    ? 'Send Invite & Save'
                    : 'Save Event'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
