"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Home,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import ConfirmDialog from "@/components/ops/ConfirmDialog";
import StatusBadge from "@/components/ops/StatusBadge";
import LoadingSkeleton from "@/components/ops/LoadingSkeleton";
import {
  cancelDeposit,
  Deposit,
  forfeitReservationDeposit,
  formatMoney,
  loadDeposits,
} from "@/lib/rentalOps";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import PageHeader from "@/components/ui/PageHeader";
import MetricStrip from "@/components/ui/MetricStrip";
import FilterToolbar, { type FilterTabItem } from "@/components/ui/FilterToolbar";
import ActionMenu from "@/components/ui/ActionMenu";
import DataTable from "@/components/ui/DataTable";
import Pagination from "@/components/ui/Pagination";
import PageContainer from "@/components/ui/PageContainer";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import { useToast } from "@/components/ui/Toast";

const pageSize = 10;
type FilterValue = "holding" | "all" | "pending" | "transferred" | "forfeited" | "cancelled";

function getDepositPaid(d: Deposit): number {
  return Math.max(
    0,
    Number(
      d.paid_amount ??
        (d.status === "holding" ||
        d.status === "held" ||
        d.status === "transferred" ||
        d.status === "forfeited"
          ? d.amount
          : 0),
    ),
  );
}

function getDepositTarget(d: Deposit): number {
  return Math.max(Number(d.amount || 0), Number(d.target_amount || d.amount || 0));
}

function fmtViDate(value?: string | null): string {
  if (!value) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!m) return String(value);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export default function DepositsPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlRoomId = searchParams.get("room_id") || "";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterValue>("holding");
  const [page, setPage] = useState(1);
  const [confirmCloseDeposit, setConfirmCloseDeposit] = useState<Deposit | null>(null);
  const [closingDeposit, setClosingDeposit] = useState(false);

  useEffect(() => {
    if (urlRoomId) {
      router.replace(`/deposits/new?room_id=${encodeURIComponent(urlRoomId)}`);
    }
  }, [urlRoomId, router]);

  const depositsQuery = useQuery({
    queryKey: ["deposits"],
    queryFn: loadDeposits,
    staleTime: 15_000,
  });

  const deposits = useMemo(() => depositsQuery.data ?? [], [depositsQuery.data]);

  const statusTabs = useMemo<FilterTabItem<FilterValue>[]>(() => {
    const countHolding = deposits.filter((d) =>
      ["holding", "held", "pending"].includes(String(d.status)),
    ).length;
    const countPending = deposits.filter((d) => d.status === "pending").length;
    const countTransferred = deposits.filter((d) => d.status === "transferred").length;
    const countForfeited = deposits.filter((d) => d.status === "forfeited").length;
    const countCancelled = deposits.filter((d) => d.status === "cancelled").length;

    return [
      { label: "Đang giữ cọc", value: "holding", count: countHolding },
      { label: "Tất cả", value: "all", count: deposits.length },
      { label: "Chờ QR", value: "pending", count: countPending },
      { label: "Đã nhận phòng", value: "transferred", count: countTransferred },
      { label: "Bỏ cọc", value: "forfeited", count: countForfeited },
      { label: "Đã hủy", value: "cancelled", count: countCancelled },
    ];
  }, [deposits]);

  const filtered = useMemo(() => {
    let result = deposits;
    if (statusFilter === "holding") {
      result = result.filter((d) => ["holding", "held", "pending"].includes(String(d.status)));
    } else if (statusFilter !== "all") {
      result = result.filter((d) => d.status === statusFilter);
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (d) =>
          d.tenant_name?.toLowerCase().includes(q) ||
          d.room_name?.toLowerCase().includes(q) ||
          d.tenant_phone?.includes(q) ||
          d.payment_code?.toLowerCase().includes(q),
      );
    }
    return result;
  }, [deposits, statusFilter, search]);

  const visibleDeposits = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page],
  );

  useEffect(() => setPage(1), [search, statusFilter]);

  const totalHoldingPaid = deposits
    .filter((d) => d.status === "holding" || d.status === "held")
    .reduce((sum, d) => sum + getDepositPaid(d), 0);

  const totalPendingQr = deposits
    .filter((d) => d.status === "pending" || Number(d.qr_payable_amount || 0) > 0)
    .reduce(
      (sum, d) =>
        sum +
        Number(d.qr_payable_amount ?? Math.max(0, Number(d.amount || 0) - getDepositPaid(d))),
      0,
    );

  const openRoomCount = deposits.filter((d) =>
    ["holding", "held", "pending"].includes(String(d.status)),
  ).length;

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Tiền Cọc"
        description="Quản lý phiếu đặt cọc VietQR tự đối soát SePay, cọc giữ chỗ 1 phần và cọc đủ hợp đồng."
        actions={
          <Button href="/deposits/new" variant="primary" size="md" icon={<Plus size={15} />}>
            Tạo đặt cọc & QR
          </Button>
        }
      />

      <MetricStrip
        items={[
          {
            label: "Cọc giữ chỗ đã thu",
            value: formatMoney(totalHoldingPaid),
            hint: "Tiền cọc thực thu, chờ khách vào ở",
            tone: "primary",
          },
          {
            label: "Đang chờ quét QR",
            value: formatMoney(totalPendingQr),
            hint: "Tự động gạch phiếu qua SePay",
            tone: "warning",
          },
          {
            label: "Phòng đang giữ chỗ",
            value: String(openRoomCount),
            hint: "Gồm phòng đã cọc & đang chờ QR",
            tone: "success",
          },
        ]}
      />

      <FilterToolbar
        tabs={statusTabs}
        activeTab={statusFilter}
        onTabChange={setStatusFilter}
        actions={
          <div className="w-full sm:w-64">
            <Input
              icon={<Search size={14} />}
              placeholder="Tìm khách, phòng, mã cọc..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        }
      />

      {/* Desktop Table */}
      <DataTable
        className="hidden lg:block"
        headers={[
          "Phòng giữ chỗ",
          "Khách đặt cọc",
          "Đã thu / Tổng cọc",
          "Hạn giữ phòng",
          "Trạng thái",
          "Thao tác",
        ]}
      >
        {depositsQuery.isLoading ? (
          <tr>
            <td colSpan={6} className="px-6 py-16 text-center">
              <LoadingSkeleton rows={5} />
            </td>
          </tr>
        ) : filtered.length === 0 ? (
          <tr>
            <td colSpan={6} className="px-6 py-16 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-50 text-slate-300">
                <ShieldCheck size={24} />
              </div>
              <h3 className="mt-2.5 text-sm font-semibold text-slate-900">Không có phiếu đặt cọc phù hợp</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Bấm Tạo đặt cọc & QR để xuất phiếu gửi cho khách thuê.
              </p>
            </td>
          </tr>
        ) : (
          visibleDeposits.map((deposit) => (
            <DepositRow
              key={deposit.id}
              deposit={deposit}
              onRequestClose={() => setConfirmCloseDeposit(deposit)}
            />
          ))
        )}
      </DataTable>

      {/* Mobile card list */}
      <div className="space-y-2.5 lg:hidden">
        {depositsQuery.isLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
            Đang tải...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
            Không có dữ liệu tiền cọc.
          </div>
        ) : (
          visibleDeposits.map((deposit) => {
            const paid = getDepositPaid(deposit);
            const target = getDepositTarget(deposit);
            const remaining = Math.max(0, target - paid);
            const isOpen = ["holding", "held", "pending"].includes(String(deposit.status));
            return (
              <div key={deposit.id} className="rounded-xl border border-slate-200/90 bg-white p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/deposits/${deposit.id}`}
                      className="text-sm font-semibold text-slate-900 hover:text-blue-700"
                    >
                      {deposit.room_name || "—"}
                    </Link>
                    {deposit.facility_name && (
                      <div className="text-[11px] text-slate-500">{deposit.facility_name}</div>
                    )}
                    <div className="mt-0.5 text-xs font-medium text-slate-700">{deposit.tenant_name}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatMoney(paid > 0 ? paid : deposit.amount)}
                    </div>
                    {target > paid && isOpen && (
                      <div className="text-[11px] font-medium tabular-nums text-amber-700">
                        Đủ: {formatMoney(target)}
                      </div>
                    )}
                    <div className="mt-1">
                      <StatusBadge status={deposit.status} />
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <div className="flex items-center gap-1 text-[11px] tabular-nums text-slate-600">
                    <Calendar size={12} />
                    {deposit.hold_until ? `Giữ đến ${fmtViDate(deposit.hold_until)}` : fmtViDate(deposit.deposit_date)}
                    {remaining > 0 && paid > 0 && isOpen ? ` · Thiếu ${formatMoney(remaining)}` : ""}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      href={`/deposits/${deposit.id}`}
                      variant="outline"
                      size="xs"
                      icon={<QrCode size={13} />}
                    >
                      Phiếu QR
                    </Button>
                    {isOpen && (
                      <ActionMenu
                        size="xs"
                        items={[
                          ...(paid > 0
                            ? [
                                {
                                  label: "Tạo hợp đồng nhận phòng",
                                  href: `/contracts/new?room_id=${deposit.room_id}`,
                                },
                              ]
                            : []),
                          {
                            label: paid > 0 ? "Khách bỏ cọc (Mất cọc)" : "Hủy phiếu QR",
                            tone: "danger" as const,
                            icon: paid > 0 ? <ShieldAlert size={13} /> : <XCircle size={13} />,
                            onClick: () => setConfirmCloseDeposit(deposit),
                          },
                        ]}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Pagination page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />

      {confirmCloseDeposit && (() => {
        const paidAmt = getDepositPaid(confirmCloseDeposit);
        const isForfeit = paidAmt > 0;
        return (
          <ConfirmDialog
            title={isForfeit ? "Xác nhận khách bỏ cọc?" : "Hủy phiếu QR đặt cọc?"}
            description={
              isForfeit
                ? `Khách ${confirmCloseDeposit.tenant_name || ""} không nhận phòng? Giữ lại ${formatMoney(paidAmt)} tiền cọc và mở lại phòng ${confirmCloseDeposit.room_name || ""} về trạng thái Trống.`
                : `Hủy phiếu QR đặt cọc chưa thanh toán của ${confirmCloseDeposit.tenant_name || ""} và mở lại phòng ${confirmCloseDeposit.room_name || ""}?`
            }
            isLoading={closingDeposit}
            onCancel={() => setConfirmCloseDeposit(null)}
            onConfirm={async () => {
              setClosingDeposit(true);
              try {
                if (isForfeit) {
                  await forfeitReservationDeposit(confirmCloseDeposit.id);
                  showToast("Đã ghi nhận khách bỏ cọc và mở lại phòng.", "success");
                } else {
                  await cancelDeposit(confirmCloseDeposit.id, "Hủy phiếu QR chưa thanh toán");
                  showToast("Đã hủy phiếu QR cọc.", "success");
                }
                void invalidateOwnerOpsQueries(queryClient, { roomId: confirmCloseDeposit.room_id });
                setConfirmCloseDeposit(null);
              } catch (err: any) {
                showToast(
                  err?.message || (isForfeit ? "Không xử lý được bỏ cọc." : "Không hủy được phiếu cọc."),
                  "error",
                );
              } finally {
                setClosingDeposit(false);
              }
            }}
          />
        );
      })()}
    </PageContainer>
  );
}

function DepositRow({ deposit, onRequestClose }: { deposit: Deposit; onRequestClose: () => void }) {
  const paid = getDepositPaid(deposit);
  const target = getDepositTarget(deposit);
  const remaining = Math.max(0, target - paid);
  const isOpen = ["holding", "held", "pending"].includes(String(deposit.status));
  const isPartial = target > Number(deposit.amount || 0) || deposit.deposit_mode === "partial";

  return (
    <tr className="group transition-colors hover:bg-[#F7F8F7]">
      <td className="px-3.5 py-3">
        <Link href={`/deposits/${deposit.id}`} className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100/80 text-slate-500 transition-colors group-hover:bg-blue-50 group-hover:text-blue-600">
            <Home size={15} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-[#0B1220] group-hover:text-blue-700">
              {deposit.room_name || "—"}
            </div>
            {deposit.facility_name && (
              <div className="truncate text-xs text-slate-500">{deposit.facility_name}</div>
            )}
          </div>
        </Link>
      </td>

      <td className="px-3.5 py-3">
        <div className="flex items-center gap-2 text-sm text-slate-700">
          <User size={14} className="shrink-0 text-slate-400" />
          <div className="min-w-0">
            <div className="truncate font-normal text-[#0B1220]">{deposit.tenant_name}</div>
            {deposit.tenant_phone && (
              <div className="text-xs tabular-nums text-slate-500">{deposit.tenant_phone}</div>
            )}
          </div>
        </div>
      </td>

      <td className="px-3.5 py-3">
        <div className="text-sm font-medium tabular-nums text-[#0B1220] whitespace-nowrap">
          {paid > 0 ? (
            <>
              Đã thu {formatMoney(paid)}
              {target > paid ? (
                <span className="font-normal text-slate-500"> / {formatMoney(target)}</span>
              ) : null}
            </>
          ) : (
            <>Chờ thu {formatMoney(deposit.amount)}</>
          )}
        </div>
        <div className="mt-0.5 text-xs text-slate-500">
          {isOpen && paid > 0 && remaining > 0 ? (
            <span className="font-normal text-amber-700">
              Cọc 1 phần · Thiếu {formatMoney(remaining)}
            </span>
          ) : isOpen && paid === 0 && isPartial ? (
            <span>Cọc 1 phần · Đủ {formatMoney(target)}</span>
          ) : paid >= target && target > 0 ? (
            <span className="text-emerald-700">Đã đủ 100% mức cọc</span>
          ) : (
            <span className="font-mono">{deposit.payment_code || "Tiền cọc"}</span>
          )}
        </div>
      </td>

      <td className="px-3.5 py-3">
        <div className="flex items-center gap-1.5 text-xs tabular-nums text-slate-600 whitespace-nowrap">
          <Calendar size={13} className="shrink-0 text-slate-500" />
          <span>{deposit.hold_until ? `Đến ${fmtViDate(deposit.hold_until)}` : fmtViDate(deposit.deposit_date)}</span>
        </div>
      </td>

      <td className="px-3.5 py-3">
        <StatusBadge status={deposit.status} />
      </td>

      <td className="px-3.5 py-3">
        <div className="flex items-center gap-1.5">
          <Button
            href={`/deposits/${deposit.id}`}
            variant="outline"
            size="sm"
            icon={<QrCode size={13} />}
          >
            Phiếu QR
          </Button>
          {isOpen && (
            <ActionMenu
              size="sm"
              items={[
                ...(paid > 0
                  ? [
                      {
                        label: "Tạo hợp đồng nhận phòng",
                        href: `/contracts/new?room_id=${deposit.room_id}`,
                      },
                    ]
                  : []),
                {
                  label: paid > 0 ? "Khách bỏ cọc (Mất cọc)" : "Hủy phiếu QR",
                  tone: "danger" as const,
                  icon: paid > 0 ? <ShieldAlert size={13} /> : <XCircle size={13} />,
                  onClick: onRequestClose,
                },
              ]}
            />
          )}
        </div>
      </td>
    </tr>
  );
}
