"use client";

import { Fragment, useState } from "react";
import type { Row } from "@/lib/types";
import StatusBadge from "./StatusBadge";
import SuggestionList from "./SuggestionList";
import CopyButton from "./CopyButton";

function barColor(score: number): string {
  if (score >= 70) return "bg-green-500";
  if (score >= 40) return "bg-amber-500";
  return "bg-red-500";
}

export default function ResultsTable({
  rows,
  onRecheck,
}: {
  rows: Row[];
  onRecheck: (index: number) => void;
}) {
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const toggle = (i: number) => setExpanded((prev) => ({ ...prev, [i]: !prev[i] }));

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
      <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
          <tr>
            <th className="px-4 py-3 font-semibold">Original URL</th>
            <th className="px-4 py-3 font-semibold">HTTP Status</th>
            <th className="px-4 py-3 font-semibold">Top Suggestion</th>
            <th className="px-4 py-3 font-semibold">Confidence</th>
            <th className="px-4 py-3 font-semibold">Alternatives</th>
            <th className="px-4 py-3 text-right font-semibold">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {rows.map((row, i) => {
            const result = row.result;
            const alts = result?.suggestions ?? [];
            const top = alts[0];
            const isOpen = !!expanded[i];
            const busy = row.status === "pending" || row.status === "checking" || row.status === "suggesting";

            return (
              <Fragment key={`${row.url}-${i}`}>
                <tr className="align-top">
                  <td className="max-w-[22rem] px-4 py-3">
                    <a
                      href={row.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block break-all font-medium text-slate-800 hover:underline dark:text-slate-100"
                    >
                      {row.url}
                    </a>
                    {result?.redirected && result.finalUrl ? (
                      <p className="mt-1 break-all text-xs text-amber-600 dark:text-amber-400">→ {result.finalUrl}</p>
                    ) : null}
                    {result?.error ? (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-400">{result.error}</p>
                    ) : null}
                    {result?.aiError ? (
                      <p className="mt-1 text-xs text-red-500 dark:text-red-400">AI: {result.aiError}</p>
                    ) : null}
                  </td>

                  <td className="px-4 py-3">
                    <StatusBadge status={row.status} httpStatus={result?.httpStatus ?? undefined} />
                  </td>

                  <td className="max-w-[20rem] px-4 py-3">
                    {busy ? (
                      <span className="text-slate-400">…</span>
                    ) : top ? (
                      <a
                        href={top.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block break-all text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {top.url}
                      </a>
                    ) : row.status === "broken" ? (
                      <span className="text-slate-400">No match</span>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    {top ? (
                      <div className="flex items-center gap-2">
                        <span className="font-semibold tabular-nums">{top.score}%</span>
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                          <div className={`h-full ${barColor(top.score)}`} style={{ width: `${top.score}%` }} />
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    {alts.length ? (
                      <button
                        type="button"
                        onClick={() => toggle(i)}
                        className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {isOpen ? "Hide" : `Show ${alts.length}`}
                      </button>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      {top ? <CopyButton text={top.url} /> : null}
                      <button
                        type="button"
                        onClick={() => onRecheck(i)}
                        disabled={busy}
                        className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Recheck
                      </button>
                    </div>
                  </td>
                </tr>

                {isOpen && alts.length ? (
                  <tr className="bg-slate-50/70 dark:bg-slate-900/40">
                    <td colSpan={6} className="px-4 py-4">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        All alternatives for{" "}
                        <span className="font-mono normal-case text-slate-700 dark:text-slate-200">{row.url}</span>
                      </p>
                      <SuggestionList suggestions={alts} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
