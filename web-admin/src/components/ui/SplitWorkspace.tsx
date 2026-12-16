"use client";

import React from "react";

type SplitWorkspaceProps = {
  /** Primary column (form sections or paper receipt/bill). */
  children: React.ReactNode;
  /** Secondary rail (live QR preview or sticky action panel). */
  aside: React.ReactNode;
  /** Width of the right rail on lg+ viewports. */
  asideWidth?: "default" | "wide";
  /** Keep the right rail sticky while scrolling the main column. */
  stickyAside?: boolean;
  /** Show aside above main column on mobile (< lg). */
  asideFirstOnMobile?: boolean;
  className?: string;
};

/**
 * 2-column operational workspace (`max-w-6xl` = 1152px when paired with
 * `<PageContainer width="split">`). Eliminates the cramped 768px single-column
 * tunnel on forms and QR/Bill detail views.
 */
export default function SplitWorkspace({
  children,
  aside,
  asideWidth = "default",
  stickyAside = true,
  asideFirstOnMobile = false,
  className = "",
}: SplitWorkspaceProps) {
  const colsClass =
    asideWidth === "wide"
      ? "lg:grid-cols-[minmax(0,1fr)_380px]"
      : "lg:grid-cols-[minmax(0,1fr)_348px]";

  return (
    <div className={`grid grid-cols-1 gap-5 lg:items-start ${colsClass} ${className}`}>
      <div className={`min-w-0 ${asideFirstOnMobile ? "order-2 lg:order-1" : ""}`}>
        {children}
      </div>
      <aside
        className={`min-w-0 space-y-4 ${asideFirstOnMobile ? "order-1 lg:order-2" : ""} ${
          stickyAside ? "lg:sticky lg:top-16" : ""
        }`}
      >
        {aside}
      </aside>
    </div>
  );
}
