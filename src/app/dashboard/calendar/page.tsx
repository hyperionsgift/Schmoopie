'use client';

import { useEffect, useMemo, useState } from 'react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  buildGoogleCalendarQuickAddUrl,
  downloadIcsEvent,
  EVENT_CATEGORY_META,
  pushEventToGoogleCalendarApi,
  type CoupleEvent,
} from '@/lib/calendar-sync';
import { EventEditorDialog } from '@/components/calendar/event-editor-dialog';
import { Calendar } from '@/components/ui/calendar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import {
  CalendarCheck2,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Heart,
  Loader2,
  MapPin,
  Pencil,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { differenceInCalendarDays, format, isSameDay, startOfDay } from 'date-fns';
import { cn } from '@/lib/utils';
import { trackEvent } from '@/lib/analytics';
import { sendPartnerPushNotification } from '@/lib/notifications';

interface SignificantDateItem {
  id: string;
  title: string;
  date: Timestamp;
}

export default function CoupleCalendarPage() {
  const { user, isLoading: isUserLoading } = useUser();
  const { toast } = useToast();

  const [events, setEvents] = useState<CoupleEvent[]>([]);
  const [milestones, setMilestones] = useState<SignificantDateItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<Date | undefined>(undefined);
  const [viewFilter, setViewFilter] = useState<'upcoming' | 'past'>('upcoming');
  const [syncingId, setSyncingId] = useState<string | null>(null);

  // Create / Edit / Counter-Propose Dialog
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CoupleEvent | null>(null);
  const [proposeMode, setProposeMode] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  useEffect(() => {
    if (isUserLoading || !user?.uid) {
      if (!isUserLoading) setIsLoading(false);
      return;
    }

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'couple_events'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as CoupleEvent))
            .sort(
              (a, b) =>
                (a.startAt?.toMillis?.() ?? 0) - (b.startAt?.toMillis?.() ?? 0)
            );
          setEvents(list);
          setIsLoading(false);
        },
        () => setIsLoading(false)
      )
    );

    if (user.coupleId) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'significant_dates'), where('coupleId', '==', user.coupleId)),
          (snap) => {
            setMilestones(
              snap.docs
                .map((d) => ({ id: d.id, ...d.data() } as SignificantDateItem))
                .filter((m) => m.date && typeof m.date.toDate === 'function')
            );
          },
          () => setMilestones([])
        )
      );
    } else {
      setMilestones([]);
    }

    return () => unsubs.forEach((u) => u());
  }, [user?.uid, user?.coupleId, isUserLoading]);

  const nowStart = startOfDay(new Date());

  const upcomingEvents = useMemo(
    () => events.filter((e) => (e.startAt?.toDate?.() ?? new Date(0)) >= nowStart),
    [events, nowStart]
  );

  const pastEvents = useMemo(
    () =>
      events
        .filter((e) => (e.startAt?.toDate?.() ?? new Date(0)) < nowStart)
        .reverse(),
    [events, nowStart]
  );

  const displayedEvents = useMemo(() => {
    const base = viewFilter === 'upcoming' ? upcomingEvents : pastEvents;
    if (!selectedDay) return base;
    return events.filter((e) => {
      const d = e.startAt?.toDate?.();
      return d ? isSameDay(d, selectedDay) : false;
    });
  }, [viewFilter, upcomingEvents, pastEvents, selectedDay, events]);

  const upcomingMilestones = useMemo(() => {
    const today = new Date();
    const todayStart = startOfDay(today);
    return milestones
      .map((m) => {
        const raw = m.date.toDate();
        let next = new Date(today.getFullYear(), raw.getMonth(), raw.getDate());
        if (next < todayStart) {
          next = new Date(today.getFullYear() + 1, raw.getMonth(), raw.getDate());
        }
        const years = next.getFullYear() - raw.getFullYear();
        return {
          ...m,
          nextDate: next,
          daysUntil: differenceInCalendarDays(next, todayStart),
          years,
        };
      })
      .sort((a, b) => a.daysUntil - b.daysUntil);
  }, [milestones]);

  const highlightedDates = useMemo(() => {
    const dates: Date[] = [];
    events.forEach((e) => {
      const d = e.startAt?.toDate?.();
      if (d) dates.push(d);
    });
    upcomingMilestones.forEach((m) => dates.push(m.nextDate));
    return dates;
  }, [events, upcomingMilestones]);

  const handleSyncToGoogle = async (ev: CoupleEvent) => {
    setSyncingId(ev.id);
    try {
      const startDate = ev.startAt.toDate();
      const endDate = ev.endAt?.toDate?.() || null;
      const synced = await pushEventToGoogleCalendarApi({
        title: ev.title,
        startDate,
        endDate,
        allDay: ev.allDay,
        location: ev.location,
        notes: ev.notes,
      });
      await updateDoc(doc(db, 'couple_events', ev.id), {
        googleCalendarEventId: synced.id,
        googleCalendarHtmlLink: synced.htmlLink,
      });
      trackEvent('calendar_synced_google');
      toast({
        title: 'Posted to Google Calendar!',
        description: `"${ev.title}" is now on your Google Calendar.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Google Calendar Sync Failed',
        description:
          err?.message || 'Try using the Quick Add link or .ics download instead.',
      });
    } finally {
      setSyncingId(null);
    }
  };

  const handleAcceptEvent = async (ev: CoupleEvent) => {
    if (!user?.uid) return;
    setConfirmingId(ev.id);
    try {
      await updateDoc(doc(db, 'couple_events', ev.id), {
        rsvpStatus: 'confirmed',
        awaitingResponseFromUid: null,
        confirmedByUids: arrayUnion(user.uid),
      });
      if (user.partnerUid) {
        const senderLabel = user.name || 'Schmoopie';
        await addDoc(collection(db, 'notifications'), {
          recipientUid: user.partnerUid,
          senderUid: user.uid,
          senderName: senderLabel,
          type: 'calendar_rsvp',
          message: `confirmed "${ev.title}"!`,
          link: '/dashboard/calendar',
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
        sendPartnerPushNotification({
          title: `${senderLabel} confirmed your date 💜`,
          body: `"${ev.title}" is officially on the calendar!`,
          href: '/dashboard/calendar',
        });
      }
      toast({
        title: 'Date Confirmed!',
        description: `You confirmed "${ev.title}". Tap Push to Google Cal or .ics anytime to add it to your outside calendar.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Confirm',
        description: err?.message || 'Please try again.',
      });
    } finally {
      setConfirmingId(null);
    }
  };

  const handleDelete = async (ev: CoupleEvent) => {
    try {
      await deleteDoc(doc(db, 'couple_events', ev.id));
      toast({ title: 'Event Removed', description: `"${ev.title}" was deleted.` });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Delete',
        description: err?.message || 'Please try again.',
      });
    }
  };

  const selectedDateDraft = useMemo(() => {
    if (!selectedDay) return null;
    return {
      date: `${selectedDay.getFullYear()}-${String(selectedDay.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(selectedDay.getDate()).padStart(2, '0')}`,
    };
  }, [selectedDay]);

  return (
    <main className="flex-1 p-4 md:p-8 max-w-6xl w-full mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl sm:text-4xl font-bold tracking-tight flex items-center gap-2.5">
            <CalendarDays className="h-7 w-7 text-primary" />
            {user?.partnerUid ? 'Our Calendar' : 'My Calendar'}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {user?.partnerUid
              ? 'Date nights, reservations, and milestones—kept clean here and pushed out to your personal calendar in one tap.'
              : 'Plans, reservations, and personal milestones—kept clean here and synced out to your outside calendar in one tap.'}
          </p>
        </div>

        <Button
          onClick={() => {
            setEditingEvent(null);
            setIsDialogOpen(true);
          }}
          className="schmoopie-cta rounded-full px-5 font-semibold shrink-0"
        >
          <CalendarPlus className="h-4 w-4 mr-1.5" />
          New Event
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[340px_1fr] items-start">
        {/* Left: Month Picker + Upcoming Anniversaries */}
        <div className="space-y-5">
          <Card className="schmoopie-glass rounded-3xl overflow-hidden">
            <CardContent className="p-3 flex flex-col items-center">
              <Calendar
                mode="single"
                selected={selectedDay}
                onSelect={(d) => setSelectedDay(d && selectedDay && isSameDay(d, selectedDay) ? undefined : d)}
                modifiers={{ hasEvent: highlightedDates }}
                modifiersClassNames={{
                  hasEvent:
                    'relative after:content-[""] after:absolute after:bottom-1 after:left-1/2 after:-translate-x-1/2 after:h-1.5 after:w-1.5 after:rounded-full after:bg-primary font-bold',
                }}
                className="rounded-2xl"
              />
              {selectedDay && (
                <div className="w-full px-3 pb-2 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    Filtering: <strong>{format(selectedDay, 'MMM d, yyyy')}</strong>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-xs"
                    onClick={() => setSelectedDay(undefined)}
                  >
                    Clear
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="schmoopie-glass rounded-3xl">
            <CardHeader className="pb-3">
              <CardTitle className="font-headline text-lg flex items-center gap-2">
                <Heart className="h-4 w-4 text-primary fill-primary/20" />
                Anniversaries &amp; Milestones
              </CardTitle>
              <CardDescription className="text-xs">
                Manage annual milestones in Account Settings.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {upcomingMilestones.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No milestones added yet. Add your anniversary or birthdays in Account Settings!
                </p>
              ) : (
                upcomingMilestones.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-border/60 bg-background/40 p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{m.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {format(m.nextDate, 'MMM d, yyyy')}
                        {m.years > 0 ? ` · Year ${m.years}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant="secondary" className="rounded-full text-[11px] tabular-nums">
                        {m.daysUntil === 0 ? 'Today!' : `${m.daysUntil}d`}
                      </Badge>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 rounded-full"
                        title="Download .ics"
                        onClick={() =>
                          downloadIcsEvent({
                            id: m.id,
                            title: m.title,
                            startDate: m.nextDate,
                            allDay: true,
                          })
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Event Agenda */}
        <div className="space-y-4">
          {!selectedDay && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setViewFilter('upcoming')}
                className={cn(
                  'rounded-full border px-4 py-1.5 text-xs font-semibold transition',
                  viewFilter === 'upcoming'
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border/70 text-muted-foreground hover:text-foreground'
                )}
              >
                Upcoming ({upcomingEvents.length})
              </button>
              <button
                type="button"
                onClick={() => setViewFilter('past')}
                className={cn(
                  'rounded-full border px-4 py-1.5 text-xs font-semibold transition',
                  viewFilter === 'past'
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border/70 text-muted-foreground hover:text-foreground'
                )}
              >
                Past ({pastEvents.length})
              </button>
            </div>
          )}

          {isLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-9 w-9 animate-spin text-primary" />
            </div>
          ) : displayedEvents.length === 0 ? (
            <Card className="schmoopie-glass rounded-3xl border-dashed">
              <CardContent className="py-14 text-center space-y-3">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <CalendarDays className="h-7 w-7" />
                </div>
                <h3 className="font-headline text-xl font-bold">
                  {selectedDay
                    ? `Nothing planned for ${format(selectedDay, 'MMM d')}`
                    : viewFilter === 'upcoming'
                      ? 'No upcoming plans yet'
                      : 'No past events yet'}
                </h3>
                <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                  Create a date night right here, or mention a date &amp; time in Chat and add it in one tap!
                </p>
                <Button
                  onClick={() => {
                    setEditingEvent(null);
                    setIsDialogOpen(true);
                  }}
                  size="sm"
                  className="schmoopie-cta rounded-full px-5"
                >
                  <CalendarPlus className="h-4 w-4 mr-1.5" />
                  Plan Something Together
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {displayedEvents.map((ev) => {
                const startDate = ev.startAt?.toDate?.() || new Date();
                const endDate = ev.endAt?.toDate?.() || null;
                const cat = EVENT_CATEGORY_META[ev.category] || EVENT_CATEGORY_META.date_night;
                const daysAway = differenceInCalendarDays(startDate, nowStart);

                return (
                  <Card key={ev.id} className="schmoopie-glass rounded-3xl overflow-hidden">
                    <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4">
                      {/* Date Pill */}
                      <div className="flex sm:flex-col items-center justify-center gap-1.5 sm:gap-0 rounded-2xl border border-primary/25 bg-primary/10 px-4 py-2 sm:w-20 sm:h-20 shrink-0 text-center">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                          {format(startDate, 'MMM')}
                        </span>
                        <span className="font-headline text-2xl font-bold leading-none tabular-nums">
                          {format(startDate, 'd')}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {format(startDate, 'EEE')}
                        </span>
                      </div>

                      {/* Event Body */}
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                              <Badge
                                variant="outline"
                                className={cn('rounded-full text-[10px] py-0', cat.badgeClass)}
                              >
                                {cat.emoji} {cat.label}
                              </Badge>
                              {daysAway >= 0 && daysAway <= 14 && (
                                <Badge variant="secondary" className="rounded-full text-[10px] py-0">
                                  {daysAway === 0
                                    ? 'Today'
                                    : daysAway === 1
                                      ? 'Tomorrow'
                                      : `In ${daysAway} days`}
                                </Badge>
                              )}
                              {ev.googleCalendarEventId && (
                                <Badge
                                  variant="outline"
                                  className="rounded-full text-[10px] py-0 border-emerald-500/35 text-emerald-500 gap-1"
                                >
                                  <CalendarCheck2 className="h-2.5 w-2.5" />
                                  In Google Cal
                                </Badge>
                              )}
                              {ev.rsvpStatus === 'confirmed' && (ev.confirmedByUids?.length || 0) >= 2 && (
                                <Badge
                                  variant="outline"
                                  className="rounded-full text-[10px] py-0 border-emerald-500/35 text-emerald-500 gap-1"
                                >
                                  <CheckCircle2 className="h-2.5 w-2.5" />
                                  Confirmed by Both
                                </Badge>
                              )}
                              {ev.awaitingResponseFromUid === user?.uid && (
                                <Badge className="rounded-full text-[10px] py-0 bg-amber-500/20 text-amber-500 border border-amber-500/40">
                                  {ev.rsvpStatus === 'counter_proposed'
                                    ? 'New Time/Venue Proposed'
                                    : 'Needs Your RSVP'}
                                </Badge>
                              )}
                              {ev.awaitingResponseFromUid &&
                                ev.awaitingResponseFromUid !== user?.uid && (
                                  <Badge variant="outline" className="rounded-full text-[10px] py-0 text-muted-foreground">
                                    Waiting on Partner
                                  </Badge>
                                )}
                            </div>
                            <h3 className="font-headline text-lg font-bold leading-snug">
                              {ev.title}
                            </h3>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-full"
                              onClick={() => {
                                setEditingEvent(ev);
                                setIsDialogOpen(true);
                              }}
                              title="Edit event"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-full text-muted-foreground hover:text-destructive"
                              onClick={() => handleDelete(ev)}
                              title="Delete event"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-primary/80" />
                            {ev.allDay
                              ? 'All day'
                              : `${format(startDate, 'h:mm a')}${endDate ? ` – ${format(endDate, 'h:mm a')}` : ''}`}
                          </span>
                          {ev.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-primary/80" />
                              {ev.location}
                            </span>
                          )}
                        </div>

                        {ev.notes && (
                          <p className="text-xs text-foreground/85 whitespace-pre-wrap leading-relaxed">
                            {ev.notes}
                          </p>
                        )}

                        {ev.proposalNote && ev.rsvpStatus === 'counter_proposed' && (
                          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
                            <span className="font-semibold text-amber-500">
                              {ev.lastProposedByName || 'Partner'} suggested:{' '}
                            </span>
                            <span className="text-foreground/90">{ev.proposalNote}</span>
                          </div>
                        )}

                        {/* Partner Accept / Counter-Propose Action Bar */}
                        {ev.awaitingResponseFromUid === user?.uid && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <Button
                              type="button"
                              size="sm"
                              className="schmoopie-cta h-8 rounded-full px-4 text-xs font-semibold"
                              disabled={confirmingId === ev.id}
                              onClick={() => handleAcceptEvent(ev)}
                            >
                              {confirmingId === ev.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                              )}
                              Accept &amp; Confirm
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 rounded-full px-3.5 text-xs"
                              onClick={() => {
                                setEditingEvent(ev);
                                setProposeMode(true);
                                setIsDialogOpen(true);
                              }}
                            >
                              <RefreshCw className="h-3.5 w-3.5 mr-1.5 text-primary" />
                              Propose New Time / Venue
                            </Button>
                          </div>
                        )}

                        {/* External Calendar Sync Actions */}
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50">
                          {ev.googleCalendarHtmlLink ? (
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              className="h-7 rounded-full text-[11px]"
                            >
                              <a
                                href={ev.googleCalendarHtmlLink}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <ExternalLink className="h-3 w-3 mr-1" />
                                View in Google Cal
                              </a>
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 rounded-full text-[11px]"
                              disabled={syncingId === ev.id}
                              onClick={() => handleSyncToGoogle(ev)}
                            >
                              {syncingId === ev.id ? (
                                <Loader2 className="h-3 w-3 animate-spin mr-1" />
                              ) : (
                                <Send className="h-3 w-3 mr-1 text-primary" />
                              )}
                              Push to Google Cal
                            </Button>
                          )}

                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            className="h-7 rounded-full text-[11px]"
                          >
                            <a
                              href={buildGoogleCalendarQuickAddUrl({
                                title: ev.title,
                                startDate,
                                endDate,
                                allDay: ev.allDay,
                                location: ev.location,
                                notes: ev.notes,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <ExternalLink className="h-3 w-3 mr-1" />
                              Quick Add Link
                            </a>
                          </Button>

                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 rounded-full text-[11px]"
                            onClick={() =>
                              downloadIcsEvent({
                                id: ev.id,
                                title: ev.title,
                                startDate,
                                endDate,
                                allDay: ev.allDay,
                                location: ev.location,
                                notes: ev.notes,
                              })
                            }
                          >
                            <Download className="h-3 w-3 mr-1" />
                            Apple / Outlook (.ics)
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <EventEditorDialog
        open={isDialogOpen}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) {
            setEditingEvent(null);
            setProposeMode(false);
          }
        }}
        initialDraft={!editingEvent ? selectedDateDraft : null}
        editingEvent={editingEvent}
        proposeMode={proposeMode}
      />
    </main>
  );
}
