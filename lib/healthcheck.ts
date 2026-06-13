import axios, { AxiosError, AxiosResponse } from "axios";
import type { HealthResult } from "./types";

const DEFAULT_TIMEOUT_MS = 5000;

function stripTrailingSlash(u: string): string {
  return u.replace(/\/+$/, "");
}

function friendlyError(err: AxiosError): string {
  switch (err.code) {
    case "ECONNABORTED":
    case "ETIMEDOUT":
      return "Timed out";
    case "ENOTFOUND":
      return "Domain not found";
    case "ECONNREFUSED":
      return "Connection refused";
    case "ECONNRESET":
      return "Connection reset";
    case "ERR_FR_TOO_MANY_REDIRECTS":
      return "Too many redirects";
    case "CERT_HAS_EXPIRED":
    case "DEPTH_ZERO_SELF_SIGNED_CERT":
    case "UNABLE_TO_VERIFY_LEAF_SIGNATURE":
      return "SSL certificate error";
    default:
      return err.code || err.message || "Request failed";
  }
}

function finalUrlOf(resp: AxiosResponse, fallback: string): string {
  // In Node, axios exposes the final (post-redirect) URL on the request object.
  const req = resp.request as { res?: { responseUrl?: string }; responseURL?: string } | undefined;
  return req?.res?.responseUrl || req?.responseURL || fallback;
}

/**
 * Check a single URL's health: issues a HEAD (falling back to GET when HEAD is
 * not allowed/errors), follows up to 5 redirects, and reports the final status
 * and resolved URL. Never throws — transport failures are returned as `error`.
 */
export async function checkUrl(rawUrl: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<HealthResult> {
  const url = rawUrl.trim();
  const base: HealthResult = { url, status: null, finalUrl: null, redirected: false, ok: false };

  let parsed: URL;
  try {
    parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ...base, error: "Unsupported protocol" };
    }
  } catch {
    return { ...base, error: "Invalid URL" };
  }

  const common = {
    timeout: timeoutMs,
    maxRedirects: 5,
    validateStatus: () => true, // never throw on 4xx/5xx
    headers: { "User-Agent": "URL-Suggester/1.0 (+health-check)", Accept: "*/*" },
  };

  const finalize = (resp: AxiosResponse): HealthResult => {
    const status = resp.status;
    const finalUrl = finalUrlOf(resp, url);
    const redirected = stripTrailingSlash(finalUrl) !== stripTrailingSlash(url);
    const ok = status >= 200 && status < 300;
    return { url, status, finalUrl, redirected, ok };
  };

  const getStreaming = async (): Promise<HealthResult> => {
    const get = await axios.get(url, { ...common, responseType: "stream" });
    // We only need headers/status — release the socket without downloading the body.
    try {
      (get.data as { destroy?: () => void } | undefined)?.destroy?.();
    } catch {
      /* ignore */
    }
    return finalize(get);
  };

  try {
    const head = await axios.head(url, common);
    // Some servers reject HEAD; retry with GET in those cases.
    if (head.status === 0 || head.status === 403 || head.status === 405 || head.status === 501) {
      return await getStreaming();
    }
    return finalize(head);
  } catch {
    try {
      return await getStreaming();
    } catch (err) {
      return { ...base, error: friendlyError(err as AxiosError) };
    }
  }
}
