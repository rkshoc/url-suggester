import axios from "axios";
import { gunzipSync } from "zlib";
import { getRedis } from "./redis";

const CACHE_KEY = "target-sitemap";
const CACHE_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const MAX_URLS = 50000; // hard cap to protect memory / token budgets
const MAX_DEPTH = 3; // sitemap-index nesting depth

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#39;": "'",
  "&#038;": "&",
};

function decodeXml(s: string): string {
  return s.replace(/&(?:amp|lt|gt|quot|apos|#39|#038);/g, (m) => ENTITIES[m] ?? m);
}

async function fetchRaw(url: string): Promise<string> {
  const isGzip = /\.gz($|\?)/i.test(url);
  const res = await axios.get(url, {
    timeout: 12000,
    responseType: isGzip ? "arraybuffer" : "text",
    maxContentLength: 40 * 1024 * 1024,
    maxBodyLength: 40 * 1024 * 1024,
    decompress: true,
    validateStatus: () => true,
    headers: {
      "User-Agent": "URL-Suggester/1.0 (+sitemap)",
      Accept: "application/xml,text/xml;q=0.9,*/*;q=0.8",
    },
  });

  if (res.status >= 400) {
    throw new Error(`Sitemap request failed (${res.status})`);
  }

  if (isGzip) {
    const buf = Buffer.from(res.data as ArrayBuffer);
    try {
      return gunzipSync(buf).toString("utf8");
    } catch {
      // Not actually gzipped (or already decompressed by the server).
      return buf.toString("utf8");
    }
  }

  return typeof res.data === "string" ? res.data : String(res.data);
}

async function crawl(url: string, depth: number, seen: Set<string>, acc: string[]): Promise<void> {
  if (depth > MAX_DEPTH || seen.has(url) || acc.length >= MAX_URLS) return;
  seen.add(url);

  let xml: string;
  try {
    xml = await fetchRaw(url);
  } catch {
    return; // skip unreachable sub-sitemaps rather than failing the whole crawl
  }

  const locs = [...xml.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)]
    .map((m) => decodeXml(m[1].trim()))
    .filter(Boolean);

  const isIndex = /<sitemapindex[\s>]/i.test(xml);

  if (isIndex) {
    for (const loc of locs) {
      if (acc.length >= MAX_URLS) break;
      await crawl(loc, depth + 1, seen, acc);
    }
  } else {
    for (const loc of locs) {
      if (acc.length >= MAX_URLS) break;
      acc.push(loc);
    }
  }
}

/** Fetch and parse a sitemap (or sitemap index) into a flat list of live URLs. */
export async function fetchSitemapUrls(sitemapUrl: string): Promise<string[]> {
  const acc: string[] = [];
  await crawl(sitemapUrl, 0, new Set<string>(), acc);

  // De-duplicate while preserving order.
  const seen = new Set<string>();
  const out: string[] = [];
  for (const u of acc) {
    if (!seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  }
  return out;
}

export interface SitemapResult {
  urls: string[];
  cached: boolean;
  source: string;
}

/**
 * Get the target sitemap's URLs, served from Upstash Redis (24h TTL) when
 * available. Falls back to a direct fetch if Redis is unconfigured or errors.
 */
export async function getSitemapUrls(opts: { refresh?: boolean } = {}): Promise<SitemapResult> {
  const sitemapUrl = process.env.SITEMAP_URL;
  if (!sitemapUrl) throw new Error("SITEMAP_URL is not configured");

  const redis = getRedis();

  if (redis && !opts.refresh) {
    try {
      const cached = await redis.get<string[]>(CACHE_KEY);
      if (Array.isArray(cached) && cached.length > 0) {
        return { urls: cached, cached: true, source: "redis" };
      }
    } catch {
      // Cache read failed — fall through to a direct fetch.
    }
  }

  const urls = await fetchSitemapUrls(sitemapUrl);

  if (redis && urls.length > 0) {
    try {
      await redis.set(CACHE_KEY, urls, { ex: CACHE_TTL_SECONDS });
    } catch {
      // Cache write failed — non-fatal.
    }
  }

  return { urls, cached: false, source: redis ? "origin" : "origin (no cache)" };
}
