"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Building2,
  Gauge,
  Home,
  Layers,
  MessageSquare,
  Plus,
  QrCode,
  Receipt,
  Repeat,
  Search,
  Users,
  X,
} from "lucide-react";
import {
  formatMoney,
  loadDeposits,
  loadInvoices,
  loadRentalRooms,
  loadTenants,
  normalizeRoomStatus,
  roomStatusLabel,
} from "@/lib/rentalOps";

type CommandItem = {
  id: string;
  group: "Thao tác nhanh" | "Phòng trọ" | "Khách thuê" | "Phiếu đặt cọc" | "Hóa đơn";
  title: string;
  subtitle?: string;
  meta?: string;
  href: string;
  icon: React.ReactNode;
  keywords: string;
};

function foldText(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

const QUICK_ACTIONS: CommandItem[] = [
  {
    id: "act-deposit",
    group: "Thao tác nhanh",
    title: "Tạo phiếu đặt cọc QR",
    subtitle: "Tạo mã VietQR giữ chỗ hoặc cọc đủ tự đối soát SePay",
    href: "/deposits/new",
    icon: <QrCode size={15} className="text-blue-600" />,
    keywords: "tao phieu coc qr dat coc giu cho vietqr",
  },
  {
    id: "act-room",
    group: "Thao tác nhanh",
    title: "Thêm phòng mới",
    subtitle: "Khai báo số phòng, giá thuê và diện tích",
    href: "/rooms/new",
    icon: <Plus size={15} className="text-slate-600" />,
    keywords: "them phong moi tao phong",
  },
  {
    id: "act-facility",
    group: "Thao tác nhanh",
    title: "Thêm cơ sở nhà trọ",
    subtitle: "Tạo tòa nhà hoặc khu trọ mới",
    href: "/facilities/new",
    icon: <Building2 size={15} className="text-slate-600" />,
    keywords: "them co so tao day tro nha tro",
  },
  {
    id: "act-utilities",
    group: "Thao tác nhanh",
    title: "Cân đối điện nước",
    subtitle: "Đối chiếu tiền điện nước thu khách với hóa đơn EVN",
    href: "/owner/utilities",
    icon: <Gauge size={15} className="text-slate-600" />,
    keywords: "dien nuoc evn cong to chi so",
  },
  {
    id: "act-transactions",
    group: "Thao tác nhanh",
    title: "Sổ thu chi",
    subtitle: "Xem dòng tiền vào ra và lập phiếu thu chi",
    href: "/owner/transactions",
    icon: <Repeat size={15} className="text-slate-600" />,
    keywords: "so thu chi giao dich dong tien",
  },
  {
    id: "act-sepay",
    group: "Thao tác nhanh",
    title: "Cài đặt đối soát SePay",
    subtitle: "Cấu hình tài khoản nhận QR & nhật ký webhook",
    href: "/owner/settings?tab=sepay-logs",
    icon: <Layers size={15} className="text-slate-600" />,
    keywords: "cai dat sepay webhook ngan hang qr",
  },
  {
    id: "act-zalo",
    group: "Thao tác nhanh",
    title: "Kết nối Zalo gửi hóa đơn",
    subtitle: "Quét QR Zalo và tùy chỉnh mẫu tin nhắn",
    href: "/owner/settings?tab=zalo",
    icon: <MessageSquare size={15} className="text-slate-600" />,
    keywords: "cai dat zalo gui hoa don nhac no",
  },
];

export default function OwnerCommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const roomsQuery = useQuery({
    queryKey: ["rooms", "all"],
    queryFn: () => loadRentalRooms(),
    enabled: open,
    staleTime: 30_000,
  });
  const tenantsQuery = useQuery({
    queryKey: ["tenants", "all"],
    queryFn: () => loadTenants(),
    enabled: open,
    staleTime: 30_000,
  });
  const depositsQuery = useQuery({
    queryKey: ["deposits", "all"],
    queryFn: () => loadDeposits(),
    enabled: open,
    staleTime: 30_000,
  });
  const invoicesQuery = useQuery({
    queryKey: ["invoices", "cmd-all"],
    queryFn: () => loadInvoices(),
    enabled: open,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [open]);

  const allItems = useMemo<CommandItem[]>(() => {
    const rooms: CommandItem[] = (roomsQuery.data || []).slice(0, 60).map((room) => {
      const status = normalizeRoomStatus(room);
      return {
        id: `room-${room.id}`,
        group: "Phòng trọ",
        title: `Phòng ${room.name}`,
        subtitle: room.tenant_name
          ? `${room.tenant_name} · ${roomStatusLabel(status)}`
          : roomStatusLabel(status),
        meta: formatMoney(room.price),
        href: `/rooms?inspect=${encodeURIComponent(room.id)}`,
        icon: <Home size={15} className="text-slate-600" />,
        keywords: foldText(`${room.name} ${room.tenant_name || ""} ${room.tenant_phone || ""} ${roomStatusLabel(status)}`),
      };
    });

    const tenants: CommandItem[] = (tenantsQuery.data || []).slice(0, 40).map((t) => ({
      id: `tenant-${t.id}`,
      group: "Khách thuê",
      title: t.name,
      subtitle: [t.phone, t.id_card].filter(Boolean).join(" · ") || "Hồ sơ khách thuê",
      href: `/owner/tenants/${t.id}`,
      icon: <Users size={15} className="text-slate-600" />,
      keywords: foldText(`${t.name} ${t.phone || ""} ${t.id_card || ""} ${t.address || ""}`),
    }));

    const deposits: CommandItem[] = (depositsQuery.data || []).slice(0, 30).map((d) => ({
      id: `dep-${d.id}`,
      group: "Phiếu đặt cọc",
      title: `${d.room_name || "Phòng"} · ${d.tenant_name || "Khách đặt cọc"}`,
      subtitle: d.payment_code ? `Mã ${d.payment_code}` : "Phiếu cọc giữ phòng",
      meta: formatMoney(d.amount),
      href: `/deposits/${d.id}`,
      icon: <QrCode size={15} className="text-blue-600" />,
      keywords: foldText(`${d.room_name || ""} ${d.tenant_name || ""} ${d.payment_code || ""} ${d.tenant_phone || ""}`),
    }));

    const invoices: CommandItem[] = (invoicesQuery.data || []).slice(0, 30).map((inv) => ({
      id: `inv-${inv.id}`,
      group: "Hóa đơn",
      title: `Hóa đơn ${inv.room_name || ""} · T${inv.month}/${inv.year}`,
      subtitle: inv.tenant_name || inv.payment_code || "",
      meta: formatMoney(inv.total_amount),
      href: `/invoices/${inv.id}`,
      icon: <Receipt size={15} className="text-slate-600" />,
      keywords: foldText(`${inv.room_name || ""} ${inv.tenant_name || ""} ${inv.payment_code || ""} t${inv.month}/${inv.year}`),
    }));

    return [...QUICK_ACTIONS, ...rooms, ...tenants, ...deposits, ...invoices];
  }, [roomsQuery.data, tenantsQuery.data, depositsQuery.data, invoicesQuery.data]);

  const filtered = useMemo(() => {
    const q = foldText(query.trim());
    if (!q) {
      return [
        ...QUICK_ACTIONS.slice(0, 5),
        ...allItems.filter((i) => i.group === "Phòng trọ").slice(0, 4),
        ...allItems.filter((i) => i.group === "Phiếu đặt cọc").slice(0, 2),
      ];
    }
    return allItems
      .filter((item) => item.keywords.includes(q) || foldText(item.title).includes(q))
      .slice(0, 12);
  }, [query, allItems]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const navigate = (href: string) => {
    onClose();
    router.push(href);
  };

  if (!open) return null;

  const grouped = filtered.reduce<Record<string, CommandItem[]>>((acc, item) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push(item);
    return acc;
  }, {});

  let flatCursor = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#0B1220]/45 px-4 pt-[10vh] backdrop-blur-sm"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tìm kiếm và thao tác nhanh"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#D8DBD8] bg-white shadow-[0_24px_60px_-12px_rgba(11,18,32,0.28)]"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setSelectedIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setSelectedIndex((prev) =>
              filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
            );
          } else if (e.key === "Enter" && filtered[selectedIndex]) {
            e.preventDefault();
            navigate(filtered[selectedIndex].href);
          }
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-[#ECEEEB] px-4 py-3">
          <Search size={16} className="shrink-0 text-slate-500" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm phòng (P101), tên khách, mã cọc TCDEP, hoặc thao tác nhanh..."
            className="min-w-0 flex-1 bg-transparent text-sm text-[#0B1220] outline-none placeholder:text-slate-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded-md p-1 text-slate-500 hover:bg-[#F4F5F4] hover:text-[#0B1220]"
              aria-label="Xóa từ khóa"
            >
              <X size={14} />
            </button>
          )}
          <kbd className="hidden rounded border border-[#D8DBD8] bg-[#F4F5F4] px-1.5 py-0.5 text-[10px] font-medium text-slate-600 sm:inline-block">
            ESC
          </kbd>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-600">
              Không tìm thấy kết quả phù hợp với &ldquo;{query}&rdquo;.
            </div>
          ) : (
            Object.entries(grouped).map(([groupName, items]) => (
              <div key={groupName} className="mb-2 last:mb-0">
                <div className="px-2.5 py-1.5 text-[11px] font-medium text-slate-500">
                  {groupName}
                </div>
                <div className="space-y-0.5">
                  {items.map((item) => {
                    flatCursor += 1;
                    const idx = flatCursor;
                    const active = idx === selectedIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => navigate(item.href)}
                        className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          active ? "bg-[#EFF4FF] text-[#0B1220]" : "text-slate-700 hover:bg-[#F4F5F4]"
                        }`}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E3E5E3] bg-white">
                          {item.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-[#0B1220]">
                            {item.title}
                          </div>
                          {item.subtitle && (
                            <div className="truncate text-xs text-slate-600">{item.subtitle}</div>
                          )}
                        </div>
                        {item.meta && (
                          <span className="shrink-0 text-xs font-medium tabular-nums text-slate-700">
                            {item.meta}
                          </span>
                        )}
                        <ArrowRight
                          size={13}
                          className={`shrink-0 transition-opacity ${
                            active ? "text-blue-600 opacity-100" : "opacity-0"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#ECEEEB] bg-[#F8F9F8] px-4 py-2 text-[11px] text-slate-600">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="rounded border border-[#D8DBD8] bg-white px-1 py-0.5 font-mono text-[10px]">↑↓</kbd> Di chuyển
            </span>
            <span>
              <kbd className="rounded border border-[#D8DBD8] bg-white px-1 py-0.5 font-mono text-[10px]">↵</kbd> Mở nhanh
            </span>
          </div>
          <span>TrọCare Command</span>
        </div>
      </div>
    </div>
  );
}
