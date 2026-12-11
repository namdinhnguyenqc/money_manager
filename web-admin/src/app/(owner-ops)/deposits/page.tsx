"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  History,
  Home,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  User,
  Wallet as WalletIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
import MetricCard from "@/components/ui/MetricCard";
import DataTable from "@/components/ui/DataTable";
import Pagination from "@/components/ui/Pagination";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import { useToast } from "@/components/ui/Toast";
import { filterPillActive, filterPillInactive } from "@/components/ui/design-tokens";
import PageContainer from "@/components/ui/PageContainer";
import FilterBar from "@/components/ui/FilterBar";

const pageSize = 10;
type FilterValue = "holding" | "all" | "pending" | "transferred" | "forfeited" | "cancelled";

const statusFilters: Array<{ label: string; value: FilterValue }> = [
  { label: "Đang giữ cọc", value: "holding" },
  { label: "Tất cả", value: "all" },
  { label: "Chờ thanh toán QR", value: "pending" },
  { label: "Đã nhận phòng", value: "transferred" },
  { label: "Khách bỏ cọc", value: "forfeited" },
  { label: "Đã hủy cọc", value: "cancelled" },
];

function getDepositPaid(d: Deposit): number {
  return Math.max(
    0,
    Number(d.paid_amount ?? (d.status === "holding" || d.status === "held" || d.status === "transferred" || d.status === "forfeited" ? d.amount : 0)),
  );
}

function getDepositTarget(d: Deposit): number {
  return Math.max(Number(d.amount || 0), Number(d.target_amount || d.amount || 0));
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
        Number(
          d.qr_payable_amount ?? Math.max(0, Number(d.amount || 0) - getDepositPaid(d)),
        ),
      0,
    );

  const openRoomCount = deposits.filter((d) =>
    ["holding", "held", "pending"].includes(String(d.status)),
  ).length;

  return (
    <PageContainer width="wide" className="animate-in fade-in duration-300">
      <PageHeader
        subtitle="Quản lý tài chính"
        icon={<History size={14} />}
        title="Tiền Cọc"
        description="Tạo phiếu đặt cọc kèm mã QR tự đối soát SePay, theo dõi cọc 1 phần và cọc hợp đồng."
        actions={
          <Link href="/deposits/new">
            <Button variant="primary" icon={<Plus size={16} />}>
              Tạo đặt cọc & QR
            </Button>
          </Link>
        }
      />

      {/* Summary Cards */}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <MetricCard
          label="Cọc giữ chỗ đã thu"
          value={formatMoney(totalHoldingPaid)}
          icon={<WalletIcon size={18} />}
          tone="primary"
          description="Tiền cọc thực tế đã nhận, chờ khách vào ở"
        />
        <MetricCard
          label="Đang chờ quét QR"
          value={formatMoney(totalPendingQr)}
          icon={<QrCode size={18} />}
          tone="warning"
          description="Tự động gạch khi khách chuyển khoản SePay"
        />
        <MetricCard
          label="Phòng đang giữ chỗ"
          value={String(openRoomCount)}
          icon={<Home size={18} />}
          tone="success"
          description="Bao gồm phòng đã cọc và phòng đang chờ QR"
        />
      </div>

      <FilterBar
        actions={
          <div className="w-full sm:w-72">
            <Input
              icon={<Search size={15} />}
              placeholder="Tìm tên khách, phòng, SĐT, mã TCDEP..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        }
      >
        <div className="-mx-1 flex w-full items-center gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-none sm:mx-0 sm:w-auto sm:flex-wrap sm:px-0 sm:pb-0">
          {statusFilters.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setStatusFilter(item.value)}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
                statusFilter === item.value ? filterPillActive : filterPillInactive
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </FilterBar>

      {/* Desktop Table */}
      <DataTable
        className="hidden lg:block"
        headers={[
          "Thông tin phòng",
          "Khách đặt cọc",
          "Đã thu / Tổng cọc",
          "Hạn giữ phòng",
          "Trạng thái",
          "Thao tác",
        ]}
      >
        {depositsQuery.isLoading ? (
          <tr>
            <td colSpan={6} className="px-6 py-20 text-center">
              <LoadingSkeleton rows={5} />
            </td>
          </tr>
        ) : filtered.length === 0 ? (
          <tr>
            <td colSpan={6} className="px-6 py-20 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-50 text-slate-300">
                <ShieldCheck size={28} />
              </div>
              <h3 className="mt-3 text-base font-bold text-slate-900">Không có phiếu đặt cọc phù hợp</h3>
              <p className="mt-1 text-sm text-slate-500">
                Tạo phiếu đặt cọc mới để xuất mã QR gửi cho khách thuê.
              </p>
            </td>
          </tr>
        ) : (
          visibleDeposits.map((deposit) => (
            <DepositRow
              key={deposit.id}
              deposit={deposit}
              onUpdated={() => invalidateOwnerOpsQueries(queryClient, { roomId: deposit.room_id })}
            />
          ))
        )}
      </DataTable>

      {/* Mobile card list */}
      <div className="space-y-3 lg:hidden">
        {depositsQuery.isLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
            Đang tải...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
            Không có dữ liệu tiền cọc.
          </div>
        ) : (
          visibleDeposits.map((deposit) => {
            const paid = getDepositPaid(deposit);
            const target = getDepositTarget(deposit);
            const remaining = Math.max(0, target - paid);
            const isOpen = ["holding", "held", "pending"].includes(String(deposit.status));
            return (
              <div key={deposit.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/deposits/${deposit.id}`}
                      className="font-bold text-slate-900 hover:text-blue-700"
                    >
                      {deposit.room_name || "—"}
                    </Link>
                    {deposit.facility_name && (
                      <div className="text-xs text-slate-400">{deposit.facility_name}</div>
                    )}
                    <div className="mt-1 text-sm font-medium text-slate-700">{deposit.tenant_name}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-bold text-slate-900 whitespace-nowrap">
                      {formatMoney(paid > 0 ? paid : deposit.amount)}
                    </div>
                    {target > paid && isOpen && (
                      <div className="text-[11px] font-medium text-amber-700">
                        Cọc đủ: {formatMoney(target)}
                      </div>
                    )}
                    <div className="mt-1">
                      <StatusBadge status={deposit.status} />
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-1 text-xs text-slate-500">
                    <Calendar size={12} />
                    {deposit.hold_until ? `Giữ đến ${deposit.hold_until}` : deposit.deposit_date}
                    {remaining > 0 && paid > 0 && isOpen ? ` · Thiếu ${formatMoney(remaining)}` : ""}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      href={`/deposits/${deposit.id}`}
                      variant="outline"
                      size="sm"
                      icon={<QrCode size={14} />}
                    >
                      Phiếu QR
                    </Button>
                    {isOpen && (
                      <Button
                        variant="danger-ghost"
                        size="sm"
                        onClick={() => {
                          if (paid > 0) {
                            if (
                              window.confirm(
                                `Khách ${deposit.tenant_name} không nhận phòng? Giữ lại ${formatMoney(paid)} tiền cọc và mở lại phòng?`,
                              )
                            ) {
                              forfeitReservationDeposit(deposit.id)
                                .then(() => {
                                  showToast("Đã ghi nhận khách mất cọc và mở lại phòng.", "success");
                                  void invalidateOwnerOpsQueries(queryClient, { roomId: deposit.room_id });
                                })
                                .catch((err: any) =>
                                  showToast(err?.message || "Không xử lý được bỏ cọc.", "error"),
                                );
                            }
                          } else if (window.confirm("Hủy phiếu QR đặt cọc chưa thanh toán này?")) {
                            cancelDeposit(deposit.id, "Hủy bởi chủ nhà")
                              .then(() => {
                                showToast("Đã hủy phiếu QR cọc.", "success");
                                void invalidateOwnerOpsQueries(queryClient, { roomId: deposit.room_id });
                              })
                              .catch((err: any) =>
                                showToast(err?.message || "Không hủy được phiếu cọc.", "error"),
                              );
                          }
                        }}
                      >
                        {paid > 0 ? "Bỏ cọc" : "Hủy QR"}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Pagination page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />
    </PageContainer>
  );
}

function DepositRow({ deposit, onUpdated }: { deposit: Deposit; onUpdated: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const { showToast } = useToast();

  const paid = getDepositPaid(deposit);
  const target = getDepositTarget(deposit);
  const remaining = Math.max(0, target - paid);
  const isOpen = ["holding", "held", "pending"].includes(String(deposit.status));
  const isPartial = target > Number(deposit.amount || 0) || deposit.deposit_mode === "partial";

  const closeMutation = useMutation({
    mutationFn: () =>
      paid > 0
        ? forfeitReservationDeposit(deposit.id)
        : cancelDeposit(deposit.id, "Hủy phiếu QR chưa thanh toán"),
    onSuccess: () => {
      setConfirming(false);
      showToast(
        paid > 0 ? "Đã ghi nhận khách bỏ cọc và mở lại phòng." : "Đã hủy phiếu QR cọc.",
        "success",
      );
      onUpdated();
    },
    onError: (err: any) => showToast(err?.message || "Không xử lý được khoản cọc.", "error"),
  });

  return (
    <tr className="group transition-colors hover:bg-slate-50">
      <td className="px-4 py-4">
        <Link href={`/deposits/${deposit.id}`} className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-400 transition-colors group-hover:bg-blue-50 group-hover:text-blue-600">
            <Home size={16} />
          </div>
          <div className="min-w-0">
            <div className="truncate font-semibold text-slate-900 group-hover:text-blue-700">
              {deposit.room_name || "—"}
            </div>
            {deposit.facility_name && (
              <div className="truncate text-xs text-slate-400">{deposit.facility_name}</div>
            )}
          </div>
        </Link>
      </td>

      <td className="px-4 py-4">
        <div className="flex items-center gap-2 text-sm text-slate-700">
          <User size={14} className="shrink-0 text-slate-300" />
          <div className="min-w-0">
            <div className="truncate font-medium text-slate-900">{deposit.tenant_name}</div>
            {deposit.tenant_phone && (
              <div className="text-xs text-slate-400">{deposit.tenant_phone}</div>
            )}
          </div>
        </div>
      </td>

      <td className="px-4 py-4">
        <div className="text-sm font-bold text-slate-900 whitespace-nowrap">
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
            <span className="font-medium text-amber-700">
              Cọc 1 phần · Vào ở đóng thêm {formatMoney(remaining)}
            </span>
          ) : isOpen && paid === 0 && isPartial ? (
            <span>Cọc 1 phần · Mức đủ {formatMoney(target)}</span>
          ) : paid >= target && target > 0 ? (
            <span className="text-emerald-700">Đã đủ 100% mức cọc</span>
          ) : (
            <span>{deposit.payment_code || "Tiền cọc"}</span>
          )}
        </div>
      </td>

      <td className="px-4 py-4">
        <div className="flex items-center gap-1.5 text-sm text-slate-600 whitespace-nowrap">
          <Calendar size={14} className="shrink-0 text-slate-300" />
          <span>{deposit.hold_until ? `Đến ${deposit.hold_until}` : deposit.deposit_date}</span>
        </div>
      </td>

      <td className="px-4 py-4">
        <StatusBadge status={deposit.status} />
      </td>

      <td className="px-4 py-4">
        <div className="flex items-center gap-2">
          <Button
            href={`/deposits/${deposit.id}`}
            variant="outline"
            size="sm"
            icon={<QrCode size={14} />}
          >
            Phiếu QR
          </Button>
          {isOpen && !confirming && (
            <Button variant="danger-ghost" size="sm" onClick={() => setConfirming(true)}>
              {paid > 0 ? "Bỏ cọc" : "Hủy QR"}
            </Button>
          )}
          {confirming && (
            <div className="flex items-center gap-1.5">
              <Button
                variant="danger"
                size="sm"
                onClick={() => closeMutation.mutate()}
                disabled={closeMutation.isPending}
                loading={closeMutation.isPending}
              >
                {paid > 0 ? "Mất cọc" : "Xác nhận"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                Đóng
              </Button>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
}
