"use client";

import { useMemo, useState } from "react";
import UrlInput from "@/components/UrlInput";
import ResultsTable from "@/components/ResultsTable";
import ThemeToggle from "@/components/ThemeToggle";
import type { ProcessResult, Row, UrlStatus } from "@/lib/types";

type StreamEvent =
  | { type: "start"; total: number; urls: string[] }
  | { type: "progress"; index: number; stage: UrlStatus }
  | { type: "result"; index: number; result: ProcessResult }
  | { type: "done" };

/** POST to /api/process and parse the Server-Sent Events stream. */
async function streamProcess(urls: string[], onEvent: (e: StreamEvent) => void): Promise<void> {
  const res = await fetch("/api/process", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ urls }),
  });

  if (!res.ok || !res.body) {
    let msg = `Request failed (${res.status})`;
    try {
      const j = await res.json();
      if (j?.error) msg = j.error;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let nl: number;
    while ((nl = buffer.indexOf("\n\n")) !== -1) {
      const chunk = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 2);
      const data = chunk
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("");
      if (!data) continue;
      try {
        onEvent(JSON.parse(data) as StreamEvent);
      } catch {
        /* ignore malformed event */
      }
    }
  }
}

function csvEscape(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function toCsv(rows: Row[]): string {
  const header = [
    "Original URL",
    "Status",
    "HTTP Status",
    "Final URL",
    "Top Suggestion",
    "Confidence",
    "Reason",
    "All Alternatives",
  ];
  const lines = [header.map(csvEscape).join(",")];

  for (const row of rows) {
    const r = row.result;
    const top = r?.suggestions?.[0];
    const alts = (r?.suggestions ?? []).map((s) => `${s.url} (${s.score}%)`).join(" | ");
    const cells = [
      row.url,
      r?.status ?? row.status,
      r?.httpStatus != null ? String(r.httpStatus) : "",
      r?.finalUrl ?? "",
      top?.url ?? "",
      top ? `${top.score}%` : "",
      top?.reason ?? "",
      alts,
    ];
    lines.push(cells.map((c) => csvEscape(String(c))).join(","));
  }

  return lines.join("\r\n");
}

function downloadCsv(rows: Row[]): void {
  const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `url-suggestions-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function Chip({ label, className }: { label: string; className: string }) {
  return <span className={`rounded-full px-2.5 py-1 font-semibold ${className}`}>{label}</span>;
}

export default function Home() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(() => {
    const counts = { healthy: 0, redirect: 0, broken: 0, error: 0 };
    for (const r of rows) {
      if (r.status === "healthy") counts.healthy++;
      else if (r.status === "redirect") counts.redirect++;
      else if (r.status === "broken") counts.broken++;
      else if (r.status === "error") counts.error++;
    }
    return counts;
  }, [rows]);

  const handleSubmit = async (urls: string[]) => {
    setError(null);
    setRows(urls.map((u) => ({ url: u, status: "pending" as UrlStatus })));
    setLoading(true);
    try {
      await streamProcess(urls, (e) => {
        if (e.type === "progress") {
          setRows((prev) => prev.map((r, i) => (i === e.index ? { ...r, status: e.stage } : r)));
        } else if (e.type === "result") {
          setRows((prev) =>
            prev.map((r, i) => (i === e.index ? { url: e.result.url, status: e.result.status, result: e.result } : r)),
          );
        }
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong while processing URLs.");
    } finally {
      setLoading(false);
    }
  };

  const handleRecheck = async (index: number) => {
    const url = rows[index]?.url;
    if (!url) return;
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, status: "checking" } : r)));
    try {
      await streamProcess([url], (e) => {
        if (e.type === "progress") {
          setRows((prev) => prev.map((r, i) => (i === index ? { ...r, status: e.stage } : r)));
        } else if (e.type === "result") {
          setRows((prev) =>
            prev.map((r, i) => (i === index ? { url: e.result.url, status: e.result.status, result: e.result } : r)),
          );
        }
      });
    } catch (err) {
      setRows((prev) =>
        prev.map((r, i) =>
          i === index
            ? {
                url,
                status: "error",
                result: {
                  url,
                  status: "error",
                  httpStatus: null,
                  finalUrl: null,
                  redirected: false,
                  suggestions: [],
                  error: err instanceof Error ? err.message : "Recheck failed",
                },
              }
            : r,
        ),
      );
    }
  };

  const hasResults = rows.length > 0;

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">URL Suggester</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Paste broken or outdated URLs and get AI-powered suggestions for working alternatives from your sitemap,
            ranked by confidence.
          </p>
        </div>
        <ThemeToggle />
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
        <UrlInput onSubmit={handleSubmit} loading={loading} />
      </section>

      {error ? (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : null}

      {hasResults ? (
        <section className="mt-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Chip
                className="bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300"
                label={`${summary.healthy} healthy`}
              />
              <Chip
                className="bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"
                label={`${summary.redirect} redirect`}
              />
              <Chip
                className="bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300"
                label={`${summary.broken} broken`}
              />
              {summary.error ? (
                <Chip
                  className="bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                  label={`${summary.error} error`}
                />
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => downloadCsv(rows)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Export CSV
            </button>
          </div>

          <ResultsTable rows={rows} onRecheck={handleRecheck} />
        </section>
      ) : null}

      <footer className="mt-12 border-t border-slate-200 pt-6 text-center text-xs text-slate-400 dark:border-slate-800 dark:text-slate-500">
        Built with Next.js &amp; Claude · Suggestions are AI-generated — verify before publishing.
      </footer>
    </main>
  );
}
