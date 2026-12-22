'use server';

export type MovieReleaseStatus = 'in_theaters' | 'coming_soon' | 'home' | 'unknown';

export interface MovieTheaterInfo {
  status: MovieReleaseStatus;
  canonicalTitle: string;
  releaseDate?: string; // YYYY-MM-DD
  releaseDateLabel?: string; // e.g., "Dec 18, 2026"
  runtimeMinutes?: number;
  overview?: string;
  wikipediaUrl?: string;
  checkedAt: string; // ISO
}

export interface NearbyTheater {
  placeId: string;
  name: string;
  address: string;
  distanceMiles?: number;
  rating?: number;
  userRatingCount?: number;
  phoneNumber?: string;
  websiteUri?: string;
  googleMapsUri?: string;
  lat?: number;
  lng?: number;
}

export interface ShowtimeSlot {
  time: string;
  format?: string;
  ticketUrl?: string;
}

export interface TheaterShowtimesResult {
  source: 'serpapi' | 'theater-schema' | 'links-only';
  showtimes: ShowtimeSlot[];
  links: {
    googleShowtimesUrl: string;
    fandangoUrl: string;
    atomUrl: string;
    theaterWebsiteUrl?: string;
  };
  note?: string;
}

const USER_AGENT = 'SchmoopieApp/1.0 (https://schmoopie.app)';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  ) {
    return true;
  }
  return false;
}

function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatIsoDateLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function parseFilmDateFromWikitext(wikitext: string): string | undefined {
  // Look specifically for {{Film date|...}} or {{Start date|...}} inside the infobox
  const filmDateMatch = wikitext.match(/\{\{(?:Film date|Start date)([^}]+)\}\}/i);
  if (filmDateMatch) {
    const rawParams = filmDateMatch[1]
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s && !s.includes('='));

    // Collect all (year, month, day, label?) tuples. Prefer United States wide release over festival premiere.
    const candidates: Array<{ iso: string; isUS: boolean }> = [];
    for (let i = 0; i < rawParams.length; i++) {
      if (/^(19|20)\d{2}$/.test(rawParams[i])) {
        const y = Number(rawParams[i]);
        const m = /^\d{1,2}$/.test(rawParams[i + 1] || '') ? Number(rawParams[i + 1]) : null;
        const d = /^\d{1,2}$/.test(rawParams[i + 2] || '') ? Number(rawParams[i + 2]) : null;
        if (m && m >= 1 && m <= 12 && d && d >= 1 && d <= 31) {
          const nextLabel = (rawParams[i + 3] || '').toLowerCase();
          const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          candidates.push({
            iso,
            isUS:
              nextLabel.includes('united states') ||
              nextLabel === 'us' ||
              nextLabel === 'u.s.',
          });
          i += 2;
        }
      }
    }

    if (candidates.length > 0) {
      const usMatch = candidates.find((c) => c.isUS);
      // If there's a festival premiere + wide release, the later date is usually the wide theatrical release
      return usMatch ? usMatch.iso : candidates[candidates.length - 1].iso;
    }
  }

  // Fallback: look for prose date near "released in the United States on Month Day, Year"
  const proseMatch = wikitext.match(
    /(?:released|scheduled to be released)[^.\n]{0,100}?\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+((?:19|20)\d{2})\b/i
  );
  if (proseMatch) {
    const dt = new Date(`${proseMatch[1]} ${proseMatch[2]}, ${proseMatch[3]} UTC`);
    if (!isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10);
    }
  }

  return undefined;
}

function parseRuntimeMinutes(wikitext: string): number | undefined {
  const match = wikitext.match(/\|\s*runtime\s*=\s*(\d{2,3})\s*min/i);
  if (match) {
    const mins = Number(match[1]);
    if (mins >= 30 && mins <= 400) return mins;
  }
  return undefined;
}

function classifyReleaseStatus(
  isoDate: string | undefined,
  leadText: string
): MovieReleaseStatus {
  if (!isoDate) return 'unknown';

  const [y, m, d] = isoDate.split('-').map(Number);
  const releaseUtc = Date.UTC(y, m - 1, d);
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diffDays = Math.round((todayUtc - releaseUtc) / (1000 * 60 * 60 * 24));

  const lowerLead = leadText.toLowerCase();
  const isStreamingOnly =
    /(?:released|streaming)\s+(?:exclusively\s+)?on\s+(?:netflix|prime video|amazon prime|apple tv\+|disney\+|hulu|max|peacock|paramount\+)/i.test(
      lowerLead
    ) && !/theat(?:er|re|rical)/i.test(lowerLead);

  if (isStreamingOnly && diffDays >= 0) {
    return 'home';
  }

  // Wide theatrical run window: opened up to 75 days ago (or previewing 1 day early)
  if (diffDays >= -1 && diffDays <= 75) {
    return 'in_theaters';
  }

  // Upcoming theatrical release within the next ~60 days (tickets often on presale)
  if (diffDays < -1 && diffDays >= -60) {
    return 'coming_soon';
  }

  if (diffDays > 75) {
    return 'home';
  }

  // Far future release (> 60 days away)
  return 'coming_soon';
}

export async function detectMovieTheaterStatus(
  rawTitle: string
): Promise<MovieTheaterInfo> {
  const title = rawTitle.trim();
  const nowIso = new Date().toISOString();

  if (!title) {
    return { status: 'unknown', canonicalTitle: '', checkedAt: nowIso };
  }

  const fetchWithTimeout = async (url: string, init: RequestInit = {}, timeoutMs = 4500) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
    } finally {
      clearTimeout(timer);
    }
  };

  // Optional TMDB integration if user configures TMDB_API_KEY in .env
  const tmdbKey = process.env.TMDB_API_KEY;
  if (tmdbKey) {
    try {
      const tmdbRes = await fetchWithTimeout(
        `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(title)}&include_adult=false&language=en-US&page=1`
      );
      if (tmdbRes.ok) {
        const tmdbData = await tmdbRes.json();
        const first = Array.isArray(tmdbData?.results) ? tmdbData.results[0] : null;
        if (first?.title && first?.release_date) {
          const status = classifyReleaseStatus(first.release_date, first.overview || '');
          return stripUndefined({
            status,
            canonicalTitle: first.title,
            releaseDate: first.release_date,
            releaseDateLabel: formatIsoDateLabel(first.release_date),
            overview: typeof first.overview === 'string' ? first.overview.slice(0, 220) : undefined,
            checkedAt: nowIso,
          });
        }
      }
    } catch {
      // Fall through to Wikipedia lookup
    }
  }

  try {
    // 1. Search Wikipedia for the film page
    const searchUrl =
      `https://en.wikipedia.org/w/api.php?action=query&list=search` +
      `&srsearch=${encodeURIComponent(`${title} film`)}&srlimit=5&format=json`;
    const searchRes = await fetchWithTimeout(searchUrl, {
      headers: { 'User-Agent': USER_AGENT },
    });

    if (!searchRes.ok) {
      return { status: 'unknown', canonicalTitle: title, checkedAt: nowIso };
    }

    const searchData = await searchRes.json();
    const hits: Array<{ title: string; snippet?: string }> = searchData?.query?.search || [];

    if (hits.length === 0) {
      return { status: 'unknown', canonicalTitle: title, checkedAt: nowIso };
    }

    // Prefer exact match or "(... film)" disambiguation page
    const normTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '');
    const bestHit =
      hits.find((h) => {
        const clean = h.title.replace(/\s*\([^)]*film\)/i, '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return clean === normTitle && (/film/i.test(h.title) || /film/i.test(h.snippet || ''));
      }) ||
      hits.find((h) => /film/i.test(h.title) || /film/i.test(h.snippet || '')) ||
      hits[0];

    // 2. Fetch infobox wikitext + clean intro extract
    const detailUrl =
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(bestHit.title)}` +
      `&prop=revisions|extracts|info&rvprop=content&rvsection=0&exintro=1&explaintext=1&inprop=url&format=json`;
    const detailRes = await fetchWithTimeout(detailUrl, {
      headers: { 'User-Agent': USER_AGENT },
    });

    if (!detailRes.ok) {
      return { status: 'unknown', canonicalTitle: bestHit.title, checkedAt: nowIso };
    }

    const detailData = await detailRes.json();
    const page: any = Object.values(detailData?.query?.pages || {})[0];
    const wikitext: string = page?.revisions?.[0]?.['*'] || '';
    const extract: string = typeof page?.extract === 'string' ? page.extract : '';
    const canonicalTitle = (page?.title || bestHit.title).replace(/\s*\(\d{4}\s+film\)|\s*\(film\)/i, '').trim();

    const releaseDate = parseFilmDateFromWikitext(wikitext);
    const runtimeMinutes = parseRuntimeMinutes(wikitext);
    const status = classifyReleaseStatus(releaseDate, extract);

    // Trim overview to first 2 sentences
    const cleanOverview = extract
      ? extract
          .replace(/\s+/g, ' ')
          .split(/(?<=[.!?])\s+/)
          .slice(0, 2)
          .join(' ')
          .slice(0, 240)
      : undefined;

    return stripUndefined({
      status,
      canonicalTitle,
      releaseDate,
      releaseDateLabel: releaseDate ? formatIsoDateLabel(releaseDate) : undefined,
      runtimeMinutes,
      overview: cleanOverview,
      wikipediaUrl: typeof page?.fullurl === 'string' ? page.fullurl : undefined,
      checkedAt: nowIso,
    });
  } catch (err) {
    console.warn('Movie theater detection failed:', err);
    return { status: 'unknown', canonicalTitle: title, checkedAt: nowIso };
  }
}

export async function findNearbyTheaters(input: {
  lat?: number;
  lng?: number;
  locationQuery?: string;
}): Promise<{ theaters: NearbyTheater[]; error?: string }> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    return {
      theaters: [],
      error: 'Google Places API key is not configured on this server.',
    };
  }

  const fieldMask = [
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.websiteUri',
    'places.googleMapsUri',
    'places.nationalPhoneNumber',
    'places.rating',
    'places.userRatingCount',
    'places.location',
  ].join(',');

  const hasCoords =
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    !isNaN(input.lat) &&
    !isNaN(input.lng);

  const locationText = input.locationQuery?.trim() || '';

  if (!hasCoords && !locationText) {
    return { theaters: [], error: 'Enter a ZIP code / city or allow GPS location.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const endpoint = hasCoords
      ? 'https://places.googleapis.com/v1/places:searchNearby'
      : 'https://places.googleapis.com/v1/places:searchText';

    const body = hasCoords
      ? {
          includedTypes: ['movie_theater'],
          maxResultCount: 8,
          rankPreference: 'DISTANCE',
          locationRestriction: {
            circle: {
              center: { latitude: input.lat, longitude: input.lng },
              radius: 25000.0, // ~15.5 miles
            },
          },
        }
      : {
          textQuery: `movie theaters near ${locationText}`,
          includedType: 'movie_theater',
          pageSize: 8,
        };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': fieldMask,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.error('Nearby theaters Places error:', res.status, errTxt.slice(0, 300));
      return { theaters: [], error: `Could not search theaters (HTTP ${res.status}).` };
    }

    const data = await res.json();
    const rawPlaces: any[] = Array.isArray(data?.places) ? data.places : [];

    const theaters: NearbyTheater[] = rawPlaces
      .filter((p) => p && typeof p.id === 'string')
      .map((p) => {
        const pLat = typeof p?.location?.latitude === 'number' ? p.location.latitude : undefined;
        const pLng = typeof p?.location?.longitude === 'number' ? p.location.longitude : undefined;
        const distanceMiles =
          hasCoords && pLat !== undefined && pLng !== undefined
            ? Number(haversineMiles(input.lat!, input.lng!, pLat, pLng).toFixed(1))
            : undefined;

        return stripUndefined({
          placeId: p.id,
          name: p?.displayName?.text || 'Movie Theater',
          address: typeof p.formattedAddress === 'string' ? p.formattedAddress : '',
          distanceMiles,
          rating: typeof p.rating === 'number' ? p.rating : undefined,
          userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
          phoneNumber: typeof p.nationalPhoneNumber === 'string' ? p.nationalPhoneNumber : undefined,
          websiteUri: typeof p.websiteUri === 'string' ? p.websiteUri : undefined,
          googleMapsUri: typeof p.googleMapsUri === 'string' ? p.googleMapsUri : undefined,
          lat: pLat,
          lng: pLng,
        });
      });

    if (hasCoords) {
      theaters.sort((a, b) => (a.distanceMiles ?? 999) - (b.distanceMiles ?? 999));
    }

    return { theaters };
  } catch (err) {
    console.error('findNearbyTheaters failed:', err);
    return { theaters: [], error: 'Could not reach Google Places right now.' };
  } finally {
    clearTimeout(timer);
  }
}

async function tryExtractSchemaShowtimes(
  theaterWebsite: string,
  movieTitle: string,
  dateIso: string
): Promise<ShowtimeSlot[]> {
  let parsed: URL;
  try {
    parsed = new URL(theaterWebsite);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return [];
    if (isBlockedHost(parsed.hostname)) return [];
  } catch {
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(parsed.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const html = (await res.text()).slice(0, 350_000);
    const ldBlocks = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
    if (!ldBlocks) return [];

    const normMovie = movieTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
    const slots: ShowtimeSlot[] = [];

    for (const block of ldBlocks) {
      const inner = block.replace(/^<script[^>]*>|<\/script>$/gi, '').trim();
      try {
        const json = JSON.parse(inner);
        const nodes = Array.isArray(json)
          ? json
          : Array.isArray(json['@graph'])
            ? json['@graph']
            : [json];

        for (const node of nodes) {
          if (node?.['@type'] !== 'ScreeningEvent') continue;
          const workName = String(node?.workPresented?.name || node?.name || '');
          const normWork = workName.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!normWork || (!normWork.includes(normMovie) && !normMovie.includes(normWork))) continue;
          const startDate = String(node?.startDate || '');
          if (dateIso && !startDate.startsWith(dateIso)) continue;

          const dt = new Date(startDate);
          if (!isNaN(dt.getTime())) {
            const timeLabel = dt.toLocaleTimeString('en-US', {
              hour: 'numeric',
              minute: '2-digit',
            });
            const ticketUrl =
              typeof node?.offers?.url === 'string'
                ? node.offers.url
                : typeof node?.url === 'string'
                  ? node.url
                  : undefined;
            slots.push(
              stripUndefined({
                time: timeLabel,
                format: typeof node?.videoFormat === 'string' ? node.videoFormat : 'Standard',
                ticketUrl,
              })
            );
          }
        }
      } catch {
        // Ignore invalid JSON-LD blocks
      }
    }

    return slots;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function getTheaterShowtimes(input: {
  movieTitle: string;
  theaterName: string;
  theaterAddress?: string;
  theaterWebsite?: string;
  locationQuery?: string;
  dateIso: string; // YYYY-MM-DD
  dateLabel: string; // e.g., "Today" or "Dec 21"
}): Promise<TheaterShowtimesResult> {
  const movie = input.movieTitle.trim();
  const theater = input.theaterName.trim();
  const loc = input.locationQuery?.trim() || input.theaterAddress || '';

  const googleQuery = `${movie} ${theater} showtimes ${input.dateLabel}`;
  const links = stripUndefined({
    googleShowtimesUrl: `https://www.google.com/search?q=${encodeURIComponent(googleQuery)}`,
    fandangoUrl: `https://www.fandango.com/search?q=${encodeURIComponent(movie)}&mode=all`,
    atomUrl: `https://www.atomtickets.com/search?query=${encodeURIComponent(movie)}`,
    theaterWebsiteUrl: input.theaterWebsite || undefined,
  });

  // 1. Optional SerpApi live Google Showtimes integration (if SERPAPI_API_KEY is configured)
  const serpApiKey = process.env.SERPAPI_API_KEY;
  if (serpApiKey) {
    try {
      const serpUrl =
        `https://serpapi.com/search.json?engine=google_showtimes` +
        `&q=${encodeURIComponent(`${movie} showtimes`)}` +
        (loc ? `&location=${encodeURIComponent(loc)}` : '') +
        `&api_key=${encodeURIComponent(serpApiKey)}`;
      const res = await fetch(serpUrl, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const days: any[] = Array.isArray(data?.showtimes) ? data.showtimes : [];
        const dayMatch = days[0]; // default first day / today
        const theatersList: any[] = Array.isArray(dayMatch?.theaters) ? dayMatch.theaters : [];
        const normTheater = theater.toLowerCase().replace(/[^a-z0-9]/g, '');
        const matchedTheater = theatersList.find((t) => {
          const n = String(t?.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          return n && (n.includes(normTheater.slice(0, 10)) || normTheater.includes(n.slice(0, 10)));
        });

        if (matchedTheater && Array.isArray(matchedTheater.showing)) {
          const slots: ShowtimeSlot[] = [];
          for (const group of matchedTheater.showing) {
            const fmt = typeof group?.type === 'string' ? group.type : 'Standard';
            const times: string[] = Array.isArray(group?.time) ? group.time : [];
            for (const t of times) {
              slots.push({
                time: t,
                format: fmt,
                ticketUrl: links.googleShowtimesUrl,
              });
            }
          }
          if (slots.length > 0) {
            return {
              source: 'serpapi',
              showtimes: slots,
              links,
            };
          }
        }
      }
    } catch (err) {
      console.warn('SerpApi showtimes lookup failed:', err);
    }
  }

  // 2. Try open Schema.org ScreeningEvent JSON-LD on the theater's own public page
  if (input.theaterWebsite) {
    const schemaSlots = await tryExtractSchemaShowtimes(
      input.theaterWebsite,
      movie,
      input.dateIso
    );
    if (schemaSlots.length > 0) {
      return {
        source: 'theater-schema',
        showtimes: schemaSlots,
        links,
      };
    }
  }

  // 3. Clean direct checkout & live showtimes links
  return {
    source: 'links-only',
    showtimes: [],
    links,
    note: `Tap below to view live seat maps & buy tickets for ${movie} at ${theater}.`,
  };
}
