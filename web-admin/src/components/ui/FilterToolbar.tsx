"use client";

import React from "react";
import { filterTabTrack, filterTabActive, filterTabInactive } from "./design-tokens";
import { Select } from "./Input";

export type FilterTabItem<T extends string> = {
  value: T;
  label: string;
  count?: number;
};

type FilterToolbarProps<T extends string> = {
  tabs?: FilterTabItem<T>[];
  activeTab?: T;
  onTabChange?: (value: T) => void;
  ariaLabel?: string;
  /** Additional left-side controls when custom children are needed alongside or instead of tabs. */
  children?: React.ReactNode;
  /** Right-aligned search, selects, or compact action controls. */
  actions?: React.ReactNode;
  className?: string;
};

/**
 * Hybrid operational filter toolbar:
 * - Desktop (sm+): clean segmented primary view tabs with live counts on the left,
 *   secondary dropdowns & search on the right.
 * - Mobile (<640px): when there are 4+ status tabs, automatically collapses into a
 *   clean native Select dropdown with counts so users never have to fight cramped horizontal scrolling.
 */
export default function FilterToolbar<T extends string>({
  tabs,
  activeTab,
  onTabChange,
  ariaLabel = "Lọc theo trạng thái",
  children,
  actions,
  className = "",
}: FilterToolbarProps<T>) {
  const collapseToSelectOnMobile = Boolean(tabs && tabs.length >= 4);

  return (
    <div
      className={`mb-4 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between ${className}`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {tabs && tabs.length > 0 && onTabChange && (
          <>
            {collapseToSelectOnMobile && (
              <div className="w-full sm:hidden">
                <Select
                  aria-label={ariaLabel}
                  value={activeTab ?? tabs[0].value}
                  onChange={(e) => onTabChange(e.target.value as T)}
                >
                  {tabs.map((tab) => (
                    <option key={tab.value} value={tab.value}>
                      {typeof tab.count === "number" ? `${tab.label} (${tab.count})` : tab.label}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div
              role="group"
              aria-label={ariaLabel}
              className={`${filterTabTrack} ${collapseToSelectOnMobile ? "hidden sm:inline-flex" : ""}`}
            >
              {tabs.map((tab) => {
                const active = tab.value === activeTab;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onTabChange(tab.value)}
                    className={active ? filterTabActive : filterTabInactive}
                  >
                    <span>{tab.label}</span>
                    {typeof tab.count === "number" && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none tabular-nums ${
                          active
                            ? "bg-blue-50 text-blue-700"
                            : "bg-slate-200/70 text-slate-600"
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
        {children}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto lg:shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}
