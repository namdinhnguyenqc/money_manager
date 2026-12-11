"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { API_URL } from "@/lib/api";
import { authFetch } from "@/utils/authFetch";
import { clearClientSession, getStoredAccessToken } from "@/utils/session";

export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    const check = async () => {
      const token = getStoredAccessToken();
      if (!token) {
        router.replace("/login");
        return;
      }

      try {
        const res = await authFetch(`${API_URL}/auth/me`, { cache: "no-store" });
        if (!res.ok) {
          clearClientSession();
          router.replace("/login");
          return;
        }

        const data = await res.json();
        if (data?.role === "SUPER_ADMIN") {
          localStorage.setItem("userRole", data.role);
          setAuthorized(true);
        } else {
          router.replace("/not-authorized");
        }
      } catch {
        clearClientSession();
        router.replace("/login");
      } finally {
        setLoading(false);
      }
    };

    check();
  }, [router]);

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="p-6 text-sm text-slate-500">
        Đang xác thực quyền SUPER_ADMIN...
      </div>
    );
  }

  if (!authorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <div>
            <div className="text-sm font-semibold text-slate-950">Super Admin</div>
            <div className="text-xs text-slate-500">Quản trị hệ thống cấp cao</div>
          </div>
          <nav aria-label="Điều hướng Super Admin" className="flex items-center gap-3 text-sm">
            <Link
              href="/super-admin/users"
              aria-current={pathname.startsWith("/super-admin/users") ? "page" : undefined}
              className={`font-medium ${pathname.startsWith("/super-admin/users") ? "text-blue-700" : "text-slate-700 hover:text-blue-700"}`}
            >
              Người dùng
            </Link>
            <Link
              href="/super-admin/reports"
              aria-current={pathname.startsWith("/super-admin/reports") ? "page" : undefined}
              className={`font-medium ${pathname.startsWith("/super-admin/reports") ? "text-blue-700" : "text-slate-700 hover:text-blue-700"}`}
            >
              Báo cáo
            </Link>
            <Link href="/admin" className="font-medium text-blue-700 hover:text-blue-800">Admin</Link>
          </nav>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
