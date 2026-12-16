"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCircle2, FileText, Receipt, HelpCircle, ArrowRight } from "lucide-react";
import RBACGuard from "@/components/RBACGuard";
import { apiGet, apiPost } from "@/utils/apiClient";
import PageHeader from "@/components/ui/PageHeader";
import FilterToolbar from "@/components/ui/FilterToolbar";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import PageContainer from "@/components/ui/PageContainer";

type NotificationItem = {
  id: string;
  eventType: string;
  title: string;
  body: string;
  readAt?: string | null;
  createdAt?: string;
  href?: string;
};

export default function OwnerNotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiGet<any>("/owner/notifications");
      const list: NotificationItem[] = response?.data ?? [];
      setItems(list);
      setUnreadCount(response?.unreadCount ?? list.filter((n) => !n.readAt).length);
    } catch (err: any) {
      setError(err?.message ?? "Không tải được thông báo.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const handleMarkAllRead = async () => {
    setUnreadCount(0);
    setItems((prev) => prev.map((n) => ({ ...n, readAt: new Date().toISOString() })));
    try {
      await apiPost("/owner/notifications/read-all", {});
    } catch (err) {
      console.warn("Could not mark all as read:", err);
    }
  };

  const handleItemClick = async (item: NotificationItem) => {
    if (!item.readAt) {
      try {
        await apiPost(`/owner/notifications/${item.id}/read`, {});
        setItems((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, readAt: new Date().toISOString() } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch (err) {
        console.warn("Could not mark notification as read:", err);
      }
    }
  };

  const visibleItems = tab === "unread" ? items.filter((n) => !n.readAt) : items;

  return (
    <RBACGuard allowedRoles={["OWNER", "SUPER_ADMIN"]}>
      <PageContainer width="default">
        <PageHeader
          title="Thông báo hệ thống"
          description={`Biến động thanh toán SePay, hợp đồng và phản hồi khách thuê (${unreadCount} chưa đọc).`}
          actions={
            unreadCount > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleMarkAllRead}
                icon={<CheckCircle2 size={14} />}
              >
                Đánh dấu tất cả đã đọc
              </Button>
            ) : undefined
          }
        />

        <FilterToolbar
          tabs={[
            { value: "all", label: "Tất cả", count: items.length },
            { value: "unread", label: "Chưa đọc", count: unreadCount },
          ]}
          activeTab={tab}
          onTabChange={setTab}
        />

        {loading && (
          <Card className="p-8 text-center text-xs font-medium text-slate-500">
            Đang tải danh sách thông báo...
          </Card>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        {!loading && visibleItems.length === 0 && (
          <Card className="p-10 text-center">
            <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Bell size={22} />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              {tab === "unread" ? "Không còn thông báo chưa đọc" : "Bạn chưa có thông báo mới"}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Các thông báo gạch nợ tự động SePay, phiếu cọc QR và nhắc hạn hợp đồng sẽ hiển thị tại đây.
            </p>
          </Card>
        )}

        {!loading && visibleItems.length > 0 && (
          <Card className="divide-y divide-slate-100 overflow-hidden">
            {visibleItems.map((item) => {
              const isUnread = !item.readAt;
              const type = String(item.eventType || "").toLowerCase();

              const IconComp =
                type.includes("invoice") || type.includes("payment")
                  ? Receipt
                  : type.includes("contract")
                  ? FileText
                  : HelpCircle;

              const targetHref =
                item.href ||
                (type.includes("invoice") || type.includes("payment")
                  ? "/invoices"
                  : type.includes("contract")
                  ? "/contracts"
                  : "/owner/feedback");

              return (
                <Link
                  key={item.id}
                  href={targetHref}
                  onClick={() => handleItemClick(item)}
                  className={`flex items-center justify-between gap-4 px-4 py-3 transition-colors ${
                    isUnread ? "bg-blue-50/40 hover:bg-blue-50/70" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        type.includes("invoice") || type.includes("payment")
                          ? "bg-emerald-50 text-emerald-700"
                          : type.includes("contract")
                          ? "bg-amber-50 text-amber-700"
                          : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      <IconComp size={16} />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate text-sm font-semibold text-slate-900">{item.title}</h2>
                        {isUnread && (
                          <span className="shrink-0 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            Mới
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">{item.body}</p>
                      <span className="mt-1 block text-[11px] tabular-nums text-slate-400">
                        {item.createdAt ? new Date(item.createdAt).toLocaleString("vi-VN") : "Vừa xong"}
                      </span>
                    </div>
                  </div>

                  <div className="hidden sm:flex shrink-0 items-center gap-1 text-xs font-semibold text-blue-600">
                    <span>Mở</span>
                    <ArrowRight size={13} />
                  </div>
                </Link>
              );
            })}
          </Card>
        )}
      </PageContainer>
    </RBACGuard>
  );
}
