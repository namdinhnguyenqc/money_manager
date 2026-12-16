"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Home,
  Plus,
  QrCode,
  Receipt,
  Send,
  Users,
  Wallet,
} from "lucide-react";
import { formatMoney } from "@/lib/rentalOps";
import RBACGuard from "@/components/RBACGuard";
import {
  OwnerDashboardInit,
  useOwnerCashflowSummary,
  useOwnerDashboardInit,
  useOwnerDashboardSummary,
} from "@/hooks/useOwnerData";
import OwnerOnboardingGuide from "@/components/owner/OwnerOnboardingGuide";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import MetricStrip from "@/components/ui/MetricStrip";
import SegmentedControl from "@/components/ui/SegmentedControl";
import PageContainer from "@/components/ui/PageContainer";
import { getStoredSessionUser } from "@/utils/session";

const MONTH_NAMES = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"];

/** Normalizes backend ratios that may arrive either as 0..1 floats (0.3143) or 0..100 integers (31). */
function toPercent(value: number | null | undefined): number {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n <= 1 ? n * 100 : n);
}

/** Short human-readable currency for donut center & compact labels (never wraps mid-digit). */
function formatCompactShort(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(abs % 1_000_000_000 === 0 ? 0 : 1).replace(".", ",")} tỷ`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 2).replace(/0$/, "").replace(/\.$/, "").replace(".", ",")} tr`;
  }
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${abs} ₫`;
}

export default function OwnerDashboard() {
  const dashboardQuery = useOwnerDashboardInit();
  const [slowLoad, setSlowLoad] = useState(false);
  const [chartMonths, setChartMonths] = useState(12);
  const [facilityId, setFacilityId] = useState<string | null>(null);

  const dashboardCacheKey = useMemo(() => {
    const user = getStoredSessionUser();
    return `owner_dashboard_cache:${String(user.email || "anonymous").trim().toLowerCase()}`;
  }, []);

  const [cachedData, setCachedData] = useState<OwnerDashboardInit | null>(() => {
    if (typeof window !== "undefined") {
      try {
        const user = getStoredSessionUser();
        const cacheKey = `owner_dashboard_cache:${String(user.email || "anonymous").trim().toLowerCase()}`;
        const saved = localStorage.getItem(cacheKey);
        return saved ? JSON.parse(saved) : null;
      } catch {
        return null;
      }
    }
    return null;
  });

  React.useEffect(() => {
    if (dashboardQuery.data) {
      try {
        localStorage.setItem(dashboardCacheKey, JSON.stringify(dashboardQuery.data));
        setCachedData(dashboardQuery.data);
      } catch (e) {
        console.error("Failed to save dashboard cache:", e);
      }
    }
  }, [dashboardCacheKey, dashboardQuery.data]);

  const activeData = dashboardQuery.data ?? cachedData;

  const transactions = useMemo(() => activeData?.transactions ?? [], [activeData?.transactions]);
  const invoices = useMemo(() => activeData?.invoices ?? [], [activeData?.invoices]);
  const rooms = useMemo(() => activeData?.rooms ?? [], [activeData?.rooms]);

  const now = new Date();
  const curM = now.getMonth();
  const curY = now.getFullYear();

  const [selectedPeriod, setSelectedPeriod] = useState({ month: curM + 1, year: curY });
  const summaryQuery = useOwnerDashboardSummary(selectedPeriod.month, selectedPeriod.year, facilityId);
  const summary = summaryQuery.data;

  React.useEffect(() => {
    if (!dashboardQuery.isLoading) {
      setSlowLoad(false);
      return;
    }
    const t = setTimeout(() => setSlowLoad(true), 8000);
    return () => clearTimeout(t);
  }, [dashboardQuery.isLoading]);

  const cashflowQuery = useOwnerCashflowSummary(chartMonths, selectedPeriod.month, selectedPeriod.year);
  const cashflowMonths = useMemo(() => cashflowQuery.data?.months ?? [], [cashflowQuery.data]);

  const findBucket = React.useCallback(
    (month: number, year: number) => cashflowMonths.find((b) => b.month === month && b.year === year),
    [cashflowMonths],
  );

  const isCurrentPeriod = selectedPeriod.month === curM + 1 && selectedPeriod.year === curY;

  const financial = useMemo(() => {
    const current = findBucket(selectedPeriod.month, selectedPeriod.year);
    const income = current?.income ?? 0;
    const expense = current?.expense ?? 0;

    const months = Array.from({ length: chartMonths }, (_, i) => {
      const d = new Date(selectedPeriod.year, selectedPeriod.month - 1 - (chartMonths - 1 - i), 1);
      const mm = d.getMonth();
      const yy = d.getFullYear();
      const bucket = findBucket(mm + 1, yy);
      const rev = bucket?.income ?? 0;
      const exp = bucket?.expense ?? 0;
      return { label: MONTH_NAMES[mm], month: mm + 1, year: yy, rev, exp, profit: rev - exp };
    });
    const maxVal = Math.max(...months.map((m) => Math.max(m.rev, m.exp)), 1);

    return { income, expense, profit: income - expense, months, maxVal };
  }, [findBucket, chartMonths, selectedPeriod]);

  const cashflowLoaded = Boolean(cashflowQuery.data);
  const cashflowHasMovement = financial.months.some((m) => m.rev > 0 || m.exp > 0);

  const scopedRoomIds = useMemo(() => {
    if (!facilityId) return null;
    return new Set(
      rooms
        .filter((r: any) => String(r.boarding_house_id || r.facility_id || "") === String(facilityId))
        .map((r: any) => String(r.id)),
    );
  }, [rooms, facilityId]);

  const unpaidInvoices = useMemo(() => {
    return invoices
      .filter((inv: any) => {
        if (scopedRoomIds && !scopedRoomIds.has(String(inv.room_id))) return false;
        const total = Number(inv.total_amount || 0);
        const paid = Number(inv.paid_amount || 0);
        return total > 0 && paid < total && String(inv.status || "").toLowerCase() !== "paid";
      })
      .map((inv: any) => {
        const total = Number(inv.total_amount || 0);
        const paid = Number(inv.paid_amount || 0);
        const remaining = Math.max(0, total - paid);
        const isOverdue =
          String(inv.status || "").toLowerCase() === "overdue" ||
          inv.year < curY ||
          (inv.year === curY && inv.month < curM + 1);
        return { ...inv, remaining, isOverdue };
      })
      .sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue) || b.remaining - a.remaining);
  }, [invoices, scopedRoomIds, curM, curY]);

  const collectionChartData = useMemo(() => {
    if (summary?.totals) {
      return {
        billed: summary.totals.billed,
        paid: summary.totals.collected,
        notDue: summary.totals.notDue ?? Math.max(0, summary.totals.receivable - summary.totals.overdue),
        overdue: summary.totals.overdue,
        receivable: summary.totals.receivable,
        rate: toPercent(summary.totals.collectionRate),
      };
    }
    const billed = invoices.reduce((s: number, i: any) => s + Number(i.total_amount || 0), 0);
    const paid = invoices.reduce((s: number, i: any) => s + Number(i.paid_amount || 0), 0);
    const receivable = Math.max(0, billed - paid);
    const overdue = unpaidInvoices.filter((i) => i.isOverdue).reduce((s, i) => s + i.remaining, 0);
    const notDue = Math.max(0, receivable - overdue);
    const rate = billed > 0 ? Math.round((paid / billed) * 100) : 0;
    return { billed, paid, notDue, overdue, receivable, rate };
  }, [summary, invoices, unpaidInvoices]);

  const unpaidCount = Math.max(unpaidInvoices.length, summary?.totals?.overdueCount ?? 0);
  const recentTx = useMemo(
    () => [...transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4),
    [transactions],
  );

  if (dashboardQuery.isError && !activeData) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-5 px-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
          <AlertCircle size={26} />
        </div>
        <div>
          <div className="text-lg font-semibold text-[#0B1220]">Không tải được dữ liệu</div>
          <div className="mt-1 max-w-xs text-sm text-slate-600">
            Hệ thống đang khởi động lại. Vui lòng thử lại sau vài giây.
          </div>
        </div>
        <Button variant="primary" size="lg" onClick={() => dashboardQuery.refetch()}>
          Thử lại
        </Button>
      </div>
    );
  }

  if ((dashboardQuery.isLoading || (cashflowQuery.isLoading && !cashflowQuery.data)) && !activeData) {
    return (
      <PageContainer width="wide" className="space-y-4">
        {slowLoad && (
          <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <svg className="h-5 w-5 shrink-0 animate-spin text-amber-600" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <div>
              <div className="text-sm font-semibold text-amber-900">Backend đang khởi động...</div>
              <div className="mt-0.5 text-xs text-amber-800">Server đang đánh thức sau thời gian nghỉ (20–40 giây).</div>
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-white border border-[#E3E5E3]" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl bg-white border border-[#E3E5E3]" />
      </PageContainer>
    );
  }

  const occupancyRate = summary?.occupancy?.total
    ? Math.round((summary.occupancy.occupied / summary.occupancy.total) * 100)
    : 0;
  const marginPct = toPercent(summary?.totals?.margin);
  const netProfit = summary?.totals?.profit ?? 0;

  return (
    <RBACGuard allowedRoles={["OWNER", "SUPER_ADMIN"]}>
      <PageContainer width="wide" className="space-y-4 pb-20">
        {/* ── HEADER ── */}
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-[-0.025em] text-[#0B1220] sm:text-[22px]">
              Tổng quan vận hành
            </h1>
            <p className="mt-0.5 text-[13px] text-slate-600">
              Theo dõi doanh thu, công nợ cần thu và hiệu suất lấp đầy phòng kỳ T{selectedPeriod.month}/{selectedPeriod.year}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="dashboard-facility">
              Phạm vi cơ sở
            </label>
            <div className="w-44 sm:w-48">
              <Select
                id="dashboard-facility"
                icon={<Building2 size={14} />}
                value={facilityId || ""}
                onChange={(event) => setFacilityId(event.target.value || null)}
              >
                <option value="">Tất cả cơ sở</option>
                {(summary?.facilities || []).map((facility) => (
                  <option key={facility.id} value={facility.id}>
                    {facility.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex h-10 sm:h-9 items-center gap-0.5 rounded-lg border border-[#D8DBD8] bg-white px-0.5 shadow-[0_1px_2px_rgba(11,18,32,0.03)]">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label="Tháng trước"
                onClick={() => {
                  let m = selectedPeriod.month - 1;
                  let y = selectedPeriod.year;
                  if (m < 1) {
                    m = 12;
                    y -= 1;
                  }
                  setSelectedPeriod({ month: m, year: y });
                }}
              >
                <ChevronLeft size={15} />
              </Button>
              <span className="flex items-center gap-1.5 whitespace-nowrap px-2 text-xs font-semibold tabular-nums text-[#0B1220]">
                <CalendarDays size={13} className="text-slate-500" />
                T{selectedPeriod.month}/{selectedPeriod.year}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={isCurrentPeriod}
                aria-label="Tháng sau"
                onClick={() => {
                  let m = selectedPeriod.month + 1;
                  let y = selectedPeriod.year;
                  if (m > 12) {
                    m = 1;
                    y += 1;
                  }
                  setSelectedPeriod({ month: m, year: y });
                }}
              >
                <ChevronRight size={15} />
              </Button>
            </div>
          </div>
        </header>

        <OwnerOnboardingGuide />

        {/* ── ROW 1: HIGH-GRAVITY MERCURY FINANCIAL HERO STRIP ── */}
        <MetricStrip
          className="mb-0"
          items={[
            {
              label: "Doanh thu hóa đơn",
              value: formatMoney(collectionChartData.billed),
              delta: { label: `T${selectedPeriod.month}/${selectedPeriod.year}`, tone: "neutral" },
              hint: "Tổng giá trị hóa đơn phát hành trong kỳ",
              tone: "primary",
            },
            {
              label: "Thực thu trong kỳ",
              value: formatMoney(collectionChartData.paid),
              delta: {
                label: `${collectionChartData.rate}% đã thu`,
                tone: collectionChartData.rate >= 80 ? "positive" : "neutral",
              },
              progress: collectionChartData.rate,
              tone: "success",
            },
            {
              label: "Còn phải thu",
              value: formatMoney(collectionChartData.receivable),
              delta: summary?.totals?.overdueCount
                ? { label: `${summary.totals.overdueCount} quá hạn`, tone: "negative" }
                : { label: "Đúng hạn", tone: "positive" },
              hint: summary?.totals?.overdueCount
                ? `Trễ TB ${summary.totals.averageOverdueDays} ngày · cần nhắc thu`
                : "Không có hóa đơn quá hạn",
              tone: summary?.totals?.overdueCount ? "danger" : "default",
            },
            {
              label: "Lợi nhuận vận hành",
              value: formatMoney(netProfit),
              delta: { label: `Biên ${marginPct}%`, tone: netProfit >= 0 ? "positive" : "negative" },
              hint: `Chi phí vận hành: ${formatMoney(summary?.totals?.expense || 0)}`,
              tone: "default",
            },
          ]}
        />

        {/* ── ROW 2: MORNING OPERATIONS QUEUE ("Cần xử lý hôm nay") ── */}
        {unpaidInvoices.length > 0 ? (
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEEEB] bg-[#FAFBF9] px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-rose-500" />
                <h2 className="text-sm font-semibold text-[#0B1220]">
                  Cần xử lý hôm nay ({unpaidInvoices.length} hóa đơn · {formatMoney(collectionChartData.receivable)})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <Button href="/invoices?filter=Quá+hạn" variant="outline" size="xs" icon={<Send size={12} />}>
                  Nhắc thanh toán Zalo
                </Button>
                <Link href="/invoices?filter=Chưa+thu" className="text-xs font-semibold text-blue-600 hover:underline">
                  Xem tất cả →
                </Link>
              </div>
            </div>
            <div className="divide-y divide-[#ECEEEB]">
              {unpaidInvoices.slice(0, 4).map((inv: any) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[#F8F9F8] sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-8 min-w-[48px] shrink-0 items-center justify-center rounded-lg border border-[#DCDEDC] bg-[#F4F5F4] px-2 text-xs font-semibold text-[#0B1220]">
                      {inv.room_name || "Phòng"}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[#0B1220]">
                          {inv.tenant_name || "Khách thuê"}
                        </span>
                        <Badge variant={inv.isOverdue ? "danger" : "warning"}>
                          {inv.isOverdue ? `Quá hạn T${inv.month}/${inv.year}` : `Kỳ T${inv.month}/${inv.year}`}
                        </Badge>
                      </div>
                      <div className="text-xs tabular-nums text-slate-600">
                        Đã thu {formatMoney(inv.paid_amount || 0)} / {formatMoney(inv.total_amount)}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="text-sm font-semibold tabular-nums text-rose-700">
                      Còn {formatMoney(inv.remaining)}
                    </span>
                    <Button href={`/payments/new?invoice_id=${inv.id}`} variant="primary" size="xs" icon={<Banknote size={12} />}>
                      Thu tiền
                    </Button>
                    <Button href={`/invoices/${inv.id}`} variant="outline" size="xs">
                      Xem hóa đơn
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-2.5 text-emerald-900">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
              <span>Tuyệt vời! Hiện không có hóa đơn quá hạn cần nhắc thu hôm nay.</span>
            </div>
            <Link href="/deposits/new" className="shrink-0 text-xs font-semibold text-emerald-800 hover:underline">
              Tạo phiếu cọc QR →
            </Link>
          </div>
        )}

        {/* ── ROW 3: DÒNG TIỀN (GROUPED BAR CHART) + TÌNH TRẠNG THU TIỀN ── */}
        <div className="grid items-stretch gap-4 lg:grid-cols-[1fr_370px] xl:grid-cols-[1fr_400px]">
          <Card className="flex flex-col p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#0B1220]">
                  <BarChart3 size={15} className="text-slate-600" />
                  Dòng tiền thu chi
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  So sánh thực thu và chi phí vận hành trong {chartMonths} tháng gần nhất
                </p>
              </div>
              <SegmentedControl
                size="sm"
                ariaLabel="Khoảng thời gian biểu đồ dòng tiền"
                value={String(chartMonths)}
                onChange={(v) => setChartMonths(Number(v))}
                options={[3, 6, 12, 18].map((n) => ({ value: String(n), label: `${n}T` }))}
              />
            </div>

            {cashflowLoaded && cashflowHasMovement ? (
              <CashflowBarChart months={financial.months} maxVal={financial.maxVal} selected={selectedPeriod} />
            ) : (
              <div className="mt-6 flex flex-1 flex-col items-center justify-center gap-1.5 py-16 text-center">
                <span className="text-sm font-semibold text-slate-700">
                  {cashflowLoaded ? "Chưa phát sinh thu chi trong kỳ này" : "Chưa tải được dữ liệu dòng tiền"}
                </span>
                <span className="max-w-xs text-xs leading-5 text-slate-600">
                  {cashflowLoaded
                    ? "Kỳ đang xem không ghi nhận khoản thu hoặc chi nào. Biểu đồ sẽ hiện khi có giao dịch."
                    : "Chưa nhận được số liệu thu chi cho kỳ này. Thử tải lại trang sau giây lát."}
                </span>
              </div>
            )}
          </Card>

          <Card className="flex flex-col p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#0B1220]">
                <Wallet size={15} className="text-slate-600" />
                Tình trạng thu tiền
              </h2>
              <Link
                href="/invoices"
                aria-label="Mở danh sách hóa đơn"
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Hóa đơn →
              </Link>
            </div>

            <div className="flex flex-1 items-center gap-6 py-4">
              <Donut
                size={138}
                centerValue={`${collectionChartData.rate}%`}
                centerLabel="Đã thu"
                segments={[
                  { value: collectionChartData.paid, color: "#10B981" },
                  { value: collectionChartData.notDue, color: "#F59E0B" },
                  { value: collectionChartData.overdue, color: "#EF4444" },
                ]}
              />
              <dl className="min-w-0 flex-1 space-y-4 text-xs leading-5">
                <div className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-2 text-slate-600">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Đã thu
                  </dt>
                  <dd className="text-sm font-semibold tabular-nums text-[#0B1220]">
                    {formatMoney(collectionChartData.paid)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-2 text-slate-600">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    Chưa đến hạn
                  </dt>
                  <dd className="text-sm font-semibold tabular-nums text-[#0B1220]">
                    {formatMoney(collectionChartData.notDue)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-2 text-slate-600">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    Quá hạn
                  </dt>
                  <dd className="text-sm font-semibold tabular-nums text-rose-700">
                    {formatMoney(collectionChartData.overdue)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="space-y-2 border-t border-[#ECEEEB] pt-4">
              <Link
                href="/invoices?filter=Chưa+thu"
                className="flex h-9 w-full items-center justify-between rounded-lg border border-[#D8DBD8] bg-white px-3.5 text-xs font-semibold text-[#0B1220] transition-colors hover:bg-[#F7F8F7]"
              >
                <span className="flex items-center gap-2">
                  <FileText size={14} className="text-slate-600" />
                  Xem {unpaidCount} hóa đơn chưa thu
                </span>
                <ChevronRight size={14} className="text-slate-500" />
              </Link>
              <Link
                href="/invoices?filter=Quá+hạn"
                className="flex h-9 w-full items-center justify-between rounded-lg border border-[#D8DBD8] bg-white px-3.5 text-xs font-semibold text-[#0B1220] transition-colors hover:bg-[#F7F8F7]"
              >
                <span className="flex items-center gap-2">
                  <Send size={14} className="text-blue-600" />
                  Nhắc thanh toán Zalo
                </span>
                <ChevronRight size={14} className="text-slate-500" />
              </Link>
            </div>
          </Card>
        </div>

        {/* ── ROW 4: CƠ CẤU CHI PHÍ · TÌNH TRẠNG PHÒNG · HOẠT ĐỘNG GẦN ĐÂY ── */}
        <div className="grid items-stretch gap-4 lg:grid-cols-3">
          {/* Cơ cấu chi phí */}
          <Card className="flex flex-col p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#0B1220]">
                <Receipt size={15} className="text-slate-600" />
                Cơ cấu chi phí
              </h2>
              <span className="rounded-md border border-[#DFDFDC] bg-[#ECEEEB] px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
                T{selectedPeriod.month}/{selectedPeriod.year}
              </span>
            </div>

            {(summary?.expenseComposition || []).length ? (
              <>
                <div className="mt-5 flex flex-1 items-center gap-4">
                  <Donut
                    size={104}
                    strokeWidth={9}
                    centerValue={formatCompactShort(summary?.totals?.expense || 0)}
                    centerLabel="Tổng chi"
                    compactCenter
                    segments={(summary?.expenseComposition || []).map((item, i) => ({
                      value: Number(item.amount || 0),
                      color: EXPENSE_COLORS[i % EXPENSE_COLORS.length],
                    }))}
                  />
                  <dl className="min-w-0 flex-1 space-y-3 text-xs leading-5">
                    {(summary?.expenseComposition || []).map((item, i) => {
                      const totalExpense = summary?.totals?.expense || 0;
                      const share =
                        totalExpense > 0 ? Math.round((Number(item.amount || 0) / totalExpense) * 100) : 0;
                      return (
                        <div key={item.name} className="flex items-center justify-between gap-2">
                          <dt className="flex min-w-0 items-center gap-2 text-slate-700">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: EXPENSE_COLORS[i % EXPENSE_COLORS.length] }}
                            />
                            <span className="truncate" title={item.name}>
                              {item.name}
                            </span>
                          </dt>
                          <dd className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                            <span className="font-semibold text-[#0B1220]">{formatMoney(item.amount)}</span>
                            <span className="text-xs font-medium text-slate-600">{share}%</span>
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
                <div className="mt-4 border-t border-[#ECEEEB] pt-3.5 text-right">
                  <Link href="/owner/transactions" className="text-xs font-semibold text-blue-600 hover:underline">
                    Xem sổ thu chi →
                  </Link>
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center">
                <span className="text-xs font-medium text-slate-600">Chưa có chi phí trong kỳ</span>
                <Link href="/owner/transactions" className="text-xs font-semibold text-blue-600 hover:underline">
                  Xem sổ thu chi →
                </Link>
              </div>
            )}
          </Card>

          {/* Tình trạng phòng */}
          <Card className="flex flex-col p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#0B1220]">
                <Home size={15} className="text-slate-600" />
                Tình trạng phòng
              </h2>
              <span className="text-sm font-semibold tabular-nums text-[#0B1220]">{occupancyRate}% lấp đầy</span>
            </div>

            <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#ECEEEB]">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${occupancyRate}%` }}
              />
            </div>

            <dl className="mt-5 flex-1 space-y-3 text-xs leading-5">
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Đang thuê
                </dt>
                <dd className="font-semibold tabular-nums text-[#0B1220]">
                  {summary?.occupancy?.occupied || 0} / {summary?.occupancy?.total || 0} phòng
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  Phòng trống sẵn sàng
                </dt>
                <dd className="font-semibold tabular-nums text-[#0B1220]">{summary?.occupancy?.vacant || 0}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Sắp hết hợp đồng (30 ngày)
                </dt>
                <dd className="font-semibold tabular-nums text-[#0B1220]">
                  {summary?.occupancy?.expiringContracts || 0}
                </dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-[#ECEEEB] pt-3.5">
              <Button href="/rooms" variant="outline" size="sm" className="w-full">
                Mở sơ đồ phòng →
              </Button>
            </div>
          </Card>

          {/* Hoạt động gần đây */}
          <Card className="flex flex-col p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#0B1220]">
                <Clock size={15} className="text-slate-600" />
                Giao dịch gần đây
              </h2>
              <Link href="/owner/transactions" className="text-xs font-semibold text-blue-600 hover:underline">
                Tất cả →
              </Link>
            </div>

            {recentTx.length === 0 ? (
              <div className="flex flex-1 items-center justify-center py-10 text-center text-xs text-slate-600">
                Chưa có giao dịch thu chi nào
              </div>
            ) : (
              <ul className="mt-4 flex-1 divide-y divide-[#ECEEEB]">
                {recentTx.map((tx: any, idx: number) => (
                  <li key={tx.id || idx} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        tx.type === "income"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {tx.type === "income" ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold tabular-nums text-[#0B1220]">
                        {tx.type === "income" ? "+" : "−"}
                        {formatMoney(tx.amount)}
                      </div>
                      <div className="truncate text-xs text-slate-600">
                        {tx.description || tx.category_name || "Giao dịch"}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-slate-600">
                      {new Date(tx.date).toLocaleDateString("vi-VN")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* ── ROW 5: HIỆU SUẤT THEO CƠ SỞ (FIXED % FORMATTING!) ── */}
        {!facilityId && (summary?.facilitiesPerformance || []).length > 0 && (
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-[#ECEEEB] px-5 py-4">
              <div>
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#0B1220]">
                  <Building2 size={15} className="text-slate-600" />
                  Hiệu suất theo cơ sở
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Bấm vào từng cơ sở để lọc nhanh toàn bộ số liệu Dashboard theo khu trọ đó.
                </p>
              </div>
              <Link href="/owner/boarding-houses" className="shrink-0 text-xs font-semibold text-blue-600 hover:underline">
                Quản lý cơ sở →
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="border-b border-[#ECEEEB] bg-[#F8F9F8] text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-5 py-2.5">Cơ sở</th>
                    <th className="px-4 py-2.5 text-right">Lấp đầy</th>
                    <th className="px-4 py-2.5 text-right">Đã thu</th>
                    <th className="px-4 py-2.5 text-right">Quá hạn</th>
                    <th className="px-5 py-2.5 text-right">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEEB]">
                  {(summary?.facilitiesPerformance || []).slice(0, 5).map((facility) => {
                    const occPct = toPercent(facility.occupancyRate);
                    const colPct = toPercent(facility.collectedRate);
                    const needsAttention = facility.overdue > 0 || colPct < 80 || occPct < 80;
                    return (
                      <tr key={facility.id} className="transition-colors hover:bg-[#F8F9F8]">
                        <td className="px-5 py-3 font-semibold text-[#0B1220]">{facility.name}</td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-700">
                          {occPct}%
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-700">
                          {colPct}%
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-rose-700">
                          {formatMoney(facility.overdue)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <button
                            aria-pressed={facilityId === facility.id}
                            type="button"
                            onClick={() => setFacilityId(facility.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                          >
                            <Badge variant={needsAttention ? "warning" : "success"}>
                              {needsAttention ? "Cần chú ý" : "Ổn định"}
                            </Badge>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {/* ── QUICK OPERATIONS SHORTCUTS ── */}
        <Card className="p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0B1220]">Lối tắt tác vụ nhanh</h2>
            <span className="hidden text-xs text-slate-600 sm:inline">
              Mẹo: Nhấn <kbd className="rounded border border-[#D8DBD8] bg-[#F4F5F4] px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd> bất cứ lúc nào để nhảy nhanh tới phòng hoặc khách
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Link
              href="/deposits/new"
              className="flex items-center gap-2.5 rounded-lg border border-[#D8DBD8] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1220] transition-colors hover:border-blue-300 hover:bg-[#EFF4FF]/60"
            >
              <QrCode size={15} className="shrink-0 text-blue-600" /> Tạo phiếu cọc QR
            </Link>
            <Link
              href="/rooms/new"
              className="flex items-center gap-2.5 rounded-lg border border-[#D8DBD8] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1220] transition-colors hover:border-blue-300 hover:bg-[#EFF4FF]/60"
            >
              <Plus size={15} className="shrink-0 text-blue-600" /> Thêm phòng mới
            </Link>
            <Link
              href="/contracts/new"
              className="flex items-center gap-2.5 rounded-lg border border-[#D8DBD8] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1220] transition-colors hover:border-blue-300 hover:bg-[#EFF4FF]/60"
            >
              <Users size={15} className="shrink-0 text-blue-600" /> Tạo hợp đồng mới
            </Link>
            <Link
              href="/owner/transactions/new"
              className="flex items-center gap-2.5 rounded-lg border border-[#D8DBD8] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1220] transition-colors hover:border-blue-300 hover:bg-[#EFF4FF]/60"
            >
              <Wallet size={15} className="shrink-0 text-blue-600" /> Ghi chép thu chi
            </Link>
          </div>
        </Card>
      </PageContainer>
    </RBACGuard>
  );
}

/* ── Presentational Chart & Donut Helpers ────────────────────────────────── */

const EXPENSE_COLORS = ["#2563EB", "#10B981", "#F59E0B", "#64748B", "#0EA5E9", "#84CC16"];

function formatAxisLabel(value: number) {
  if (value === 0) return "0";
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(value % 1_000_000_000 === 0 ? 0 : 1).replace(".", ",")} tỷ`;
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1).replace(".", ",")} tr`;
  }
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}

/** Rounds max value up to a clean multiple of 4 so 4 horizontal gridlines have round integer ticks (e.g., 5tr, 10tr, 15tr, 20tr). */
function niceAxisMax(value: number) {
  if (value <= 0) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = normalized <= 1.2 ? 1.2 : normalized <= 2 ? 2 : normalized <= 4 ? 4 : normalized <= 8 ? 8 : 10;
  return step * magnitude;
}

type ChartMonth = { label: string; month: number; year: number; rev: number; exp: number; profit: number };

/**
 * Discrete Monthly Grouped Bar Chart — far more truthful & scannable for monthly rent cycles
 * than an interpolated cliff polyline. Perfectly synchronized X-axis labels & crisp hover tooltips.
 */
function CashflowBarChart({
  months,
  maxVal,
  selected,
}: {
  months: ChartMonth[];
  maxVal: number;
  selected: { month: number; year: number };
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const axisMax = niceAxisMax(maxVal);
  const ticks = [1, 0.75, 0.5, 0.25, 0];

  const activeIndex =
    hovered ?? months.findIndex((m) => m.month === selected.month && m.year === selected.year);
  const tooltipMonth = hovered != null ? months[hovered] : null;

  return (
    <div className="mt-5 flex flex-1 flex-col">
      <div className="flex gap-3">
        {/* Y-Axis with WCAG AA contrast */}
        <div className="flex h-52 w-14 shrink-0 flex-col justify-between text-right text-xs font-medium tabular-nums text-slate-600">
          {ticks.map((t) => (
            <span key={t}>{formatAxisLabel(Math.round(axisMax * t))}</span>
          ))}
        </div>

        {/* Plot Area */}
        <div className="relative h-52 min-w-0 flex-1">
          {/* Crisp horizontal gridlines */}
          {ticks.map((t) => (
            <span
              key={t}
              className={`pointer-events-none absolute inset-x-0 border-t ${
                t === 0 ? "border-[#D8DBD8]" : "border-dashed border-[#ECEEEB]"
              }`}
              style={{ top: `${(1 - t) * 100}%` }}
            />
          ))}

          {/* Grouped Month Columns */}
          <div className="relative z-[1] flex h-full items-end">
            {months.map((m, i) => {
              const revPct = m.rev > 0 ? Math.max(3, (m.rev / axisMax) * 100) : 0;
              const expPct = m.exp > 0 ? Math.max(3, (m.exp / axisMax) * 100) : 0;
              const isFocus = i === activeIndex;
              return (
                <div
                  key={`${m.year}-${m.month}`}
                  className={`group relative flex h-full flex-1 flex-col justify-end px-0.5 sm:px-1 transition-colors rounded-t-md ${
                    isFocus ? "bg-[#F4F5F4]/90" : "hover:bg-[#F4F5F4]/70"
                  }`}
                  onMouseEnter={() => setHovered(i)}
                  onMouseLeave={() => setHovered(null)}
                  title={`Kỳ T${m.month}/${m.year}: Thu ${formatMoney(m.rev)} | Chi ${formatMoney(m.exp)}`}
                >
                  <div className="flex h-full w-full items-end justify-center gap-0.5 sm:gap-1 pb-px">
                    <div
                      className={`w-2 sm:w-3.5 rounded-t-[3px] transition-all duration-200 ${
                        m.rev > 0
                          ? isFocus
                            ? "bg-blue-700"
                            : "bg-blue-600/85 group-hover:bg-blue-600"
                          : "bg-transparent"
                      }`}
                      style={{ height: `${revPct}%` }}
                    />
                    <div
                      className={`w-2 sm:w-3.5 rounded-t-[3px] transition-all duration-200 ${
                        m.exp > 0
                          ? isFocus
                            ? "bg-rose-500"
                            : "bg-rose-400/80 group-hover:bg-rose-500"
                          : "bg-transparent"
                      }`}
                      style={{ height: `${expPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Floating Tooltip */}
          {tooltipMonth && hovered != null && (
            <div
              className="pointer-events-none absolute top-2 z-10 w-52 rounded-xl border border-[#D8DBD8] bg-white p-3 text-xs leading-5 shadow-[0_12px_28px_-6px_rgba(11,18,32,0.16)]"
              style={{
                left: `${((hovered + 0.5) / Math.max(1, months.length)) * 100}%`,
                transform: hovered > months.length / 2 ? "translateX(calc(-100% - 10px))" : "translateX(10px)",
              }}
            >
              <div className="font-semibold text-[#0B1220]">
                Kỳ T{tooltipMonth.month}/{tooltipMonth.year}
              </div>
              <div className="mt-1.5 space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <span className="h-2 w-2 rounded-sm bg-blue-600" />
                    Doanh thu
                  </span>
                  <span className="font-semibold tabular-nums text-[#0B1220]">
                    {formatMoney(tooltipMonth.rev)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <span className="h-2 w-2 rounded-sm bg-rose-400" />
                    Chi phí
                  </span>
                  <span className="font-semibold tabular-nums text-rose-700">
                    {formatMoney(tooltipMonth.exp)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-[#ECEEEB] pt-1">
                  <span className="font-medium text-slate-700">Ròng</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      tooltipMonth.profit >= 0 ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {tooltipMonth.profit > 0 ? "+" : ""}
                    {formatMoney(tooltipMonth.profit)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Perfectly synchronized X-Axis */}
      <div className="mt-2 flex gap-3">
        <span className="w-14 shrink-0" />
        <div className="flex min-w-0 flex-1">
          {months.map((m, i) => (
            <span
              key={`${m.year}-${m.month}`}
              className={`flex-1 text-center text-xs tabular-nums ${
                i === activeIndex ? "font-semibold text-[#0B1220]" : "font-medium text-slate-600"
              }`}
            >
              {m.label}
            </span>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="mt-4 flex items-center gap-5 border-t border-[#ECEEEB] pt-3.5 text-xs font-medium text-slate-600">
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
          Doanh thu thực thu
        </span>
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" />
          Chi phí vận hành
        </span>
      </div>
    </div>
  );
}

function Donut({
  segments,
  size,
  centerValue,
  centerLabel,
  compactCenter = false,
  strokeWidth = 10,
}: {
  segments: Array<{ value: number; color: string }>;
  size: number;
  centerValue: string;
  centerLabel: string;
  compactCenter?: boolean;
  strokeWidth?: number;
}) {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#ECEEEB" strokeWidth={strokeWidth} />
        {total > 0 &&
          segments.map((segment, i) => {
            const share = Math.max(0, segment.value) / total;
            const dash = share * circumference;
            const node = (
              <circle
                key={i}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-offset}
              />
            );
            offset += dash;
            return node;
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={`whitespace-nowrap font-semibold tabular-nums text-[#0B1220] ${
            compactCenter ? "text-[13px] leading-tight" : "text-2xl tracking-[-0.02em]"
          }`}
        >
          {centerValue}
        </span>
        <span className={`font-medium text-slate-600 ${compactCenter ? "mt-0.5 text-[10px]" : "mt-0.5 text-xs"}`}>
          {centerLabel}
        </span>
      </div>
    </div>
  );
}
