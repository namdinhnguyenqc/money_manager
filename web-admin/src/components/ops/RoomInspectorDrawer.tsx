"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Banknote,
  Building2,
  Calendar,
  Edit3,
  FileText,
  Home,
  LogOut,
  Maximize2,
  Phone,
  Printer,
  QrCode,
  Receipt,
  Users,
  Wind,
  X,
} from "lucide-react";
import {
  type Invoice,
  type RentalRoom,
  formatMoney,
  getRoomArea,
  isContractSoonEnding,
  normalizeRoomStatus,
  roomStatusLabel,
} from "@/lib/rentalOps";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";

const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString("vi-VN") : "—");

export default function RoomInspectorDrawer({
  room,
  facilityName,
  facilityId,
  unpaidInvoices,
  onClose,
  onEdit,
  onForfeit,
}: {
  room: RentalRoom;
  facilityName: string;
  facilityId: string;
  unpaidInvoices: Invoice[];
  onClose: () => void;
  onEdit: (room: RentalRoom) => void;
  onForfeit: (room: RentalRoom) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rawStatus = String(room.status || "vacant").toLowerCase();
  const normalized = normalizeRoomStatus(room);
  const expiring = isContractSoonEnding(room);
  const totalDebt = unpaidInvoices.reduce(
    (sum, inv) => sum + Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0)),
    0,
  );
  const area = getRoomArea(room);
  const maxPeople = Number((room as any).max_people || (room as any).maxPeople || 2);
  const hasAc = Boolean((room as any).has_ac || (room as any).hasAc);

  const badgeVariant: "danger" | "warning" | "success" | "neutral" =
    totalDebt > 0
      ? "danger"
      : expiring || rawStatus === "reserved"
      ? "warning"
      : rawStatus === "occupied"
      ? "success"
      : "neutral";

  const badgeText =
    totalDebt > 0
      ? `Nợ ${formatMoney(totalDebt)}`
      : expiring
      ? "Sắp hết hợp đồng"
      : roomStatusLabel(normalized);

  const daysLeft = room.end_date
    ? Math.ceil((new Date(room.end_date).getTime() - Date.now()) / 86400000)
    : null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-[#0B1220]/35 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết phòng ${room.name}`}
        className="animate-slide-in-right flex h-full w-full max-w-[440px] flex-col border-l border-[#D8DBD8] bg-white shadow-2xl"
      >
        {/* Top Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#ECEEEB] bg-[#FAFBF9] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#0B1220]">
                Phòng {room.name}
              </h2>
              <Badge variant={badgeVariant}>{badgeText}</Badge>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              {facilityName && (
                <span className="inline-flex items-center gap-1">
                  <Building2 size={12} className="text-slate-500" />
                  {facilityName}
                </span>
              )}
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Maximize2 size={12} className="text-slate-500" />
                {area} m²
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Users size={12} className="text-slate-500" />
                Tối đa {maxPeople} người
              </span>
              {hasAc && (
                <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                  <Wind size={12} />
                  Máy lạnh
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="xs"
              icon={<Edit3 size={12} />}
              onClick={() => {
                onClose();
                onEdit(room);
              }}
            >
              Sửa
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-label="Đóng bảng chi tiết"
              onClick={onClose}
              className="h-8 w-8 px-0"
              icon={<X size={16} />}
            />
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Pricing Strip */}
          <div className="grid grid-cols-2 divide-x divide-[#ECEEEB] rounded-xl border border-[#E3E5E3] bg-[#FAFBF9]">
            <div className="px-3.5 py-3">
              <div className="text-[11px] font-medium text-slate-600">Đơn giá thuê</div>
              <div className="mt-0.5 text-base font-semibold tabular-nums text-[#0B1220]">
                {formatMoney(room.rent_amount || room.price)}
                <span className="ml-0.5 text-xs font-normal text-slate-600">/tháng</span>
              </div>
            </div>
            <div className="px-3.5 py-3">
              <div className="text-[11px] font-medium text-slate-600">Tiền cọc hiện giữ</div>
              <div className="mt-0.5 text-base font-semibold tabular-nums text-[#0B1220]">
                {room.deposit
                  ? formatMoney(room.deposit)
                  : room.reservation_paid_amount
                  ? formatMoney(room.reservation_paid_amount)
                  : "0 ₫"}
              </div>
            </div>
          </div>

          {/* Unpaid Invoices Alert Block */}
          {unpaidInvoices.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-rose-200 bg-rose-50/60">
              <div className="flex items-center justify-between border-b border-rose-200/70 px-3.5 py-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                  <AlertCircle size={14} className="text-rose-600" />
                  Đang nợ {unpaidInvoices.length} hóa đơn ({formatMoney(totalDebt)})
                </div>
              </div>
              <div className="divide-y divide-rose-200/60">
                {unpaidInvoices.map((inv) => {
                  const rem = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
                  return (
                    <div key={inv.id} className="flex items-center justify-between gap-2 bg-white/80 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#0B1220]">
                          Hóa đơn T{inv.month}/{inv.year}
                        </div>
                        <div className="text-[11px] tabular-nums text-rose-700 font-semibold">
                          Còn thiếu {formatMoney(rem)}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button href={`/payments/new?invoice_id=${inv.id}`} variant="primary" size="xs" icon={<Banknote size={12} />}>
                          Thu tiền
                        </Button>
                        <Button href={`/invoices/${inv.id}`} variant="outline" size="xs">
                          Xem
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Occupied Tenant & Contract Details */}
          {rawStatus === "occupied" && (
            <div className="overflow-hidden rounded-xl border border-[#E3E5E3] bg-white">
              <div className="flex items-center justify-between border-b border-[#ECEEEB] bg-[#FAFBF9] px-3.5 py-2.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1220]">
                  <Home size={13} className="text-emerald-600" />
                  Khách thuê & Hợp đồng
                </span>
                {daysLeft != null && (
                  <Badge variant={daysLeft < 0 ? "danger" : daysLeft <= 30 ? "warning" : "success"}>
                    {daysLeft < 0 ? `Quá hạn ${-daysLeft} ngày` : `Còn ${daysLeft} ngày`}
                  </Badge>
                )}
              </div>
              <div className="divide-y divide-[#ECEEEB] px-3.5 text-xs">
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-600">Khách đứng tên</span>
                  {room.tenant_id ? (
                    <Link
                      href={`/owner/tenants/${room.tenant_id}`}
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      {room.tenant_name || "Khách thuê"} →
                    </Link>
                  ) : (
                    <span className="font-semibold text-[#0B1220]">{room.tenant_name || "—"}</span>
                  )}
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <Phone size={12} className="text-slate-500" />
                    SĐT Zalo
                  </span>
                  <span className="font-semibold tabular-nums text-[#0B1220]">
                    {room.tenant_phone || "Chưa cập nhật"}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <Calendar size={12} className="text-slate-500" />
                    Thời hạn HĐ
                  </span>
                  <span className="font-semibold tabular-nums text-[#0B1220]">
                    {fmtDate(room.start_date)} → {fmtDate(room.end_date)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-600">Số người ở</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-[#0B1220]">
                      {Number((room as any).num_people || 1)} người
                    </span>
                    {room.contract_id && (
                      <Link
                        href={`/contracts/${room.contract_id}`}
                        className="text-[11px] font-medium text-blue-600 hover:underline"
                      >
                        Người ở cùng →
                      </Link>
                    )}
                  </div>
                </div>
              </div>
              {room.contract_id && (
                <div className="grid grid-cols-2 gap-2 border-t border-[#ECEEEB] bg-[#FAFBF9] p-3">
                  <Button
                    href={`/invoices/new?contract_id=${room.contract_id}`}
                    variant="primary"
                    size="sm"
                    icon={<Receipt size={13} />}
                  >
                    Lập hóa đơn
                  </Button>
                  <Button
                    href={`/contracts/${room.contract_id}`}
                    variant="outline"
                    size="sm"
                    icon={<FileText size={13} />}
                  >
                    Chi tiết HĐ
                  </Button>
                  <Button
                    href={`/contracts/${room.contract_id}/print`}
                    variant="outline"
                    size="sm"
                    icon={<Printer size={13} />}
                  >
                    In hợp đồng
                  </Button>
                  <Button
                    href={`/contracts/${room.contract_id}?action=terminate`}
                    variant="danger-outline"
                    size="sm"
                    icon={<LogOut size={13} />}
                  >
                    Trả phòng
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Reserved Room Details */}
          {rawStatus === "reserved" && (
            <div className="overflow-hidden rounded-xl border border-amber-200 bg-amber-50/40">
              <div className="border-b border-amber-200/70 px-3.5 py-2.5 text-xs font-semibold text-amber-950">
                Đang giữ chỗ đặt cọc QR
              </div>
              <div className="space-y-2.5 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-amber-900">Người đặt cọc</span>
                  <span className="font-semibold text-[#0B1220]">
                    {room.reservation_tenant_name || room.tenant_name || "Khách đặt cọc"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-amber-900">Đã thu cọc</span>
                  <span className="font-semibold tabular-nums text-emerald-700">
                    {formatMoney(room.reservation_paid_amount || 0)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <Button
                    href={`/contracts/new?room_id=${room.id}&facility_id=${facilityId}`}
                    variant="primary"
                    size="sm"
                    icon={<FileText size={13} />}
                  >
                    Tạo hợp đồng
                  </Button>
                  {room.reservation_deposit_id && (
                    <Button
                      href={`/deposits/${room.reservation_deposit_id}`}
                      variant="outline"
                      size="sm"
                      icon={<QrCode size={13} />}
                    >
                      Mở phiếu QR
                    </Button>
                  )}
                </div>
                {room.reservation_deposit_id && (
                  <Button
                    type="button"
                    variant="danger-ghost"
                    size="xs"
                    className="w-full"
                    onClick={() => {
                      onClose();
                      onForfeit(room);
                    }}
                  >
                    Khách không vào — Bỏ cọc giữ chỗ
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Vacant / Maintenance Ready Actions */}
          {(rawStatus === "vacant" || rawStatus === "available" || rawStatus === "maintenance") && (
            <div className="rounded-xl border border-[#E3E5E3] bg-[#FAFBF9] p-4 space-y-3">
              <div className="text-xs font-semibold text-[#0B1220]">
                {rawStatus === "maintenance"
                  ? "Phòng đang tạm khóa bảo trì"
                  : "Phòng đang trống — Sẵn sàng nhận khách"}
              </div>
              <p className="text-xs leading-5 text-slate-600">
                {rawStatus === "maintenance"
                  ? "Chuyển trạng thái phòng sang Sẵn sàng khi hoàn tất sửa chữa để lập phiếu cọc hoặc hợp đồng."
                  : "Tạo ngay phiếu cọc giữ chỗ VietQR gửi qua Zalo hoặc lập hợp đồng thuê trực tiếp cho khách."}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {rawStatus !== "maintenance" ? (
                  <>
                    <Button
                      href={`/deposits/new?room_id=${room.id}`}
                      variant="primary"
                      size="sm"
                      icon={<QrCode size={13} />}
                    >
                      Tạo cọc QR
                    </Button>
                    <Button
                      href={`/contracts/new?room_id=${room.id}&facility_id=${facilityId}`}
                      variant="outline"
                      size="sm"
                      icon={<FileText size={13} />}
                    >
                      Tạo hợp đồng
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="col-span-2"
                    icon={<Edit3 size={13} />}
                    onClick={() => {
                      onClose();
                      onEdit(room);
                    }}
                  >
                    Cập nhật trạng thái phòng
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Quick Jump */}
        <div className="flex items-center justify-between border-t border-[#ECEEEB] bg-[#FAFBF9] px-5 py-3 text-xs">
          <Link href={`/invoices?room_id=${room.id}`} className="font-semibold text-blue-700 hover:underline">
            Lịch sử hóa đơn phòng →
          </Link>
          <Button type="button" variant="outline" size="xs" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </aside>
    </div>
  );
}
