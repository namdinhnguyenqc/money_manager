"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import EmptyState from "@/components/ops/EmptyState";
import LoadingSkeleton from "@/components/ops/LoadingSkeleton";
import StatusBadge, { ContractStatus } from "@/components/ops/StatusBadge";
import { formatMoney, loadContracts, loadBoardingHouses } from "@/lib/rentalOps";
import Button from "@/components/ui/Button";
import PageHeader from "@/components/ui/PageHeader";
import MetricStrip from "@/components/ui/MetricStrip";
import FilterToolbar, { type FilterTabItem } from "@/components/ui/FilterToolbar";
import DataTable from "@/components/ui/DataTable";
import Pagination from "@/components/ui/Pagination";
import PageContainer from "@/components/ui/PageContainer";
import { Select } from "@/components/ui/Input";

const filters: Array<{ label: string; value: "all" | ContractStatus }> = [
  { label: "Tất cả", value: "all" },
  { label: "Hiệu lực", value: "active" },
  { label: "Sắp hết hạn", value: "expiring_soon" },
  { label: "Đã kết thúc", value: "ended" },
];
const pageSize = 10;

function fmtViDate(value?: string | null): string {
  if (!value) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!m) return String(value);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function getEffectiveContractStatus(contract: { status: ContractStatus; end_date?: string | null }): ContractStatus {
  if (contract.status === "ended" || contract.status === "expiring_soon") return contract.status;
  if (contract.status === "active" && contract.end_date) {
    const days = Math.ceil((new Date(contract.end_date).getTime() - Date.now()) / 86400000);
    if (days >= 0 && days <= 30) return "expiring_soon";
  }
  return contract.status;
}

export default function ContractsPage() {
  const [filter, setFilter] = useState<"all" | ContractStatus>("all");
  const [houseId, setHouseId] = useState("");
  const [page, setPage] = useState(1);
  const contractsQuery = useQuery({ queryKey: ["contracts"], queryFn: loadContracts, staleTime: 30_000 });
  const housesQuery = useQuery({ queryKey: ["boardinghouses"], queryFn: loadBoardingHouses, staleTime: 60_000 });
  const contracts = useMemo(() => contractsQuery.data || [], [contractsQuery.data]);
  const houses = housesQuery.data || [];

  const scopedContracts = useMemo(
    () =>
      contracts.filter((c) => !houseId || String(c.facility_id || "") === houseId),
    [contracts, houseId],
  );

  const filtered = useMemo(
    () =>
      scopedContracts.filter((contract) => {
        if (filter === "all") return true;
        const effective = getEffectiveContractStatus(contract);
        if (filter === "active") return effective === "active" || effective === "expiring_soon";
        return effective === filter;
      }),
    [scopedContracts, filter],
  );

  const visibleContracts = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page],
  );

  useEffect(() => setPage(1), [filter, houseId]);

  const activeList = scopedContracts.filter((c) => {
    const eff = getEffectiveContractStatus(c);
    return eff === "active" || eff === "expiring_soon";
  });
  const expiringCount = scopedContracts.filter((c) => getEffectiveContractStatus(c) === "expiring_soon").length;
  const monthlyRentTotal = activeList.reduce((sum, c) => sum + Number(c.rent_amount || 0), 0);

  const tabItems: FilterTabItem<"all" | ContractStatus>[] = filters.map((item) => ({
    label: item.label,
    value: item.value,
    count:
      item.value === "all"
        ? scopedContracts.length
        : item.value === "active"
        ? activeList.length
        : scopedContracts.filter((c) => getEffectiveContractStatus(c) === item.value).length,
  }));

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Hợp đồng"
        description="Quản lý vòng đời hợp đồng thuê phòng, thời hạn và đơn giá thuê hàng tháng."
        actions={
          <Button href="/rooms" variant="outline" size="md">
            Chọn phòng lập HĐ
          </Button>
        }
      />

      <MetricStrip
        items={[
          { label: "Đang hiệu lực", value: `${activeList.length} hợp đồng`, tone: "primary" },
          { label: "Doanh thu thuê/tháng", value: formatMoney(monthlyRentTotal), tone: "success" },
          { label: "Sắp hết hạn", value: `${expiringCount} hợp đồng`, tone: "warning" },
          { label: "Tổng hồ sơ", value: `${scopedContracts.length} hợp đồng` },
        ]}
      />

      <FilterToolbar
        tabs={tabItems}
        activeTab={filter}
        onTabChange={setFilter}
        actions={
          houses.length > 1 ? (
            <Select
              aria-label="Lọc cơ sở"
              className="w-full sm:w-52"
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
          ) : null
        }
      />

      {contractsQuery.isLoading ? <LoadingSkeleton rows={5} /> : null}
      {!contractsQuery.isLoading && filtered.length === 0 ? (
        <EmptyState
          message="Chưa có hợp đồng phù hợp. Hãy chọn một phòng trống để tạo hợp đồng thuê mới."
          action={
            <Button href="/facilities" variant="primary">
              Mở cơ sở &amp; phòng
            </Button>
          }
        />
      ) : null}

      {filtered.length > 0 ? (
        <DataTable
          className="hidden lg:block"
          headers={[
            "Phòng",
            "Khách thuê",
            "Ngày bắt đầu",
            "Ngày kết thúc",
            "Tiền thuê/tháng",
            "Trạng thái",
            "Thao tác",
          ]}
        >
          {visibleContracts.map((contract) => {
            const effectiveStatus = getEffectiveContractStatus(contract);
            return (
              <tr key={contract.id} className="transition-colors hover:bg-[#F7F8F7]">
                <td className="px-3.5 py-3 font-medium text-[#0B1220]">{contract.room_name}</td>
                <td className="px-3.5 py-3 text-slate-600 truncate max-w-[180px]">{contract.tenant_name}</td>
                <td className="px-3.5 py-3 text-slate-600 tabular-nums whitespace-nowrap">{fmtViDate(contract.start_date)}</td>
                <td className="px-3.5 py-3 text-slate-600 tabular-nums whitespace-nowrap">{fmtViDate(contract.end_date)}</td>
                <td className="px-3.5 py-3 font-medium tabular-nums text-[#0B1220] whitespace-nowrap">
                  {formatMoney(contract.rent_amount)}
                </td>
                <td className="px-3.5 py-3">
                  <StatusBadge status={effectiveStatus} />
                </td>
                <td className="px-3.5 py-3">
                  <Button href={`/contracts/${contract.id}`} variant="outline" size="xs">
                    Chi tiết
                  </Button>
                </td>
              </tr>
            );
          })}
        </DataTable>
      ) : null}

      {/* Mobile card list */}
      {filtered.length > 0 && (
        <div className="space-y-2.5 lg:hidden">
          {visibleContracts.map((contract) => {
            const effectiveStatus = getEffectiveContractStatus(contract);
            return (
              <div key={contract.id} className="rounded-xl border border-[#E3E5E3] bg-white p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0B1220]">{contract.room_name}</div>
                    <div className="truncate text-xs text-slate-600">{contract.tenant_name}</div>
                  </div>
                  <StatusBadge status={effectiveStatus} />
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5 text-center">
                  <div>
                    <div className="text-[11px] text-slate-600">Từ ngày</div>
                    <div className="text-xs font-semibold tabular-nums text-[#0B1220]">{fmtViDate(contract.start_date)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600">Đến ngày</div>
                    <div className="text-xs font-semibold tabular-nums text-[#0B1220]">{fmtViDate(contract.end_date)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600">Tiền thuê</div>
                    <div className="text-xs font-semibold tabular-nums text-[#0B1220]">{formatMoney(contract.rent_amount)}</div>
                  </div>
                </div>
                <div className="mt-2.5 flex justify-end border-t border-slate-100 pt-2.5">
                  <Button href={`/contracts/${contract.id}`} variant="outline" size="xs">
                    Chi tiết →
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Pagination page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />
    </PageContainer>
  );
}
