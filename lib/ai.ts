import Anthropic from "@anthropic-ai/sdk";
import type { Suggestion } from "./types";

// The spec calls for claude-sonnet-4-6 specifically for the matching task.
const MODEL = "claude-sonnet-4-6";
const MAX_CANDIDATES = 200; // upper bound on URLs sent to the model per request
const MAX_SUGGESTIONS = 5;

/* ----------------------------- candidate prefilter ----------------------------- */
// Sitemaps can hold thousands of URLs. We cheaply shortlist the most lexically
// similar candidates before asking the model to do the nuanced 0–100 scoring.

function tokenize(u: string): string[] {
  let s = u;
  try {
    const url = new URL(u);
    s = `${url.pathname} ${url.search}`;
  } catch {
    /* keep the raw string */
  }
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter((t) => t.length > 1);
}

function lastSegment(u: string): string {
  let path = u;
  try {
    path = new URL(u).pathname;
  } catch {
    path = u.replace(/[?#].*$/, "");
  }
  const parts = path.split("/").filter(Boolean);
  return (parts[parts.length - 1] || "").toLowerCase().replace(/\.[a-z0-9]+$/i, "");
}

function prefilter(broken: string, candidates: string[], limit: number): string[] {
  if (candidates.length <= limit) return candidates;

  const brokenTokens = new Set(tokenize(broken));
  const brokenSlug = lastSegment(broken);

  const scored = candidates.map((c) => {
    const tokens = tokenize(c);
    let overlap = 0;
    for (const t of tokens) if (brokenTokens.has(t)) overlap++;

    const slug = lastSegment(c);
    let bonus = 0;
    if (brokenSlug && slug) {
      if (slug === brokenSlug) bonus += 6;
      else if (slug.includes(brokenSlug) || brokenSlug.includes(slug)) bonus += 3;
    }
    return { c, score: overlap + bonus };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.c);
}

/* --------------------------------- prompt --------------------------------- */

const SYSTEM_PROMPT = `You are an expert at matching broken or outdated web URLs to the most relevant currently-live URLs from a website's sitemap. Your users are Adobe Experience Manager (AEM) authors and developers fixing broken links after content migrations or restructures.

You will receive ONE broken URL and a numbered list of candidate URLs that are known to be live. For the broken URL:
- Analyse its path segments, slug, query keywords, and the page intent they imply.
- Compare against each candidate on semantic meaning and topic, not merely raw string similarity.
- Score every candidate from 0 to 100 for how likely it is the correct replacement (100 = almost certainly the same page/content; 70-99 = strong match; 40-69 = plausible; 1-39 = weak; 0 = unrelated).

Return ONLY the top ${MAX_SUGGESTIONS} candidates, highest score first, as a raw JSON array. Each element must be an object of exactly this shape:
{"url": "<the exact candidate URL, copied verbatim>", "score": <integer 0-100>, "reason": "<one concise sentence explaining the match>"}

Rules:
- Use only URLs that appear in the candidate list, copied exactly.
- If nothing is a good match, still return your best guesses with appropriately low scores.
- Output the JSON array only — no prose, no markdown, no code fences.`;

/* ------------------------------ response parsing ------------------------------ */

function extractText(message: { content: Array<{ type: string; text?: string }> }): string {
  return message.content
    .map((block) => (block.type === "text" && typeof block.text === "string" ? block.text : ""))
    .join("\n")
    .trim();
}

interface RawSuggestion {
  url?: unknown;
  score?: unknown;
  reason?: unknown;
}

function parseSuggestions(text: string): RawSuggestion[] {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  }

  const tryParse = (raw: string): unknown => {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };

  // Prefer the substring between the first '[' and last ']' (defends against any stray prose).
  const start = t.indexOf("[");
  const end = t.lastIndexOf("]");
  const sliced = start !== -1 && end !== -1 && end > start ? t.slice(start, end + 1) : t;

  const parsed = tryParse(sliced) ?? tryParse(t);
  if (Array.isArray(parsed)) return parsed as RawSuggestion[];
  if (parsed && typeof parsed === "object" && Array.isArray((parsed as { suggestions?: unknown }).suggestions)) {
    return (parsed as { suggestions: RawSuggestion[] }).suggestions;
  }
  return [];
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function normalizeForMatch(u: string): string {
  return u.trim().replace(/\/+$/, "").toLowerCase();
}

/* --------------------------------- main API --------------------------------- */

/**
 * Ask Claude to rank candidate URLs as replacements for a broken URL.
 * Returns up to `max` validated suggestions (only URLs from the candidate list),
 * sorted by score descending. Throws if ANTHROPIC_API_KEY is missing.
 */
export async function suggestUrls(
  brokenUrl: string,
  candidates: string[],
  max = MAX_SUGGESTIONS,
): Promise<Suggestion[]> {
  const cleaned = candidates.map((c) => String(c).trim()).filter(Boolean);
  if (cleaned.length === 0) return [];

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not configured");

  const shortlist = prefilter(brokenUrl, cleaned, MAX_CANDIDATES);
  const client = new Anthropic({ apiKey });

  const userContent = [
    "Broken URL:",
    brokenUrl,
    "",
    `Candidate URLs (${shortlist.length}):`,
    shortlist.map((u, i) => `${i + 1}. ${u}`).join("\n"),
    "",
    `Return the JSON array of the top ${max} matches now.`,
  ].join("\n");

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userContent }],
  });

  const raw = parseSuggestions(extractText(message));

  // Map normalized candidate -> canonical (verbatim) URL so we only ever
  // surface URLs that genuinely exist in the candidate list.
  const byNorm = new Map<string, string>();
  for (const c of shortlist) byNorm.set(normalizeForMatch(c), c);

  const seen = new Set<string>();
  const suggestions: Suggestion[] = [];

  for (const item of raw) {
    const url = typeof item.url === "string" ? item.url.trim() : "";
    if (!url) continue;

    const canonical = byNorm.get(normalizeForMatch(url));
    if (!canonical || seen.has(canonical)) continue;
    seen.add(canonical);

    const scoreNum = typeof item.score === "number" ? item.score : Number(item.score);
    const score = Number.isFinite(scoreNum) ? clamp(Math.round(scoreNum), 0, 100) : 0;
    const reason = typeof item.reason === "string" ? item.reason.trim() : "";

    suggestions.push({ url: canonical, score, reason });
  }

  suggestions.sort((a, b) => b.score - a.score);
  return suggestions.slice(0, max);
}
