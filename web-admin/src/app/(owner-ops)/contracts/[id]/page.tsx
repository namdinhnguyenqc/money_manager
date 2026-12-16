"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Banknote,
  CalendarClock,
  CalendarPlus,
  CalendarRange,
  FileText,
  Package,
  Printer,
  Receipt,
  Settings,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  Wallet as WalletIcon,
  X,
  XCircle,
} from "lucide-react";
import CoTenantsEditor from "@/components/ops/CoTenantsEditor";
import type { CoTenant } from "@/lib/coTenants";
import LoadingSkeleton from "@/components/ops/LoadingSkeleton";
import StatusBadge from "@/components/ops/StatusBadge";
import {
  CheckoutPreview,
  ServiceConfig,
  Wallet,
  describeServiceType,
  formatMoney,
  formatMoneyOrFree,
  getServiceUnitLabel,
  loadCheckoutPreview,
  loadContract,
  loadDepositRefund,
  loadInvoicesByContract,
  loadServiceConfigs,
  loadTransactionsByContract,
  loadWallets,
  normalizeInvoiceStatus,
  renewContract,
  terminateContract,
  updateContract,
} from "@/lib/rentalOps";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label, Select, Textarea } from "@/components/ui/Input";
import MetricStrip from "@/components/ui/MetricStrip";
import PageContainer from "@/components/ui/PageContainer";
import PageHeader from "@/components/ui/PageHeader";
import SegmentedControl from "@/components/ui/SegmentedControl";
import SplitWorkspace from "@/components/ui/SplitWorkspace";

const onlyDigits = (value: string) => value.replace(/\D/g, "").slice(0, 10);

function fmtDate(value?: string | null): string {
  if (!value) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!m) return String(value);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export default function ContractDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [coTenantsOpen, setCoTenantsOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const contractQuery = useQuery({
    queryKey: ["contracts", id],
    queryFn: () => loadContract(String(id)),
    staleTime: 60_000,
  });
  const invoicesQuery = useQuery({
    queryKey: ["contracts", id, "invoices"],
    queryFn: () => loadInvoicesByContract(String(id)),
    enabled: Boolean(contractQuery.data),
    staleTime: 30_000,
  });
  const refundQuery = useQuery({
    queryKey: ["contracts", id, "refund"],
    queryFn: () => loadDepositRefund(String(id)),
    enabled: contractQuery.data?.status === "ended",
    staleTime: 60_000,
  });
  const transactionsQuery = useQuery({
    queryKey: ["contracts", id, "transactions"],
    queryFn: () => loadTransactionsByContract(String(id)),
    staleTime: 30_000,
  });

  const contract = contractQuery.data;
  const [refundModalOpen, setRefundModalOpen] = useState(false);

  const contractStatus = contract?.status;
  useEffect(() => {
    if (!contractStatus || contractStatus === "ended") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("action") !== "terminate") return;
    setRefundModalOpen(true);
    params.delete("action");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }, [contractStatus]);

  if (contractQuery.isLoading) {
    return (
      <PageContainer width="split">
        <LoadingSkeleton rows={4} />
      </PageContainer>
    );
  }
  if (!contract) {
    return (
      <PageContainer width="split">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Không tìm thấy hợp đồng.
        </div>
      </PageContainer>
    );
  }

  const appliedServices = contract.applied_services_snapshot || [];
  const coTenants = contract.co_tenants || [];
  const contractInvoices = invoicesQuery.data || [];
  const contractTransactions = transactionsQuery.data || [];

  const termMeta = (() => {
    if (!contract.end_date) return { hint: "Không xác định ngày kết thúc", delta: undefined };
    const end = new Date(contract.end_date);
    if (Number.isNaN(end.getTime())) return { hint: "Hợp đồng đang hiệu lực", delta: undefined };
    const daysLeft = Math.ceil((end.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (contract.status === "ended") return { hint: "Hợp đồng đã kết thúc", delta: { label: "Đã kết thúc", tone: "neutral" as const } };
    if (daysLeft < 0) return { hint: `Quá hạn ${Math.abs(daysLeft)} ngày`, delta: { label: "Hết hạn", tone: "negative" as const } };
    if (daysLeft <= 30) return { hint: `Còn ${daysLeft} ngày đến hạn gia hạn`, delta: { label: `Còn ${daysLeft} ngày`, tone: "negative" as const } };
    return { hint: `Còn ${daysLeft} ngày hiệu lực`, delta: { label: `${Math.max(1, Math.round(daysLeft / 30))} tháng`, tone: "positive" as const } };
  })();

  return (
    <PageContainer width="split">
      <PageHeader
        title={`Hợp đồng ${contract.room_name} · ${contract.tenant_name}`}
        description={`Mã HĐ #${String(contract.id).slice(-6)} · Phòng ${contract.room_name}`}
        breadcrumb={
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/contracts"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-blue-600"
            >
              <ArrowLeft size={14} />
              Danh sách hợp đồng
            </Link>
            <StatusBadge status={contract.status} />
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              href={`/invoices/new?contract_id=${contract.id}`}
              variant="primary"
              size="sm"
              icon={<FileText size={14} />}
            >
              Tạo hóa đơn tháng này
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={contract.status !== "active"}
              onClick={() => setRenewOpen(true)}
              icon={<CalendarPlus size={14} />}
            >
              Gia hạn
            </Button>
            <Button href={`/contracts/${id}/print`} variant="outline" size="sm" icon={<Printer size={14} />}>
              Bản in
            </Button>
            <Button
              type="button"
              variant="danger-outline"
              size="sm"
              disabled={contract.status === "ended"}
              onClick={() => setRefundModalOpen(true)}
              icon={<XCircle size={14} />}
            >
              Trả phòng
            </Button>
          </div>
        }
      />

      <MetricStrip
        items={[
          {
            label: "Tiền thuê / tháng",
            value: formatMoney(contract.rent_amount),
            hint: "Chưa gồm điện, nước & dịch vụ",
            tone: "primary",
            icon: <Banknote size={14} />,
          },
          {
            label: "Tiền cọc giữ",
            value: formatMoney(contract.deposit_amount),
            hint: contract.deposit_mismatch ? `HĐ ghi ${formatMoney(contract.contract_deposit)}` : "Tách biệt khỏi doanh thu",
            tone: "success",
            icon: <ShieldCheck size={14} />,
          },
          {
            label: "Chu kỳ thu tiền",
            value: `Ngày ${contract.billing_day || 5} hằng tháng`,
            hint: "Tự tính quá hạn sau ngày đến hạn",
            tone: "default",
            size: "compact",
            icon: <CalendarClock size={14} />,
          },
          {
            label: "Thời hạn hợp đồng",
            value: `${fmtDate(contract.start_date)} – ${fmtDate(contract.end_date)}`,
            hint: termMeta.hint,
            delta: termMeta.delta,
            tone: "warning",
            size: "compact",
            icon: <CalendarRange size={14} />,
          },
        ]}
      />

      {refundQuery.data && (
        <Card className="mb-4 border-blue-200 bg-blue-50/70 p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-blue-950">Quyết toán trả cọc khi kết thúc hợp đồng</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 text-xs">
            <Info label="Tiền cọc ban đầu" value={formatMoney(refundQuery.data.original_deposit_amount)} />
            <Info label="Số tiền đã hoàn" value={formatMoney(refundQuery.data.refund_amount)} />
            <Info label="Khấu trừ chi phí" value={formatMoney(refundQuery.data.deduction_amount)} />
            <Info label="Ngày hoàn trả" value={fmtDate(refundQuery.data.refund_date)} />
            <Info label="Phương thức" value={refundQuery.data.refund_method} />
            <Info label="Ghi chú" value={refundQuery.data.note || "Không có ghi chú."} />
          </div>
        </Card>
      )}

      <SplitWorkspace
        asideWidth="wide"
        aside={
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl border border-slate-200/85 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <UserCheck size={15} className="text-blue-600" />
                  Khách thuê & Điều khoản
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={contract.status !== "active"}
                  onClick={() => setEditOpen(true)}
                  icon={<Settings size={12} />}
                >
                  Sửa hợp đồng
                </Button>
              </div>

              <div className="divide-y divide-slate-200/70 px-4 py-1 text-xs">
                <DossierRow label="Khách đứng tên" value={contract.tenant_name} />
                <DossierRow label="Số điện thoại Zalo" value={contract.tenant_phone || "—"} tabular />
                <DossierRow label="CCCD / CMND" value={contract.tenant_id_card || "—"} tabular />
                <DossierRow label="Email" value={contract.tenant_email || "—"} />
                <DossierRow label="Phòng thuê" value={contract.room_name} highlight />
                <DossierRow label="Số người ở" value={`${contract.occupant_count ?? 1} người`} tabular />
                <DossierRow
                  label="Tiền cọc thực giữ"
                  value={
                    contract.deposit_mismatch
                      ? `${formatMoney(contract.deposit_amount)} (HĐ: ${formatMoney(contract.contract_deposit)})`
                      : formatMoney(contract.deposit_amount)
                  }
                  tabular
                />
              </div>
            </div>

            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Users size={14} className="text-blue-600" />
                  Người ở cùng ({coTenants.length})
                </div>
                {contract.status === "active" && (
                  <Button
                    type="button"
                    variant="soft-primary"
                    size="xs"
                    onClick={() => setCoTenantsOpen(true)}
                    icon={<UserPlus size={12} />}
                  >
                    {coTenants.length > 0 ? "Quản lý" : "Thêm"}
                  </Button>
                )}
              </div>
              {coTenants.length === 0 ? (
                <div className="px-4 py-3.5 text-xs text-slate-500">
                  Chưa ghi nhận người ở cùng (không bắt buộc). Phòng có 2–3 người có thể bấm <strong>Thêm</strong> để lưu tên & CCCD tạm trú.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {coTenants.map((person: CoTenant, idx: number) => (
                    <div key={person.id || idx} className="px-4 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 truncate">
                          {person.name || `Người ở cùng #${idx + 1}`}
                        </span>
                        {person.relationship && (
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            {person.relationship}
                          </span>
                        )}
                      </div>
                      {(person.phone || person.idCard) && (
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-slate-500">
                          {person.phone && <span>SĐT: {person.phone}</span>}
                          {person.idCard && <span>CCCD: {person.idCard}</span>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Package size={14} className="text-slate-400" />
                  Dịch vụ áp dụng ({appliedServices.length})
                </div>
              </div>

              {appliedServices.length === 0 ? (
                <div className="px-4 py-5 text-xs text-slate-500">
                  Hợp đồng này chưa chốt danh mục dịch vụ riêng (dùng bảng giá mặc định).
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {appliedServices.map((service) => (
                    <div
                      key={`${contract.id}-${service.service_id}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900">{service.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {describeServiceType(service)} · {formatMoney(service.applied_unit_price)}
                          {getServiceUnitLabel(service)}
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-semibold tabular-nums text-slate-900">
                        {(() => {
                          const type = String(service.type || "").toLowerCase();
                          if (
                            type === "meter" ||
                            type === "metered" ||
                            type === "metered_electricity" ||
                            type === "metered_water"
                          ) {
                            return <span className="font-medium text-slate-500">Theo chỉ số</span>;
                          }
                          if (service.amount != null && service.amount > 0) {
                            return formatMoney(service.amount);
                          }
                          const occupantCount = Number(service.occupant_count || contract.occupant_count || 1);
                          const unitPrice = Number(service.applied_unit_price || 0);
                          const calculated = type === "per_person" ? unitPrice * occupantCount : unitPrice;
                          return formatMoney(calculated);
                        })()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        }
      >
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Receipt size={14} className="text-slate-400" />
                Hóa đơn của hợp đồng ({contractInvoices.length})
              </div>
              {contract.status === "active" && (
                <Link
                  href={`/invoices/new?contract_id=${contract.id}`}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  + Tạo hóa đơn mới
                </Link>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Kỳ hóa đơn</th>
                    <th className="px-4 py-2.5 text-right">Tổng tiền</th>
                    <th className="px-4 py-2.5 text-right">Đã thu</th>
                    <th className="px-4 py-2.5">Trạng thái</th>
                    <th className="px-4 py-2.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoicesQuery.isLoading && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                        Đang tải hóa đơn...
                      </td>
                    </tr>
                  )}
                  {!invoicesQuery.isLoading && contractInvoices.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                        Chưa có hóa đơn cho hợp đồng này.
                      </td>
                    </tr>
                  )}
                  {contractInvoices.map((invoice) => (
                    <tr key={invoice.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-semibold tabular-nums text-slate-900">
                        T{invoice.month}/{invoice.year}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                        {formatMoney(invoice.total_amount)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-600">
                        {formatMoney(invoice.paid_amount || 0)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={normalizeInvoiceStatus(invoice)} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="whitespace-nowrap text-xs font-semibold text-blue-700 hover:underline"
                        >
                          Xem hóa đơn →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <WalletIcon size={14} className="text-slate-400" />
                Lịch sử thu chi theo hợp đồng ({contractTransactions.length})
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Ngày</th>
                    <th className="px-4 py-2.5">Nội dung</th>
                    <th className="px-4 py-2.5 text-right">Số tiền</th>
                    <th className="px-4 py-2.5">Ví ghi nhận</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactionsQuery.isLoading && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">
                        Đang tải giao dịch...
                      </td>
                    </tr>
                  )}
                  {!transactionsQuery.isLoading && contractTransactions.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">
                        Chưa có giao dịch nào cho hợp đồng này.
                      </td>
                    </tr>
                  )}
                  {contractTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#F7F8F7]">
                      <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-slate-600">
                        {fmtDate(tx.date)}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-900">{tx.description}</td>
                      <td
                        className={`whitespace-nowrap px-4 py-3 text-right text-xs font-semibold tabular-nums ${
                          tx.type === "income" ? "text-emerald-700" : "text-red-600"
                        }`}
                      >
                        {tx.type === "income" ? "+" : "-"}
                        {formatMoney(tx.amount)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{tx.wallet_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </SplitWorkspace>

      {refundModalOpen && contract && (
        <RefundModal
          contract={contract}
          onClose={() => setRefundModalOpen(false)}
          onConfirm={async (data) => {
            await terminateContract(contract, data);
            await invalidateOwnerOpsQueries(queryClient, {
              facilityId: contract.facility_id,
              roomId: contract.room_id,
              contractId: String(id),
            });
            setRefundModalOpen(false);
          }}
        />
      )}

      {coTenantsOpen && contract && (
        <CoTenantsPanel
          contract={contract}
          onClose={() => setCoTenantsOpen(false)}
          onSaved={() => {
            setCoTenantsOpen(false);
            invalidateOwnerOpsQueries(queryClient, {
              facilityId: contract.facility_id,
              roomId: contract.room_id,
              contractId: String(id),
            });
          }}
        />
      )}

      {editOpen && contract && (
        <EditContractPanel
          contract={contract}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            invalidateOwnerOpsQueries(queryClient, {
              facilityId: contract.facility_id,
              roomId: contract.room_id,
              contractId: String(id),
            });
          }}
        />
      )}

      {renewOpen && contract && (
        <RenewContractPanel
          contract={contract}
          onClose={() => setRenewOpen(false)}
          onRenewed={() => {
            setRenewOpen(false);
            void invalidateOwnerOpsQueries(queryClient, {
              facilityId: contract.facility_id,
              roomId: contract.room_id,
              contractId: String(id),
            });
          }}
        />
      )}
    </PageContainer>
  );
}

function DossierRow({
  label,
  value,
  tabular,
  highlight,
}: {
  label: string;
  value: React.ReactNode;
  tabular?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span
        className={`truncate text-right font-semibold ${tabular ? "tabular-nums" : ""} ${
          highlight ? "text-blue-700" : "text-slate-900"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function RenewContractPanel({
  contract,
  onClose,
  onRenewed,
}: {
  contract: any;
  onClose: () => void;
  onRenewed: () => void;
}) {
  const currentEnd = contract.end_date ? String(contract.end_date).slice(0, 10) : "";

  const suggestedEnd = React.useMemo(() => {
    const base = currentEnd ? new Date(currentEnd) : new Date();
    const next = new Date(base.getFullYear() + 1, base.getMonth(), base.getDate());
    return next.toISOString().slice(0, 10);
  }, [currentEnd]);

  const [endDate, setEndDate] = useState(suggestedEnd);
  const [rentAmount, setRentAmount] = useState(String(Number(contract.rent_amount || 0)));
  const [reprice, setReprice] = useState(false);
  const [services, setServices] = useState<ServiceConfig[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadServiceConfigs(true)
      .then((data) => setServices(data.filter((s) => s.active !== false)))
      .catch(() => setServices([]));
  }, []);

  const rentChanged = Math.round(Number(rentAmount || 0)) !== Math.round(Number(contract.rent_amount || 0));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!endDate) return setError("Vui lòng chọn ngày kết thúc mới.");
    if (currentEnd && endDate <= currentEnd) {
      return setError(`Ngày kết thúc mới phải sau ${currentEnd}.`);
    }

    setSaving(true);
    try {
      await renewContract(contract.id, {
        endDate,
        rentAmount: rentChanged ? Number(rentAmount || 0) : undefined,
        serviceIds: reprice ? services.map((s) => String(s.id)) : undefined,
      });
      onRenewed();
    } catch (err: any) {
      setError(err?.message || "Không gia hạn được hợp đồng.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel title="Gia hạn hợp đồng" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 px-4 py-3 text-xs">
          <div className="text-sm font-semibold text-slate-900">
            Phòng {contract.room_name} · {contract.tenant_name}
          </div>
          <div className="mt-1 text-slate-600">
            Hạn hiện tại: <strong className="tabular-nums">{currentEnd || "chưa đặt"}</strong>
          </div>
          <p className="mt-1.5 leading-5 text-slate-500">
            Gia hạn giữ nguyên ngày bắt đầu, tiền cọc và chỉ số công tơ — đây là thuê liên tục, không phải tạo hợp đồng mới.
          </p>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <Label>Ngày kết thúc mới *</Label>
            <Input
              type="date"
              value={endDate}
              min={currentEnd || undefined}
              onChange={(e) => setEndDate(e.target.value)}
              required
            />
          </div>

          <div>
            <Label>Tiền thuê/tháng (₫)</Label>
            <Input
              type="number"
              min={0}
              value={rentAmount}
              onChange={(e) => setRentAmount(e.target.value)}
            />
            {rentChanged ? (
              <span className="mt-1 block text-xs font-medium text-amber-700">
                Đổi từ {formatMoney(contract.rent_amount)} → {formatMoney(Number(rentAmount || 0))}
              </span>
            ) : (
              <span className="mt-1 block text-xs text-slate-500">Giữ nguyên nếu không điều chỉnh giá.</span>
            )}
          </div>
        </div>

        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
            reprice ? "border-amber-200 bg-amber-50/70" : "border-slate-200 hover:bg-slate-50"
          }`}
        >
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-blue-600"
            checked={reprice}
            onChange={(e) => setReprice(e.target.checked)}
          />
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-slate-900">
              Cập nhật giá dịch vụ theo bảng giá hiện tại
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-slate-600">
              Không tick: giữ nguyên giá đã thỏa thuận trong hợp đồng. Tick: chốt lại theo {services.length} dịch vụ đang bật.
            </span>
          </span>
        </label>

        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {error}
          </div>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {saving ? "Đang gia hạn..." : "Xác nhận gia hạn"}
          </Button>
        </div>
      </form>
    </SidePanel>
  );
}

function CoTenantsPanel({
  contract,
  onClose,
  onSaved,
}: {
  contract: any;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [items, setItems] = useState<CoTenant[]>(contract.co_tenants || []);
  const [occupantCount, setOccupantCount] = useState<string>(String(contract.occupant_count || 1));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await updateContract(contract.id, {
        startDate: contract.start_date || new Date().toISOString().slice(0, 10),
        endDate: contract.end_date || null,
        deposit: Number(contract.deposit_amount ?? contract.contract_deposit ?? 0),
        occupantCount: Math.max(1, Number(occupantCount) || 1),
        note: contract.note || "",
        coTenants: items,
      });
      onSaved();
    } catch (err: any) {
      setError(err?.message || "Không lưu được danh sách người ở cùng.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel title={`Người ở cùng · Phòng ${contract.room_name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        <CoTenantsEditor
          items={items}
          onChange={setItems}
          onSuggestedOccupantCount={(suggested) => setOccupantCount(String(suggested))}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/85 bg-slate-50/70 px-4 py-3">
          <div className="text-xs text-slate-600">
            <div className="font-semibold text-slate-900">Tổng số người ở phòng {contract.room_name}</div>
            <p className="text-[11px] text-slate-500">
              Tự đồng bộ theo người đứng tên + số người ở cùng (dùng tính dịch vụ theo đầu người).
            </p>
          </div>
          <div className="w-24 shrink-0">
            <Input
              aria-label="Tổng số người ở"
              type="number"
              min={1}
              value={occupantCount}
              onChange={(e) => setOccupantCount(e.target.value)}
              className="bg-white text-right tabular-nums"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {saving ? "Đang lưu..." : "Lưu người ở cùng"}
          </Button>
        </div>
      </form>
    </SidePanel>
  );
}

function EditContractPanel({
  contract,
  onClose,
  onSaved,
}: {
  contract: any;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [services, setServices] = useState<ServiceConfig[]>([]);
  const [selectedServiceIds, setSelectedServiceIds] = useState<Array<string>>(
    (contract.applied_services_snapshot || []).map((s: any) => s.service_id),
  );

  const [form, setForm] = useState({
    tenantName: contract.tenant_name || "",
    tenantPhone: contract.tenant_phone || "",
    tenantEmail: contract.tenant_email || "",
    tenantIdCard: contract.tenant_id_card || "",
    startDate: contract.start_date || "",
    endDate: contract.end_date || "",
    deposit: String(contract.deposit_amount || 0),
    occupantCount: String(contract.occupant_count || 1),
    note: contract.note || "",
  });

  const [coTenants, setCoTenants] = useState<CoTenant[]>(contract.co_tenants || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadServiceConfigs(true).then(setServices).catch(() => undefined);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const tenantPhone = onlyDigits(form.tenantPhone);
    if (!form.tenantName.trim()) {
      setError("Vui lòng nhập họ tên khách thuê.");
      setSaving(false);
      return;
    }
    if (tenantPhone && !/^0\d{9}$/.test(tenantPhone)) {
      setError("Số điện thoại khách thuê phải là số Việt Nam 10 chữ số.");
      setSaving(false);
      return;
    }
    try {
      await updateContract(contract.id, {
        tenantName: form.tenantName.trim(),
        tenantPhone,
        tenantEmail: form.tenantEmail.trim(),
        tenantIdCard: form.tenantIdCard.trim(),
        startDate: form.startDate,
        endDate: form.endDate || null,
        deposit: Number(form.deposit),
        occupantCount: Number(form.occupantCount),
        note: form.note,
        coTenants,
        serviceIds: selectedServiceIds,
      });
      onSaved();
    } catch (err: any) {
      setError(err?.message || "Lỗi khi cập nhật hợp đồng");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel title="Sửa hợp đồng" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-4 space-y-3">
          <div>
            <div className="text-xs font-semibold text-slate-900">Thông tin khách thuê</div>
            <p className="mt-0.5 text-xs text-slate-500">
              Số điện thoại này được dùng để gửi hóa đơn và phiếu thu qua Zalo.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Họ tên khách thuê *</Label>
              <Input
                value={form.tenantName}
                onChange={(e) => setForm((p) => ({ ...p, tenantName: e.target.value }))}
                required
              />
            </div>
            <div>
              <Label>Số điện thoại</Label>
              <Input
                inputMode="numeric"
                placeholder="Ví dụ: 0912345678"
                value={form.tenantPhone}
                onChange={(e) => setForm((p) => ({ ...p, tenantPhone: onlyDigits(e.target.value) }))}
              />
            </div>
            <div>
              <Label>CCCD / CMND</Label>
              <Input
                value={form.tenantIdCard}
                onChange={(e) => setForm((p) => ({ ...p, tenantIdCard: e.target.value }))}
              />
            </div>
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={form.tenantEmail}
                onChange={(e) => setForm((p) => ({ ...p, tenantEmail: e.target.value }))}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Ngày bắt đầu *</Label>
            <Input
              type="date"
              value={form.startDate}
              onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))}
              required
            />
          </div>
          <div>
            <Label>Ngày kết thúc</Label>
            <Input
              type="date"
              value={form.endDate}
              onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))}
            />
          </div>
          <div>
            <Label>Tiền cọc (₫) *</Label>
            <Input
              type="number"
              value={form.deposit}
              onChange={(e) => setForm((p) => ({ ...p, deposit: e.target.value }))}
              required
            />
          </div>
          <div>
            <Label>Số người ở *</Label>
            <Input
              type="number"
              min={1}
              value={form.occupantCount}
              onChange={(e) => setForm((p) => ({ ...p, occupantCount: e.target.value }))}
              required
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-4">
          <div className="mb-2.5 text-xs font-semibold text-slate-900">Dịch vụ áp dụng</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {services.map((service) => {
              const checked = selectedServiceIds.some((sid) => String(sid) === String(service.id));
              return (
                <label
                  key={service.id}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                    checked={checked}
                    onChange={(e) =>
                      setSelectedServiceIds((prev) =>
                        e.target.checked
                          ? [...prev, service.id]
                          : prev.filter((sid) => String(sid) !== String(service.id)),
                      )
                    }
                  />
                  <div className="min-w-0 text-xs">
                    <div className="truncate font-semibold text-slate-900">{service.name}</div>
                    <div className="text-[11px] tabular-nums text-slate-500">
                      {formatMoneyOrFree(service.unit_price)}
                      {service.unit_price ? getServiceUnitLabel(service) : ""}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-4">
          <CoTenantsEditor
            items={coTenants}
            onChange={setCoTenants}
            onSuggestedOccupantCount={(suggested) =>
              setForm((p) => ({ ...p, occupantCount: String(suggested) }))
            }
            compact
          />
        </div>

        <div>
          <Label>Ghi chú</Label>
          <Textarea
            rows={3}
            value={form.note}
            onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {saving ? "Đang lưu..." : "Lưu thay đổi"}
          </Button>
        </div>
      </form>
    </SidePanel>
  );
}

function SidePanel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-950">{title}</h2>
          <Button
            variant="ghost"
            size="xs"
            onClick={onClose}
            aria-label="Đóng"
            className="h-7 w-7 px-0"
            icon={<X size={16} />}
          />
        </div>
        {children}
      </div>
    </div>
  );
}

type ExtraCharge = { id: number; name: string; amount: string; checked: boolean };
type ChargeMode = "none" | "prorated" | "full";
const CHARGE_MODES: { value: ChargeMode; label: string }[] = [
  { value: "none", label: "Không tính" },
  { value: "prorated", label: "Theo ngày ở" },
  { value: "full", label: "Cả tháng" },
];

function RefundModal({
  contract,
  onClose,
  onConfirm,
}: {
  contract: any;
  onClose: () => void;
  onConfirm: (data: any) => Promise<void>;
}) {
  const todayIso = new Date().toISOString().split("T")[0];
  const [moveOutDate, setMoveOutDate] = useState(todayIso);
  const [preview, setPreview] = useState<CheckoutPreview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [walletId, setWalletId] = useState("");
  const [refundMethod, setRefundMethod] = useState("Tiền mặt");
  const [note, setNote] = useState("");
  const [unchecked, setUnchecked] = useState<Record<string, boolean>>({
    electricity: true,
    water: true,
  });
  const [modes, setModes] = useState<Record<string, ChargeMode>>({});
  const [elecNew, setElecNew] = useState("");
  const [waterNew, setWaterNew] = useState("");
  const [extras, setExtras] = useState<ExtraCharge[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadWallets()
      .then((data) => {
        setWallets(data);
        if (data.length > 0) setWalletId(data[0].id);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setPreview(null);
    setPreviewError("");
    setModes({});
    loadCheckoutPreview(String(contract.id), moveOutDate)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err: any) => {
        if (!cancelled) setPreviewError(err?.message || "Không tính được chi phí trả phòng.");
      });
    return () => {
      cancelled = true;
    };
  }, [contract.id, moveOutDate]);

  const isOn = (key: string) => !unchecked[key];
  const toggle = (key: string) => setUnchecked((prev) => ({ ...prev, [key]: !prev[key] }));

  const meterLine = (key: "electricity" | "water", reading: string) => {
    const meter = preview?.meters[key];
    if (!meter) return null;
    const hasReading = reading.trim() !== "";
    const usage = hasReading ? Number(reading) - meter.lastReading : 0;
    return {
      meter,
      hasReading,
      usage,
      invalid: hasReading && usage < 0,
      amount: hasReading && usage > 0 ? Math.round(usage * meter.unitPrice) : 0,
    };
  };
  const elec = meterLine("electricity", elecNew);
  const water = meterLine("water", waterNew);

  type ModeItem = { key: string; name: string; monthly: number; prorated: number; invoiced: number };
  const modeItems: ModeItem[] = preview
    ? [
        {
          key: "rent",
          name: "Tiền phòng",
          monthly: preview.rent.monthlyRent,
          prorated: preview.rent.proratedAmount,
          invoiced: preview.rent.invoicedAmount,
        },
        ...preview.services.map((service) => ({
          key: `svc-${service.key}`,
          name: service.name,
          monthly: service.monthlyAmount,
          prorated: service.proratedAmount,
          invoiced: service.invoicedAmount,
        })),
      ]
    : [];
  const modeOf = (item: ModeItem): ChargeMode =>
    modes[item.key] ?? (item.invoiced > 0 ? "full" : item.key === "rent" ? "prorated" : "none");
  const targetOf = (item: ModeItem) => ({ none: 0, prorated: item.prorated, full: item.monthly })[modeOf(item)];
  const modeAmount = (item: ModeItem) => targetOf(item) - item.invoiced;
  const modeLabel = (item: ModeItem) => {
    const mode = modeOf(item);
    const base =
      mode === "prorated"
        ? `${item.name} ${preview?.rent.stayedDays}/${preview?.rent.daysInMonth} ngày`
        : mode === "full"
        ? `${item.name} cả tháng`
        : item.name;
    return modeAmount(item) < 0
      ? `Giảm trừ ${base.charAt(0).toLowerCase()}${base.slice(1)} (hóa đơn đã tính ${formatMoney(item.invoiced)})`
      : base;
  };

  const lines: { key: string; label: string; amount: number }[] = [];
  if (preview) {
    modeItems.forEach((item) => {
      const amount = modeAmount(item);
      if (amount !== 0) lines.push({ key: item.key, label: modeLabel(item), amount });
    });
    if (elec)
      lines.push({
        key: "electricity",
        label: `${elec.meter.name} (${Math.max(0, elec.usage)} ${elec.meter.unit})`,
        amount: elec.amount,
      });
    if (water)
      lines.push({
        key: "water",
        label: `${water.meter.name} (${Math.max(0, water.usage)} ${water.meter.unit})`,
        amount: water.amount,
      });
    preview.unpaidInvoices.forEach((inv) =>
      lines.push({
        key: `invoice-${inv.id}`,
        label: `Hóa đơn T${inv.month}/${inv.year} còn nợ`,
        amount: inv.remaining,
      }),
    );
  }
  extras.forEach((extra) =>
    lines.push({
      key: `extra-${extra.id}`,
      label: extra.name.trim() || "Chi phí phát sinh",
      amount: Math.max(0, Math.round(Number(extra.amount || 0))),
    }),
  );

  const extraOn = (extra: ExtraCharge) => extra.checked;
  const isModeKey = (key: string) => key === "rent" || key.startsWith("svc-");
  const charged = lines.filter((line) =>
    line.key.startsWith("extra-")
      ? extraOn(extras.find((e) => `extra-${e.id}` === line.key)!)
      : isModeKey(line.key) || isOn(line.key),
  );
  const totalCharges = charged.reduce((sum, line) => sum + line.amount, 0);
  const deposit = Number(preview?.deposit ?? contract.deposit_amount ?? 0);
  const balance = totalCharges - deposit;
  const refundToTenant = balance < 0 ? -balance : 0;
  const tenantPays = balance > 0 ? balance : 0;
  const settlementAmount = Math.max(0, totalCharges);
  const moneyMoves = settlementAmount > 0 || refundToTenant > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!preview) return setError("Chưa tính xong chi phí cho ngày trả phòng này.");
    for (const [line, , label] of [
      [elec, elecNew, "điện"],
      [water, waterNew, "nước"],
    ] as const) {
      const key = label === "điện" ? "electricity" : "water";
      if (!line || !isOn(key)) continue;
      if (!line.hasReading) return setError(`Nhập chỉ số ${label} lúc trả phòng, hoặc bỏ tick khoản này.`);
    }
    if (extras.some((extra) => extra.checked && !(Number(extra.amount) > 0)))
      return setError("Chi phí phát sinh đã tick cần có số tiền lớn hơn 0.");
    if (moneyMoves && !walletId)
      return setError("Chọn ví để ghi nhận khoản thu / hoàn cọc. Nếu chưa có ví, hãy tạo ví trước.");

    const breakdown = charged.map((line) => `- ${line.label}: ${formatMoney(line.amount)}`).join("\n");
    const outcome =
      refundToTenant > 0
        ? `Hoàn lại khách ${formatMoney(refundToTenant)}`
        : tenantPays > 0
        ? `Khách trả thêm ${formatMoney(tenantPays)}`
        : "Hai bên không phải trả thêm";
    const fullNote = [
      `Trả phòng ngày ${moveOutDate}. Tiền cọc ${formatMoney(deposit)}, tổng chi phí ${formatMoney(
        totalCharges,
      )}. ${outcome}.`,
      breakdown,
      note.trim(),
    ]
      .filter(Boolean)
      .join("\n");

    setLoading(true);
    try {
      await onConfirm({
        refundAmount: refundToTenant,
        settlementAmount,
        settlementStatus: "paid",
        refundDate: moveOutDate,
        refundMethod,
        note: fullNote,
        walletId,
        settlementWalletId: walletId,
        settledInvoiceIds: preview.unpaidInvoices
          .filter((inv) => isOn(`invoice-${inv.id}`))
          .map((inv) => inv.id),
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || "Lỗi khi xử lý trả phòng.");
    } finally {
      setLoading(false);
    }
  };

  const row = ({
    lineKey,
    label,
    hint,
    amount,
    children,
  }: {
    lineKey: string;
    label: string;
    hint?: string;
    amount: number;
    children?: React.ReactNode;
  }) => (
    <div key={lineKey} className="flex items-start gap-3 py-2.5">
      <input
        type="checkbox"
        id={`line-${lineKey}`}
        checked={isOn(lineKey)}
        onChange={() => toggle(lineKey)}
        className="mt-1 h-4 w-4 accent-blue-600"
      />
      <div className="min-w-0 flex-1">
        <label htmlFor={`line-${lineKey}`} className="block cursor-pointer text-xs font-semibold text-slate-900">
          {label}
        </label>
        {hint && <div className="text-xs text-slate-500">{hint}</div>}
        {children}
      </div>
      <div
        className={`whitespace-nowrap text-xs font-semibold tabular-nums ${
          isOn(lineKey) ? "text-slate-900" : "text-slate-400 line-through"
        }`}
      >
        {formatMoney(amount)}
      </div>
    </div>
  );

  const modeRow = (item: ModeItem, hint: string) => {
    const amount = modeAmount(item);
    const current = modeOf(item);
    return (
      <div key={item.key} className="py-2.5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-900">{item.name}</div>
            <div className="text-xs text-slate-500">{hint}</div>
          </div>
          <div
            className={`whitespace-nowrap text-xs font-semibold tabular-nums ${
              amount < 0 ? "text-emerald-700" : amount === 0 ? "text-slate-400" : "text-slate-900"
            }`}
          >
            {amount < 0 ? `− ${formatMoney(-amount)}` : formatMoney(amount)}
          </div>
        </div>
        <div className="mt-2">
          <SegmentedControl
            size="sm"
            ariaLabel={`Cách tính ${item.name}`}
            value={current}
            onChange={(val) => setModes((prev) => ({ ...prev, [item.key]: val }))}
            options={CHARGE_MODES}
          />
        </div>
        {amount < 0 && (
          <div className="mt-1 text-xs text-emerald-700">
            Hóa đơn tháng đã tính {formatMoney(item.invoiced)}, khoản này được trừ lại cho khách.
          </div>
        )}
      </div>
    );
  };

  const meterRow = (
    key: "electricity" | "water",
    line: ReturnType<typeof meterLine>,
    value: string,
    setValue: (v: string) => void,
  ) =>
    line &&
    row({
      lineKey: key,
      label: line.meter.name,
      hint: `Chỉ số cũ ${line.meter.lastReading} · ${formatMoney(line.meter.unitPrice)}/${line.meter.unit}`,
      amount: line.amount,
      children: (
        <>
          <Input
            id={`reading-${key}`}
            className="mt-1.5 max-w-[200px]"
            type="number"
            inputMode="decimal"
            min={line.meter.lastReading}
            placeholder="Chỉ số lúc trả phòng"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setUnchecked((prev) => ({ ...prev, [key]: e.target.value.trim() === "" }));
            }}
          />
          {line.invalid && (
            <div className="mt-1 text-xs font-medium text-amber-600">Nhỏ hơn chỉ số cũ, không tính tiền.</div>
          )}
        </>
      ),
    });

  return (
    <SidePanel title="Quyết toán trả phòng" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label>Ngày khách trả phòng</Label>
          <Input
            type="date"
            value={moveOutDate}
            min={String(contract.start_date || "").slice(0, 10) || undefined}
            onChange={(e) => e.target.value && setMoveOutDate(e.target.value)}
            required
          />
        </div>

        {previewError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {previewError}
          </div>
        )}
        {!preview && !previewError && (
          <div className="rounded-xl border border-slate-200 px-3 py-6 text-center text-xs text-slate-500">
            Đang tính chi phí quyết toán...
          </div>
        )}

        {preview && (
          <>
            <div className="rounded-xl border border-slate-200/90 px-4 py-1">
              <div className="border-b border-slate-100 py-2.5 text-xs font-semibold text-slate-800">
                Các khoản tính cho khách
              </div>
              <div className="divide-y divide-slate-100">
                {modeItems.map((item) => {
                  const perMonth = `${formatMoney(item.monthly)}/tháng`;
                  const days = `ở ${preview.rent.stayedDays}/${preview.rent.daysInMonth} ngày (${preview.rent.fromDate
                    .split("-")
                    .reverse()
                    .join("/")} → ${moveOutDate.split("-").reverse().join("/")})`;
                  const billed =
                    item.invoiced > 0
                      ? ` · hóa đơn T${preview.periodInvoice?.month} đã tính ${formatMoney(item.invoiced)}`
                      : "";
                  return modeRow(item, `${perMonth} · ${days}${billed}`);
                })}
                {meterRow("electricity", elec, elecNew, setElecNew)}
                {meterRow("water", water, waterNew, setWaterNew)}
                {preview.unpaidInvoices.map((inv) =>
                  row({
                    lineKey: `invoice-${inv.id}`,
                    label: `Hóa đơn T${inv.month}/${inv.year} còn nợ`,
                    hint: "Tick để tất toán luôn hóa đơn này",
                    amount: inv.remaining,
                  }),
                )}
                {extras.map((extra) => (
                  <div key={extra.id} className="flex items-center gap-2 py-2.5">
                    <input
                      type="checkbox"
                      aria-label="Tính khoản này"
                      checked={extra.checked}
                      onChange={() =>
                        setExtras((prev) =>
                          prev.map((x) => (x.id === extra.id ? { ...x, checked: !x.checked } : x)),
                        )
                      }
                      className="h-4 w-4 accent-blue-600"
                    />
                    <Input
                      id={`extra-name-${extra.id}`}
                      className="min-w-0 flex-1"
                      placeholder="Tên khoản (vd: Sửa cửa, vệ sinh)"
                      value={extra.name}
                      onChange={(e) =>
                        setExtras((prev) =>
                          prev.map((x) => (x.id === extra.id ? { ...x, name: e.target.value } : x)),
                        )
                      }
                    />
                    <Input
                      id={`extra-amount-${extra.id}`}
                      className="w-32 text-right tabular-nums"
                      type="number"
                      min={0}
                      placeholder="Số tiền"
                      value={extra.amount}
                      onChange={(e) =>
                        setExtras((prev) =>
                          prev.map((x) => (x.id === extra.id ? { ...x, amount: e.target.value } : x)),
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="danger-ghost"
                      size="xs"
                      aria-label="Xóa khoản này"
                      className="h-8 w-8 shrink-0 px-0"
                      onClick={() => setExtras((prev) => prev.filter((x) => x.id !== extra.id))}
                    >
                      <X size={15} />
                    </Button>
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-100 py-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    setExtras((prev) => [...prev, { id: Date.now(), name: "", amount: "", checked: true }])
                  }
                >
                  + Thêm chi phí phát sinh
                </Button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-300/90 bg-[#FFFEFB] p-4 text-xs">
              <div className="flex justify-between py-1">
                <span className="text-slate-600">Tổng chi phí quyết toán</span>
                <span className="font-semibold tabular-nums text-slate-900">{formatMoney(totalCharges)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-600">Tiền cọc đang giữ</span>
                <span className="font-semibold tabular-nums text-slate-900">− {formatMoney(deposit)}</span>
              </div>
              {preview?.depositMismatch && (
                <p className="pb-1 text-xs text-amber-700">
                  Theo sổ Tiền cọc (tiền thực thu). Hợp đồng đang ghi {formatMoney(preview.contractDeposit)}, sẽ được cập nhật theo số này khi trả phòng.
                </p>
              )}
              <div
                className={`mt-2 flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold ${
                  refundToTenant > 0
                    ? "bg-amber-50 text-amber-900 border border-amber-200"
                    : tenantPays > 0
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                <span>
                  {refundToTenant > 0
                    ? "Bạn hoàn lại cho khách"
                    : tenantPays > 0
                    ? "Khách trả thêm cho bạn"
                    : "Hai bên không phải trả thêm"}
                </span>
                {!(refundToTenant === 0 && tenantPays === 0) && (
                  <span className="tabular-nums">{formatMoney(refundToTenant || tenantPays)}</span>
                )}
              </div>
            </div>

            {moneyMoves && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Ví ghi nhận</Label>
                  <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                    {wallets.length === 0 && <option value="">Chưa có ví</option>}
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatMoney(w.balance || 0)})
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Hình thức thanh toán</Label>
                  <Select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)}>
                    <option>Tiền mặt</option>
                    <option>Chuyển khoản</option>
                  </Select>
                </div>
              </div>
            )}

            <div>
              <Label>Ghi chú thêm (không bắt buộc)</Label>
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" variant="danger" disabled={!preview} loading={loading}>
            {loading ? "Đang xử lý..." : "Hoàn tất trả phòng"}
          </Button>
        </div>
      </form>
    </SidePanel>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-0.5 font-semibold text-slate-950">{value}</div>
    </div>
  );
}
