import { NextRequest, NextResponse } from 'next/server';
import { findNearbyTheaters } from '@/app/actions/movie-theaters';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const lat = typeof body?.lat === 'number' ? body.lat : undefined;
    const lng = typeof body?.lng === 'number' ? body.lng : undefined;
    const locationQuery =
      typeof body?.locationQuery === 'string' ? body.locationQuery : undefined;

    const result = await findNearbyTheaters({ lat, lng, locationQuery });
    return NextResponse.json(result);
  } catch (err) {
    console.error('[api/movies/theaters] lookup error:', err);
    return NextResponse.json({
      theaters: [],
      error: 'Could not search nearby theaters right now.',
    });
  }
}
