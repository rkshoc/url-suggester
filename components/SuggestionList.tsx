import type { Suggestion } from "@/lib/types";
import CopyButton from "./CopyButton";

function scoreColor(score: number): string {
  if (score >= 70) return "bg-green-500";
  if (score >= 40) return "bg-amber-500";
  return "bg-red-500";
}

export default function SuggestionList({ suggestions }: { suggestions: Suggestion[] }) {
  if (!suggestions.length) {
    return <p className="text-sm text-slate-500 dark:text-slate-400">No alternative suggestions found.</p>;
  }

  return (
    <ol className="space-y-3">
      {suggestions.map((s, i) => (
        <li
          key={`${s.url}-${i}`}
          className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block break-all text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                {s.url}
              </a>
              {s.reason ? (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{s.reason}</p>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-sm font-semibold tabular-nums">{s.score}%</span>
              <CopyButton text={s.url} />
            </div>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            <div className={`h-full ${scoreColor(s.score)}`} style={{ width: `${s.score}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}
