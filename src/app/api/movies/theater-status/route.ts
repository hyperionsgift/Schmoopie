import { NextRequest, NextResponse } from 'next/server';
import {
  detectMovieTheaterStatus,
  type MovieTheaterInfo,
} from '@/app/actions/movie-theaters';

export const dynamic = 'force-dynamic';

function sanitizeTheaterInfo(
  info: Partial<MovieTheaterInfo> | null | undefined,
  fallbackTitle: string
): MovieTheaterInfo {
  const checkedAt =
    typeof info?.checkedAt === 'string' && info.checkedAt
      ? info.checkedAt
      : new Date().toISOString();
  const status =
    info?.status === 'in_theaters' ||
    info?.status === 'coming_soon' ||
    info?.status === 'home' ||
    info?.status === 'unknown'
      ? info.status
      : 'unknown';

  const clean: MovieTheaterInfo = {
    status,
    canonicalTitle:
      typeof info?.canonicalTitle === 'string' && info.canonicalTitle.trim()
        ? info.canonicalTitle.trim()
        : fallbackTitle,
    checkedAt,
  };

  if (typeof info?.releaseDate === 'string' && info.releaseDate) {
    clean.releaseDate = info.releaseDate;
  }
  if (typeof info?.releaseDateLabel === 'string' && info.releaseDateLabel) {
    clean.releaseDateLabel = info.releaseDateLabel;
  }
  if (typeof info?.runtimeMinutes === 'number' && Number.isFinite(info.runtimeMinutes)) {
    clean.runtimeMinutes = info.runtimeMinutes;
  }
  if (typeof info?.overview === 'string' && info.overview) {
    clean.overview = info.overview;
  }
  if (typeof info?.wikipediaUrl === 'string' && info.wikipediaUrl) {
    clean.wikipediaUrl = info.wikipediaUrl;
  }

  return clean;
}

export async function POST(req: NextRequest) {
  let title = '';
  try {
    const body = await req.json().catch(() => ({}));
    title = typeof body?.title === 'string' ? body.title.trim() : '';
  } catch {
    title = '';
  }

  if (!title) {
    return NextResponse.json({
      theaterInfo: sanitizeTheaterInfo(null, ''),
    });
  }

  try {
    const raw = await detectMovieTheaterStatus(title);
    return NextResponse.json({
      theaterInfo: sanitizeTheaterInfo(raw, title),
    });
  } catch (err) {
    console.warn('[api/movies/theater-status] lookup error:', err);
    return NextResponse.json({
      theaterInfo: sanitizeTheaterInfo(null, title),
    });
  }
}
