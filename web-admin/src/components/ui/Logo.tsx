"use client";
import Image from 'next/image';

/**
 * TroCareLogo — single source of truth for the brand logo.
 * Use `compact` inside the authenticated app shell (sidebar/topbar) so the wordmark
 * stays cleanly on 1 line with zero tagline wrapping.
 */
export default function Logo({
  className = "",
  collapsed = false,
  compact = false,
}: {
  className?: string;
  collapsed?: boolean;
  compact?: boolean;
}) {
  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <Image
        src="/brand/transparent/trocare-symbol-tc-transparent-256.png"
        alt="TrọCare Logo"
        width={compact ? 28 : 32}
        height={compact ? 28 : 32}
        className="shrink-0"
        style={{ width: compact ? 28 : 32, height: compact ? 28 : 32 }}
        priority
      />
      {!collapsed && (
        <div className="flex flex-col justify-center leading-none">
          <span
            className={`${compact ? "text-[17px]" : "text-[20px]"} whitespace-nowrap font-semibold tracking-[-0.025em] text-[#0B1220] leading-tight`}
            style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
          >
            Trọ<span className="text-blue-600">Care</span>
          </span>
          {!compact && (
            <span
              className="mt-[1px] whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.09em] text-blue-600"
              style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
            >
              Quản lý trọ thông minh
            </span>
          )}
        </div>
      )}
    </div>
  );
}
