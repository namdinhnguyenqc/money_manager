"use client";

import React from "react";
import { ChevronDown } from "lucide-react";
import { inputBase, selectBase, labelBase } from "./design-tokens";

/* ── Label ──────────────────────────────────────────────────────── */
type LabelProps = React.LabelHTMLAttributes<HTMLLabelElement> & {
  children: React.ReactNode;
};

export function Label({ children, className = "", ...rest }: LabelProps) {
  return (
    <label className={`${labelBase} ${className}`} {...rest}>
      {children}
    </label>
  );
}

/* ── Input ──────────────────────────────────────────────────────── */
type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  icon?: React.ReactNode;
  error?: string;
};

export default function Input({
  icon,
  error,
  className = "",
  ...rest
}: InputProps) {
  return (
    <div className="relative">
      {icon && (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
          {icon}
        </span>
      )}
      <input
        className={[
          inputBase,
          icon ? "pl-9" : "",
          error ? "border-red-300 focus:border-red-500 focus:ring-red-500/20" : "",
          className,
        ].join(" ")}
        {...rest}
      />
      {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

/* ── Select (Custom Lucide chevron, zero native OS black arrows) ── */
type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  error?: string;
  icon?: React.ReactNode;
};

export function Select({
  error,
  icon,
  children,
  className = "",
  style,
  ...rest
}: SelectProps) {
  return (
    <div>
      <div className="relative">
        {icon && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
            {icon}
          </span>
        )}
        <select
          className={[
            selectBase,
            "appearance-none",
            icon ? "pl-9" : "",
            error ? "border-red-300 focus:border-red-500 focus:ring-red-500/20" : "",
            className,
          ].join(" ")}
          style={{
            appearance: "none",
            WebkitAppearance: "none",
            MozAppearance: "none",
            backgroundImage: "none",
            ...style,
          }}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500"
        />
      </div>
      {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

/* ── Textarea ───────────────────────────────────────────────────── */
type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  error?: string;
};

export function Textarea({ error, className = "", rows = 3, ...rest }: TextareaProps) {
  return (
    <div>
      <textarea
        rows={rows}
        className={[
          inputBase,
          "!h-auto min-h-[84px] py-2 resize-y leading-5",
          error ? "border-red-300 focus:border-red-500 focus:ring-red-500/20" : "",
          className,
        ].join(" ")}
        {...rest}
      />
      {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

/* ── FormField ──────────────────────────────────────────────────── */
export function FormField({
  label,
  htmlFor,
  required,
  hint,
  error,
  className = "",
  children,
}: {
  label?: React.ReactNode;
  htmlFor?: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      {label && (
        <Label htmlFor={htmlFor}>
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </Label>
      )}
      {children}
      {error ? (
        <p className="mt-1 text-xs font-medium text-red-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-slate-600">{hint}</p>
      ) : null}
    </div>
  );
}
