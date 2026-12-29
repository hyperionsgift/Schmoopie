import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

function escapeIcsText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatUtcIcsDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  );
}

function formatAllDayIcsDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getFullYear() +
    pad(date.getMonth() + 1) +
    pad(date.getDate())
  );
}

/**
 * GET /api/calendar/ics
 * Serves a standard RFC 5545 text/calendar (.ics) file so iOS Safari / Apple Calendar
 * can natively import Couple Calendar events outside WKWebView.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const title = (searchParams.get('title') || 'Schmoopie Event').slice(0, 180);
  const startRaw = searchParams.get('start');
  const endRaw = searchParams.get('end');
  const allDay = searchParams.get('allDay') === '1';
  const location = (searchParams.get('location') || '').slice(0, 240);
  const notes = (searchParams.get('notes') || '').slice(0, 1000);

  const startDate = startRaw ? new Date(startRaw) : new Date();
  if (Number.isNaN(startDate.getTime())) {
    return NextResponse.json({ error: 'Invalid start date' }, { status: 400 });
  }
  const endDate =
    endRaw && !Number.isNaN(new Date(endRaw).getTime())
      ? new Date(endRaw)
      : new Date(startDate.getTime() + (allDay ? 86400_000 : 7200_000));

  const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}@schmoopie.app`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Schmoopie//Shared Moments//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatUtcIcsDate(new Date())}`,
  ];

  if (allDay) {
    lines.push(`DTSTART;VALUE=DATE:${formatAllDayIcsDate(startDate)}`);
    lines.push(`DTEND;VALUE=DATE:${formatAllDayIcsDate(endDate)}`);
  } else {
    lines.push(`DTSTART:${formatUtcIcsDate(startDate)}`);
    lines.push(`DTEND:${formatUtcIcsDate(endDate)}`);
  }

  lines.push(`SUMMARY:${escapeIcsText(title)}`);
  if (location) lines.push(`LOCATION:${escapeIcsText(location)}`);
  const desc = [notes, 'Scheduled via Schmoopie (https://schmoopie.app)']
    .filter(Boolean)
    .join('\n\n');
  lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');

  const safeSlug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

  return new NextResponse(lines.join('\r\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeSlug || 'schmoopie-event'}.ics"`,
      'Cache-Control': 'no-store',
    },
  });
}
