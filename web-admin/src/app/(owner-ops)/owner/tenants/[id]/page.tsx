"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import RBACGuard from "@/components/RBACGuard";
import {
  loadRentalRooms,
  loadInvoicesByContract,
  loadContract,
  loadTenants,
  normalizeRoomStatus,
  roomStatusLabel,
  formatMoney,
  type RentalRoom,
  type ContractView,
  type Invoice,
  type Tenant,
} from "@/lib/rentalOps";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CreditCard,
  DollarSign,
  FileText,
  Home,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Printer,
  Receipt,
} from "lucide-react";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import MetricStrip from "@/components/ui/MetricStrip";
import PageContainer from "@/components/ui/PageContainer";
import PageHeader from "@/components/ui/PageHeader";
import SplitWorkspace from "@/components/ui/SplitWorkspace";
import LoadingSkeleton from "@/components/ops/LoadingSkeleton";

const fmtDate = (d?: string | null) => {
  if (!d) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d));
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()}`;
};
const fmtMoney = (v?: number | null) => (v != null ? formatMoney(v) : "—");

function invoiceStatusMeta(status: string): {
  label: string;
  variant: "success" | "warning" | "danger" | "neutral";
} {
  if (status === "paid") return { label: "Đã thanh toán", variant: "success" };
  if (status === "partial") return { label: "Thanh toán 1 phần", variant: "warning" };
  if (status === "overdue") return { label: "Quá hạn", variant: "danger" };
  return { label: "Chưa thanh toán", variant: "neutral" };
}

export default function TenantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [room, setRoom] = useState<RentalRoom | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [contract, setContract] = useState<ContractView | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [tenantList, rooms] = await Promise.all([loadTenants(), loadRentalRooms()]);
        const tenantRow = tenantList.find((row) => String(row.id) === String(id));
        setTenant(tenantRow ?? null);
        const tenantRoom =
          rooms.find((r) => String(r.tenant_id || "") === String(id)) ||
          (tenantRow
            ? rooms.find(
                (r) =>
                  (tenantRow.phone && r.tenant_phone === tenantRow.phone) ||
                  (tenantRow.name && r.tenant_name === tenantRow.name),
              )
            : undefined);
        setRoom(tenantRoom ?? null);

        if (tenantRoom?.contract_id) {
          const [contractData, invoiceData] = await Promise.all([
            loadContract(tenantRoom.contract_id),
            loadInvoicesByContract(tenantRoom.contract_id),
          ]);
          setContract(contractData);
          setInvoices(invoiceData);
        }
      } catch (err: any) {
        setError(err?.message ?? "Không tải được thông tin khách thuê.");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  const roomStatus = room ? normalizeRoomStatus(room) : null;
  const isActive = roomStatus === "occupied" || roomStatus === "expiring_soon";

  const contractDaysLeft = useMemo(() => {
    if (!contract?.end_date) return null;
    return Math.ceil((new Date(contract.end_date).getTime() - Date.now()) / 86400000);
  }, [contract]);

  const unpaidTotal = useMemo(() => {
    if (room?.outstanding_amount != null && room.outstanding_amount > 0) {
      return room.outstanding_amount;
    }
    return invoices.reduce(
      (sum, inv) => sum + Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0)),
      0,
    );
  }, [invoices, room]);

  if (loading) {
    return (
      <PageContainer width="split">
        <LoadingSkeleton rows={5} />
      </PageContainer>
    );
  }

  if (error) {
    return (
      <PageContainer width="split" className="flex flex-col items-center justify-center py-20 text-center">
        <AlertCircle size={32} className="mb-2 text-red-500" />
        <p className="text-sm font-semibold text-red-600">{error}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => router.back()}
          icon={<ArrowLeft size={14} />}
        >
          Quay lại
        </Button>
      </PageContainer>
    );
  }

  const tenantName = tenant?.name || room?.tenant_name || `Khách thuê #${id?.slice(0, 8)}`;
  const monthlyRent = contract?.rent_amount ?? room?.rent_amount ?? room?.price ?? null;
  const heldDeposit = contract?.deposit_amount ?? room?.deposit ?? null;

  return (
    <RBACGuard allowedRoles={["OWNER", "SUPER_ADMIN"]}>
      <PageContainer width="split">
        <PageHeader
          title={tenantName}
          description={
            room
              ? `Đang thuê phòng ${room.name}${contract ? ` · Hợp đồng #${String(contract.id).slice(-6)}` : ""}`
              : "Hồ sơ định danh và lịch sử thanh toán của khách thuê."
          }
          breadcrumb={
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/owner/tenants"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-blue-700"
              >
                <ArrowLeft size={14} />
                Danh sách khách thuê
              </Link>
              <Badge variant={isActive ? "success" : "neutral"}>
                {isActive ? "Đang thuê" : roomStatus ? roomStatusLabel(roomStatus) : "Chưa có phòng"}
              </Badge>
            </div>
          }
          actions={
            contract ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  href={`/invoices/new?contract_id=${contract.id}`}
                  variant="primary"
                  size="sm"
                  icon={<Receipt size={14} />}
                >
                  Tạo hóa đơn
                </Button>
                <Button
                  href={`/contracts/${contract.id}`}
                  variant="outline"
                  size="sm"
                  icon={<FileText size={14} />}
                >
                  Xem hợp đồng
                </Button>
              </div>
            ) : undefined
          }
        />

        <MetricStrip
          items={[
            {
              label: "Phòng hiện tại",
              value: room ? room.name : "Chưa xếp phòng",
              hint: contract ? `Thu ngày ${contract.billing_day || 5} hằng tháng` : undefined,
              tone: room ? "primary" : "default",
            },
            {
              label: "Tiền thuê/tháng",
              value: fmtMoney(monthlyRent),
            },
            {
              label: "Tiền cọc đang giữ",
              value: fmtMoney(heldDeposit),
              tone: heldDeposit ? "success" : "default",
            },
            {
              label: "Công nợ chưa thu",
              value: formatMoney(unpaidTotal),
              hint: unpaidTotal > 0 ? "Cần đối soát / nhắc thu" : "Đã thanh toán đủ",
              tone: unpaidTotal > 0 ? "danger" : "default",
            },
          ]}
        />

        <SplitWorkspace
          asideWidth="default"
          aside={
            <div className="overflow-hidden rounded-xl border border-slate-300/90 bg-[#FFFEFB]">
              <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Home size={15} className="text-blue-600" />
                  Phòng & Hợp đồng hiện tại
                </div>
                {contractDaysLeft != null && (
                  <Badge
                    variant={
                      contractDaysLeft < 0 ? "danger" : contractDaysLeft < 30 ? "warning" : "success"
                    }
                  >
                    {contractDaysLeft < 0 ? `Quá ${-contractDaysLeft} ngày` : `Còn ${contractDaysLeft} ngày`}
                  </Badge>
                )}
              </div>

              <div className="space-y-3 p-4">
                {room ? (
                  <div className="divide-y divide-slate-200/70 text-xs">
                    <Row icon={Home} label="Phòng đang ở" value={room.name} highlight />
                    <Row
                      icon={Calendar}
                      label="Ngày bắt đầu"
                      value={fmtDate(contract?.start_date ?? room.start_date)}
                    />
                    <Row
                      icon={Calendar}
                      label="Ngày kết thúc"
                      value={fmtDate(contract?.end_date ?? room.end_date)}
                    />
                    <Row icon={DollarSign} label="Tiền thuê/tháng" value={fmtMoney(monthlyRent)} />
                    <Row icon={DollarSign} label="Tiền cọc giữ" value={fmtMoney(heldDeposit)} />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Khách thuê này hiện chưa đứng tên phòng nào.</p>
                )}

                {contract && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<FileText size={13} />}
                      href={`/contracts/${contract.id}`}
                    >
                      Chi tiết HĐ
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<Printer size={13} />}
                      href={`/contracts/${contract.id}/print`}
                    >
                      In hợp đồng
                    </Button>
                  </div>
                )}
              </div>

              {isActive && contract && (
                <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 bg-slate-50/80 px-4 py-2.5">
                  <span className="text-xs text-slate-500">Thanh lý & hoàn cọc?</span>
                  <Button
                    variant="danger-outline"
                    size="xs"
                    icon={<LogOut size={12} />}
                    href={`/contracts/${contract.id}?action=terminate`}
                  >
                    Trả phòng
                  </Button>
                </div>
              )}
            </div>
          }
        >
          <div className="space-y-4">
            <Card className="overflow-hidden">
              <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-sm font-semibold text-white">
                  {tenantName.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900">Thông tin định danh & Liên hệ</h2>
                  <p className="text-xs text-slate-500">Dùng để in hợp đồng và gửi hóa đơn tự động qua Zalo.</p>
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
                  <span className="flex items-center gap-2 text-slate-500">
                    <Phone size={13} className="text-slate-400" />
                    Số điện thoại Zalo
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {tenant?.phone || room?.tenant_phone || "Chưa cập nhật"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
                  <span className="flex items-center gap-2 text-slate-500">
                    <CreditCard size={13} className="text-slate-400" />
                    Số CCCD / Định danh
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {tenant?.id_card || room?.tenant_id_card || "Chưa cập nhật"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
                  <span className="flex items-center gap-2 text-slate-500">
                    <Mail size={13} className="text-slate-400" />
                    Email
                  </span>
                  <span className="font-semibold text-slate-900">
                    {(tenant as { email?: string } | null)?.email || contract?.tenant_email || "Chưa cập nhật"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
                  <span className="flex shrink-0 items-center gap-2 text-slate-500">
                    <MapPin size={13} className="text-slate-400" />
                    Địa chỉ thường trú
                  </span>
                  <span className="truncate text-right font-semibold text-slate-900">
                    {tenant?.address || room?.tenant_address || "Chưa cập nhật"}
                  </span>
                </div>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Receipt size={14} className="text-slate-400" />
                  Lịch sử hóa đơn tiền phòng ({invoices.length})
                </div>
                {contract && (
                  <Link
                    href={`/invoices?contract_id=${contract.id}`}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Tất cả hóa đơn →
                  </Link>
                )}
              </div>

              {invoices.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <Receipt size={22} className="mb-2 text-slate-300" />
                  <p className="text-xs font-medium text-slate-500">Chưa có hóa đơn nào cho khách thuê này.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {invoices.slice(0, 12).map((inv) => {
                    const rawStatus = String(inv.status || "").toLowerCase();
                    const paid = inv.paid_amount ?? 0;
                    const total = inv.total_amount ?? 0;
                    const displayStatus =
                      rawStatus === "paid"
                        ? "paid"
                        : rawStatus === "overdue"
                        ? "overdue"
                        : paid > 0 && paid < total
                        ? "partial"
                        : "unpaid";
                    const meta = invoiceStatusMeta(displayStatus);
                    return (
                      <Link
                        key={inv.id}
                        href={`/invoices/${inv.id}`}
                        className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-slate-50/80 sm:px-5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            Hóa đơn kỳ T{inv.month}/{inv.year}
                          </p>
                          <p className="text-xs tabular-nums text-slate-500">
                            Đã thu {formatMoney(paid)} / {formatMoney(total)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <span className="text-sm font-semibold tabular-nums text-slate-900">
                            {fmtMoney(total)}
                          </span>
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </SplitWorkspace>
      </PageContainer>
    </RBACGuard>
  );
}

function Row({
  icon: Icon,
  label,
  value,
  highlight,
}: {
  icon: any;
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <div className="flex shrink-0 items-center gap-1.5 text-slate-500">
        <Icon size={12} />
        <span>{label}</span>
      </div>
      <span
        className={`truncate text-right font-semibold tabular-nums ${
          highlight ? "text-blue-700" : "text-slate-900"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
