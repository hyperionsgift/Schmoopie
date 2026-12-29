import { auth } from '@/lib/firebase';
import {
  GoogleAuthProvider,
  linkWithPopup,
  reauthenticateWithPopup,
} from 'firebase/auth';
import type { Timestamp } from 'firebase/firestore';
import { isNativeMobileApp, openExternalInSystemBrowser } from '@/lib/mobile-app';

export type CoupleEventCategory =
  | 'date_night'
  | 'dining'
  | 'movie'
  | 'travel'
  | 'anniversary'
  | 'activity';

export type CoupleEventRsvpStatus = 'pending' | 'confirmed' | 'counter_proposed';

export interface CoupleEvent {
  id: string;
  title: string;
  startAt: Timestamp;
  endAt?: Timestamp | null;
  allDay?: boolean;
  location?: string | null;
  venueAddress?: string | null;
  venuePlaceId?: string | null;
  notes?: string | null;
  category: CoupleEventCategory;
  rsvpStatus?: CoupleEventRsvpStatus;
  awaitingResponseFromUid?: string | null;
  confirmedByUids?: string[];
  lastProposedByUid?: string | null;
  lastProposedByName?: string | null;
  proposalNote?: string | null;
  googleCalendarEventId?: string | null;
  googleCalendarHtmlLink?: string | null;
  sourceMessageId?: string | null;
  createdByUid: string;
  createdByName: string;
  visibleTo: string[];
  coupleId: string | null;
  createdAt?: Timestamp | null;
}

export interface EventDraft {
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  allDay: boolean;
  location: string;
  notes: string;
  category: CoupleEventCategory;
  sourceMessageId?: string | null;
}

export const EVENT_CATEGORY_META: Record<
  CoupleEventCategory,
  { label: string; emoji: string; badgeClass: string }
> = {
  date_night: {
    label: 'Date Night',
    emoji: '💜',
    badgeClass: 'bg-primary/15 text-primary border-primary/30',
  },
  dining: {
    label: 'Dining',
    emoji: '🍽️',
    badgeClass: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  },
  movie: {
    label: 'Movie / Show',
    emoji: '🎬',
    badgeClass: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
  },
  travel: {
    label: 'Getaway',
    emoji: '✈️',
    badgeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  },
  anniversary: {
    label: 'Milestone',
    emoji: '🥂',
    badgeClass: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  },
  activity: {
    label: 'Activity',
    emoji: '✨',
    badgeClass: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
  },
};

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
let cachedCalendarToken: { token: string; expiresAt: number } | null = null;

function formatUtcCompact(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function formatDateOnlyCompact(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function buildGoogleCalendarQuickAddUrl(event: {
  title: string;
  startDate: Date;
  endDate?: Date | null;
  allDay?: boolean;
  location?: string | null;
  notes?: string | null;
}): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
  });

  if (event.allDay) {
    const startStr = formatDateOnlyCompact(event.startDate);
    const nextDay = new Date(event.startDate);
    nextDay.setDate(nextDay.getDate() + 1);
    params.set('dates', `${startStr}/${formatDateOnlyCompact(nextDay)}`);
  } else {
    const end =
      event.endDate || new Date(event.startDate.getTime() + 90 * 60 * 1000);
    params.set('dates', `${formatUtcCompact(event.startDate)}/${formatUtcCompact(end)}`);
  }

  if (event.location) {
    params.set('location', event.location);
  }
  const details = [event.notes, 'Scheduled via Schmoopie (https://schmoopie.app)']
    .filter(Boolean)
    .join('\n\n');
  params.set('details', details);

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

export function downloadIcsEvent(event: {
  id?: string;
  title: string;
  startDate: Date;
  endDate?: Date | null;
  allDay?: boolean;
  location?: string | null;
  notes?: string | null;
}) {
  const uid = `${event.id || Date.now()}@schmoopie.app`;
  const now = formatUtcCompact(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Schmoopie//Shared Moments//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${now}`,
  ];

  if (event.allDay) {
    const nextDay = new Date(event.startDate);
    nextDay.setDate(nextDay.getDate() + 1);
    lines.push(`DTSTART;VALUE=DATE:${formatDateOnlyCompact(event.startDate)}`);
    lines.push(`DTEND;VALUE=DATE:${formatDateOnlyCompact(nextDay)}`);
  } else {
    const end =
      event.endDate || new Date(event.startDate.getTime() + 90 * 60 * 1000);
    lines.push(`DTSTART:${formatUtcCompact(event.startDate)}`);
    lines.push(`DTEND:${formatUtcCompact(end)}`);
  }

  lines.push(`SUMMARY:${escapeIcsText(event.title)}`);
  if (event.location) {
    lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  }
  const desc = [event.notes, 'Scheduled via Schmoopie (https://schmoopie.app)']
    .filter(Boolean)
    .join('\n\n');
  lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');

  if (isNativeMobileApp() && typeof window !== 'undefined') {
    const params = new URLSearchParams({
      title: event.title,
      start: event.startDate.toISOString(),
    });
    if (event.endDate) params.set('end', event.endDate.toISOString());
    if (event.allDay) params.set('allDay', '1');
    if (event.location) params.set('location', event.location);
    if (event.notes) params.set('notes', event.notes);
    openExternalInSystemBrowser(`${window.location.origin}/api/calendar/ics?${params.toString()}`);
    return;
  }

  const blob = new Blob([lines.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSlug = event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  a.href = url;
  a.download = `${safeSlug || 'schmoopie-event'}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function getGoogleCalendarAccessToken(): Promise<string> {
  if (cachedCalendarToken && Date.now() < cachedCalendarToken.expiresAt) {
    return cachedCalendarToken.token;
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to sync with Google Calendar.');
  }

  const provider = new GoogleAuthProvider();
  provider.addScope(CALENDAR_SCOPE);
  provider.setCustomParameters({ prompt: 'consent' });

  const hasGoogle = currentUser.providerData.some(
    (p) => p.providerId === 'google.com'
  );
  const result = hasGoogle
    ? await reauthenticateWithPopup(currentUser, provider)
    : await linkWithPopup(currentUser, provider);

  const cred = GoogleAuthProvider.credentialFromResult(result);
  if (!cred?.accessToken) {
    throw new Error('Could not obtain Google Calendar access permission.');
  }

  cachedCalendarToken = {
    token: cred.accessToken,
    expiresAt: Date.now() + 50 * 60 * 1000,
  };
  return cred.accessToken;
}

/**
 * Posts a Schmoopie Couple Event directly to the user's primary Google Calendar
 * via the Google Calendar v3 API (one-way outbound sync).
 */
export async function pushEventToGoogleCalendarApi(event: {
  title: string;
  startDate: Date;
  endDate?: Date | null;
  allDay?: boolean;
  location?: string | null;
  notes?: string | null;
}): Promise<{ id: string; htmlLink: string }> {
  if (isNativeMobileApp()) {
    const quickUrl = buildGoogleCalendarQuickAddUrl(event);
    openExternalInSystemBrowser(quickUrl);
    return { id: 'external-quick-add', htmlLink: quickUrl };
  }

  const token = await getGoogleCalendarAccessToken();
  const timeZone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago';

  const body: Record<string, unknown> = {
    summary: event.title,
    description: [event.notes, 'Scheduled via Schmoopie (https://schmoopie.app)']
      .filter(Boolean)
      .join('\n\n'),
  };

  if (event.location) {
    body.location = event.location;
  }

  if (event.allDay) {
    const startYmd = `${event.startDate.getFullYear()}-${String(
      event.startDate.getMonth() + 1
    ).padStart(2, '0')}-${String(event.startDate.getDate()).padStart(2, '0')}`;
    const nextDay = new Date(event.startDate);
    nextDay.setDate(nextDay.getDate() + 1);
    const endYmd = `${nextDay.getFullYear()}-${String(
      nextDay.getMonth() + 1
    ).padStart(2, '0')}-${String(nextDay.getDate()).padStart(2, '0')}`;
    body.start = { date: startYmd };
    body.end = { date: endYmd };
  } else {
    const end =
      event.endDate || new Date(event.startDate.getTime() + 90 * 60 * 1000);
    body.start = { dateTime: event.startDate.toISOString(), timeZone };
    body.end = { dateTime: end.toISOString(), timeZone };
  }

  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    if (res.status === 401 || res.status === 403) {
      cachedCalendarToken = null;
    }
    throw new Error(
      data?.error?.message ||
        'Could not post event to Google Calendar. Try the quick-add link instead.'
    );
  }

  return { id: String(data.id), htmlLink: String(data.htmlLink || '') };
}

/**
 * Lightweight, instant chat-message parser that detects when a couple talks about
 * meeting up or making plans (with or without a location) and returns a pre-filled EventDraft.
 */
export function detectPlanInMessage(
  rawText: string,
  referenceDate = new Date()
): EventDraft | null {
  const text = rawText.trim();
  if (text.length < 6) return null;
  const lower = text.toLowerCase();

  // Check if message has a time or date signal
  const weekdayNames = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  const shortDayRegex = /\b(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)\b/i;
  const fullDayRegex = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i;
  const relativeDayRegex = /\b(today|tonight|tomorrow|this weekend)\b/i;
  const monthDateRegex =
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i;
  const slashDateRegex = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/;
  const timeRegex = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b(noon|midnight)\b|\bat\s+(\d{1,2})(?::(\d{2}))?\b/i;

  const planKeywords =
    /\b(lunch|dinner|brunch|breakfast|coffee|drinks?|cocktails?|wine|movie|theater|cinema|date\s*night|meet|reservation|concert|show|game\s*night|hike|walk|picnic|trip|weekend|getaway|anniversary|birthday|hang\s*out|grab\s+a?\s*(?:bite|drink|coffee|lunch|dinner))\b/i;

  const hasDateSignal =
    relativeDayRegex.test(text) ||
    fullDayRegex.test(text) ||
    shortDayRegex.test(text) ||
    monthDateRegex.test(text) ||
    slashDateRegex.test(text);
  const hasTimeSignal = timeRegex.test(text);
  const hasPlanKeyword = planKeywords.test(text);

  // Need at least (date or time) + (plan keyword or both date & time) to auto-suggest
  if (!((hasDateSignal || hasTimeSignal) && (hasPlanKeyword || (hasDateSignal && hasTimeSignal)))) {
    return null;
  }

  // Resolve target date
  const target = new Date(referenceDate);
  target.setHours(0, 0, 0, 0);

  const relMatch = lower.match(relativeDayRegex);
  const fullDayMatch = lower.match(fullDayRegex);
  const monthMatch = text.match(monthDateRegex);
  const slashMatch = text.match(slashDateRegex);

  if (monthMatch) {
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const mIdx = months.indexOf(monthMatch[1].slice(0, 3).toLowerCase());
    const dayNum = parseInt(monthMatch[2], 10);
    if (mIdx >= 0 && dayNum >= 1 && dayNum <= 31) {
      target.setMonth(mIdx, dayNum);
      if (target < new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate())) {
        target.setFullYear(target.getFullYear() + 1);
      }
    }
  } else if (slashMatch) {
    const m = parseInt(slashMatch[1], 10) - 1;
    const d = parseInt(slashMatch[2], 10);
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      target.setMonth(m, d);
      if (slashMatch[3]) {
        const y = parseInt(slashMatch[3], 10);
        target.setFullYear(y < 100 ? 2000 + y : y);
      } else if (target < new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate())) {
        target.setFullYear(target.getFullYear() + 1);
      }
    }
  } else if (relMatch) {
    if (relMatch[1] === 'tomorrow') {
      target.setDate(target.getDate() + 1);
    } else if (relMatch[1] === 'this weekend') {
      const daysToSat = (6 - target.getDay() + 7) % 7 || 7;
      target.setDate(target.getDate() + daysToSat);
    }
  } else if (fullDayMatch) {
    const desiredDow = weekdayNames.indexOf(fullDayMatch[1]);
    if (desiredDow >= 0) {
      let diff = (desiredDow - target.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      target.setDate(target.getDate() + diff);
    }
  }

  // Resolve time
  let startHour = 19;
  let startMinute = 0;
  const tm = text.match(timeRegex);
  if (tm) {
    if (tm[4]?.toLowerCase() === 'noon') {
      startHour = 12;
      startMinute = 0;
    } else if (tm[4]?.toLowerCase() === 'midnight') {
      startHour = 0;
      startMinute = 0;
    } else if (tm[1]) {
      let h = parseInt(tm[1], 10);
      const m = tm[2] ? parseInt(tm[2], 10) : 0;
      const meridiem = tm[3]?.toLowerCase();
      if (meridiem === 'pm' && h < 12) h += 12;
      if (meridiem === 'am' && h === 12) h = 0;
      startHour = h;
      startMinute = m;
    } else if (tm[5]) {
      let h = parseInt(tm[5], 10);
      const m = tm[6] ? parseInt(tm[6], 10) : 0;
      if (h >= 1 && h <= 11 && !/\b(morning|breakfast|brunch)\b/i.test(text)) {
        if (h < 12 && (h <= 10 || /\b(dinner|tonight|evening|night|lunch)\b/i.test(text))) {
          if (h !== 12 && !(h >= 11 && /\blunch\b/i.test(text))) {
            h += 12;
          }
        }
      }
      startHour = Math.min(23, Math.max(0, h));
      startMinute = Math.min(59, Math.max(0, m));
    }
  } else if (/\b(lunch)\b/i.test(text)) {
    startHour = 12;
    startMinute = 30;
  } else if (/\b(brunch)\b/i.test(text)) {
    startHour = 11;
    startMinute = 0;
  } else if (/\b(breakfast|coffee)\b/i.test(text)) {
    startHour = 9;
    startMinute = 30;
  }

  const endTotalMins = Math.min(23 * 60 + 45, startHour * 60 + startMinute + 90);
  const endHour = Math.floor(endTotalMins / 60);
  const endMinute = endTotalMins % 60;

  // Optional location extraction ("at Odd Duck", "@ Harbor House")
  let location = '';
  const locMatch = text.match(
    /(?:\bat|@)\s+([A-Z][A-Za-z0-9'&.\- ]{1,36}?)(?=\s+(?:on|at|this|next|tomorrow|today|tonight|for|around|after|before|\d)|[?!.,]|$)/
  );
  if (locMatch?.[1]) {
    const candidate = locMatch[1].trim();
    if (!/^(noon|midnight|home|\d)/i.test(candidate)) {
      location = candidate;
    }
  }

  // Infer category & friendly title
  let category: CoupleEventCategory = 'date_night';
  let title = 'Date Night';
  if (/\b(lunch|dinner|brunch|breakfast|coffee|drinks?|cocktails?|wine|reservation)\b/i.test(text)) {
    category = 'dining';
    const mealWord = text.match(/\b(lunch|dinner|brunch|breakfast|coffee|drinks?|cocktails?|wine)\b/i)?.[1];
    const capMeal = mealWord ? mealWord.charAt(0).toUpperCase() + mealWord.slice(1).toLowerCase() : 'Dinner';
    title = location ? `${capMeal} at ${location}` : `${capMeal} Together`;
  } else if (/\b(movie|theater|cinema|show|concert)\b/i.test(text)) {
    category = 'movie';
    title = location ? `Movie at ${location}` : 'Movie Night';
  } else if (/\b(trip|getaway|flight|weekend)\b/i.test(text)) {
    category = 'travel';
    title = location ? `Trip to ${location}` : 'Weekend Getaway';
  } else if (/\b(anniversary|birthday)\b/i.test(text)) {
    category = 'anniversary';
    title = /\bbirthday\b/i.test(text) ? 'Birthday Celebration' : 'Anniversary';
  } else if (/\b(hike|walk|picnic|game\s*night)\b/i.test(text)) {
    category = 'activity';
    const actWord = text.match(/\b(hike|walk|picnic|game\s*night)\b/i)?.[1];
    title = actWord ? actWord.replace(/\b\w/g, (c) => c.toUpperCase()) : 'Couple Activity';
  } else if (location) {
    title = `Meet at ${location}`;
  }

  const dateYmd = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(target.getDate()).padStart(2, '0')}`;
  const startTime = `${String(startHour).padStart(2, '0')}:${String(startMinute).padStart(2, '0')}`;
  const endTime = `${String(endHour).padStart(2, '0')}:${String(endMinute).padStart(2, '0')}`;

  return {
    title,
    date: dateYmd,
    startTime,
    endTime,
    allDay: false,
    location,
    notes: text,
    category,
  };
}
