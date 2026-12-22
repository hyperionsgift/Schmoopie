import { NextRequest, NextResponse } from 'next/server';
import { getTheaterShowtimes } from '@/app/actions/movie-theaters';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const movieTitle = typeof body?.movieTitle === 'string' ? body.movieTitle : '';
    const theaterName = typeof body?.theaterName === 'string' ? body.theaterName : '';
    const theaterAddress =
      typeof body?.theaterAddress === 'string' ? body.theaterAddress : undefined;
    const theaterWebsite =
      typeof body?.theaterWebsite === 'string' ? body.theaterWebsite : undefined;
    const locationQuery =
      typeof body?.locationQuery === 'string' ? body.locationQuery : undefined;
    const dateIso = typeof body?.dateIso === 'string' ? body.dateIso : '';
    const dateLabel = typeof body?.dateLabel === 'string' ? body.dateLabel : 'today';

    const result = await getTheaterShowtimes({
      movieTitle,
      theaterName,
      theaterAddress,
      theaterWebsite,
      locationQuery,
      dateIso,
      dateLabel,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error('[api/movies/showtimes] lookup error:', err);
    return NextResponse.json({
      source: 'links-only',
      showtimes: [],
      links: {
        googleShowtimesUrl: 'https://www.google.com/search?q=movie+showtimes+near+me',
        fandangoUrl: 'https://www.fandango.com/',
        atomUrl: 'https://www.atomtickets.com/',
      },
      note: 'Could not load live showtimes right now. Use the quick links below.',
    });
  }
}
