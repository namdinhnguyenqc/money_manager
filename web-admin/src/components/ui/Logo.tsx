"use client";
import Image from 'next/image';

/**
 * TroCareLogo — single source of truth for the brand logo.
 * Renders: [Tc icon] [TrọCare bold] [QUẢN LÝ TRỌ THÔNG MINH tagline]
 * Same output everywhere: admin, owner workspace, landing page.
 * `compact` is accepted for older call sites but renders the same original brand mark.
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
    <div className={`inline-flex items-center ${compact ? "gap-2" : "gap-2.5"} ${className}`}>
      <Image
        src="/brand/transparent/trocare-symbol-tc-transparent-256.png"
        alt="TrọCare Logo"
        width={32}
        height={32}
        className="shrink-0"
        style={{ width: compact ? 28 : 32, height: compact ? 28 : 32 }}
        priority
      />
      {!collapsed && (
        <div className="flex flex-col justify-center leading-none">
          <span
            className={`whitespace-nowrap font-bold tracking-[-0.02em] text-slate-900 leading-tight ${
              compact ? "text-[17px] sm:text-[20px]" : "text-[20px]"
            }`}
            style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
          >
            Trọ<span className="text-blue-600">Care</span>
          </span>
          <span
            className={`mt-[1px] whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.1em] text-blue-600 ${
              compact ? "hidden sm:block" : ""
            }`}
            style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
          >
            Quản lý trọ thông minh
          </span>
        </div>
      )}
    </div>
  );
}
