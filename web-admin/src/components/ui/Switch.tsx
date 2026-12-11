"use client";

import React from "react";

type SwitchProps = {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  ariaLabel: string;
  tone?: "primary" | "success";
};

export default function Switch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
  tone = "primary",
}: SwitchProps) {
  const activeBg = tone === "success" ? "#10B981" : "#2563EB";
  const inactiveBg = "#CBD5E1";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onChange}
      style={{ backgroundColor: checked ? activeBg : inactiveBg }}
      className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ease-in-out ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}
