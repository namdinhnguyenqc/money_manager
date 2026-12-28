"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Droplets, Pencil, Plus, Trash2, X, Zap } from "lucide-react";
import {
  BoardingHouse,
  UtilityBalance,
  UtilityBill,
  UtilityKind,
  Wallet,
  deleteTransaction,
  formatMoney,
  loadBoardingHouses,
  loadUtilityBalance,
  loadWallets,
  recordUtilityBill,
  updateUtilityBill,
} from "@/lib/rentalOps";
import ConfirmDialog from "@/components/ops/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label, Select } from "@/components/ui/Input";
import SegmentedControl from "@/components/ui/SegmentedControl";
import MetricStrip from "@/components/ui/MetricStrip";
import PageHeader from "@/components/ui/PageHeader";
import PageContainer from "@/components/ui/PageContainer";

const KINDS: UtilityKind[] = ["electricity", "water"];
const UNIT: Record<UtilityKind, string> = { electricity: "kWh", water: "m³" };
const NAME: Record<UtilityKind, string> = { electricity: "Điện", water: "Nước" };
const PAYEE: Record<UtilityKind, string> = { electricity: "EVN", water: "công ty nước" };
const TINT: Record<UtilityKind, string> = {
  electricity: "bg-amber-50 text-amber-700",
  water: "bg-sky-50 text-sky-700",
};
// Chart series (validated categorical slots 1 and 2).
const SERIES = { revenue: "#257de0", expense: "#f47230" };

const fmtNum = (value: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value);
const fmtPct = (value: number) => `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value)}%`;
const profitTone = (value: number) => (value > 0 ? "text-emerald-700" : value < 0 ? "text-rose-700" : "text-slate-500");
const signed = (value: number) => (value > 0 ? `+${formatMoney(value)}` : formatMoney(value));
/** Axis / chart labels: 2,5tr · 850k */
const compactMoney = (value: number) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(abs / 1_000_000)}tr`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${abs}`;
};
/** A round axis maximum and its ticks. */
const niceScale = (max: number, steps = 4) => {
  if (max <= 0) return { top: 1, ticks: [0] };
  const raw = max / steps;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const top = step * Math.ceil(max / step);
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
};

const parseMoney = (text: string) => Number(String(text).replace(/\D/g, "")) || 0;
const formatMoneyInput = (text: string) => {
  const digits = String(text).replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return digits ? new Intl.NumberFormat("vi-VN").format(Number(digits)) : "";
};
const parseUsage = (text: string) => {
  const n = Number(String(text).trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

type Line = { amount: string; usage: string; existing: UtilityBill[] };
type Entry = {
  month: number;
  year: number;
  lines: Record<UtilityKind, Line>;
  facilityId: string;
  walletId: string;
  date: string;
  note: string;
};
type ChartView = "total" | UtilityKind;

export default function UtilitiesPage() {
  const { showToast } = useToast();
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const [year, setYear] = useState(currentYear);
  const [facilityId, setFacilityId] = useState("");
  const [data, setData] = useState<UtilityBalance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [houses, setHouses] = useState<BoardingHouse[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [chartView, setChartView] = useState<ChartView>("total");
  const [detailTab, setDetailTab] = useState<"months" | "bills">("months");
  const [confirmRemoveBill, setConfirmRemoveBill] = useState<UtilityBill | null>(null);
  const [removingBill, setRemovingBill] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const next = await loadUtilityBalance(year, facilityId || undefined);
      setData(next);
      return next;
    } catch (err: any) {
      setError(err?.message || "Không tải được số liệu điện nước.");
      return null;
    } finally {
      setLoading(false);
    }
  }, [year, facilityId]);

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    loadBoardingHouses().then(setHouses).catch(() => setHouses([]));
    loadWallets().then(setWallets).catch(() => setWallets([]));
  }, []);

  const houseName = (id: string | null) => houses.find((h) => String(h.id) === String(id))?.name ?? "";
  const months = useMemo(() => (Array.isArray(data?.months) ? data.months : []), [data?.months]);
  const bills = useMemo(() => (Array.isArray(data?.bills) ? data.bills : []), [data?.bills]);

  // Every month up to now (whole year for past years) plus any later month with figures.
  const lastMonth = year < currentYear ? 12 : year === currentYear ? currentMonth : 0;
  const rows = months
    .filter((m) => m.month <= lastMonth || m.electricity.revenue || m.electricity.expense || m.water.revenue || m.water.expense)
    .sort((a, b) => a.month - b.month);

  const billsOf = useCallback(
    (source: UtilityBill[], kind: UtilityKind, month: number, y: number) =>
      source.filter((b) => b.utility === kind && b.month === month && b.year === y),
    [],
  );

  // ── Analysis ─────────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const per = (k: UtilityKind) => {
      let revenue = 0, expense = 0, settledRevenue = 0, profit = 0, billedUsage = 0, paidUsage = 0, matchedBilled = 0;
      const missing: number[] = [];
      for (const m of rows) {
        const f = m[k];
        revenue += f.revenue;
        expense += f.expense;
        billedUsage += f.usage;
        if (f.expense > 0) {
          settledRevenue += f.revenue;
          profit += f.revenue - f.expense;
          if (f.expenseUsage > 0) {
            paidUsage += f.expenseUsage;
            matchedBilled += f.usage;
          }
        } else {
          missing.push(m.month);
        }
      }
      const withUsage = bills.filter((b) => b.utility === k && (b.usage ?? 0) > 0);
      const usagePaidBills = withUsage.reduce((s, b) => s + (b.usage ?? 0), 0);
      return {
        revenue,
        expense,
        settledRevenue,
        profit,
        margin: settledRevenue > 0 ? (profit / settledRevenue) * 100 : null,
        sellPrice: billedUsage > 0 ? revenue / billedUsage : null,
        costPrice: usagePaidBills > 0 ? withUsage.reduce((s, b) => s + b.amount, 0) / usagePaidBills : null,
        lossPct: paidUsage > 0 ? ((paidUsage - matchedBilled) / paidUsage) * 100 : null,
        lossUsage: paidUsage - matchedBilled,
        missing,
      };
    };
    const electricity = per("electricity");
    const water = per("water");
    const settledRevenue = electricity.settledRevenue + water.settledRevenue;
    const profit = electricity.profit + water.profit;
    const complete = rows.filter((m) => m.electricity.expense > 0 && m.water.expense > 0).length;
    return {
      electricity,
      water,
      profit,
      margin: settledRevenue > 0 ? (profit / settledRevenue) * 100 : null,
      complete,
      total: rows.length,
      missingCount: electricity.missing.length + water.missing.length,
      missingMonths: rows.filter((m) => !(m.electricity.expense > 0 && m.water.expense > 0)).map((m) => m.month),
    };
  }, [rows, bills]);

  // ── Entry (one month, both utilities) ────────────────────────────────────
  const buildEntry = (month: number, y: number, source: UtilityBill[], keep?: Partial<Entry>): Entry => {
    const line = (k: UtilityKind): Line => {
      const existing = billsOf(source, k, month, y);
      const usageSum = existing.reduce((s, b) => s + (b.usage ?? 0), 0);
      return {
        existing,
        amount: existing.length ? formatMoneyInput(String(Math.round(existing.reduce((s, b) => s + b.amount, 0)))) : "",
        usage: usageSum > 0 ? String(usageSum).replace(".", ",") : "",
      };
    };
    return {
      month,
      year: y,
      lines: { electricity: line("electricity"), water: line("water") },
      facilityId: keep?.facilityId ?? facilityId,
      walletId: keep?.walletId ?? wallets[0]?.id ?? "",
      date: keep?.date ?? now.toISOString().slice(0, 10),
      note: "",
    };
  };

  const focusFirstEmpty = () =>
    requestAnimationFrame(() => {
      const ids = ["amount-electricity", "amount-water"];
      const el = ids.map((id) => document.getElementById(id) as HTMLInputElement | null).find((x) => x && !x.value && !x.disabled);
      (el ?? (document.getElementById(ids[0]) as HTMLInputElement | null))?.focus();
    });

  const openMonth = (month?: number) => {
    setFormError("");
    const target = month ?? [...stats.missingMonths].sort((a, b) => b - a)[0] ?? (lastMonth || 12);
    setEntry(buildEntry(target, year, bills));
    focusFirstEmpty();
  };

  const switchMonth = (month: number, y = entry?.year ?? year) => {
    if (!entry) return;
    setFormError("");
    setEntry(buildEntry(month, y, y === year ? bills : [], entry));
    focusFirstEmpty();
  };

  const closeEntry = () => { if (!saving) setEntry(null); };

  useEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeEntry(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry, saving]);

  const nextMissingAfter = (month: number) => {
    const list = [...stats.missingMonths].filter((m) => m !== month).sort((a, b) => b - a);
    return list.find((m) => m < month) ?? list[0];
  };

  const save = async (continueNext: boolean) => {
    if (!entry) return;
    const missingKinds = KINDS.filter((k) => parseMoney(entry.lines[k].amount) <= 0);
    if (missingKinds.length) {
      setFormError(`Nhập đủ cả tiền điện và tiền nước của tháng ${entry.month} (còn thiếu: ${missingKinds.map((k) => NAME[k].toLowerCase()).join(", ")}).`);
      (document.getElementById(`amount-${missingKinds[0]}`) as HTMLInputElement | null)?.focus();
      return;
    }
    const needsWallet = KINDS.some((k) => entry.lines[k].existing.length === 0);
    if (needsWallet && !entry.walletId) return setFormError("Chọn ví đã dùng để trả.");

    setSaving(true);
    setFormError("");
    try {
      for (const k of KINDS) {
        const line = entry.lines[k];
        const amount = parseMoney(line.amount);
        const usage = parseUsage(line.usage) || null;
        if (line.existing.length === 0) {
          await recordUtilityBill({
            utility: k,
            month: entry.month,
            year: entry.year,
            amount,
            usage,
            facilityId: entry.facilityId || null,
            facilityName: houseName(entry.facilityId),
            walletId: entry.walletId,
            date: entry.date,
            note: entry.note.trim(),
          });
        } else if (line.existing.length === 1) {
          const bill = line.existing[0];
          if (Math.round(bill.amount) !== amount || (bill.usage ?? null) !== usage) {
            await updateUtilityBill(bill, { amount, usage, month: entry.month, year: entry.year });
          }
        } else {
          // Several payments this month: the field shows their total; the
          // difference goes onto the latest payment so the total matches.
          const total = Math.round(line.existing.reduce((s, b) => s + b.amount, 0));
          const usageTotal = line.existing.reduce((s, b) => s + (b.usage ?? 0), 0);
          const target = [...line.existing].sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
          const nextAmount = Math.round(target.amount) + (amount - total);
          const nextUsage = usage === null ? target.usage ?? null : Math.max(0, (target.usage ?? 0) + (usage - usageTotal)) || null;
          if (nextAmount <= 0) {
            throw new Error(`Tiền ${NAME[k].toLowerCase()} tháng ${entry.month} gồm ${line.existing.length} khoản. Muốn giảm nhiều hơn vậy, hãy xóa bớt khoản ở danh sách “Khoản đã trả”.`);
          }
          if (nextAmount !== Math.round(target.amount) || nextUsage !== (target.usage ?? null)) {
            await updateUtilityBill(target, { amount: nextAmount, usage: nextUsage, month: entry.month, year: entry.year });
          }
        }
      }
      showToast(`Đã lưu điện nước tháng ${entry.month}/${entry.year}.`, "success");
      if (entry.year !== year) {
        setEntry(null);
        setYear(entry.year);
        return;
      }
      const fresh = await reload();
      const next = continueNext ? nextMissingAfter(entry.month) : undefined;
      if (next && fresh) {
        setEntry(buildEntry(next, year, fresh.bills ?? [], entry));
        focusFirstEmpty();
      } else {
        setEntry(null);
      }
    } catch (err: any) {
      setFormError(err?.message || "Không lưu được.");
    } finally {
      setSaving(false);
    }
  };

  const executeRemoveBill = async () => {
    if (!confirmRemoveBill) return;
    setRemovingBill(true);
    try {
      await deleteTransaction(confirmRemoveBill.id);
      setConfirmRemoveBill(null);
      setEntry(null);
      showToast("Đã xóa khoản chi và hoàn lại số dư ví.", "success");
      reload();
    } catch (err: any) {
      showToast(err?.message || "Không xóa được.", "error");
    } finally {
      setRemovingBill(false);
    }
  };

  const years = useMemo(() => {
    const list: number[] = [];
    for (let y = currentYear; y >= currentYear - 4; y -= 1) list.push(y);
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const monthOf = (mo: number) => months.find((m) => m.month === mo);
  const entryMonthFigures = entry && entry.year === year ? monthOf(entry.month) : undefined;
  const canContinue = Boolean(entry && entry.year === year && nextMissingAfter(entry.month) !== undefined);

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Cân đối điện nước"
        description="Tiền điện, nước thu của khách so với hóa đơn trả EVN và công ty nước — lời hay lỗ từng tháng."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Năm" className="w-28" value={String(year)} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>Năm {y}</option>)}
            </Select>
            {houses.length > 1 && (
              <Select aria-label="Cơ sở" className="w-44" value={facilityId} onChange={(e) => setFacilityId(e.target.value)}>
                <option value="">Tất cả cơ sở</option>
                {houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </Select>
            )}
            <Button
              type="button"
              variant="soft-primary"
              size="md"
              onClick={() => window.dispatchEvent(new Event("trocare-open-monthly-cost-modal"))}
            >
              Chốt chi phí tháng
            </Button>
            <Button size="md" icon={<Plus size={15} />} onClick={() => openMonth()}>Nhập hóa đơn tháng</Button>
          </div>
        }
      />

      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</div>}

      {/* ── KPI strip (same pattern as Hóa đơn / Thu tiền) ─────────────── */}
      <MetricStrip
        className="mb-4"
        items={[
          {
            label: "Thu của khách",
            value: loading ? "…" : formatMoney(stats.electricity.revenue + stats.water.revenue),
            hint: `Điện + nước · năm ${year}`,
            tone: "primary",
          },
          {
            label: "Đã trả EVN + nước",
            value: loading ? "…" : formatMoney(stats.electricity.expense + stats.water.expense),
            hint: stats.missingMonths.length ? `Còn ${stats.missingMonths.length} tháng chưa nhập đủ` : "Đã nhập đủ các tháng",
            tone: stats.missingMonths.length ? "warning" : "default",
          },
          {
            label: "Lời / lỗ",
            value: loading ? "…" : stats.margin === null ? "Chưa tính" : signed(stats.profit),
            hint: "Chỉ tính tháng đã nhập tiền trả",
            tone: stats.profit < 0 ? "danger" : "success",
            delta: stats.margin === null ? undefined : { label: `Biên ${fmtPct(stats.margin)}`, tone: stats.profit >= 0 ? "positive" : "negative" },
          },
          {
            label: "Tháng đã nhập đủ",
            value: loading ? "…" : `${stats.complete}/${stats.total}`,
            hint: "Cả tiền điện và tiền nước",
            tone: stats.total && stats.complete === stats.total ? "success" : "warning",
            progress: stats.total ? Math.round((stats.complete / stats.total) * 100) : 0,
          },
        ]}
      />

      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        {/* ── Trend ───────────────────────────────────────────────────────── */}
        <Card className="p-5 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Thu và chi điện nước theo tháng</h2>
              <p className="text-xs text-slate-500">Bấm vào một tháng để nhập hoặc sửa hóa đơn.</p>
            </div>
            <SegmentedControl
              size="sm"
              ariaLabel="Chọn số liệu"
              value={chartView}
              onChange={(v) => setChartView(v as ChartView)}
              options={[
                { value: "total", label: "Tổng" },
                { value: "electricity", label: "Điện", icon: <Zap size={13} /> },
                { value: "water", label: "Nước", icon: <Droplets size={13} /> },
              ]}
            />
          </div>
          {loading ? (
            <div className="h-72 animate-pulse rounded-xl bg-slate-50" />
          ) : rows.length === 0 ? (
            <div className="py-20 text-center text-sm text-slate-400">Năm {year} chưa có số liệu điện nước.</div>
          ) : (
            <MonthlyChart rows={rows} view={chartView} onPick={openMonth} />
          )}
        </Card>

        <div className="grid gap-4">
          {/* ── Electricity vs water ─────────────────────────────────────── */}
          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold text-slate-900">Điện và nước</h2>
            <div className="divide-y divide-slate-100">
              {KINDS.map((k) => {
                const s = stats[k];
                const costRatio = s.settledRevenue > 0 ? Math.min(100, ((s.settledRevenue - s.profit) / s.settledRevenue) * 100) : 0;
                return (
                  <div key={k} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-2">
                      <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${TINT[k]}`}>
                        {k === "electricity" ? <Zap size={14} /> : <Droplets size={14} />}
                      </span>
                      <span className="text-sm font-semibold text-slate-800">{NAME[k]}</span>
                      <span className={`ml-auto text-sm font-semibold tabular-nums ${s.margin === null ? "text-slate-400" : profitTone(s.profit)}`}>
                        {loading ? "…" : s.margin === null ? "Chưa nhập" : signed(s.profit)}
                      </span>
                    </div>
                    <div className="mt-2.5 h-2 overflow-hidden rounded-full" style={{ background: `${SERIES.revenue}26` }} aria-hidden>
                      <div className="h-full rounded-full" style={{ width: `${costRatio}%`, background: SERIES.expense }} />
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                      <span>Chi phí {s.margin === null ? "—" : fmtPct(costRatio)} tiền thu</span>
                      {s.margin !== null && <span className={`font-semibold ${profitTone(s.profit)}`}>Biên {fmtPct(s.margin)}</span>}
                    </div>
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <dt className="text-slate-500">Giá thu/{UNIT[k]}</dt>
                        <dd className="font-semibold tabular-nums text-slate-900">{s.sellPrice === null ? "—" : formatMoney(Math.round(s.sellPrice))}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Giá trả/{UNIT[k]}</dt>
                        <dd className="font-semibold tabular-nums text-slate-900">{s.costPrice === null ? <span className="font-normal text-slate-400">—</span> : formatMoney(Math.round(s.costPrice))}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Hao hụt</dt>
                        <dd className={`font-semibold tabular-nums ${s.lossPct !== null && s.lossUsage > 0 ? "text-rose-700" : "text-slate-900"}`}>
                          {s.lossPct === null ? "—" : s.lossUsage > 0 ? `${fmtNum(s.lossUsage)} ${UNIT[k]}` : "0"}
                        </dd>
                      </div>
                    </dl>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* ── 12-month entry calendar ──────────────────────────────────── */}
          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Hóa đơn {year}</h2>
              <div className="flex items-center gap-2.5 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" />Đủ</span>
                <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber-400" />Thiếu</span>
                <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-slate-300" />Chưa</span>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((mo) => {
                const row = monthOf(mo);
                const future = mo > lastMonth && !row;
                const n = row ? KINDS.filter((k) => row[k].expense > 0).length : 0;
                const tone = future
                  ? "border-slate-100 bg-white text-slate-300"
                  : n === 2
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : n === 1
                  ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100";
                return (
                  <button
                    key={mo}
                    type="button"
                    disabled={future || loading}
                    onClick={() => openMonth(mo)}
                    title={future ? "Chưa tới" : n === 2 ? "Đã nhập đủ — bấm để sửa" : n === 1 ? "Mới nhập 1 khoản" : "Chưa nhập"}
                    className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors disabled:cursor-default ${tone}`}
                  >
                    T{mo}
                  </button>
                );
              })}
            </div>
            {!loading && stats.missingMonths.length > 0 && (
              <Button type="button" variant="soft-primary" size="sm" className="mt-3 w-full" icon={<Plus size={14} />} onClick={() => openMonth()}>
                Nhập {stats.missingMonths.length} tháng còn thiếu
              </Button>
            )}
          </Card>
        </div>
      </div>

      {/* ── Details: by month / payments ─────────────────────────────────── */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <SegmentedControl
            size="sm"
            ariaLabel="Chọn bảng chi tiết"
            value={detailTab}
            onChange={(v) => setDetailTab(v as "months" | "bills")}
            options={[
              { value: "months", label: "Chi tiết theo tháng" },
              { value: "bills", label: `Khoản đã trả (${bills.length})` },
            ]}
          />
          <p className="text-xs text-slate-500">
            {detailTab === "months"
              ? "Bấm “Nhập” / “Sửa” để nhập cả điện và nước của tháng."
              : <>Gồm khoản nhập ở đây và khoản “tiền điện”, “tiền nước” trong <Link href="/owner/transactions" className="font-semibold text-blue-700 hover:underline">Sổ thu chi</Link>.</>}
          </p>
        </div>
        {detailTab === "months" ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] whitespace-nowrap text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th rowSpan={2} className="px-4 py-2 text-left">Tháng</th>
                <th colSpan={3} className="border-l border-slate-200 px-4 py-2 text-center text-amber-700">Điện</th>
                <th colSpan={3} className="border-l border-slate-200 px-4 py-2 text-center text-sky-700">Nước</th>
                <th rowSpan={2} className="border-l border-slate-200 px-4 py-2 text-right">Tổng lời / lỗ</th>
                <th rowSpan={2} className="px-2 py-2" />
              </tr>
              <tr>
                {KINDS.map((u) => (
                  <React.Fragment key={u}>
                    <th className="border-l border-slate-200 px-4 py-2 text-right">Thu của khách</th>
                    <th className="px-4 py-2 text-right">Đã trả</th>
                    <th className="px-4 py-2 text-right">Lời / lỗ</th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-400">Đang tải…</td></tr>}
              {!loading && [...rows].reverse().map((row) => {
                const entered = KINDS.filter((k) => row[k].expense > 0);
                const rowProfit = entered.reduce((sum, k) => sum + row[k].revenue - row[k].expense, 0);
                const status = entered.length === 2 ? "done" : entered.length === 1 ? "partial" : "todo";
                return (
                  <tr key={row.month} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">Tháng {row.month}</div>
                      <span className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${status === "done" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                        {status === "done" ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
                        {status === "done" ? "Đã nhập đủ" : status === "partial" ? "Nhập thiếu" : "Chưa nhập"}
                      </span>
                    </td>
                    {KINDS.map((u) => {
                      const f = row[u];
                      return (
                        <React.Fragment key={u}>
                          <td className="border-l border-slate-100 px-4 py-3 text-right tabular-nums">
                            {f.revenue > 0 ? (
                              <>
                                <div className="font-semibold text-slate-900">{formatMoney(f.revenue)}</div>
                                {f.usage > 0 && <div className="text-xs text-slate-500">{fmtNum(f.usage)} {UNIT[u]}</div>}
                              </>
                            ) : (
                              <span className="text-xs text-slate-400">Chưa có hóa đơn</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {f.expense > 0 ? (
                              <>
                                <div className="font-semibold text-slate-900">{formatMoney(f.expense)}</div>
                                {f.expenseUsage > 0 && <div className="text-xs text-slate-500">{fmtNum(f.expenseUsage)} {UNIT[u]}</div>}
                              </>
                            ) : (
                              <span className="text-xs font-semibold text-amber-700">Chưa nhập</span>
                            )}
                          </td>
                          <td className={`px-4 py-3 text-right font-semibold tabular-nums ${f.expense > 0 ? profitTone(f.profit) : "text-slate-300"}`}>
                            {f.expense > 0 ? signed(f.profit) : "—"}
                            {f.expense > 0 && f.expenseUsage > 0 && f.usage > 0 && f.expenseUsage > f.usage && (
                              <div className="text-xs font-medium text-rose-600">Hao hụt {fmtNum(f.expenseUsage - f.usage)} {UNIT[u]}</div>
                            )}
                          </td>
                        </React.Fragment>
                      );
                    })}
                    <td className={`border-l border-slate-100 px-4 py-3 text-right text-base font-semibold tabular-nums ${entered.length ? profitTone(rowProfit) : "text-slate-300"}`}>
                      {entered.length ? signed(rowProfit) : "—"}
                      {entered.length === 1 && <div className="text-xs font-medium text-amber-700">chỉ tính {NAME[entered[0]].toLowerCase()}</div>}
                    </td>
                    <td className="px-2 py-3 text-right">
                      <Button
                        type="button"
                        size="xs"
                        variant={status === "done" ? "ghost" : "soft-primary"}
                        icon={status === "done" ? <Pencil size={13} /> : <Plus size={13} />}
                        onClick={() => openMonth(row.month)}
                      >
                        {status === "done" ? "Sửa" : "Nhập"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {!loading && rows.length > 0 && (
              <tfoot className="bg-slate-50 font-semibold">
                <tr>
                  <td className="px-4 py-3 text-slate-900">Cả năm</td>
                  {KINDS.map((u) => (
                    <React.Fragment key={u}>
                      <td className="border-l border-slate-200 px-4 py-3 text-right tabular-nums">{formatMoney(stats[u].revenue)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatMoney(stats[u].expense)}</td>
                      <td className={`px-4 py-3 text-right tabular-nums ${profitTone(stats[u].profit)}`}>{signed(stats[u].profit)}</td>
                    </React.Fragment>
                  ))}
                  <td className={`border-l border-slate-200 px-4 py-3 text-right text-base tabular-nums ${profitTone(stats.profit)}`}>{signed(stats.profit)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        ) : (
        <div className="divide-y divide-slate-100">
          {!loading && bills.length === 0 && <div className="px-5 py-8 text-center text-sm text-slate-400">Chưa có khoản nào.</div>}
          {bills.map((bill) => (
            <div key={bill.id} className="flex items-center gap-4 px-5 py-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TINT[bill.utility]}`}>
                {bill.utility === "electricity" ? <Zap size={16} /> : <Droplets size={16} />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-slate-900">{bill.description || `Tiền ${NAME[bill.utility].toLowerCase()} tháng ${bill.month}/${bill.year}`}</div>
                <div className="text-xs text-slate-500">
                  Kỳ tháng {bill.month}/{bill.year} · trả ngày {bill.date ? bill.date.split("-").reverse().join("/") : "-"}
                  {bill.walletName ? ` · ${bill.walletName}` : ""}
                  {bill.facilityId ? ` · ${houseName(bill.facilityId)}` : ""}
                  {bill.usage ? ` · ${fmtNum(bill.usage)} ${UNIT[bill.utility]}` : ""}
                  {bill.source === "matched" ? " · từ Sổ thu chi" : ""}
                </div>
              </div>
              <div className="text-right text-sm font-semibold tabular-nums text-rose-700">− {formatMoney(bill.amount)}</div>
              <Button type="button" variant="ghost" size="xs" aria-label="Sửa" title="Sửa tháng này" onClick={() => openMonth(bill.month)} className="h-8 w-8 px-0 text-slate-500">
                <Pencil size={15} />
              </Button>
              <Button type="button" variant="danger-ghost" size="xs" aria-label="Xóa" title="Xóa" onClick={() => setConfirmRemoveBill(bill)} className="h-8 w-8 px-0">
                <Trash2 size={15} />
              </Button>
            </div>
          ))}
        </div>
        )}
      </Card>

      {/* ── Entry dialog: one month, electricity AND water ───────────────── */}
      {entry && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 backdrop-blur-sm animate-in fade-in duration-200 sm:items-center sm:p-4"
          role="presentation"
          onMouseDown={(e) => { if (e.target === e.currentTarget) closeEntry(); }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="utility-entry-title" className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
            <form onSubmit={(e) => { e.preventDefault(); save(canContinue); }} className="p-5 sm:p-6">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 id="utility-entry-title" className="text-lg font-semibold text-slate-900">Hóa đơn điện nước tháng {entry.month}/{entry.year}</h2>
                  <p className="text-xs text-slate-500">Nhập cả tiền điện và tiền nước bạn đã trả trong tháng. Khoản mới được ghi vào Sổ thu chi và trừ vào ví.</p>
                </div>
                <Button type="button" variant="ghost" size="xs" aria-label="Đóng" onClick={closeEntry} className="h-8 w-8 px-0 text-slate-400"><X size={18} /></Button>
              </div>

              <div className="mb-1 flex items-center justify-between">
                <Label>Tháng</Label>
                <Select aria-label="Năm của hóa đơn" className="h-8 w-24 py-0 text-xs" value={String(entry.year)} onChange={(e) => switchMonth(entry.month, Number(e.target.value))}>
                  {years.map((y) => <option key={y} value={y}>{y}</option>)}
                </Select>
              </div>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((mo) => {
                  const active = entry.month === mo;
                  const m = entry.year === year ? monthOf(mo) : undefined;
                  const both = Boolean(m && m.electricity.expense > 0 && m.water.expense > 0);
                  const one = Boolean(m && (m.electricity.expense > 0 || m.water.expense > 0));
                  const future = entry.year === currentYear && mo > currentMonth;
                  return (
                    <Button
                      key={mo}
                      type="button"
                      variant={active ? "primary" : "outline"}
                      size="md"
                      onClick={() => switchMonth(mo)}
                      aria-pressed={active}
                      aria-label={`Tháng ${mo}${m ? (both ? ", đã nhập đủ" : one ? ", nhập thiếu" : ", chưa nhập") : ""}`}
                      className={`relative h-10 px-0 font-semibold ${
                        !active && future
                          ? "!text-slate-300"
                          : !active
                            ? "hover:!border-blue-300 hover:!bg-blue-50"
                            : ""
                      }`}
                    >
                      T{mo}
                      {m && !future && (
                        <span className={`absolute bottom-1 h-1.5 w-1.5 rounded-full ${both ? "bg-emerald-500" : one ? "bg-amber-400" : active ? "bg-white/70" : "bg-slate-300"}`} />
                      )}
                    </Button>
                  );
                })}
              </div>
              {entry.year === year && (
                <p className="mt-1.5 text-[11px] text-slate-500">
                  <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" />đủ
                  <span className="ml-3 mr-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" />thiếu
                  <span className="ml-3 mr-1 inline-block h-1.5 w-1.5 rounded-full bg-slate-300 align-middle" />chưa nhập
                </p>
              )}

              {formError && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{formError}</div>}

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {KINDS.map((k) => {
                  const line = entry.lines[k];
                  const f = entryMonthFigures?.[k];
                  const amount = parseMoney(line.amount);
                  const usage = parseUsage(line.usage);
                  const profit = (f?.revenue ?? 0) - amount;
                  return (
                    <div key={k} className="rounded-xl border border-slate-200 p-4">
                      <div className="mb-3 flex items-center gap-2">
                        <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${TINT[k]}`}>
                          {k === "electricity" ? <Zap size={14} /> : <Droplets size={14} />}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">Tiền {NAME[k].toLowerCase()}</span>
                        <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${line.existing.length ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                          {line.existing.length ? "Đã nhập · sửa được" : "Chưa nhập"}
                        </span>
                      </div>
                      <Label htmlFor={`amount-${k}`}>Đã trả {PAYEE[k]} <span className="text-rose-600">*</span></Label>
                      <div className="relative">
                        <Input
                          id={`amount-${k}`}
                          inputMode="numeric"
                          autoComplete="off"
                          value={line.amount}
                          onChange={(e) => setEntry({ ...entry, lines: { ...entry.lines, [k]: { ...line, amount: formatMoneyInput(e.target.value) } } })}
                          placeholder={k === "electricity" ? "VD: 1.638.347" : "VD: 368.232"}
                          className="pr-8 text-lg font-semibold tabular-nums"
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">đ</span>
                      </div>
                      {line.existing.length > 1 && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Tổng của {line.existing.length} khoản trong tháng. Phần thay đổi được cập nhật vào khoản trả gần nhất.
                        </p>
                      )}
                      <div className="mt-3">
                        <Label htmlFor={`usage-${k}`}>Số {UNIT[k]} trên hóa đơn <span className="font-normal text-slate-400">(không bắt buộc)</span></Label>
                        <Input
                          id={`usage-${k}`}
                          inputMode="decimal"
                          autoComplete="off"
                          value={line.usage}
                          onChange={(e) => setEntry({ ...entry, lines: { ...entry.lines, [k]: { ...line, usage: e.target.value.replace(/[^\d.,]/g, "") } } })}
                          placeholder={k === "electricity" ? "VD: 420" : "VD: 35"}
                          className="tabular-nums"
                        />
                      </div>
                      <dl className="mt-3 space-y-1 rounded-lg bg-slate-50 p-2.5 text-xs">
                        <div className="flex justify-between">
                          <dt className="text-slate-500">Thu của khách</dt>
                          <dd className="font-semibold tabular-nums text-slate-900">{f && f.revenue > 0 ? formatMoney(f.revenue) : "Chưa có hóa đơn"}</dd>
                        </div>
                        <div className="flex justify-between border-t border-slate-200 pt-1">
                          <dt className="font-semibold text-slate-700">Lời / lỗ</dt>
                          <dd className={`font-semibold tabular-nums ${amount > 0 ? profitTone(profit) : "text-slate-400"}`}>{amount > 0 && f ? signed(profit) : "—"}</dd>
                        </div>
                        {amount > 0 && usage > 0 && (
                          <div className="text-[11px] text-slate-500">
                            Giá trả {formatMoney(Math.round(amount / usage))}/{UNIT[k]}
                            {f && f.usage > 0 && usage > f.usage && <span className="font-semibold text-rose-600"> · hao hụt {fmtNum(usage - f.usage)} {UNIT[k]}</span>}
                          </div>
                        )}
                      </dl>
                    </div>
                  );
                })}
              </div>

              {(() => {
                const total = KINDS.reduce((s, k) => s + parseMoney(entry.lines[k].amount), 0);
                const revenue = KINDS.reduce((s, k) => s + (entryMonthFigures?.[k].revenue ?? 0), 0);
                const both = KINDS.every((k) => parseMoney(entry.lines[k].amount) > 0);
                return (
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3">
                    <div className="text-sm">
                      <div className="font-semibold text-slate-800">Tổng tháng {entry.month}</div>
                      <div className="text-xs text-slate-500 tabular-nums">Thu {formatMoney(revenue)} · trả {formatMoney(total)}</div>
                    </div>
                    <div className={`text-xl font-semibold tabular-nums ${!both ? "text-sm text-slate-400" : profitTone(revenue - total)}`}>
                      {both && entryMonthFigures ? signed(revenue - total) : "Nhập đủ 2 khoản"}
                    </div>
                  </div>
                );
              })()}

              {KINDS.some((k) => entry.lines[k].existing.length === 0) && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>Trả từ ví</Label>
                    <Select value={entry.walletId} onChange={(e) => setEntry({ ...entry, walletId: e.target.value })}>
                      {wallets.length === 0 && <option value="">Chưa có ví</option>}
                      {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </Select>
                  </div>
                  <div>
                    <Label>Ngày trả</Label>
                    <Input type="date" value={entry.date} onChange={(e) => setEntry({ ...entry, date: e.target.value })} />
                  </div>
                  {houses.length > 1 && (
                    <div>
                      <Label>Cơ sở</Label>
                      <Select value={entry.facilityId} onChange={(e) => setEntry({ ...entry, facilityId: e.target.value })}>
                        <option value="">Chung (không theo cơ sở)</option>
                        {houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                      </Select>
                    </div>
                  )}
                  <div className={houses.length > 1 ? "" : "sm:col-span-2"}>
                    <Label>Ghi chú <span className="font-normal text-slate-400">(không bắt buộc)</span></Label>
                    <Input value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} placeholder="VD: mã KH PE0400..." />
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="hidden text-xs text-slate-400 sm:block">Enter để lưu · Esc để đóng</span>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <Button type="button" variant="outline" onClick={closeEntry} disabled={saving}>Hủy</Button>
                  {canContinue ? (
                    <>
                      <Button type="button" variant="outline" disabled={saving} onClick={() => save(false)}>Lưu & đóng</Button>
                      <Button type="submit" loading={saving}>Lưu & sang tháng thiếu tiếp</Button>
                    </>
                  ) : (
                    <Button type="submit" loading={saving}>Lưu</Button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmRemoveBill && (
        <ConfirmDialog
          title="Xóa khoản điện/nước đã trả?"
          description={`Xóa khoản ${formatMoney(confirmRemoveBill.amount)} tiền ${NAME[confirmRemoveBill.utility].toLowerCase()} tháng ${confirmRemoveBill.month}/${confirmRemoveBill.year}? Khoản chi trong Sổ thu chi bị xóa và số dư ví được hoàn lại.`}
          isLoading={removingBill}
          onConfirm={executeRemoveBill}
          onCancel={() => setConfirmRemoveBill(null)}
        />
      )}
    </PageContainer>
  );
}

// ── Charts ─────────────────────────────────────────────────────────────────

type MonthRow = UtilityBalance["months"][number];

function MonthlyChart({ rows, view, onPick }: { rows: MonthRow[]; view: ChartView; onPick: (month: number) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const kinds: UtilityKind[] = view === "total" ? KINDS : [view];
  const points = rows.map((m) => {
    const revenue = kinds.reduce((s, k) => s + m[k].revenue, 0);
    const expense = kinds.reduce((s, k) => s + m[k].expense, 0);
    const enteredKinds = kinds.filter((k) => m[k].expense > 0);
    const complete = enteredKinds.length === kinds.length;
    const profit = enteredKinds.reduce((s, k) => s + m[k].revenue - m[k].expense, 0);
    const usage = view === "total" ? 0 : m[view].usage;
    return { month: m.month, revenue, expense, complete, partial: enteredKinds.length > 0 && !complete, profit, hasProfit: enteredKinds.length > 0, usage };
  });
  const scale = niceScale(Math.max(...points.map((p) => Math.max(p.revenue, p.expense)), 1));
  const PLOT = 240;
  const payee = view === "water" ? "công ty nước" : view === "electricity" ? "EVN" : "EVN + nước";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES.revenue }} />Thu của khách</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES.expense }} />Đã trả {payee}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-dashed" style={{ borderColor: SERIES.expense }} />Chưa nhập</span>
      </div>

      <div className="flex">
        <div className="relative w-12 shrink-0" style={{ height: PLOT }}>
          {scale.ticks.map((t) => (
            <span key={t} className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-slate-400" style={{ top: PLOT - (t / scale.top) * PLOT }}>
              {compactMoney(t)}
            </span>
          ))}
        </div>
        <div className="relative flex-1" style={{ height: PLOT }}>
          {scale.ticks.map((t) => (
            <div key={t} className={`absolute inset-x-0 ${t === 0 ? "border-t border-slate-300" : "border-t border-dashed border-slate-100"}`} style={{ top: PLOT - (t / scale.top) * PLOT }} />
          ))}
          <div className="absolute inset-0 flex">
            {points.map((p) => {
              const revH = (p.revenue / scale.top) * PLOT;
              const expH = (p.expense / scale.top) * PLOT;
              const active = hover === p.month;
              return (
                <button
                  key={p.month}
                  type="button"
                  onClick={() => onPick(p.month)}
                  onMouseEnter={() => setHover(p.month)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(p.month)}
                  onBlur={() => setHover(null)}
                  aria-label={`Tháng ${p.month}: thu ${formatMoney(p.revenue)}, đã trả ${p.expense > 0 ? formatMoney(p.expense) : "chưa nhập"}`}
                  className={`relative flex h-full flex-1 items-end justify-center gap-[3px] rounded-lg transition-colors ${active ? "bg-slate-50" : ""}`}
                >
                  <span className="w-[clamp(8px,26%,20px)] rounded-t-[4px]" style={{ height: Math.max(revH, p.revenue > 0 ? 2 : 0), background: SERIES.revenue }} />
                  {p.expense > 0 && !p.partial ? (
                    <span className="w-[clamp(8px,26%,20px)] rounded-t-[4px]" style={{ height: Math.max(expH, 2), background: SERIES.expense }} />
                  ) : (
                    <span
                      className="w-[clamp(8px,26%,20px)] rounded-t-[4px] border border-dashed border-b-0"
                      style={{ height: Math.max(expH, Math.min(revH, 28), 14), borderColor: SERIES.expense, background: p.partial ? `${SERIES.expense}55` : "transparent" }}
                    />
                  )}
                  {active && (
                    <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 w-52 -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-3 text-left text-xs shadow-lg">
                      <span className="mb-1.5 block font-semibold text-slate-900">Tháng {p.month}</span>
                      <span className="flex justify-between gap-2"><span className="inline-flex items-center gap-1.5 text-slate-500"><i className="h-2 w-2 rounded-sm" style={{ background: SERIES.revenue }} />Thu</span><span className="font-semibold tabular-nums text-slate-900">{formatMoney(p.revenue)}</span></span>
                      <span className="flex justify-between gap-2"><span className="inline-flex items-center gap-1.5 text-slate-500"><i className="h-2 w-2 rounded-sm" style={{ background: SERIES.expense }} />Đã trả</span><span className="font-semibold tabular-nums text-slate-900">{p.expense > 0 ? formatMoney(p.expense) : "Chưa nhập"}</span></span>
                      {p.usage > 0 && <span className="flex justify-between gap-2"><span className="text-slate-500">Đã tính khách</span><span className="tabular-nums text-slate-700">{fmtNum(p.usage)} {view === "electricity" ? "kWh" : "m³"}</span></span>}
                      <span className="mt-1 flex justify-between gap-2 border-t border-slate-100 pt-1"><span className="font-semibold text-slate-700">Lời / lỗ</span><span className={`font-semibold tabular-nums ${p.hasProfit ? profitTone(p.profit) : "text-slate-400"}`}>{p.hasProfit ? signed(p.profit) : "—"}</span></span>
                      {p.partial && <span className="mt-1 block text-[11px] text-amber-700">Mới nhập 1 trong 2 khoản</span>}
                      <span className="mt-1 block text-[11px] text-blue-600">Bấm để {p.complete ? "sửa" : "nhập"}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Month labels + profit per month as direct labels (no second axis) */}
      <div className="ml-12 flex border-t border-slate-100">
        {points.map((p) => (
          <button
            key={p.month}
            type="button"
            tabIndex={-1}
            onClick={() => onPick(p.month)}
            onMouseEnter={() => setHover(p.month)}
            onMouseLeave={() => setHover(null)}
            className="flex flex-1 flex-col items-center gap-1 pt-2"
          >
            <span className={`text-[11px] tabular-nums ${hover === p.month ? "font-semibold text-slate-900" : "text-slate-500"}`}>T{p.month}</span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                !p.hasProfit ? "text-slate-300" : p.profit >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
              } ${p.partial ? "opacity-60" : ""}`}
            >
              {p.hasProfit ? `${p.profit > 0 ? "+" : ""}${compactMoney(p.profit)}` : "—"}
            </span>
          </button>
        ))}
      </div>
      <p className="ml-12 mt-2 text-[11px] text-slate-400">Dòng dưới: lời / lỗ từng tháng. Nhãn mờ: mới nhập 1 trong 2 khoản.</p>
    </div>
  );
}
