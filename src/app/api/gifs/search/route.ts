import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export interface GifItem {
  id: string;
  title: string;
  url: string;
  previewUrl: string;
}

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function fetchWithTimeout(url: string, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/json,text/html,*/*',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: controller.signal,
      cache: 'no-store',
    });
  } finally {
    clearTimeout(timer);
  }
}

async function searchKlipyApi(query: string, limit: number): Promise<GifItem[]> {
  const apiKey = process.env.KLIPY_API_KEY?.trim();
  if (!apiKey) return [];

  try {
    const endpoint = query
      ? `https://api.klipy.com/api/v1/${encodeURIComponent(apiKey)}/gifs/search?q=${encodeURIComponent(query)}&page=1&per_page=${limit}`
      : `https://api.klipy.com/api/v1/${encodeURIComponent(apiKey)}/gifs/trending?page=1&per_page=${limit}`;
    const res = await fetchWithTimeout(endpoint, 5500);
    if (!res.ok) return [];
    const payload = await res.json();
    const list: any[] = Array.isArray(payload?.data?.data)
      ? payload.data.data
      : Array.isArray(payload?.data)
        ? payload.data
        : [];

    const out: GifItem[] = [];
    for (const item of list) {
      const file = item?.file || {};
      const fullUrl =
        file?.md?.gif?.url ||
        file?.hd?.gif?.url ||
        file?.sm?.gif?.url ||
        file?.md?.webp?.url ||
        '';
      const previewUrl =
        file?.sm?.webp?.url ||
        file?.sm?.gif?.url ||
        file?.xs?.webp?.url ||
        fullUrl;
      if (!fullUrl || !previewUrl) continue;
      out.push({
        id: String(item?.id || item?.slug || fullUrl),
        title: String(item?.title || query || 'GIF'),
        url: fullUrl,
        previewUrl,
      });
    }
    return out.slice(0, limit);
  } catch {
    return [];
  }
}

async function searchGiphyApi(query: string, limit: number): Promise<GifItem[]> {
  const apiKey = process.env.GIPHY_API_KEY?.trim();
  if (!apiKey) return [];

  try {
    const endpoint = query
      ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&limit=${limit}&rating=pg-13&lang=en`
      : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(apiKey)}&limit=${limit}&rating=pg-13`;
    const res = await fetchWithTimeout(endpoint, 5500);
    if (!res.ok) return [];
    const payload = await res.json();
    const list: any[] = Array.isArray(payload?.data) ? payload.data : [];

    const out: GifItem[] = [];
    for (const item of list) {
      const images = item?.images || {};
      const fullUrl =
        images?.downsized_medium?.url ||
        images?.fixed_height?.url ||
        images?.original?.url ||
        '';
      const previewUrl =
        images?.fixed_width?.webp ||
        images?.fixed_width?.url ||
        images?.preview_gif?.url ||
        fullUrl;
      if (!fullUrl || !previewUrl) continue;
      out.push({
        id: String(item?.id || fullUrl),
        title: String(item?.title || query || 'GIF'),
        url: fullUrl,
        previewUrl,
      });
    }
    return out.slice(0, limit);
  } catch {
    return [];
  }
}

async function searchGiphyWeb(query: string, limit: number): Promise<GifItem[]> {
  try {
    const slug = query
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
    const pageUrl = slug
      ? `https://giphy.com/search/${encodeURIComponent(slug)}`
      : 'https://giphy.com/trending-gifs';

    const res = await fetchWithTimeout(pageUrl, 6500);
    if (!res.ok) return [];
    const html = await res.text();

    // Extract animated media*.giphy.com URLs (exclude static `_s` stills)
    const regex =
      /https:\/\/media[0-9]*\.giphy\.com\/media\/(?:v1\.[^/"'\\\s]+\/)?([a-zA-Z0-9_-]{8,30})\/(giphy|200w|200)\.(gif|webp)/g;

    const byId = new Map<string, { gif?: string; webp?: string }>();
    let match: RegExpExecArray | null;
    while ((match = regex.exec(html)) !== null) {
      const fullMatch = match[0];
      const id = match[1];
      const ext = match[3];
      const entry = byId.get(id) || {};
      if (ext === 'gif' && !entry.gif) entry.gif = fullMatch;
      if (ext === 'webp' && !entry.webp) entry.webp = fullMatch;
      byId.set(id, entry);
      if (byId.size >= limit + 8) break;
    }

    const out: GifItem[] = [];
    for (const [id, urls] of byId.entries()) {
      const gifUrl =
        urls.gif ||
        (urls.webp ? urls.webp.replace(/\.webp$/, '.gif') : `https://media.giphy.com/media/${id}/giphy.gif`);
      const previewUrl = urls.webp || gifUrl;
      out.push({
        id,
        title: query ? `${query} GIF` : 'Trending GIF',
        url: gifUrl,
        previewUrl,
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

async function searchKlipyWeb(query: string, limit: number): Promise<GifItem[]> {
  try {
    const slug = query.trim() || 'love';
    const pageUrl = `https://klipy.com/search/${encodeURIComponent(slug)}`;
    const res = await fetchWithTimeout(pageUrl, 6000);
    if (!res.ok) return [];
    const html = await res.text();

    const regex = /https:\/\/static\.klipy\.com\/ii\/[a-zA-Z0-9/_-]+\.(?:gif|webp)/g;
    const seen = new Set<string>();
    const out: GifItem[] = [];
    let match: RegExpExecArray | null;
    while ((match = regex.exec(html)) !== null) {
      const url = match[0];
      if (seen.has(url)) continue;
      seen.add(url);
      out.push({
        id: url,
        title: `${slug} GIF`,
        url,
        previewUrl: url,
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') || '').trim().slice(0, 80);
  const limitParam = Number(searchParams.get('limit') || '24');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 6), 30) : 24;

  let gifs = await searchKlipyApi(q, limit);
  let provider = 'klipy-api';

  if (gifs.length === 0) {
    gifs = await searchGiphyApi(q, limit);
    provider = 'giphy-api';
  }

  if (gifs.length === 0) {
    gifs = await searchGiphyWeb(q, limit);
    provider = 'giphy';
  }

  if (gifs.length === 0) {
    gifs = await searchKlipyWeb(q, limit);
    provider = 'klipy';
  }

  return NextResponse.json(
    { gifs, provider, query: q },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300',
      },
    }
  );
}
