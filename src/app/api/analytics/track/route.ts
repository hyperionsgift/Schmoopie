import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

function detectDeviceType(ua: string): 'android_app' | 'mobile' | 'desktop' {
  const lower = ua.toLowerCase();
  if (lower.includes('schmoopieandroid') || (lower.includes('android') && lower.includes('; wv)'))) {
    return 'android_app';
  }
  if (/mobile|iphone|ipad|ipod|android/.test(lower)) {
    return 'mobile';
  }
  return 'desktop';
}

function decodeGeoHeader(val: string | null): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed === 'ZZ' || trimmed === 'unknown') return null;
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const rawPath = typeof body?.path === 'string' ? body.path.trim() : '/';
    // Strip query params and keep a clean bounded path
    const cleanPath = rawPath.split('?')[0].slice(0, 120) || '/';

    // Ignore internal admin pings
    if (cleanPath.startsWith('/admin') || cleanPath.startsWith('/api')) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const headers = request.headers;
    const country =
      decodeGeoHeader(headers.get('x-appengine-country')) ||
      decodeGeoHeader(headers.get('cf-ipcountry')) ||
      decodeGeoHeader(headers.get('x-vercel-ip-country')) ||
      decodeGeoHeader(headers.get('x-geo-country')) ||
      null;
    const region =
      decodeGeoHeader(headers.get('x-appengine-region')) ||
      decodeGeoHeader(headers.get('x-vercel-ip-country-region')) ||
      decodeGeoHeader(headers.get('x-geo-region')) ||
      null;
    const city =
      decodeGeoHeader(headers.get('x-appengine-city')) ||
      decodeGeoHeader(headers.get('x-vercel-ip-city')) ||
      decodeGeoHeader(headers.get('x-geo-city')) ||
      null;

    const ua = headers.get('user-agent') || '';
    const deviceType = detectDeviceType(ua);
    const now = new Date();
    const dayKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getUTCDate()).padStart(2, '0')}`;

    const adminDb = getAdminDb();
    await adminDb.collection('analytics_events').add({
      path: cleanPath,
      country,
      region,
      city,
      deviceType,
      dayKey,
      createdAtMs: now.getTime(),
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ ok: true });
  } catch {
    // Telemetry must never break the user experience
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
