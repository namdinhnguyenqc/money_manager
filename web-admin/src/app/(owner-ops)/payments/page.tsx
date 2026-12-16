"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { formatMoney, loadBoardingHouses, loadRentalRooms, loadTransactions } from "@/lib/rentalOps";
import Input, { Select } from "@/components/ui/Input";
import PageHeader from "@/components/ui/PageHeader";
import PageContainer from "@/components/ui/PageContainer";
import MetricStrip from "@/components/ui/MetricStrip";
import FilterToolbar, { type FilterTabItem } from "@/components/ui/FilterToolbar";
import DataTable from "@/components/ui/DataTable";
import Pagination from "@/components/ui/Pagination";

const methods = ["Tất cả", "SePay", "Chuyển khoản", "Tiền mặt", "Ví điện tử"] as const;
type MethodFilter = (typeof methods)[number];
const pageSize = 10;

function fmtViDate(value?: string | null): string {
  if (!value) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!m) return String(value);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export default function PaymentsPage() {
  const [houseId, setHouseId] = useState("");
  const [method, setMethod] = useState<MethodFilter>("Tất cả");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const housesQuery = useQuery({
    queryKey: ["boardinghouses"],
    queryFn: loadBoardingHouses,
    staleTime: 60_000,
  });

  const roomsQuery = useQuery({
    queryKey: ["rooms", "all"],
    queryFn: () => loadRentalRooms(),
    staleTime: 30_000,
  });

  const transactionsQuery = useQuery({
    queryKey: ["transactions"],
    queryFn: loadTransactions,
    staleTime: 30_000,
  });

  const houses = housesQuery.data || [];
  const rooms = useMemo(() => roomsQuery.data || [], [roomsQuery.data]);
  const allTransactions = useMemo(() => transactionsQuery.data || [], [transactionsQuery.data]);

  const houseIdByContractId = useMemo(() => {
    const map = new Map<string, string>();
    rooms.forEach((room) => {
      const contractId = (room as any).contract_id;
      const boardingHouseId = (room as any).boarding_house_id;
      if (contractId && boardingHouseId) map.set(String(contractId), String(boardingHouseId));
    });
    return map;
  }, [rooms]);

  const payments = useMemo(() => {
    return allTransactions.filter(
      (tx) => tx.type === "income" && String(tx.description || "").includes("Thu tiền phòng"),
    );
  }, [allTransactions]);

  const baseScoped = useMemo(() => {
    return payments.filter((tx) => {
      if (from && tx.date < from) return false;
      if (to && tx.date > to) return false;
      if (houseId) {
        const txHouseId = tx.contract_id ? houseIdByContractId.get(String(tx.contract_id)) : undefined;
        if (txHouseId !== houseId) return false;
      }
      return true;
    });
  }, [payments, from, to, houseId, houseIdByContractId]);

  const matchesMethod = (tx: any, m: MethodFilter) => {
    if (m === "Tất cả") return true;
    if (m === "SePay") return tx.source === "sepay";
    if (m === "Tiền mặt") {
      return (
        tx.source !== "sepay" &&
        !String(tx.description || "").includes("Chuyển khoản") &&
        !String(tx.description || "").includes("Ví điện tử")
      );
    }
    return String(tx.description || "").includes(m);
  };

  const filtered = useMemo(
    () => baseScoped.filter((tx) => matchesMethod(tx, method)),
    [baseScoped, method],
  );
  const visiblePayments = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page],
  );

  useEffect(() => setPage(1), [from, to, method, houseId]);

  const loading = housesQuery.isLoading || transactionsQuery.isLoading || roomsQuery.isLoading;
  const error =
    housesQuery.error || transactionsQuery.error || roomsQuery.error
      ? "Không tải được lịch sử thu tiền."
      : "";

  const total = filtered.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  const totalCash = filtered
    .filter(
      (tx) =>
        tx.source !== "sepay" &&
        !String(tx.description || "").includes("Chuyển khoản") &&
        !String(tx.description || "").includes("Ví điện tử"),
    )
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  const totalBank = filtered
    .filter((tx) => String(tx.description || "").includes("Chuyển khoản"))
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  const totalWallet = filtered
    .filter((tx) => String(tx.description || "").includes("Ví điện tử"))
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  const totalSepay = filtered
    .filter((tx) => tx.source === "sepay")
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

  const methodTabs: FilterTabItem<MethodFilter>[] = methods.map((m) => ({
    label: m,
    value: m,
    count: baseScoped.filter((tx) => matchesMethod(tx, m)).length,
  }));

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Thu tiền"
        description="Theo dõi các khoản tiền phòng đã thực thu, tách biệt với bước lập hóa đơn và tiền cọc."
      />

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      <MetricStrip
        items={[
          { label: "Tổng thực thu", value: formatMoney(total), tone: "primary" },
          { label: "SePay tự động", value: formatMoney(totalSepay), tone: "success" },
          { label: "Chuyển khoản", value: formatMoney(totalBank) },
          { label: "Tiền mặt", value: formatMoney(totalCash) },
          { label: "Ví điện tử", value: formatMoney(totalWallet) },
        ]}
      />

      <FilterToolbar
        tabs={methodTabs}
        activeTab={method}
        onTabChange={setMethod}
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {houses.length > 0 && (
              <Select
                aria-label="Lọc cơ sở"
                className="w-full sm:w-44"
                value={houseId}
                onChange={(e) => setHouseId(e.target.value)}
              >
                <option value="">Tất cả cơ sở</option>
                {houses.map((house) => (
                  <option key={house.id} value={house.id}>
                    {house.name}
                  </option>
                ))}
              </Select>
            )}
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <Input
                type="date"
                aria-label="Từ ngày"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="sm:w-36"
              />
              <Input
                type="date"
                aria-label="Đến ngày"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="sm:w-36"
              />
            </div>
          </div>
        }
      />

      <DataTable
        className="hidden lg:block"
        headers={[
          "Ngày thu",
          "Phòng",
          "Nội dung",
          "Số tiền",
          "Phương thức",
          "Mã giao dịch",
        ]}
        footer={
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-slate-600">Tổng thu theo bộ lọc</div>
            <div className="text-base font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
              {formatMoney(total)}
            </div>
          </div>
        }
      >
        {loading ? (
          <tr>
            <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
              Đang tải lịch sử thu tiền...
            </td>
          </tr>
        ) : filtered.length === 0 ? (
          <tr>
            <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
              Chưa có khoản thu phù hợp.
            </td>
          </tr>
        ) : (
          visiblePayments.map((tx) => {
            const room =
              String(tx.description || "").match(/Thu tiền phòng (.*?) \d{1,2}\/\d{4}/)?.[1] || "-";
            return (
              <tr key={tx.id} className="transition-colors hover:bg-[#F7F8F7]">
                <td className="px-3.5 py-3 text-slate-600 tabular-nums whitespace-nowrap">{fmtViDate(tx.date)}</td>
                <td className="px-3.5 py-3 font-medium text-[#0B1220]">{room}</td>
                <td className="px-3.5 py-3 text-slate-600 truncate max-w-[260px]">
                  {tx.description || "Thu tiền phòng"}
                </td>
                <td className="px-3.5 py-3 font-medium tabular-nums text-emerald-700 whitespace-nowrap">
                  +{formatMoney(tx.amount)}
                </td>
                <td className="px-3.5 py-3 text-slate-600 whitespace-nowrap">
                  {tx.source === "sepay" ? (
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                      SePay
                    </span>
                  ) : String(tx.description || "").includes("Chuyển khoản") ? (
                    "Chuyển khoản"
                  ) : String(tx.description || "").includes("Ví điện tử") ? (
                    "Ví điện tử"
                  ) : (
                    "Tiền mặt"
                  )}
                </td>
                <td className="px-3.5 py-3 font-mono text-xs text-slate-500">#{tx.id}</td>
              </tr>
            );
          })
        )}
      </DataTable>

      {/* Mobile card list */}
      <div className="space-y-2.5 lg:hidden">
        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
            Đang tải...
          </div>
        ) : visiblePayments.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
            Chưa có khoản thu phù hợp.
          </div>
        ) : (
          visiblePayments.map((tx) => {
            const room =
              String(tx.description || "").match(/Thu tiền phòng (.*?) \d{1,2}\/\d{4}/)?.[1] || "-";
            const methodLabel =
              tx.source === "sepay"
                ? "SePay"
                : String(tx.description || "").includes("Chuyển khoản")
                ? "Chuyển khoản"
                : String(tx.description || "").includes("Ví điện tử")
                ? "Ví điện tử"
                : "Tiền mặt";
            return (
              <div key={tx.id} className="rounded-xl border border-slate-200/90 bg-white p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0B1220]">{room}</div>
                    <div className="text-xs tabular-nums text-slate-600">{fmtViDate(tx.date)}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                      +{formatMoney(tx.amount)}
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium text-slate-500">{methodLabel}</div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Pagination page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />

      <div className="mt-3 text-xs text-slate-500">
        Ghi nhận thanh toán mới từ chi tiết hóa đơn:{" "}
        <Link href="/invoices" className="font-semibold text-blue-700 hover:underline">
          mở danh sách hóa đơn
        </Link>
        .
      </div>
    </PageContainer>
  );
}
