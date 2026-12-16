"use client";

import React from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { buttonVariants, buttonSizes } from "./design-tokens";

export type ButtonVariant = keyof typeof buttonVariants;
export type ButtonSize = keyof typeof buttonSizes;

const baseClasses = [
  "inline-flex max-w-full items-center justify-center text-center font-medium",
  "transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
  "active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100",
  "disabled:opacity-50 disabled:pointer-events-none",
].join(" ");

/**
 * The class string behind <Button>, for the few places that cannot render one.
 * Full-width buttons (`w-full`) wrap safely on narrow mobile viewports instead of
 * bursting outside their border, while inline toolbar buttons remain single-line.
 */
export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", extra = "") {
  const isFullWidth = /\bw-full\b/.test(extra);
  const wrapClass = isFullWidth ? "whitespace-normal break-words sm:whitespace-nowrap" : "whitespace-nowrap";
  // Strip default size padding when caller passes custom p-/px-/py- (e.g. square icon buttons with px-0 / p-0)
  // so Tailwind CSS 3 stylesheet order never lets default px-3 override px-0 and crush icons.
  const hasCustomP = /(?:^|\s)!?p-(?:\d|\[)/.test(extra);
  const hasCustomPx = hasCustomP || /(?:^|\s)!?px-/.test(extra);
  const hasCustomPy = hasCustomP || /(?:^|\s)!?py-/.test(extra);
  let sizeClass: string = buttonSizes[size];
  if (hasCustomPx) sizeClass = sizeClass.replace(/\bpx-\S+/g, "");
  if (hasCustomPy) sizeClass = sizeClass.replace(/\bpy-\S+/g, "");
  sizeClass = sizeClass.replace(/\s+/g, " ").trim();
  return [baseClasses, wrapClass, buttonVariants[variant], sizeClass, extra].filter(Boolean).join(" ");
}

type CommonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
};

type ButtonAsButton = CommonProps &
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, keyof CommonProps> & { href?: undefined };

type ButtonAsLink = CommonProps &
  Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, keyof CommonProps> & { href: string };

type ButtonProps = ButtonAsButton | ButtonAsLink;

export default function Button(props: ButtonProps) {
  const {
    variant = "primary",
    size = "md",
    loading = false,
    icon,
    children,
    className = "",
    ...rest
  } = props as CommonProps & Record<string, any>;

  const classes = buttonClasses(variant, size, className);
  const spinnerSize = size === "xs" ? 12 : size === "sm" ? 14 : 15;

  const content = (
    <>
      {loading ? (
        <Loader2 size={spinnerSize} className="shrink-0 animate-spin" />
      ) : icon ? (
        <span className="shrink-0 flex items-center">{icon}</span>
      ) : null}
      {children}
    </>
  );

  if (typeof rest.href === "string") {
    const { href, ...anchorRest } = rest;
    if (loading || anchorRest.disabled) {
      const { disabled: _d, ...spanRest } = anchorRest;
      return (
        <span aria-disabled className={`${classes} opacity-50 pointer-events-none`} {...spanRest}>
          {content}
        </span>
      );
    }
    return (
      <Link href={href} className={classes} {...anchorRest}>
        {content}
      </Link>
    );
  }

  const { disabled, ...buttonRest } = rest;
  return (
    <button disabled={disabled || loading} className={classes} {...buttonRest}>
      {content}
    </button>
  );
}
