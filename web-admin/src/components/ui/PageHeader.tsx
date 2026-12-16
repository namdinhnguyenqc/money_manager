"use client";

import React from "react";

type PageHeaderProps = {
  /** Deprecated: kept for compatibility. */
  subtitle?: string;
  /** Primary page title rendered inside the page content. */
  title: string;
  /** Description paragraph below title */
  description?: string;
  /** Actions slot (buttons, etc.) — rendered on the right */
  actions?: React.ReactNode;
  /** Optional breadcrumb above title */
  breadcrumb?: React.ReactNode;
  /** Optional icon (kept for compatibility) */
  icon?: React.ReactNode;
};

/**
 * Compact operational page header across all Owner screens.
 */
export default function PageHeader({
  subtitle: _subtitle,
  title,
  description,
  actions,
  breadcrumb,
  icon: _icon,
}: PageHeaderProps) {
  return (
    <header className="mb-4 flex flex-col gap-2.5 sm:mb-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        {breadcrumb && <div className="mb-1.5 text-xs font-medium text-slate-500">{breadcrumb}</div>}
        <h1 className="text-xl font-semibold leading-7 tracking-[-0.025em] text-[#0B1220] sm:text-[22px]">
          {title}
        </h1>
        {description && (
          <p className="mt-0.5 max-w-2xl text-[13px] font-normal leading-5 text-slate-600">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}
