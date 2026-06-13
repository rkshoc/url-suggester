// Shared types used across the API routes, lib helpers, and the UI.

export type UrlStatus =
  | "pending" // queued, not started
  | "checking" // running the health check
  | "suggesting" // broken — asking the AI for alternatives
  | "healthy" // 2xx, no redirect
  | "redirect" // 2xx but the final URL differs from the requested one
  | "broken" // non-2xx / network failure — suggestions attempted
  | "error"; // unexpected processing failure

export interface Suggestion {
  /** A working URL from the sitemap, copied verbatim. */
  url: string;
  /** Relevance score 0–100 (higher = more likely the correct replacement). */
  score: number;
  /** One concise sentence explaining why this candidate matches. */
  reason: string;
}

export interface HealthResult {
  url: string;
  /** HTTP status of the final response, or null on a network/transport error. */
  status: number | null;
  /** Final URL after following redirects (null when the request never resolved). */
  finalUrl: string | null;
  /** True when the final URL differs from the requested URL. */
  redirected: boolean;
  /** True when the final status is 2xx. */
  ok: boolean;
  /** Human-friendly error message for transport failures. */
  error?: string;
}

export interface ProcessResult {
  url: string;
  status: "healthy" | "redirect" | "broken" | "error";
  httpStatus: number | null;
  finalUrl: string | null;
  redirected: boolean;
  suggestions: Suggestion[];
  /** Health-check / transport error message, if any. */
  error?: string;
  /** AI-suggestion error message, if the model call failed. */
  aiError?: string;
}

/** A row in the results table — tracks live status as SSE events arrive. */
export interface Row {
  url: string;
  status: UrlStatus;
  result?: ProcessResult;
}
