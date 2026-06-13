import { NextRequest, NextResponse } from "next/server";
import { getSitemapUrls } from "@/lib/sitemap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/sitemap        -> cached sitemap URLs (24h Redis cache)
// GET /api/sitemap?refresh=1 -> bypass cache and refetch
export async function GET(req: NextRequest) {
  const refresh = req.nextUrl.searchParams.get("refresh") === "1";

  try {
    const { urls, cached, source } = await getSitemapUrls({ refresh });
    return NextResponse.json({ count: urls.length, cached, source, urls });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch sitemap";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
