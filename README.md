# URL Suggester

AI-powered broken-URL fixer for **AEM authors and developers**. Paste broken or
outdated URLs and get ranked, working alternatives sourced from your site's
sitemap — with per-URL health checks, confidence scores, and CSV export.

Built with **Next.js 14 (App Router) + TypeScript**, **Tailwind CSS**, the
**Anthropic SDK** (`claude-sonnet-4-6`), **Axios** for HTTP health checks, and
**Upstash Redis** for sitemap caching.

---

## How it works

1. **Paste URLs** (1–50, one per line) or **drop a CSV** for bulk checks (100+).
2. Each URL is **health-checked** in parallel (HEAD → GET fallback, 5s timeout,
   follows redirects).
3. **Broken** URLs (non-2xx / network errors) trigger an AI lookup: the app
   fetches your sitemap (cached 24h in Redis), shortlists the most lexically
   similar candidates, and asks Claude to score the top 5 matches `0–100` with
   a reason for each.
4. Results stream back **live** over Server-Sent Events, so each row updates as
   it finishes (`Checking… → Finding matches… → result`).
5. **Healthy** and **redirecting** URLs are flagged and skip the AI step.

### Status legend

| Badge | Meaning |
| --- | --- |
| 🟢 **Healthy** | Final response was `2xx`, no redirect |
| 🟠 **Redirect** | Resolves `2xx` but the final URL differs from the one entered |
| 🔴 **Broken** | Non-`2xx`, or a network/transport failure — alternatives suggested |
| ⚪ **Error** | Unexpected processing failure |

---

## Project structure

```
app/
  layout.tsx              Root layout + no-flash theme script
  page.tsx                Input UI, SSE client, results, CSV export
  globals.css             Tailwind layers + base theme
  api/
    check-url/route.ts    Health-check an array of URLs
    sitemap/route.ts      Fetch + cache the target sitemap
    suggest/route.ts      AI suggestions for one broken URL
    process/route.ts      Orchestration with SSE progress streaming
components/               UrlInput, ResultsTable, StatusBadge, SuggestionList, CopyButton, ThemeToggle
lib/
  healthcheck.ts          Axios HEAD/GET checks with redirect + timeout handling
  sitemap.ts              Sitemap (+ index, +.gz) parsing & Redis caching
  ai.ts                   Candidate prefilter + Claude prompt + response parsing
  redis.ts                Lazy, optional Upstash Redis client
  types.ts                Shared types
```

API logic lives in `/lib` and is imported by thin route handlers, per the spec.

---

## Local setup

**Prerequisites:** Node.js ≥ 18.17.

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.local.example .env.local
#   then fill in the values (see below)

# 3. Run the dev server
npm run dev
# open http://localhost:3000
```

### Environment variables

Set these in `.env.local` (values provided separately):

| Variable | Required | Description |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Yes (for suggestions) | Anthropic API key. Without it, health checks still work but broken rows show an AI error. |
| `SITEMAP_URL` | Yes (for suggestions) | Sitemap URL of the target site (`sitemap.xml` or a sitemap index). Supports nested sitemap indexes and `.gz`. |
| `UPSTASH_REDIS_REST_URL` | Optional | Upstash Redis REST URL. If unset, the sitemap is fetched directly each time. |
| `UPSTASH_REDIS_REST_TOKEN` | Optional | Upstash Redis REST token. |

> The sitemap is cached under the key `target-sitemap` for 24 hours. If Redis is
> unavailable or errors, the app transparently falls back to a direct fetch.

---

## API reference

All routes run on the Node.js runtime.

### `POST /api/check-url`
```jsonc
// request
{ "urls": ["https://example.com/a", "https://example.com/b"] }
// response
{ "results": [{ "url": "...", "status": 200, "finalUrl": "...", "redirected": false, "ok": true }] }
```

### `GET /api/sitemap`
Returns the cached sitemap URLs. Add `?refresh=1` to bypass the cache.
```jsonc
{ "count": 1234, "cached": true, "source": "redis", "urls": ["..."] }
```

### `POST /api/suggest`
```jsonc
// request
{ "url": "https://example.com/old/page", "candidates": ["https://example.com/new/page", "..."] }
// response
{ "url": "...", "suggestions": [{ "url": "...", "score": 92, "reason": "..." }] }
```

### `POST /api/process` (Server-Sent Events)
Accepts `{ "urls": [...] }` and streams newline-delimited SSE events:
```
data: {"type":"start","total":2,"urls":[...]}
data: {"type":"progress","index":0,"stage":"checking"}
data: {"type":"progress","index":0,"stage":"suggesting"}
data: {"type":"result","index":0,"result":{...}}
data: {"type":"done"}
```

---

## Deploy to Vercel

This app deploys cleanly on the **Vercel free (Hobby) tier**.

1. Push this repo to GitHub.
2. In Vercel, **Add New → Project** and import the repo. The framework is
   auto-detected as Next.js (see `vercel.json`); no build settings to change.
3. Add the environment variables under **Settings → Environment Variables**:
   `ANTHROPIC_API_KEY`, `SITEMAP_URL`, and (optionally)
   `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`.
4. **Deploy.**

The API routes set `maxDuration = 60`, the current Hobby limit, and stream
progress via SSE so long batches surface results as they complete.

> **Tip:** Upstash Redis has a generous free tier and integrates with Vercel via
> the Marketplace, which can populate `UPSTASH_REDIS_REST_URL` /
> `UPSTASH_REDIS_REST_TOKEN` automatically.

### Notes & limits

- A single batch is capped at **200 URLs**; up to **200 sitemap candidates** are
  sent to the model per broken URL (after a lexical prefilter), to bound latency
  and token cost.
- Very large batches may approach the 60s function limit — results stream in as
  each URL completes, and any unfinished rows can be re-run with **Recheck**.
- Suggestions are AI-generated. Always verify before publishing redirects.
