"use client";

import { useCallback, useRef, useState } from "react";

const MAX_URLS = 200;

/**
 * Extract URLs from pasted text or CSV/plain-text file contents. Splits on
 * newlines and commas, strips wrapping quotes, keeps only http(s) tokens, and
 * de-duplicates while preserving order. CSV header cells are dropped naturally
 * because they aren't valid URLs.
 */
export function parseUrls(text: string): string[] {
  const tokens = text
    .split(/[\r\n,]+/)
    .map((t) => t.trim().replace(/^["']+|["']+$/g, "").trim());

  const seen = new Set<string>();
  const out: string[] = [];
  for (const tok of tokens) {
    if (!/^https?:\/\//i.test(tok)) continue;
    const key = tok.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tok);
  }
  return out;
}

export default function UrlInput({
  onSubmit,
  loading,
}: {
  onSubmit: (urls: string[]) => void;
  loading: boolean;
}) {
  const [text, setText] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const urls = parseUrls(text);

  const ingestFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const contents = await Promise.all(Array.from(files).map((f) => f.text().catch(() => "")));
    const merged = contents.join("\n").trim();
    if (!merged) return;
    setText((prev) => (prev.trim() ? `${prev.trim()}\n${merged}` : merged));
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      void ingestFiles(e.dataTransfer.files);
    },
    [ingestFiles],
  );

  const submit = () => {
    if (loading) return;
    const parsed = parseUrls(text);
    if (parsed.length) onSubmit(parsed.slice(0, MAX_URLS));
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`relative rounded-xl border-2 border-dashed transition ${
          dragging
            ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30"
            : "border-slate-300 dark:border-slate-700"
        }`}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            "Paste 1–50 URLs, one per line:\nhttps://example.com/old/page\nhttps://example.com/legacy/article\n\n…or drop a CSV/.txt file here for bulk checks (100+ URLs)."
          }
          rows={10}
          spellCheck={false}
          className="w-full resize-y rounded-xl bg-transparent p-4 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="absolute bottom-3 right-3 rounded-md border border-slate-300 bg-white/80 px-2 py-1 text-xs font-medium text-slate-600 backdrop-blur transition hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900/80 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Upload CSV
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          multiple
          className="hidden"
          onChange={(e) => void ingestFiles(e.target.files)}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          <span className="font-semibold text-slate-700 dark:text-slate-200">{urls.length}</span> URL
          {urls.length === 1 ? "" : "s"} detected
          {urls.length > MAX_URLS ? (
            <span className="text-amber-600 dark:text-amber-400">
              {" "}
              · only the first {MAX_URLS} will be processed
            </span>
          ) : null}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setText("")}
            disabled={loading || !text}
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={loading || urls.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                Checking…
              </>
            ) : (
              "Check URLs"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
