import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export interface SharedLinkPreview {
  url: string;
  title: string;
  description?: string | null;
  imageUrl?: string | null;
  siteName?: string | null;
  domain: string;
  kind: 'video' | 'article';
  embedUrl?: string | null;
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === 'metadata.google.internal'
  ) {
    return true;
  }
  // Block private IPv4 ranges
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(h)) {
    return true;
  }
  return false;
}

function parseYouTubeId(urlObj: URL): string | null {
  const host = urlObj.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'youtu.be') {
    const id = urlObj.pathname.replace(/^\/+/, '').split('/')[0];
    return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    if (urlObj.pathname === '/watch') {
      const id = urlObj.searchParams.get('v') || '';
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    const shortsMatch = urlObj.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{6,20})/);
    if (shortsMatch?.[1]) return shortsMatch[1];
  }
  return null;
}

function parseVimeoId(urlObj: URL): string | null {
  const host = urlObj.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'vimeo.com') {
    const m = urlObj.pathname.match(/^\/(\d{5,15})/);
    return m?.[1] || null;
  }
  return null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .trim();
}

function extractMeta(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
      new RegExp(
        `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
        'i'
      ),
      new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
        'i'
      ),
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m?.[1]) {
        return decodeHtmlEntities(m[1]);
      }
    }
  }
  return null;
}

function resolveMaybeRelativeUrl(raw: string | null, base: URL): string | null {
  if (!raw) return null;
  try {
    const resolved = new URL(raw, base);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.href;
    }
  } catch {
    return null;
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!rawUrl) {
      return NextResponse.json({ error: 'Missing url.' }, { status: 400 });
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    } catch {
      return NextResponse.json({ error: 'Invalid URL.' }, { status: 400 });
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return NextResponse.json({ error: 'Only http/https links are supported.' }, { status: 400 });
    }

    if (isBlockedHostname(parsed.hostname)) {
      return NextResponse.json({ error: 'Unsupported link host.' }, { status: 400 });
    }

    const domain = parsed.hostname.replace(/^www\./, '');
    const ytId = parseYouTubeId(parsed);
    const vimeoId = parseVimeoId(parsed);
    const isShortVideoSite = /(tiktok\.com|instagram\.com|reels|vimeo\.com|youtube\.com|youtu\.be)/i.test(
      domain
    );

    // Fast path for YouTube via official oEmbed (reliable title + crisp thumbnail!)
    if (ytId) {
      const embedUrl = `https://www.youtube.com/embed/${ytId}?autoplay=1`;
      let title = 'YouTube Video';
      let author = 'YouTube';
      let thumb = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;

      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(parsed.href)}`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (oembedRes.ok) {
          const data = await oembedRes.json();
          if (typeof data.title === 'string' && data.title.trim()) title = data.title.trim();
          if (typeof data.author_name === 'string' && data.author_name.trim()) {
            author = `YouTube · ${data.author_name.trim()}`;
          }
          if (typeof data.thumbnail_url === 'string' && data.thumbnail_url.trim()) {
            thumb = data.thumbnail_url.trim();
          }
        }
      } catch {
        // fallback thumbnail & title still work cleanly
      }

      const preview: SharedLinkPreview = {
        url: parsed.href,
        title,
        description: null,
        imageUrl: thumb,
        siteName: author,
        domain,
        kind: 'video',
        embedUrl,
      };
      return NextResponse.json({ preview });
    }

    // General OpenGraph / meta scraper with strict timeout & size cap
    let title: string | null = null;
    let description: string | null = null;
    let imageUrl: string | null = null;
    let siteName: string | null = null;
    let ogType: string | null = null;

    try {
      const res = await fetch(parsed.href, {
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; SchmoopieBot/1.0; +https://schmoopie.app)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('text/html') || contentType.includes('xhtml')) {
          const html = (await res.text()).slice(0, 260_000);
          title =
            extractMeta(html, ['og:title', 'twitter:title']) ||
            (() => {
              const t = html.match(/<title[^>]*>([^<]+)<\/title>/i);
              return t?.[1] ? decodeHtmlEntities(t[1]) : null;
            })();
          description = extractMeta(html, ['og:description', 'twitter:description', 'description']);
          const rawImg = extractMeta(html, ['og:image', 'og:image:secure_url', 'twitter:image']);
          imageUrl = resolveMaybeRelativeUrl(rawImg, parsed);
          siteName = extractMeta(html, ['og:site_name']);
          ogType = extractMeta(html, ['og:type']);
        }
      }
    } catch {
      // Fallback cleanly to basic domain card
    }

    const kind: 'video' | 'article' =
      vimeoId || isShortVideoSite || (ogType && ogType.toLowerCase().includes('video'))
        ? 'video'
        : 'article';

    const preview: SharedLinkPreview = {
      url: parsed.href,
      title: (title || domain).slice(0, 180),
      description: description ? description.slice(0, 260) : null,
      imageUrl,
      siteName: siteName || domain,
      domain,
      kind,
      embedUrl: vimeoId ? `https://player.vimeo.com/video/${vimeoId}?autoplay=1` : null,
    };

    return NextResponse.json({ preview });
  } catch {
    return NextResponse.json({ error: 'Could not preview link.' }, { status: 500 });
  }
}
