"use client";

import React from "react";
import Card from "./Card";

type MetricTone = "default" | "primary" | "success" | "danger" | "warning";

type MetricCardProps = {
  label: string;
  value: React.ReactNode;
  description?: string;
  icon?: React.ReactNode;
  tone?: MetricTone;
  className?: string;
};

const toneClasses: Record<MetricTone, { icon: string; value: string }> = {
  default: { icon: "bg-slate-100 text-slate-600", value: "text-slate-900" },
  primary: { icon: "bg-blue-50 text-blue-700", value: "text-blue-700" },
  success: { icon: "bg-emerald-50 text-emerald-700", value: "text-emerald-700" },
  danger: { icon: "bg-rose-50 text-rose-700", value: "text-rose-700" },
  warning: { icon: "bg-amber-50 text-amber-800", value: "text-amber-700" },
};

/** Compact operational metric card (inline icon + label, flat-by-default). */
export default function MetricCard({
  label,
  value,
  description,
  icon,
  tone = "default",
  className = "",
}: MetricCardProps) {
  const styles = toneClasses[tone];

  return (
    <Card className={`min-w-0 px-4 py-3.5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="truncate text-xs font-semibold text-slate-600">{label}</div>
        {icon && (
          <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${styles.icon}`}>
            {icon}
          </div>
        )}
      </div>
      <div
        className={`mt-1.5 text-base font-bold leading-6 tabular-nums break-words sm:text-lg ${styles.value}`}
        title={typeof value === "string" ? value : undefined}
      >
        {value}
      </div>
      {description && <div className="mt-1 text-xs font-medium text-slate-500">{description}</div>}
    </Card>
  );
}
