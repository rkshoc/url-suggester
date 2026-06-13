import { NextRequest, NextResponse } from "next/server";
import { checkUrl } from "@/lib/healthcheck";
import type { HealthResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_URLS = 200;

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const rawUrls = (body as { urls?: unknown })?.urls;
  if (!Array.isArray(rawUrls)) {
    return NextResponse.json({ error: "Body must include a 'urls' array" }, { status: 400 });
  }

  const urls = rawUrls
    .map((u) => String(u).trim())
    .filter(Boolean)
    .slice(0, MAX_URLS);

  const settled = await Promise.allSettled(urls.map((u) => checkUrl(u)));
  const results: HealthResult[] = settled.map((r, i) =>
    r.status === "fulfilled"
      ? r.value
      : { url: urls[i], status: null, finalUrl: null, redirected: false, ok: false, error: "Check failed" },
  );

  return NextResponse.json({ results });
}
