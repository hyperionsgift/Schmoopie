'use server';

export interface GooglePlaceListing {
  placeId: string;
  displayName: string;
  formattedAddress?: string;
  locationCity?: string;
  locationState?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  googleMapsUri?: string;
  menuUrl?: string;
  reservationUrl?: string;
  reservationProvider?: string;
  reservable?: boolean;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  weekdayDescriptions?: string[];
  businessStatus?: string;
  primaryTypeDisplayName?: string;
  lat?: number;
  lng?: number;
  fetchedAt: string;
}

export interface SearchGoogleListingsResult {
  listings: GooglePlaceListing[];
  error?: string;
}

const PRICE_LEVEL_MAP: Record<string, string> = {
  PRICE_LEVEL_FREE: 'Free',
  PRICE_LEVEL_INEXPENSIVE: '$',
  PRICE_LEVEL_MODERATE: '$$',
  PRICE_LEVEL_EXPENSIVE: '$$$',
  PRICE_LEVEL_VERY_EXPENSIVE: '$$$$',
};

const RESERVATION_DOMAINS: Array<{ match: string; provider: string }> = [
  { match: 'exploretock.com', provider: 'Tock' },
  { match: 'resy.com', provider: 'Resy' },
  { match: 'opentable.com', provider: 'OpenTable' },
  { match: 'sevenrooms.com', provider: 'SevenRooms' },
  { match: 'yelp.com/reservations', provider: 'Yelp' },
  { match: 'tablecheck.com', provider: 'TableCheck' },
  { match: 'tables.toasttab.com', provider: 'Toast' },
  { match: 'spoton.com/reserve', provider: 'SpotOn' },
  { match: 'eatapp.co', provider: 'Eat App' },
];

const IGNORED_LINK_HOSTS = [
  'facebook.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'tiktok.com',
  'linkedin.com',
  'youtube.com',
  'pinterest.com',
  'mailto:',
  'tel:',
  'javascript:',
];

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

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result as T;
}

function extractCityAndState(
  addressComponents?: Array<{
    longText?: string;
    shortText?: string;
    types?: string[];
  }>
): { locationCity?: string; locationState?: string } {
  if (!Array.isArray(addressComponents)) return {};
  let city: string | undefined;
  let state: string | undefined;

  for (const comp of addressComponents) {
    const types = comp.types || [];
    if (!city && (types.includes('locality') || types.includes('sublocality') || types.includes('postal_town'))) {
      city = comp.longText || comp.shortText;
    }
    if (!state && types.includes('administrative_area_level_1')) {
      state = comp.shortText || comp.longText;
    }
  }
  return { locationCity: city, locationState: state };
}

function resolveSafeUrl(href: string, baseUrl: string): string | null {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const lower = trimmed.toLowerCase();
  if (IGNORED_LINK_HOSTS.some((bad) => lower.includes(bad))) return null;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null;
    if (isBlockedHost(resolved.hostname)) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

async function discoverRestaurantWebsiteLinks(websiteUri?: string): Promise<{
  menuUrl?: string;
  reservationUrl?: string;
  reservationProvider?: string;
}> {
  if (!websiteUri) return {};

  let parsedBase: URL;
  try {
    parsedBase = new URL(websiteUri);
    if (parsedBase.protocol !== 'https:' && parsedBase.protocol !== 'http:') return {};
    if (isBlockedHost(parsedBase.hostname)) return {};
  } catch {
    return {};
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const res = await fetch(parsedBase.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      redirect: 'follow',
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) return {};
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return {};
    }

    const rawHtml = (await res.text()).slice(0, 350_000);
    const finalBase = res.url || parsedBase.toString();

    const anchorRegex = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
    let bestMenu: { url: string; score: number } | null = null;
    let bestReservation: { url: string; provider: string; score: number } | null = null;

    let match: RegExpExecArray | null;
    let scanned = 0;
    while ((match = anchorRegex.exec(rawHtml)) !== null && scanned < 400) {
      scanned++;
      const rawHref = match[1] || match[2] || match[3] || '';
      const rawText = (match[4] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const url = resolveSafeUrl(rawHref, finalBase);
      if (!url) continue;

      const lowerUrl = url.toLowerCase();
      const lowerText = rawText.toLowerCase();

      // 1. Check reservation providers & booking links
      const knownProvider = RESERVATION_DOMAINS.find((p) => lowerUrl.includes(p.match));
      if (knownProvider) {
        const score = 100;
        if (!bestReservation || score > bestReservation.score) {
          bestReservation = { url, provider: knownProvider.provider, score };
        }
      } else if (
        /\b(reserv(?:e|ation|ations)|book a table|book now|make a reservation|table booking)\b/i.test(lowerText) ||
        /\/(reservations?|reserve|book|booking)(\/|$|\?)/i.test(lowerUrl)
      ) {
        if (!/private[\s-]?dining|event|catering|party/i.test(lowerText + ' ' + lowerUrl)) {
          const score = /\breserv/i.test(lowerText) ? 70 : 55;
          if (!bestReservation || score > bestReservation.score) {
            bestReservation = { url, provider: 'Website', score };
          }
        }
      }

      // 2. Check menu links
      if (
        /\b(menus?|dinner menu|food menu|view menu|our menu)\b/i.test(lowerText) ||
        /\/(menus?|dinner-menu|food-menu|dining-menu)(\/|$|\?|\.pdf)/i.test(lowerUrl)
      ) {
        if (!/catering|private[\s-]?event|gift|career|job|shop|store|merch/i.test(lowerText + ' ' + lowerUrl)) {
          let score = 50;
          if (/^(menus?|view menu|our menu|food & drink)$/i.test(lowerText)) score += 35;
          else if (/\bdinner\b/i.test(lowerText)) score += 25;
          if (/\/menus?\/?$/i.test(new URL(url).pathname)) score += 20;
          if (/\.pdf($|\?)/i.test(lowerUrl)) score += 10;

          if (!bestMenu || score > bestMenu.score) {
            bestMenu = { url, score };
          }
        }
      }
    }

    return stripUndefined({
      menuUrl: bestMenu?.url,
      reservationUrl: bestReservation?.url,
      reservationProvider: bestReservation?.provider,
    });
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

export async function enrichGooglePlaceLinks(
  place: GooglePlaceListing
): Promise<GooglePlaceListing> {
  if (!place.websiteUri) return place;
  const discovered = await discoverRestaurantWebsiteLinks(place.websiteUri);
  return stripUndefined({
    ...place,
    menuUrl: discovered.menuUrl ?? place.menuUrl,
    reservationUrl: discovered.reservationUrl ?? place.reservationUrl,
    reservationProvider:
      discovered.reservationProvider ??
      place.reservationProvider ??
      (place.reservable ? 'Google' : undefined),
  });
}

export async function searchGoogleRestaurantListings(input: {
  venueName: string;
  locationCity?: string;
  locationState?: string;
  maxResults?: number;
}): Promise<SearchGoogleListingsResult> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    return {
      listings: [],
      error: 'Google Places API key is not configured on this server.',
    };
  }

  const parts = [
    input.venueName?.trim(),
    input.locationCity?.trim(),
    input.locationState?.trim(),
  ].filter(Boolean);

  if (parts.length === 0) {
    return { listings: [], error: 'Please enter a restaurant name first.' };
  }

  const textQuery = parts.join(' ');
  const pageSize = Math.min(Math.max(input.maxResults ?? 5, 1), 6);

  const fieldMask = [
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.addressComponents',
    'places.nationalPhoneNumber',
    'places.internationalPhoneNumber',
    'places.websiteUri',
    'places.googleMapsUri',
    'places.regularOpeningHours.weekdayDescriptions',
    'places.rating',
    'places.userRatingCount',
    'places.priceLevel',
    'places.reservable',
    'places.businessStatus',
    'places.primaryTypeDisplayName',
    'places.location',
  ].join(',');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': fieldMask,
      },
      body: JSON.stringify({
        textQuery,
        pageSize,
      }),
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('Google Places searchText error:', res.status, errBody.slice(0, 300));
      return {
        listings: [],
        error: `Google Places lookup failed (HTTP ${res.status}).`,
      };
    }

    const data = await res.json();
    const rawPlaces: any[] = Array.isArray(data?.places) ? data.places : [];
    const nowIso = new Date().toISOString();

    const listings: GooglePlaceListing[] = rawPlaces
      .filter((p) => p && typeof p.id === 'string')
      .map((p) => {
        const { locationCity, locationState } = extractCityAndState(p.addressComponents);
        const rawPrice = typeof p.priceLevel === 'string' ? PRICE_LEVEL_MAP[p.priceLevel] : undefined;
        const hours = Array.isArray(p?.regularOpeningHours?.weekdayDescriptions)
          ? (p.regularOpeningHours.weekdayDescriptions as string[])
          : undefined;

        return stripUndefined({
          placeId: p.id,
          displayName: p?.displayName?.text || input.venueName.trim(),
          formattedAddress: typeof p.formattedAddress === 'string' ? p.formattedAddress : undefined,
          locationCity,
          locationState,
          nationalPhoneNumber:
            typeof p.nationalPhoneNumber === 'string' ? p.nationalPhoneNumber : undefined,
          internationalPhoneNumber:
            typeof p.internationalPhoneNumber === 'string'
              ? p.internationalPhoneNumber
              : undefined,
          websiteUri: typeof p.websiteUri === 'string' ? p.websiteUri : undefined,
          googleMapsUri: typeof p.googleMapsUri === 'string' ? p.googleMapsUri : undefined,
          reservable: typeof p.reservable === 'boolean' ? p.reservable : undefined,
          reservationProvider: p.reservable ? 'Google' : undefined,
          rating: typeof p.rating === 'number' ? p.rating : undefined,
          userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
          priceLevel: rawPrice,
          weekdayDescriptions: hours && hours.length > 0 ? hours : undefined,
          businessStatus: typeof p.businessStatus === 'string' ? p.businessStatus : undefined,
          primaryTypeDisplayName:
            typeof p?.primaryTypeDisplayName?.text === 'string'
              ? p.primaryTypeDisplayName.text
              : undefined,
          lat: typeof p?.location?.latitude === 'number' ? p.location.latitude : undefined,
          lng: typeof p?.location?.longitude === 'number' ? p.location.longitude : undefined,
          fetchedAt: nowIso,
        });
      });

    // Automatically discover Menu & Reservation links for the top match
    if (listings.length > 0 && listings[0].websiteUri) {
      listings[0] = await enrichGooglePlaceLinks(listings[0]);
    }

    return { listings };
  } catch (err) {
    console.error('Google Places lookup exception:', err);
    return {
      listings: [],
      error: 'Could not reach Google Places right now. Please try again.',
    };
  } finally {
    clearTimeout(timer);
  }
}
