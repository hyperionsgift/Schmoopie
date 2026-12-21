'use server';

export type ImageSearchCategory = 'wine' | 'cocktail' | 'restaurant' | 'dish';

export interface WebImageCandidate {
  url: string;
  thumbnailUrl: string;
  title: string;
  source: 'Google Images' | 'Openverse' | 'Wikipedia' | 'Wikimedia';
  sourceUrl?: string;
}

export interface SearchWebImagesResult {
  images: WebImageCandidate[];
  provider: 'google' | 'openverse-wiki';
  queryUsed: string;
}

const USER_AGENT = 'SchmoopieApp/1.0 (https://schmoopie.app)';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB

function buildSmartQuery(rawQuery: string, category: ImageSearchCategory): string {
  const cleaned = rawQuery.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const withoutYear =
    category === 'wine'
      ? cleaned.replace(/\b(19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').trim() || cleaned
      : cleaned;
  const lower = withoutYear.toLowerCase();

  switch (category) {
    case 'wine':
      return lower.includes('wine') ? withoutYear : `${withoutYear} wine`;
    case 'cocktail':
      return lower.includes('cocktail') || lower.includes('drink')
        ? withoutYear
        : `${withoutYear} cocktail`;
    case 'restaurant':
      return lower.includes('restaurant') ? withoutYear : `${withoutYear} restaurant`;
    case 'dish':
      return lower.includes('dish') || lower.includes('food')
        ? withoutYear
        : `${withoutYear} dish`;
  }
}

function isUsableImageUrl(url: string, title = ''): boolean {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  const lowerUrl = url.toLowerCase();
  const lowerTitle = title.toLowerCase();
  if (lowerUrl.includes('.svg') || lowerUrl.includes('.pdf') || lowerUrl.includes('.tif')) {
    return false;
  }
  if (
    lowerTitle.includes('map') ||
    lowerTitle.includes('flag of') ||
    lowerTitle.includes('logo') ||
    lowerUrl.includes('ttb_map') ||
    lowerUrl.includes('locator_map')
  ) {
    return false;
  }
  return true;
}

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json,image/*,*/*' },
      signal: controller.signal,
      cache: 'no-store',
    });
  } finally {
    clearTimeout(timer);
  }
}

async function searchGoogleImages(query: string): Promise<WebImageCandidate[]> {
  const apiKey = process.env.GOOGLE_CUSTOM_SEARCH_API_KEY || process.env.GOOGLE_API_KEY;
  const cseId = process.env.GOOGLE_CSE_ID;
  if (!apiKey || !cseId) return [];

  try {
    const endpoint =
      `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(apiKey)}` +
      `&cx=${encodeURIComponent(cseId)}` +
      `&searchType=image&num=6&safe=active&q=${encodeURIComponent(query)}`;
    const res = await fetchWithTimeout(endpoint, 7000);
    if (!res.ok) {
      console.warn(`Google Custom Search returned ${res.status}`);
      return [];
    }
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    const results: WebImageCandidate[] = [];
    for (const item of items) {
      const url = typeof item?.link === 'string' ? item.link : '';
      const thumb = typeof item?.image?.thumbnailLink === 'string' ? item.image.thumbnailLink : url;
      const title = typeof item?.title === 'string' ? item.title : query;
      if (!isUsableImageUrl(url, title)) continue;
      results.push({
        url,
        thumbnailUrl: thumb,
        title,
        source: 'Google Images',
        sourceUrl: typeof item?.image?.contextLink === 'string' ? item.image.contextLink : undefined,
      });
    }
    return results;
  } catch (err) {
    console.warn('Google Custom Search lookup failed:', err);
    return [];
  }
}

async function searchOpenverse(query: string): Promise<WebImageCandidate[]> {
  try {
    const endpoint = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=6`;
    const res = await fetchWithTimeout(endpoint, 6500);
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data?.results) ? data.results : [];
    const results: WebImageCandidate[] = [];
    for (const item of items) {
      const thumb = typeof item?.thumbnail === 'string' ? item.thumbnail : '';
      const full = typeof item?.url === 'string' ? item.url : thumb;
      const bestUrl = thumb || full;
      const title = typeof item?.title === 'string' ? item.title : query;
      if (!isUsableImageUrl(bestUrl, title)) continue;
      results.push({
        url: bestUrl,
        thumbnailUrl: thumb || full,
        title: title.slice(0, 120),
        source: 'Openverse',
        sourceUrl: typeof item?.foreign_landing_url === 'string' ? item.foreign_landing_url : undefined,
      });
    }
    return results;
  } catch (err) {
    console.warn('Openverse search failed:', err);
    return [];
  }
}

async function searchWikipedia(query: string): Promise<WebImageCandidate[]> {
  try {
    const endpoint =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=5` +
      `&prop=pageimages&piprop=thumbnail&pithumbsize=800&format=json`;
    const res = await fetchWithTimeout(endpoint, 6500);
    if (!res.ok) return [];
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {}) as Array<{
      title?: string;
      thumbnail?: { source?: string };
    }>;
    const results: WebImageCandidate[] = [];
    for (const page of pages) {
      const thumb = page?.thumbnail?.source || '';
      const title = page?.title || query;
      if (!isUsableImageUrl(thumb, title)) continue;
      results.push({
        url: thumb,
        thumbnailUrl: thumb,
        title,
        source: 'Wikipedia',
      });
    }
    return results;
  } catch (err) {
    console.warn('Wikipedia image search failed:', err);
    return [];
  }
}

async function searchWikimediaCommons(query: string): Promise<WebImageCandidate[]> {
  try {
    const endpoint =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
      `&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url|mime|size` +
      `&iiurlwidth=800&format=json&gsrsearch=${encodeURIComponent(query)}`;
    const res = await fetchWithTimeout(endpoint, 6500);
    if (!res.ok) return [];
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {}) as Array<{
      title?: string;
      imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }>;
    }>;
    const results: WebImageCandidate[] = [];
    for (const page of pages) {
      const info = page?.imageinfo?.[0];
      const url = info?.thumburl || info?.url || '';
      const title = (page?.title || query).replace(/^File:/i, '');
      if (info?.mime && !info.mime.startsWith('image/')) continue;
      if (!isUsableImageUrl(url, title)) continue;
      results.push({
        url,
        thumbnailUrl: url,
        title,
        source: 'Wikimedia',
      });
    }
    return results;
  } catch (err) {
    console.warn('Wikimedia Commons search failed:', err);
    return [];
  }
}

export async function searchWebImages(input: {
  query: string;
  category: ImageSearchCategory;
}): Promise<SearchWebImagesResult> {
  const rawQuery = (input.query || '').trim();
  const smartQuery = buildSmartQuery(rawQuery, input.category);

  if (!smartQuery) {
    return { images: [], provider: 'openverse-wiki', queryUsed: '' };
  }

  // 1. Prefer Google Custom Search Images if GOOGLE_CSE_ID is configured
  const googleResults = await searchGoogleImages(smartQuery);
  if (googleResults.length > 0) {
    return {
      images: googleResults.slice(0, 6),
      provider: 'google',
      queryUsed: smartQuery,
    };
  }

  // 2. Built-in free fallback: prioritize category-aware Wikipedia + Openverse queries
  const [wikiSmart, wikiExact, openverseSmart] = await Promise.all([
    searchWikipedia(smartQuery),
    smartQuery.toLowerCase() !== rawQuery.toLowerCase() ? searchWikipedia(rawQuery) : Promise.resolve([]),
    searchOpenverse(smartQuery),
  ]);

  let combined = [...wikiSmart, ...openverseSmart, ...wikiExact];

  if (combined.length < 4) {
    const commons = await searchWikimediaCommons(smartQuery);
    combined = [...combined, ...commons];
  }

  if (combined.length < 3 && rawQuery.toLowerCase() !== smartQuery.toLowerCase()) {
    const openverseRaw = await searchOpenverse(rawQuery);
    combined = [...combined, ...openverseRaw];
  }

  // If the full query was too specific (e.g., included vintage year or extra words), broaden automatically.
  if (combined.length === 0) {
    const words = rawQuery
      .replace(/\b(19|20)\d{2}\b/g, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const broadened = words.slice(0, 3).join(' ');
    if (broadened && broadened.toLowerCase() !== rawQuery.toLowerCase()) {
      const [bOpenverse, bWiki, bCommons] = await Promise.all([
        searchOpenverse(broadened),
        searchWikipedia(broadened),
        searchWikimediaCommons(broadened),
      ]);
      combined = [...bOpenverse, ...bWiki, ...bCommons];
    }
  }

  const seen = new Set<string>();
  const deduped: WebImageCandidate[] = [];
  for (const img of combined) {
    if (seen.has(img.url)) continue;
    seen.add(img.url);
    deduped.push(img);
    if (deduped.length >= 6) break;
  }

  return {
    images: deduped,
    provider: 'openverse-wiki',
    queryUsed: smartQuery,
  };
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
  // Block RFC1918 and link-local IPv4 literals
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

export async function fetchImageAsDataUri(imageUrl: string): Promise<{
  dataUri: string;
  extension: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(imageUrl);
  } catch {
    throw new Error('Invalid image URL.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP(S) image URLs are supported.');
  }
  if (isBlockedHost(parsed.hostname)) {
    throw new Error('Blocked image host.');
  }

  const res = await fetchWithTimeout(imageUrl, 10000);
  if (!res.ok) {
    throw new Error(`Could not download image (HTTP ${res.status}).`);
  }

  const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
  if (!contentType.startsWith('image/')) {
    throw new Error('The selected link did not return a valid image.');
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error('Image size is invalid or exceeds 8MB.');
  }

  const extMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  const extension = extMap[contentType] || 'jpg';
  const dataUri = `data:${contentType};base64,${buffer.toString('base64')}`;

  return { dataUri, extension };
}
