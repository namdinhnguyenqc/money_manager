"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Banknote,
  Building2,
  FileText,
  Home,
  LayoutDashboard,
  Loader2,
  LogOut,
  Plus,
  QrCode,
  Search,
  UserCircle,
  Receipt,
  Repeat,
  Settings,
  Users,
  X,
  HelpCircle,
  Bell,
  BellOff,
  ChevronDown,
  ChevronRight,
  Gauge,
  PanelLeftClose,
  PanelLeftOpen,
  History,
} from "lucide-react";
import { API_URL } from "@/lib/api";
import { clearClientSession, getStoredAccessToken, getStoredSessionUser } from "@/utils/session";
import { DEMO_ENABLED_EVENT, isDemoMode, exitDemoSession } from "@/utils/demoSession";
import { authFetch, logAuthEvent } from "@/utils/authFetch";
import { apiGet } from "@/utils/apiClient";
import Logo from "@/components/ui/Logo";
import Button from "@/components/ui/Button";
import OwnerBottomNav from "@/components/owner/OwnerBottomNav";
import OwnerCommandPalette from "@/components/owner/OwnerCommandPalette";
import MonthlyCostGate from "@/components/owner/MonthlyCostGate";
import {
  MONTHLY_COST_UPDATED_EVENT,
  MonthlyCostStatus,
  evaluateMonthlyCostStatus,
  parseMonthlyCostConfig,
} from "@/lib/monthlyCosts";
import { usePWAInstall } from "@/components/PWAProvider";
import { usePushNotifications } from "@/hooks/usePushNotifications";

interface NavItem {
  href: string;
  label: string;
  icon: any;
  badge?: string;
  permission?: string;
  children?: { href: string; label: string; icon: any }[];
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    title: "Bàn điều hành",
    items: [
      { href: "/owner/dashboard", label: "Tổng quan", icon: LayoutDashboard },
    ]
  },
  {
    title: "Quản lý vận hành",
    items: [
      { href: "/owner/boarding-houses", label: "Cơ sở", icon: Building2 },
      { href: "/rooms", label: "Sơ đồ phòng", icon: Home },
      { href: "/owner/tenants", label: "Khách thuê", icon: Users },
      { href: "/contracts", label: "Hợp đồng", icon: FileText },
    ]
  },
  {
    title: "Tài chính & Hóa đơn",
    items: [
      { href: "/invoices", label: "Hóa đơn", icon: Receipt },
      { href: "/deposits", label: "Tiền cọc QR", icon: QrCode },
      { href: "/payments", label: "Thu tiền", icon: Banknote },
      { href: "/owner/transactions", label: "Sổ thu chi", icon: Repeat },
      { href: "/owner/utilities", label: "Điện nước", icon: Gauge },
    ]
  },
  {
    title: "Hệ thống",
    items: [
      { href: "/owner/settings", label: "Cài đặt hệ thống", icon: Settings },
      { href: "/owner/profile", label: "Hồ sơ chủ trọ", icon: UserCircle },
      { href: "/owner/audit-logs", label: "Nhật ký thao tác", icon: History },
      { href: "/owner/feedback", label: "Báo cáo lỗi / Góp ý", icon: HelpCircle, permission: "feedback.view" },
    ]
  }
];

const isActiveRoute = (pathname: string, href: string) => {
  if (href === "/invoices") return pathname === "/invoices" || pathname.startsWith("/invoices/");
  if (href === "/deposits") return pathname === "/deposits" || pathname.startsWith("/deposits/");
  if (href === "/payments") return pathname === "/payments" || pathname.startsWith("/payments/");
  if (href === "/owner/boarding-houses") return pathname === "/owner/boarding-houses" || pathname.startsWith("/owner/boarding-houses/") || pathname.startsWith("/facilities");
  if (href === "/rooms") return pathname === "/rooms" || pathname.startsWith("/rooms/");
  if (href === "/contracts") return pathname === "/contracts" || pathname.startsWith("/contracts/") || pathname === "/owner/rental";
  if (href === "/owner/tenants") return pathname === "/owner/tenants" || pathname.startsWith("/owner/tenants/");
  if (href === "/owner/settings") return pathname === "/owner/settings" || pathname.startsWith("/owner/settings/") || pathname === "/settings";
  if (href === "/owner/profile") return pathname === "/owner/profile" || pathname.startsWith("/owner/profile/");
  if (href === "/owner/transactions") return pathname === "/owner/transactions" || pathname.startsWith("/owner/transactions/");
  return pathname === href || pathname.startsWith(`${href}/`);
};


function SearchParamsHelper({ onChange }: { onChange: (params: any) => void }) {
  const searchParams = useSearchParams();
  useEffect(() => {
    onChange(searchParams);
  }, [searchParams, onChange]);
  return null;
}

export default function OwnerWorkspaceShell({ children }: { children: React.ReactNode }) {
  const { canInstall, install } = usePWAInstall();
  const { subscribed, loading: pushLoading, isSupported: pushSupported, subscribe: subscribePush, unsubscribe: unsubscribePush } = usePushNotifications();
  const router = useRouter();
  const queryClient = useQueryClient();
  const pathname = usePathname();

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationItems, setNotificationItems] = useState<any[]>([]);
  // Never show a made-up badge while the notification request is in flight.
  // The API response is the only source of truth for unread state.
  const [unreadCount, setUnreadCount] = useState(0);
  const [monthlyCostStatus, setMonthlyCostStatus] = useState<MonthlyCostStatus | null>(null);
  const [monthlyModalOpen, setMonthlyModalOpen] = useState(false);

  const fetchMonthlyCostStatus = useCallback(async () => {
    try {
      const res = await apiGet<any>("/owner/settings");
      const rows = Array.isArray(res?.data) ? res.data : [];
      const cfg = parseMonthlyCostConfig(rows);
      setMonthlyCostStatus(evaluateMonthlyCostStatus(cfg));
    } catch {
      // Ignore if settings cannot be fetched yet
    }
  }, []);

  const fetchHeaderNotifications = useCallback(async () => {
    try {
      const res = await apiGet<any>('/owner/notifications');
      if (res?.data && Array.isArray(res.data)) {
        setNotificationItems(res.data);
        setUnreadCount(res.unreadCount ?? res.data.filter((n: any) => !n.readAt).length);
      } else {
        setNotificationItems([]);
        setUnreadCount(0);
      }
    } catch {
      setNotificationItems([]);
      setUnreadCount(0);
    }
  }, []);

  const [currentSearchParams, setCurrentSearchParams] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [ownerName, setOwnerName] = useState("Owner");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [demo, setDemo] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [userPermissions, setUserPermissions] = useState<string[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsCollapsed(localStorage.getItem("sidebar_collapsed") === "true");
    try {
      const storedPerms = localStorage.getItem("userPermissions");
      if (storedPerms) {
        const parsed = JSON.parse(storedPerms);
        if (Array.isArray(parsed)) setUserPermissions(parsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!authorized) return;
    fetchHeaderNotifications();
    fetchMonthlyCostStatus();
  }, [authorized, fetchHeaderNotifications, fetchMonthlyCostStatus]);

  useEffect(() => {
    if (!authorized) return;
    const onUpdated = () => fetchMonthlyCostStatus();
    const onOpenModal = () => setMonthlyModalOpen(true);
    window.addEventListener(MONTHLY_COST_UPDATED_EVENT, onUpdated);
    window.addEventListener("trocare-open-monthly-cost-modal", onOpenModal);
    return () => {
      window.removeEventListener(MONTHLY_COST_UPDATED_EVENT, onUpdated);
      window.removeEventListener("trocare-open-monthly-cost-modal", onOpenModal);
    };
  }, [authorized, fetchMonthlyCostStatus]);

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("sidebar_collapsed", String(next));
      return next;
    });
  };

    const isItemActive = (href: string) => {
    const [hPath, hQuery] = href.split("?");
    const pathActive = isActiveRoute(pathname, hPath);
    if (!pathActive) return false;
    
    if (hQuery) {
      const hParams = new URLSearchParams(hQuery);
      let matches = true;
      hParams.forEach((val, key) => {
        if (currentSearchParams?.get(key) !== val) {
          matches = false;
        }
      });
      return matches;
    }
    
    return true;
  };

  useEffect(() => {
    setDemo(isDemoMode());
    const onDemoEnabled = () => setDemo(true);
    window.addEventListener(DEMO_ENABLED_EVENT, onDemoEnabled);
    return () => window.removeEventListener(DEMO_ENABLED_EVENT, onDemoEnabled);
  }, []);

  useEffect(() => {
    const check = async () => {
      const token = getStoredAccessToken();
      if (!token) {
        setLoading(false);
        router.replace("/login");
        return;
      }
      const storedUser = getStoredSessionUser();
      if (storedUser.status === "PENDING_APPROVAL" || storedUser.approvalStatus === "PENDING_APPROVAL") {
        setLoading(false);
        router.replace("/pending-approval");
        return;
      }
      const justLoggedIn = typeof window !== "undefined" && sessionStorage.getItem("justLoggedIn") === "true";
      if (justLoggedIn) {
        sessionStorage.removeItem("justLoggedIn");
      }

      const fetchPermissions = async () => {
        try {
          const permRes = await authFetch(`${API_URL}/owner/permissions`, { cache: "no-store" });
          if (permRes.ok) {
            const permData = await permRes.json();
            const perms = Array.isArray(permData.permissions) ? permData.permissions : [];
            localStorage.setItem("userPermissions", JSON.stringify(perms));
            setUserPermissions(perms);
          }
        } catch (err) {
          console.error("Failed to fetch user permissions:", err);
        }
      };

      const isOwnerStored = storedUser.role === "OWNER" || storedUser.role === "SUPER_ADMIN";

      // OPTIMISTIC RENDER: trust the stored owner session so the workspace appears
      // instantly instead of blocking on /auth/me — which may hit a cold backend
      // (Render spin-up) or need a token refresh. We still revalidate in the
      // background below and redirect only if the session is genuinely invalid.
      if (isOwnerStored) {
        setOwnerName(storedUser.name || "Owner");
        setOwnerEmail(storedUser.email || "");
        setAuthorized(true);
        setLoading(false);
      }

      // Fresh login: session was just verified by the login flow — skip the
      // blocking re-check and only warm up permissions in the background.
      if (justLoggedIn && isOwnerStored) {
        fetchPermissions();
        return;
      }

      // Background revalidation. Never blocks the optimistic render above; on a
      // real auth failure (401/403) we sign the user out, on network/timeout we
      // keep the cached session so a cold backend doesn't lock the user out.
      try {
        const res = await authFetch(`${API_URL}/auth/me`, { cache: "no-store" });
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            const data = await res.clone().json().catch(() => ({}));
            logAuthEvent("AUTH_OWNER_ME_AUTH_FAILED", {
              status: res.status,
              code: data?.code,
              message: data?.message || data?.error,
            });
            clearClientSession();
            router.replace("/login");
            return;
          }
          logAuthEvent("AUTH_OWNER_ME_NON_AUTH_ERROR", { status: res.status });
          if (!isOwnerStored) {
            router.replace("/login");
          }
          setLoading(false);
          return;
        }
        const data = await res.json();
        if (data?.role === "OWNER" || data?.role === "SUPER_ADMIN") {
          localStorage.setItem("userRole", data.role);
          if (data?.name) localStorage.setItem("userName", data.name);
          if (data?.email) localStorage.setItem("userEmail", data.email);
          if (data?.status) localStorage.setItem("userStatus", data.status);
          if (data?.approvalStatus || data?.status) localStorage.setItem("approvalStatus", data.approvalStatus || data.status);

          fetchPermissions();

          if (data?.isProfileCompleted === false || data?.onboardingStep === "COMPLETE_PROFILE") {
            localStorage.setItem("isProfileCompleted", "false");
            router.replace("/complete-profile");
            return;
          }
          if (data?.status === "PENDING_APPROVAL" || data?.approvalStatus === "PENDING_APPROVAL") {
            localStorage.setItem("isProfileCompleted", "true");
            router.replace("/pending-approval");
            return;
          }
          localStorage.setItem("isProfileCompleted", "true");
          setOwnerName(data?.name || localStorage.getItem("userName") || "Owner");
          setOwnerEmail(data?.email || localStorage.getItem("userEmail") || "");
          setAuthorized(true);
        } else {
          logAuthEvent("AUTH_OWNER_NOT_AUTHORIZED", { role: data?.role });
          clearClientSession();
          router.replace("/not-authorized");
        }
      } catch {
        // Network error / timeout — keep only an already-verified cached owner session (fail-closed otherwise).
        logAuthEvent("AUTH_OWNER_ME_NETWORK_ERROR");
        if (!isOwnerStored) {
          router.replace("/login");
        }
      } finally {
        setLoading(false);
      }
    };
    check();
  }, [router]);

  // Push permission is toggled consciously by the owner in Settings or mobile menu (never auto-fired on login).

  const handleLogout = async () => {
    if (isDemoMode()) {
      exitDemoSession();
      queryClient.clear();
      router.replace("/login");
      return;
    }
    try {
      const token = getStoredAccessToken();
      if (token) {
        await fetch(`${API_URL}/auth/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({}),
          cache: "no-store",
          credentials: "include",
        });
      }
    } catch {}
    queryClient.clear();
    clearClientSession();
    router.replace("/login");
  };

  if (loading) {
    return (
    <div className="flex min-h-screen bg-[#F6F8FC]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Bỏ qua đến nội dung chính
      </a>
      <Suspense fallback={null}>
        <SearchParamsHelper onChange={setCurrentSearchParams} />
      </Suspense>
        <aside className="hidden w-[248px] border-r border-slate-200/85 bg-white lg:block">
          <div className="space-y-4 p-4">
            <div className="h-8 w-36 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
            <div className="space-y-2 pt-4">
              {Array.from({ length: 8 }).map((_, index) => (
                <div key={index} className="h-9 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          </div>
        </aside>
        <main className="flex min-w-0 flex-1 items-center justify-center p-6">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-sm">
            <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
          </div>
        </main>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8FC]">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
      </div>
    );
  }

  const activeBreadcrumb = (() => {
    for (const sec of navSections) {
      for (const item of sec.items) {
        if (isActiveRoute(pathname, item.href)) {
          return { section: sec.title, label: item.label };
        }
      }
    }
    return { section: "Bàn điều hành", label: "Chủ trọ" };
  })();

  return (
    <div className="flex min-h-screen bg-[#F6F8FC]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Bỏ qua đến nội dung chính
      </a>
      <Suspense fallback={null}>
        <SearchParamsHelper onChange={setCurrentSearchParams} />
      </Suspense>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-[#0B1220]/35 backdrop-blur-sm transition-opacity duration-200 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-30 flex flex-col border-r border-slate-200/85 bg-white shadow-[1px_0_0_rgba(15,23,42,0.02)] transition-all duration-200 ease-out ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${isCollapsed ? "w-64 lg:w-[72px]" : "w-64 lg:w-[248px]"}`}
      >
        <div className={`flex h-[60px] items-center border-b border-slate-200/80 shrink-0 ${isCollapsed ? "justify-between px-4 lg:justify-center lg:px-2" : "justify-between px-4"}`}>
          <Link href="/owner/dashboard" className={isCollapsed ? "lg:hidden" : "inline-flex items-center"}>
            <Logo compact />
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={toggleCollapse}
            aria-label={isCollapsed ? "Mở rộng menu" : "Thu hẹp menu"}
            title={isCollapsed ? "Mở rộng menu" : "Thu hẹp menu"}
            className="hidden lg:inline-flex h-8 w-8 p-0 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            {isCollapsed ? <PanelLeftOpen size={18} strokeWidth={1.75} className="shrink-0" /> : <PanelLeftClose size={18} strokeWidth={1.75} className="shrink-0" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-8 w-8 p-0 rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Đóng menu"
          >
            <X size={18} className="shrink-0" />
          </Button>
        </div>

        <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
          {navSections.map((section) => {
            const filteredItems = section.items.filter((item) => {
              if (!("permission" in item)) return true;
              return userPermissions.includes(item.permission as string);
            });

            if (filteredItems.length === 0) return null;

            return (
              <div key={section.title} className="flex flex-col gap-1">
                <div className={`px-3 mb-1 text-[11px] font-semibold tracking-[0.03em] text-slate-400 transition-opacity duration-150 ${
                  isCollapsed ? "lg:hidden" : ""
                }`}>
                  {section.title}
                </div>
                {isCollapsed && (
                  <div className="hidden lg:block border-t border-slate-100 my-1 mx-2" />
                )}
                {filteredItems.map((item) => {
                  const Icon = item.icon;
                  const active = isItemActive(item.href);
                  const isParent = !!item.children;
                  return (
                    <div key={item.href} className="flex flex-col gap-0.5">
                      <Link
                        href={isParent ? "#" : item.href}
                        prefetch={!isParent}
                        onClick={(e: React.MouseEvent) => {
                          if (isParent) {
                            e.preventDefault();
                            setIsSettingsOpen(!isSettingsOpen);
                          } else {
                            setSidebarOpen(false);
                          }
                        }}
                        title={isCollapsed ? item.label : undefined}
                        className={`flex items-center transition-all duration-150 group relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                          isCollapsed
                            ? "lg:justify-center lg:rounded-xl lg:p-0 lg:mx-auto lg:w-10 lg:h-10 gap-3 rounded-xl px-3 h-9 text-[13.5px]"
                            : "gap-3 rounded-xl px-3 h-9 text-[13.5px]"
                        } ${
                          active
                            ? "bg-blue-50/90 font-semibold text-blue-700 ring-1 ring-blue-200/70"
                            : "font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                        }`}
                      >
                        <Icon
                          size={18}
                          strokeWidth={active ? 2 : 1.75}
                          className={`shrink-0 transition-colors ${active ? "text-blue-600" : "text-slate-400 group-hover:text-slate-700"}`}
                        />
                        <span className={`min-w-0 flex-1 truncate ${isCollapsed ? "lg:hidden" : ""}`}>
                          {item.label}
                        </span>
                        {item.badge && !isCollapsed && (
                          <span className="shrink-0 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                            {item.badge}
                          </span>
                        )}
                        {isParent && !isCollapsed && (
                          <ChevronDown
                            size={14}
                            className={`shrink-0 transition-transform duration-150 text-slate-400 group-hover:text-slate-700 ${
                              isSettingsOpen ? "" : "-rotate-90"
                            }`}
                          />
                        )}
                      </Link>

                      {item.children && !isCollapsed && isSettingsOpen && (
                        <div className="flex flex-col gap-0.5 pl-3.5 mt-0.5 border-l border-slate-200 ml-3.5">
                          {item.children.map((child) => {
                            const ChildIcon = child.icon;
                            const childActive = isItemActive(child.href);
                            return (
                              <Link
                                key={child.href}
                                href={child.href}
                                prefetch={true}
                                onClick={() => setSidebarOpen(false)}
                                className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors relative ${
                                  childActive
                                    ? "text-blue-700 font-medium bg-blue-50"
                                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                                }`}
                              >
                                <ChildIcon size={13} className={`shrink-0 ${childActive ? "text-blue-600" : "text-slate-400"}`} />
                                <span className="truncate">{child.label}</span>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="border-t border-slate-200/80 p-3 space-y-1.5 shrink-0">
          {pushSupported && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={subscribed ? unsubscribePush : subscribePush}
              disabled={pushLoading}
              className={`flex lg:hidden w-full justify-start gap-2.5 ${subscribed ? "text-emerald-700 hover:bg-emerald-50" : ""}`}
            >
              {subscribed ? <Bell size={16} className="shrink-0" /> : <BellOff size={16} className="shrink-0" />}
              <span className="truncate">{subscribed ? "Thông báo đang bật" : "Bật thông báo"}</span>
            </Button>
          )}
          {canInstall && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={install}
              className="w-full justify-start gap-2.5 text-blue-700 hover:bg-blue-50"
            >
              <Plus size={16} className="shrink-0" />
              <span className={`truncate ${isCollapsed ? "lg:hidden" : ""}`}>Cài ứng dụng</span>
            </Button>
          )}
          <div className={`hidden lg:flex items-center gap-2.5 rounded-xl border border-slate-200/75 bg-slate-50/90 p-2 ${isCollapsed ? "lg:justify-center lg:border-transparent lg:bg-transparent lg:p-0" : ""}`}>
            <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-xs font-semibold text-white shadow-sm uppercase ${isCollapsed ? "lg:hidden" : ""}`}>
              {(ownerName || "O").charAt(0).toUpperCase()}
            </div>
            <div className={`min-w-0 flex-1 ${isCollapsed ? "lg:hidden" : ""}`}>
              <div className="truncate text-xs font-medium text-slate-900">{ownerName || "Chủ trọ"}</div>
              {ownerEmail && <div className="truncate text-[11px] text-slate-500">{ownerEmail}</div>}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={handleLogout}
              title="Đăng xuất"
              aria-label="Đăng xuất"
              className="h-8 w-8 p-0 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 shrink-0"
            >
              <LogOut size={16} strokeWidth={1.85} className="shrink-0" />
            </Button>
          </div>
          <Button
            type="button"
            variant="danger-ghost"
            size="sm"
            onClick={handleLogout}
            className="flex lg:hidden w-full justify-start gap-2.5"
          >
            <LogOut size={16} className="shrink-0" />
            <span className="truncate">Đăng xuất</span>
          </Button>
        </div>
      </aside>

      <div className={`flex min-w-0 flex-1 flex-col transition-all duration-200 ${isCollapsed ? "lg:pl-[72px]" : "lg:pl-[248px]"}`}>
        {/* Mobile Header: crisp white bar, clear full-size icons, blue QR chip, avatar */}
        <header className="pwa-safe-top sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-slate-200/85 bg-white/95 px-3.5 backdrop-blur-md lg:hidden">
          <Link href="/owner/dashboard" className="flex min-w-0 shrink-0 items-center gap-2">
            <Logo compact />
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setCommandOpen(true)}
              aria-label="Tìm nhanh phòng, khách thuê"
              className="h-9 w-9 p-0 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Search size={18} strokeWidth={1.85} className="shrink-0" />
            </Button>
            <Button
              href="/deposits/new"
              variant="soft-primary"
              size="xs"
              icon={<QrCode size={15} strokeWidth={1.85} />}
              className="h-9 !rounded-xl px-2.5"
            >
              Cọc QR
            </Button>
            {/* Mobile Notification Bell */}
            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  const next = !notificationsOpen;
                  setNotificationsOpen(next);
                  if (next) fetchHeaderNotifications();
                }}
                className="relative h-9 w-9 p-0 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Thông báo hệ thống"
                aria-expanded={notificationsOpen}
                title="Thông báo hệ thống"
              >
                <Bell size={20} strokeWidth={1.85} className="shrink-0" />
                {(unreadCount > 0 || monthlyCostStatus?.isDue) && (
                  <span className="absolute -top-0.5 -right-0.5 flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white ring-2 ring-white">
                    {monthlyCostStatus?.isDue && (
                      <span className="absolute inset-0 animate-ping rounded-full bg-red-500 opacity-70" />
                    )}
                    <span className="relative">{unreadCount + (monthlyCostStatus?.isDue ? 1 : 0)}</span>
                  </span>
                )}
              </Button>
              {notificationsOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setNotificationsOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl z-40">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                      <span className="text-xs font-semibold text-slate-900">Thông báo</span>
                      <Link
                        href="/owner/notifications"
                        onClick={() => setNotificationsOpen(false)}
                        className="text-[11px] font-medium text-blue-600 hover:underline"
                      >
                        Xem tất cả
                      </Link>
                    </div>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {monthlyCostStatus?.isDue && (
                        <Button
                          type="button"
                          variant="danger-outline"
                          size="xs"
                          onClick={() => {
                            setNotificationsOpen(false);
                            setMonthlyModalOpen(true);
                          }}
                          className="w-full !justify-start !text-left !h-auto py-2 px-2.5 !rounded-xl"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-rose-800 truncate">
                              Chưa chốt chi phí {monthlyCostStatus.periodLabel}
                            </p>
                            <p className="text-[11px] font-normal text-rose-700 truncate">
                              Nhấn nhập điện, nước, wifi, rác, chi khác
                            </p>
                          </div>
                        </Button>
                      )}
                      {notificationItems.length > 0 ? (
                        notificationItems.map((item, idx) => (
                          <Link
                            key={item.id || idx}
                            href={item.href || "/owner/notifications"}
                            onClick={() => setNotificationsOpen(false)}
                            className="flex gap-2 items-start p-2 rounded-lg hover:bg-slate-50 transition-colors"
                          >
                            <div className="w-2 h-2 rounded-full mt-1.5 shrink-0 bg-blue-500" />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-slate-800 truncate">{item.title}</p>
                              <p className="text-xs text-slate-600 truncate">{item.body}</p>
                            </div>
                          </Link>
                        ))
                      ) : !monthlyCostStatus?.isDue ? (
                        <div className="p-3 text-center text-xs text-slate-500">Chưa có thông báo mới</div>
                      ) : null}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDropdownOpen(!dropdownOpen)}
                className="!h-8 !w-8 !min-h-0 p-0 !rounded-full !border-0 !bg-gradient-to-br !from-blue-600 !to-indigo-600 text-xs font-semibold !text-white shadow-sm hover:opacity-95"
                aria-label="Tài khoản"
                aria-expanded={dropdownOpen}
              >
                {(ownerName || "O").charAt(0).toUpperCase()}
              </Button>

              {dropdownOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setDropdownOpen(false)} />
                  <div className="absolute right-0 mt-2 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl z-40">
                    <div className="px-2.5 py-2 border-b border-slate-100">
                      <div className="text-xs font-semibold text-slate-800 truncate">{ownerName}</div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">{ownerEmail}</div>
                    </div>
                    <Link
                      href="/owner/profile"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 mt-1"
                    >
                      <UserCircle size={16} />
                      Thông tin hồ sơ
                    </Link>
                    <Link
                      href="/owner/settings"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Settings size={16} />
                      Cài đặt hệ thống
                    </Link>
                    <Button
                      type="button"
                      variant="danger-ghost"
                      size="sm"
                      onClick={() => { setDropdownOpen(false); handleLogout(); }}
                      className="w-full justify-start gap-2 rounded-lg border-t border-slate-100 mt-1"
                    >
                      <LogOut size={15} />
                      Đăng xuất
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Desktop Header (60px balanced 3-zone bar: crisp breadcrumb · centered ⌘K command search · clean utility cluster) */}
        <header className="hidden lg:flex h-[60px] items-center justify-between gap-6 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-6 sticky top-0 z-20">
          {/* Zone 1: Clean Breadcrumb */}
          <div className="flex items-center gap-1.5 text-[13px] shrink-0">
            <span className="font-normal text-slate-400">{activeBreadcrumb.section}</span>
            <ChevronRight size={14} className="shrink-0 text-slate-300" />
            <span className="font-semibold text-slate-900">{activeBreadcrumb.label}</span>
          </div>

          {/* Zone 2: Sleek Centered Global Search Trigger */}
          <div className="flex flex-1 justify-center max-w-[380px] mx-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCommandOpen(true)}
              className="w-full h-9 !justify-between !rounded-xl !border-slate-200/90 !bg-slate-100/80 px-3.5 !font-normal !text-slate-500 !shadow-none hover:!bg-white hover:!border-slate-300 hover:!text-slate-800"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Search size={15} strokeWidth={1.85} className="shrink-0 text-slate-400" />
                <span className="truncate text-[13px]">Tìm nhanh phòng, khách, hóa đơn...</span>
              </span>
              <kbd className="shrink-0 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-500 shadow-[0_1px_1px_rgba(15,23,42,0.04)]">
                ⌘K
              </kbd>
            </Button>
          </div>

          {/* Zone 3: Right Utility Cluster (1 tinted quick action | crisp 20px bell + borderless profile pill) */}
          <div className="flex items-center gap-2 shrink-0">
            <Button
              href="/deposits/new"
              variant="soft-primary"
              size="sm"
              icon={<QrCode size={16} strokeWidth={1.85} />}
              className="h-9 !rounded-xl px-3.5 text-[13px]"
            >
              Tạo phiếu cọc QR
            </Button>

            <div className="mx-1 h-5 w-px bg-slate-200/90" aria-hidden="true" />

            {/* Notification Bell Dropdown */}
            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  const next = !notificationsOpen;
                  setNotificationsOpen(next);
                  if (next) fetchHeaderNotifications();
                }}
                className="relative h-9 w-9 p-0 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Thông báo hệ thống"
                aria-expanded={notificationsOpen}
                title="Thông báo hệ thống"
              >
                <Bell size={20} strokeWidth={1.85} className="shrink-0" />
                {(unreadCount > 0 || monthlyCostStatus?.isDue) && (
                  <span className="absolute -top-0.5 -right-0.5 flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white ring-2 ring-white">
                    {monthlyCostStatus?.isDue && (
                      <span className="absolute inset-0 animate-ping rounded-full bg-red-500 opacity-70" />
                    )}
                    <span className="relative">{unreadCount + (monthlyCostStatus?.isDue ? 1 : 0)}</span>
                  </span>
                )}
              </Button>

              {notificationsOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNotificationsOpen(false)} />
                  <div className="absolute right-0 mt-2.5 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl z-50 animate-in fade-in slide-in-from-top-2 duration-200">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-3">
                      <span className="text-xs font-semibold text-slate-900">Thông báo hệ thống</span>
                      <button
                        type="button"
                        onClick={async () => {
                          setUnreadCount(0);
                          setNotificationItems((prev) => prev.map((n) => ({ ...n, readAt: new Date().toISOString() })));
                          setNotificationsOpen(false);
                          try {
                            const { apiPost } = await import("@/utils/apiClient");
                            await apiPost("/owner/notifications/read-all", {});
                          } catch {
                            // Suppress fallback error
                          }
                        }}
                        className="text-[11px] font-medium text-blue-600 hover:underline"
                      >
                        Đọc tất cả
                      </button>
                    </div>

                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {monthlyCostStatus?.isDue && (
                          <Button
                            type="button"
                            variant="danger-outline"
                            size="xs"
                            onClick={() => {
                              setNotificationsOpen(false);
                              setMonthlyModalOpen(true);
                            }}
                            className="w-full !justify-start !text-left !h-auto py-2 px-2.5 !rounded-xl"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-rose-800 truncate">
                                Chưa chốt chi phí vận hành {monthlyCostStatus.periodLabel}
                              </p>
                              <p className="text-[11px] font-normal text-rose-700 truncate">
                                Nhấn để nhập điện, nước, wifi, rác, chi khác
                              </p>
                            </div>
                          </Button>
                        )}
                        {notificationItems.length > 0 ? (
                          notificationItems.map((item, idx) => (
                            <Link
                              key={item.id || idx}
                              href={item.href || "/owner/notifications"}
                              onClick={() => setNotificationsOpen(false)}
                              className="flex gap-2.5 items-start p-2 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer group/item"
                            >
                              <div
                                className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                                  item.eventType === "payment"
                                    ? "bg-emerald-500"
                                    : item.eventType === "contract"
                                    ? "bg-amber-500"
                                    : "bg-blue-500"
                                }`}
                              />
                              <div className="space-y-0.5 min-w-0 flex-1">
                                <p className="text-xs font-medium text-slate-900 group-hover/item:text-blue-600 transition-colors truncate">
                                  {item.title}
                                </p>
                                <p className="text-xs text-slate-600 font-normal truncate">
                                  {item.body}
                                </p>
                                <p className="text-[10px] text-slate-400 font-medium">
                                  {item.createdAt ? new Date(item.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "Vừa xong"}
                                </p>
                              </div>
                            </Link>
                          ))
                        ) : !monthlyCostStatus?.isDue ? (
                          <div className="p-4 text-center text-xs text-slate-400">
                            Chưa có thông báo mới
                          </div>
                        ) : null}
                      </div>

                      <div className="border-t border-slate-100 pt-2.5 mt-3 text-center">
                        <Link
                          href="/owner/notifications"
                          onClick={() => setNotificationsOpen(false)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900"
                        >
                          Xem tất cả thông báo
                        </Link>
                      </div>
                    </div>
                  </>
                )}
              </div>

            {/* Profile Dropdown */}
            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDropdownOpen(!dropdownOpen)}
                aria-expanded={dropdownOpen}
                className="h-9 rounded-xl pl-1.5 pr-2.5 gap-2 text-[13px] font-medium text-slate-800 hover:bg-slate-100"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-xs font-semibold text-white shadow-sm uppercase">
                  {(ownerName || "O").charAt(0).toUpperCase()}
                </div>
                <span className="max-w-[130px] truncate">{ownerName || "Chủ trọ"}</span>
                <ChevronDown size={15} className={`shrink-0 text-slate-400 transition-transform ${dropdownOpen ? "rotate-180" : ""}`} />
              </Button>

              {dropdownOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setDropdownOpen(false)} />
                  <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl z-40 animate-in fade-in slide-in-from-top-2 duration-150">
                    <div className="px-3 py-2 border-b border-slate-100">
                      <div className="text-xs font-semibold text-slate-900 truncate">{ownerName}</div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">{ownerEmail}</div>
                    </div>
                    <Link 
                      href="/owner/profile"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors mt-1"
                    >
                      <UserCircle size={16} className="text-slate-400" />
                      Thông tin hồ sơ
                    </Link>
                    <Link 
                      href="/owner/settings"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
                    >
                      <Settings size={16} className="text-slate-400" />
                      Cài đặt hệ thống
                    </Link>
                    <Button
                      type="button"
                      variant="danger-ghost"
                      size="sm"
                      onClick={() => { setDropdownOpen(false); handleLogout(); }}
                      className="w-full justify-start gap-2.5 rounded-xl border-t border-slate-100 mt-1"
                    >
                      <LogOut size={15} />
                      Đăng xuất
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        {demo && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-200/80 bg-amber-50/85 px-4 sm:px-6 py-1.5 text-amber-950">
            <div className="flex items-center gap-2 text-xs font-normal">
              <span className="flex h-5 items-center rounded-full border border-amber-300 bg-amber-100 px-2 text-[10px] font-semibold uppercase tracking-wide text-amber-900">Demo</span>
              <span className="hidden sm:inline">Bạn đang xem dữ liệu mẫu local — mọi thay đổi không ghi lên hệ thống thật.</span>
              <span className="sm:hidden">Dữ liệu mẫu local.</span>
            </div>
            <Button
              type="button"
              variant="warning"
              size="xs"
              onClick={handleLogout}
              className="shrink-0 bg-white"
            >
              Thoát demo
            </Button>
          </div>
        )}
        <MonthlyCostGate
          status={monthlyCostStatus}
          pathname={pathname}
          forceOpen={monthlyModalOpen}
          onCloseForceOpen={() => setMonthlyModalOpen(false)}
          onCompleted={fetchMonthlyCostStatus}
        />
        <main id="main-content" className="has-bottom-nav flex-1 px-4 py-4 sm:px-6 sm:py-5 lg:pb-6">{children}</main>
      </div>

      <OwnerBottomNav pathname={pathname} onMore={() => setSidebarOpen(true)} />
      <OwnerCommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
    </div>
  );
}
