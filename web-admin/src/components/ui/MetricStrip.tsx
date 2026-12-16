"use client";

import React from "react";

export type MetricStripTone = "default" | "primary" | "success" | "warning" | "danger";

export type MetricStripDelta = {
  label: string;
  tone?: "positive" | "negative" | "neutral";
};

export type MetricStripItem = {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: MetricStripTone;
  delta?: MetricStripDelta;
  progress?: number; // 0-100 subtle collection/occupancy bar
  icon?: React.ReactNode;
  /** Use "compact" for non-numeric text or date ranges so they never wrap into huge 2-line headlines. */
  size?: "metric" | "compact";
};

/* Crisp Financial Gravity: primary figures stay deep obsidian ink;
   semantic status color is carried cleanly by dot, icon tint, delta pill, or critical danger alert. */
const valueToneMap: Record<MetricStripTone, string> = {
  default: "text-[#0B1220]",
  primary: "text-[#0B1220]",
  success: "text-[#0B1220]",
  warning: "text-[#0B1220]",
  danger: "text-rose-700",
};

const dotToneMap: Record<MetricStripTone, string> = {
  default: "bg-slate-400",
  primary: "bg-blue-600",
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-rose-500",
};

const iconBgMap: Record<MetricStripTone, string> = {
  default: "bg-slate-100 text-slate-600",
  primary: "bg-blue-50 text-blue-600",
  success: "bg-emerald-50 text-emerald-600",
  warning: "bg-amber-50 text-amber-600",
  danger: "bg-rose-50 text-rose-600",
};

const deltaToneMap: Record<NonNullable<MetricStripDelta["tone"]>, string> = {
  positive: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
  negative: "bg-rose-50 text-rose-800 border-rose-200/80",
  neutral: "bg-slate-100 text-slate-700 border-slate-200/80",
};

const progressToneMap: Record<MetricStripTone, string> = {
  default: "bg-slate-500",
  primary: "bg-blue-600",
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-rose-500",
};

const colCountMap: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-2 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-2 lg:grid-cols-5",
};

/**
 * Formats trailing VND currency glyph (₫) subtly lighter/smaller than the digits
 * so large financial numbers carry clean typographic gravity.
 */
function renderValueWithSoftCurrency(val: React.ReactNode): React.ReactNode {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  if (!trimmed.endsWith("₫")) return val;
  const numeric = trimmed.slice(0, -1).trimEnd();
  return (
    <>
      <span>{numeric}</span>
      <span className="ml-1 text-[0.72em] font-medium text-slate-400">₫</span>
    </>
  );
}

/**
 * Detects descriptive text / date ranges (e.g. "01/01/2026 → 31/12/2026" or "Ngày 5 hằng tháng")
 * so they automatically render at a refined compact scale instead of wrapping in giant 22px headlines.
 */
function isLongTextValue(val: React.ReactNode): boolean {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (trimmed.endsWith("₫")) return false;
  return trimmed.includes("→") || trimmed.includes("–") || trimmed.length > 15;
}

/**
 * Clean KPI strip lifted off the #F6F8FC canvas.
 * Automatically scales numeric KPIs vs text/date values, supports subtle tinted icons,
 * period delta pills, and micro progress bars.
 */
export default function MetricStrip({
  items,
  className = "",
}: {
  items: MetricStripItem[];
  className?: string;
}) {
  if (!items.length) return null;
  const gridCols = colCountMap[Math.min(items.length, 5)] || "grid-cols-2 lg:grid-cols-4";

  return (
    <div
      className={`mb-4 overflow-hidden rounded-xl border border-slate-200/85 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`}
    >
      <div className={`grid ${gridCols} divide-x divide-y divide-slate-100 lg:divide-y-0`}>
        {items.map((item, idx) => {
          const tone = item.tone ?? "default";
          const compact = item.size === "compact" || (item.size !== "metric" && isLongTextValue(item.value));
          return (
            <div
              key={`${item.label}-${idx}`}
              className="min-w-0 px-3.5 py-3 transition-colors hover:bg-slate-50/70 sm:px-4 sm:py-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 text-[11px] font-medium text-slate-500 sm:text-xs">
                  {item.icon ? (
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${iconBgMap[tone]}`}>
                      {item.icon}
                    </span>
                  ) : (
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotToneMap[tone]}`} />
                  )}
                  <span className="truncate">{item.label}</span>
                </div>
                {item.delta && (
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none tabular-nums ${
                      deltaToneMap[item.delta.tone ?? "neutral"]
                    }`}
                  >
                    {item.delta.label}
                  </span>
                )}
              </div>

              <div
                className={
                  compact
                    ? `mt-2 text-sm font-semibold leading-snug tracking-[-0.01em] tabular-nums sm:text-[15px] sm:leading-6 whitespace-nowrap truncate ${valueToneMap[tone]}`
                    : `mt-1.5 text-base font-semibold leading-snug tracking-[-0.025em] tabular-nums break-words sm:text-[21px] sm:leading-7 ${valueToneMap[tone]}`
                }
                title={typeof item.value === "string" ? item.value : undefined}
              >
                {renderValueWithSoftCurrency(item.value)}
              </div>

              {typeof item.progress === "number" && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${progressToneMap[tone]}`}
                    style={{ width: `${Math.max(0, Math.min(100, item.progress))}%` }}
                  />
                </div>
              )}

              {item.hint && (
                <div className="mt-1 truncate text-xs font-normal text-slate-500">
                  {item.hint}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
