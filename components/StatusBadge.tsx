import type { UrlStatus } from "@/lib/types";

const STYLES: Record<UrlStatus, { label: string; className: string; pulse?: boolean }> = {
  pending: {
    label: "Pending",
    className: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  },
  checking: {
    label: "Checking…",
    className: "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300",
    pulse: true,
  },
  suggesting: {
    label: "Finding matches…",
    className: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300",
    pulse: true,
  },
  healthy: {
    label: "Healthy",
    className: "bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300",
  },
  redirect: {
    label: "Redirect",
    className: "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300",
  },
  broken: {
    label: "Broken",
    className: "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300",
  },
  error: {
    label: "Error",
    className: "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300",
  },
};

export default function StatusBadge({
  status,
  httpStatus,
}: {
  status: UrlStatus;
  httpStatus?: number | null;
}) {
  const s = STYLES[status] ?? STYLES.pending;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.className} ${
        s.pulse ? "animate-pulse" : ""
      }`}
    >
      {s.label}
      {typeof httpStatus === "number" ? <span className="font-mono opacity-80">{httpStatus}</span> : null}
    </span>
  );
}
