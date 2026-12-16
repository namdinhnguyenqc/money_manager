"use client";

import Link from "next/link";
import { LayoutDashboard, Home, Receipt, QrCode, Menu } from "lucide-react";

interface BottomTab {
  href?: string;
  label: string;
  icon: any;
  match: (pathname: string) => boolean;
  action?: "more";
}

const tabs: BottomTab[] = [
  { href: "/owner/dashboard", label: "Tổng quan", icon: LayoutDashboard, match: (p) => p.startsWith("/owner/dashboard") },
  { href: "/rooms", label: "Phòng", icon: Home, match: (p) => p === "/rooms" || p.startsWith("/rooms/") },
  { href: "/invoices", label: "Hóa đơn", icon: Receipt, match: (p) => p === "/invoices" || p.startsWith("/invoices/") },
  { href: "/deposits", label: "Tiền cọc", icon: QrCode, match: (p) => p === "/deposits" || p.startsWith("/deposits/") },
  { label: "Thêm", icon: Menu, match: () => false, action: "more" },
];

/**
 * Mobile bottom tab bar (hidden on lg+ where the 232px sidebar is visible).
 * Eliminates the need for a duplicate top-left hamburger button on phones.
 */
export default function OwnerBottomNav({
  pathname,
  onMore,
}: {
  pathname: string;
  onMore: () => void;
}) {
  return (
    <nav
      className="pwa-safe-bottom fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-slate-200 bg-white/95 px-1.5 backdrop-blur-md lg:hidden"
      style={{ height: "calc(var(--bottom-nav-h) + env(safe-area-inset-bottom))" }}
      aria-label="Điều hướng nhanh"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = tab.match(pathname);
        const className =
          "group relative flex flex-1 flex-col items-center justify-center gap-0.5 pt-1.5 transition-colors";

        const content = (
          <>
            {active && (
              <span className="absolute top-0 h-0.5 w-7 rounded-full bg-blue-600" />
            )}
            <span
              className={`flex h-8 w-11 items-center justify-center rounded-xl transition-colors ${
                active ? "bg-blue-50 text-blue-600" : "text-slate-500 group-hover:bg-slate-100 group-hover:text-slate-700"
              }`}
            >
              <Icon size={19} strokeWidth={active ? 2.3 : 2} />
            </span>
            <span className={`text-[10px] leading-none ${active ? "font-medium text-blue-700" : "font-normal text-slate-600"}`}>
              {tab.label}
            </span>
          </>
        );

        if (tab.action === "more") {
          return (
            <button key={tab.label} type="button" onClick={onMore} className={className} aria-label="Mở menu đầy đủ">
              {content}
            </button>
          );
        }

        return (
          <Link key={tab.href} href={tab.href!} prefetch={true} className={className}>
            {content}
          </Link>
        );
      })}
    </nav>
  );
}
