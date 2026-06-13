import { NextRequest, NextResponse } from "next/server";
import { suggestUrls } from "@/lib/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST { url: string, candidates: string[] } -> { url, suggestions }
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const url = typeof (body as { url?: unknown })?.url === "string" ? ((body as { url: string }).url).trim() : "";
  const rawCandidates = (body as { candidates?: unknown })?.candidates;
  const candidates = Array.isArray(rawCandidates) ? rawCandidates.map((c) => String(c)) : [];

  if (!url) {
    return NextResponse.json({ error: "Body must include a 'url' string" }, { status: 400 });
  }

  try {
    const suggestions = await suggestUrls(url, candidates);
    return NextResponse.json({ url, suggestions });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Suggestion failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
