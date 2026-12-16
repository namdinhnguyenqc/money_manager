"use client";

import React from "react";
import {
  segmentedTrack,
  segmentedTrackFull,
  segmentedItemBase,
  segmentedItemSizes,
  segmentedItemActive,
  segmentedItemInactive,
} from "./design-tokens";

export type SegmentedOption<T extends string> = {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
};

type SegmentedControlProps<T extends string> = {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: keyof typeof segmentedItemSizes;
  fullWidth?: boolean;
  ariaLabel?: string;
  className?: string;
};

/**
 * Neutral segmented mode switcher.
 * Replaces primary-blue <Button> toggles inside forms and toolbars so each
 * screen respects DESIGN.md's One Action Color Rule (only 1 primary blue CTA).
 */
export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  fullWidth = false,
  ariaLabel,
  className = "",
}: SegmentedControlProps<T>) {
  const trackClass = fullWidth ? segmentedTrackFull : segmentedTrack;

  return (
    <div role="group" aria-label={ariaLabel} className={`${trackClass} ${className}`}>
      {options.map((opt) => {
        const active = opt.value === value;
        const itemClass = [
          segmentedItemBase,
          segmentedItemSizes[size],
          active ? segmentedItemActive : segmentedItemInactive,
        ].join(" ");

        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            className={itemClass}
          >
            {opt.icon && <span className="shrink-0 flex items-center">{opt.icon}</span>}
            <span className={fullWidth ? "truncate" : "whitespace-nowrap"}>{opt.label}</span>
            {opt.badge !== undefined && opt.badge !== null && (
              <span className="shrink-0 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold leading-none text-slate-700">
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
