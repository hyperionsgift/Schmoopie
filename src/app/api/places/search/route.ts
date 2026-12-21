import { NextResponse } from 'next/server';
import { verifyBearerToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

export interface PlaceSearchResult {
  placeId: string;
  name: string;
  address: string;
  rating?: number | null;
  primaryType?: string | null;
}

export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const apiKey =
      process.env.GOOGLE_PLACES_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Places search is not configured on this server.' },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    const queryText = typeof body?.query === 'string' ? body.query.trim() : '';
    const lat = typeof body?.lat === 'number' ? body.lat : null;
    const lng = typeof body?.lng === 'number' ? body.lng : null;

    if (!queryText || queryText.length < 2) {
      return NextResponse.json({ places: [] });
    }

    const payload: Record<string, unknown> = {
      textQuery: queryText,
      maxResultCount: 6,
    };

    if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
      payload.locationBias = {
        circle: {
          center: { latitude: lat, longitude: lng },
          radius: 25000.0, // 25 km radius around user's location
        },
      };
    }

    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.rating,places.primaryTypeDisplayName',
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('[places/search] Google Places error:', data);
      return NextResponse.json(
        { error: data?.error?.message || 'Unable to search nearby places right now.' },
        { status: 502 }
      );
    }

    const places: PlaceSearchResult[] = Array.isArray(data.places)
      ? data.places.map((p: any) => ({
          placeId: String(p.id || ''),
          name: String(p.displayName?.text || 'Unnamed Place'),
          address: String(p.formattedAddress || ''),
          rating: typeof p.rating === 'number' ? p.rating : null,
          primaryType: p.primaryTypeDisplayName?.text || null,
        }))
      : [];

    return NextResponse.json({ places });
  } catch (error: any) {
    console.error('[places/search] Unexpected error:', error);
    return NextResponse.json(
      { error: 'Unable to search places right now.' },
      { status: 500 }
    );
  }
}
