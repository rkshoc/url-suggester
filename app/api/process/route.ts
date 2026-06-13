import { NextRequest } from "next/server";
import { checkUrl } from "@/lib/healthcheck";
import { getSitemapUrls } from "@/lib/sitemap";
import { suggestUrls } from "@/lib/ai";
import type { ProcessResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_URLS = 200;

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Orchestration endpoint. Accepts { urls: string[] } and streams per-URL
 * progress + results via Server-Sent Events:
 *   { type: "start", total, urls }
 *   { type: "progress", index, stage: "checking" | "suggesting" }
 *   { type: "result", index, result: ProcessResult }
 *   { type: "done" }
 *
 * Each URL is processed in parallel (Promise.allSettled). Broken URLs trigger a
 * sitemap fetch (done once, lazily, and shared) followed by an AI suggestion.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body", 400);
  }

  const rawUrls = (body as { urls?: unknown })?.urls;
  const urls = Array.isArray(rawUrls)
    ? rawUrls.map((u) => String(u).trim()).filter(Boolean).slice(0, MAX_URLS)
    : [];

  if (urls.length === 0) {
    return jsonError("Body must include a non-empty 'urls' array", 400);
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (obj: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        } catch {
          /* controller already closed */
        }
      };

      send({ type: "start", total: urls.length, urls });

      // Fetch sitemap candidates once, lazily, the first time we hit a broken URL.
      let candidatesPromise: Promise<string[]> | null = null;
      const getCandidates = (): Promise<string[]> => {
        if (!candidatesPromise) {
          candidatesPromise = getSitemapUrls()
            .then((r) => r.urls)
            .catch(() => [] as string[]);
        }
        return candidatesPromise;
      };

      await Promise.allSettled(
        urls.map(async (url, index) => {
          send({ type: "progress", index, stage: "checking" });

          let result: ProcessResult;
          try {
            const health = await checkUrl(url);

            if (health.error || health.status === null) {
              result = {
                url,
                status: "broken",
                httpStatus: health.status,
                finalUrl: health.finalUrl,
                redirected: false,
                suggestions: [],
                error: health.error,
              };
            } else if (health.ok && health.redirected) {
              result = {
                url,
                status: "redirect",
                httpStatus: health.status,
                finalUrl: health.finalUrl,
                redirected: true,
                suggestions: [],
              };
            } else if (health.ok) {
              result = {
                url,
                status: "healthy",
                httpStatus: health.status,
                finalUrl: health.finalUrl,
                redirected: false,
                suggestions: [],
              };
            } else {
              result = {
                url,
                status: "broken",
                httpStatus: health.status,
                finalUrl: health.finalUrl,
                redirected: health.redirected,
                suggestions: [],
              };
            }

            // Only broken URLs get AI suggestions; healthy/redirect are skipped.
            if (result.status === "broken") {
              send({ type: "progress", index, stage: "suggesting" });
              try {
                const candidates = await getCandidates();
                result.suggestions = await suggestUrls(url, candidates);
              } catch (aiErr) {
                result.aiError = aiErr instanceof Error ? aiErr.message : "Suggestion failed";
              }
            }
          } catch (err) {
            result = {
              url,
              status: "error",
              httpStatus: null,
              finalUrl: null,
              redirected: false,
              suggestions: [],
              error: err instanceof Error ? err.message : "Processing failed",
            };
          }

          send({ type: "result", index, result });
        }),
      );

      send({ type: "done" });
      closed = true;
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
