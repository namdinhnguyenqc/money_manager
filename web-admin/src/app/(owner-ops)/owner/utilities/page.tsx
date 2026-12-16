"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Droplets, Plus, Scale, Trash2, X, Zap } from "lucide-react";
import {
  BoardingHouse,
  UtilityBalance,
  UtilityBill,
  UtilityFigures,
  UtilityKind,
  Wallet,
  deleteTransaction,
  formatMoney,
  loadBoardingHouses,
  loadUtilityBalance,
  loadWallets,
  recordUtilityBill,
} from "@/lib/rentalOps";
import ConfirmDialog from "@/components/ops/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label, Select } from "@/components/ui/Input";
import MetricStrip from "@/components/ui/MetricStrip";
import SegmentedControl from "@/components/ui/SegmentedControl";
import PageHeader from "@/components/ui/PageHeader";
import PageContainer from "@/components/ui/PageContainer";

const UNIT: Record<UtilityKind, string> = { electricity: "kWh", water: "m³" };
const NAME: Record<UtilityKind, string> = { electricity: "Điện", water: "Nước" };

const fmtNum = (value: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value);
const profitTone = (value: number) => (value > 0 ? "text-emerald-700" : value < 0 ? "text-rose-700" : "text-slate-500");
const signed = (value: number) => (value > 0 ? `+${formatMoney(value)}` : formatMoney(value));

type BillForm = {
  utility: UtilityKind;
  month: number;
  year: number;
  amount: string;
  usage: string;
  facilityId: string;
  walletId: string;
  date: string;
  note: string;
};

export default function UtilitiesPage() {
  const { showToast } = useToast();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [facilityId, setFacilityId] = useState("");
  const [data, setData] = useState<UtilityBalance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [houses, setHouses] = useState<BoardingHouse[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [form, setForm] = useState<BillForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const formRef = useRef<HTMLDivElement>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await loadUtilityBalance(year, facilityId || undefined));
    } catch (err: any) {
      setError(err?.message || "Không tải được số liệu điện nước.");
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

  const openForm = (utility: UtilityKind = "electricity", month?: number) => {
    const lastMonth = now.getMonth() === 0 ? 12 : now.getMonth();
    setFormError("");
    setForm({
      utility,
      month: month ?? (year === now.getFullYear() ? lastMonth : 12),
      year,
      amount: "",
      usage: "",
      facilityId,
      walletId: wallets[0]?.id ?? "",
      date: now.toISOString().slice(0, 10),
      note: "",
    });
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const amount = Number(form.amount);
    if (!amount || amount <= 0) return setFormError("Nhập số tiền bạn đã trả.");
    if (!form.walletId) return setFormError("Chọn ví trả tiền.");
    setSaving(true);
    setFormError("");
    try {
      await recordUtilityBill({
        utility: form.utility,
        month: form.month,
        year: form.year,
        amount,
        usage: form.usage === "" ? null : Number(form.usage),
        facilityId: form.facilityId || null,
        facilityName: houseName(form.facilityId),
        walletId: form.walletId,
        date: form.date,
        note: form.note.trim(),
      });
      showToast(`Đã ghi ${form.utility === "electricity" ? "tiền điện" : "tiền nước"} tháng ${form.month}/${form.year}.`, "success");
      setForm(null);
      if (form.year !== year) setYear(form.year);
      else reload();
    } catch (err: any) {
      setFormError(err?.message || "Không lưu được.");
    } finally {
      setSaving(false);
    }
  };

  const [confirmRemoveBill, setConfirmRemoveBill] = useState<{ id: string; label: string } | null>(null);
  const [removingBill, setRemovingBill] = useState(false);

  const executeRemoveBill = async () => {
    if (!confirmRemoveBill) return;
    setRemovingBill(true);
    try {
      await deleteTransaction(confirmRemoveBill.id);
      setConfirmRemoveBill(null);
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
    for (let y = now.getFullYear() + 1; y >= now.getFullYear() - 4; y -= 1) list.push(y);
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const months = Array.isArray(data?.months) ? data.months : [];
  const bills = Array.isArray(data?.bills) ? data.bills : [];
  const activeMonths = months.filter(
    (m) => m.electricity.revenue || m.electricity.expense || m.water.revenue || m.water.expense,
  );

  const elecRev = data?.totals?.electricity?.revenue ?? 0;
  const elecExp = data?.totals?.electricity?.expense ?? 0;
  const waterRev = data?.totals?.water?.revenue ?? 0;
  const waterExp = data?.totals?.water?.expense ?? 0;
  const totalUtilityNet = data?.totals?.profit ?? (elecRev - elecExp + (waterRev - waterExp));

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Cân đối điện nước"
        description="Đối chiếu tiền điện, nước thu của khách mỗi tháng so với hóa đơn trả EVN và công ty cấp nước."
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
            <Button size="md" icon={<Plus size={15} />} onClick={() => openForm()}>Nhập hóa đơn đã trả</Button>
          </div>
        }
      />

      <MetricStrip
        items={[
          { label: "Thu điện từ khách", value: formatMoney(elecRev), hint: `Trả EVN: ${formatMoney(elecExp)}`, tone: "primary" },
          { label: "Thu nước từ khách", value: formatMoney(waterRev), hint: `Trả cấp nước: ${formatMoney(waterExp)}`, tone: "primary" },
          {
            label: "Chênh lệch điện nước năm",
            value: signed(totalUtilityNet),
            hint: totalUtilityNet >= 0 ? "Đủ bù chi phí đầu nguồn" : "Đang bù lỗ điện nước",
            tone: totalUtilityNet >= 0 ? "success" : "danger",
          },
        ]}
      />

      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</div>}

      {form && (
        <div ref={formRef} className="scroll-mt-20">
        <Card className="mb-6 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Nhập hóa đơn điện/nước bạn đã trả</h2>
            <Button type="button" variant="ghost" size="xs" aria-label="Đóng" onClick={() => setForm(null)} className="h-7 w-7 px-0 text-slate-400"><X size={16} /></Button>
          </div>
          {formError && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{formError}</div>}
          <form onSubmit={submit} className="grid gap-4 md:grid-cols-4">
            <div className="md:col-span-4">
              <SegmentedControl
                fullWidth
                size="md"
                ariaLabel="Loại hóa đơn đầu nguồn"
                value={form.utility}
                onChange={(u) => setForm({ ...form, utility: u })}
                options={[
                  { value: "electricity", label: "Tiền điện", icon: <Zap size={14} /> },
                  { value: "water", label: "Tiền nước", icon: <Droplets size={14} /> },
                ]}
              />
            </div>
            <div>
              <Label>Hóa đơn của tháng</Label>
              <Select value={String(form.month)} onChange={(e) => setForm({ ...form, month: Number(e.target.value) })}>
                {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Tháng {i + 1}</option>)}
              </Select>
            </div>
            <div>
              <Label>Năm</Label>
              <Select value={String(form.year)} onChange={(e) => setForm({ ...form, year: Number(e.target.value) })}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </Select>
            </div>
            <div>
              <Label>Số tiền đã trả (đ)</Label>
              <Input type="number" inputMode="numeric" min={0} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="VD: 1500000" />
            </div>
            <div>
              <Label>Số {UNIT[form.utility]} trên hóa đơn (không bắt buộc)</Label>
              <Input type="number" inputMode="decimal" min={0} value={form.usage} onChange={(e) => setForm({ ...form, usage: e.target.value })} placeholder={form.utility === "electricity" ? "VD: 420" : "VD: 35"} />
            </div>
            {houses.length > 1 && (
              <div>
                <Label>Cơ sở</Label>
                <Select value={form.facilityId} onChange={(e) => setForm({ ...form, facilityId: e.target.value })}>
                  <option value="">Chung (không theo cơ sở)</option>
                  {houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                </Select>
              </div>
            )}
            <div>
              <Label>Trả từ ví</Label>
              <Select value={form.walletId} onChange={(e) => setForm({ ...form, walletId: e.target.value })}>
                {wallets.length === 0 && <option value="">Chưa có ví</option>}
                {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>Ngày trả</Label>
              <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
            <div className={houses.length > 1 ? "" : "md:col-span-2"}>
              <Label>Ghi chú</Label>
              <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="VD: mã KH PE0400..." />
            </div>
            <div className="md:col-span-4 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500">Khoản này được ghi vào Sổ thu chi như một khoản chi và trừ vào ví đã chọn.</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setForm(null)}>Hủy</Button>
                <Button type="submit" loading={saving}>Lưu</Button>
              </div>
            </div>
          </form>
        </Card>
        </div>
      )}

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <SummaryCard kind="electricity" figures={data?.totals?.electricity} bills={bills} loading={loading} />
        <SummaryCard kind="water" figures={data?.totals?.water} bills={bills} loading={loading} />
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><Scale size={18} /></span>
            Tổng lời / lỗ điện nước {year}
          </div>
          <div className={`text-2xl font-semibold tabular-nums ${profitTone(totalUtilityNet)}`}>
            {loading ? "…" : signed(totalUtilityNet)}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Thu của khách {formatMoney(elecRev + waterRev)} · Đã trả{" "}
            {formatMoney(elecExp + waterExp)}
          </p>
        </Card>
      </div>

      <Card className="mb-6 overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Theo tháng</h2>
          <p className="text-xs text-slate-500">Thu: tiền điện, nước trên hóa đơn của khách theo kỳ hóa đơn. Chi: tiền bạn đã nhập cho tháng đó.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] whitespace-nowrap text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th rowSpan={2} className="px-4 py-2 text-left">Tháng</th>
                <th colSpan={3} className="border-l border-slate-200 px-4 py-2 text-center text-amber-700">Điện</th>
                <th colSpan={3} className="border-l border-slate-200 px-4 py-2 text-center text-sky-700">Nước</th>
                <th rowSpan={2} className="border-l border-slate-200 px-4 py-2 text-right">Tổng lời / lỗ</th>
              </tr>
              <tr>
                {["electricity", "water"].map((u) => (
                  <React.Fragment key={u}>
                    <th className="border-l border-slate-200 px-4 py-2 text-right">Thu của khách</th>
                    <th className="px-4 py-2 text-right">Đã trả</th>
                    <th className="px-4 py-2 text-right">Lời / lỗ</th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">Đang tải…</td></tr>}
              {!loading && activeMonths.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">Năm {year} chưa có hóa đơn điện nước nào.</td></tr>
              )}
              {!loading && activeMonths.map((row) => (
                <tr key={row.month} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-semibold text-slate-900">Tháng {row.month}</td>
                  {(["electricity", "water"] as const).map((u) => {
                    const f = row[u];
                    return (
                      <React.Fragment key={u}>
                        <td className="border-l border-slate-100 px-4 py-3 text-right tabular-nums">
                          <div className="font-semibold text-slate-900">{formatMoney(f.revenue)}</div>
                          {f.usage > 0 && <div className="text-xs text-slate-500">{fmtNum(f.usage)} {UNIT[u]}</div>}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {f.expense > 0 ? (
                            <>
                              <div className="font-semibold text-slate-900">{formatMoney(f.expense)}</div>
                              {f.expenseUsage > 0 && <div className="text-xs text-slate-500">{fmtNum(f.expenseUsage)} {UNIT[u]}</div>}
                            </>
                          ) : f.revenue > 0 ? (
                            <Button type="button" variant="ghost" size="xs" onClick={() => openForm(u, row.month)} className="text-blue-700">
                              + Nhập
                            </Button>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className={`px-4 py-3 text-right font-semibold tabular-nums ${f.expense > 0 ? profitTone(f.profit) : "text-slate-400"}`}>
                          {f.expense > 0 || f.revenue > 0 ? signed(f.profit) : "—"}
                          {f.expense > 0 && f.expenseUsage > 0 && f.usage > 0 && (
                            <div className={`text-xs font-medium ${f.expenseUsage > f.usage ? "text-rose-600" : "text-slate-500"}`}>
                              {f.expenseUsage > f.usage ? `Hao hụt ${fmtNum(f.expenseUsage - f.usage)} ${UNIT[u]}` : `Thu đủ ${UNIT[u]}`}
                            </div>
                          )}
                        </td>
                      </React.Fragment>
                    );
                  })}
                  <td className={`border-l border-slate-100 px-4 py-3 text-right text-base font-semibold tabular-nums ${profitTone(row.profit)}`}>{signed(row.profit)}</td>
                </tr>
              ))}
            </tbody>
            {!loading && activeMonths.length > 0 && data?.totals && (
              <tfoot className="bg-slate-50 font-semibold">
                <tr>
                  <td className="px-4 py-3 text-slate-900">Cả năm</td>
                  {(["electricity", "water"] as const).map((u) => (
                    <React.Fragment key={u}>
                      <td className="border-l border-slate-200 px-4 py-3 text-right tabular-nums">{formatMoney(data.totals[u]?.revenue ?? 0)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatMoney(data.totals[u]?.expense ?? 0)}</td>
                      <td className={`px-4 py-3 text-right tabular-nums ${profitTone(data.totals[u]?.profit ?? 0)}`}>{signed(data.totals[u]?.profit ?? 0)}</td>
                    </React.Fragment>
                  ))}
                  <td className={`border-l border-slate-200 px-4 py-3 text-right text-base tabular-nums ${profitTone(totalUtilityNet)}`}>{signed(totalUtilityNet)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          Tháng chưa nhập tiền đã trả thì cột lời/lỗ đang bằng toàn bộ tiền thu của khách. Bấm “+ Nhập” để điền.
        </p>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Tiền điện, nước đã trả năm {year}</h2>
            <p className="text-xs text-slate-500">Gồm khoản nhập ở trang này và khoản chi trong <Link href="/owner/transactions" className="font-semibold text-blue-700 hover:underline">Sổ thu chi</Link> có tên “tiền điện”, “tiền nước”.</p>
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          {!loading && bills.length === 0 && (
            <div className="px-5 py-8 text-center text-sm text-slate-400">Chưa có khoản nào.</div>
          )}
          {bills.map((bill) => (
            <div key={bill.id} className="flex items-center gap-4 px-5 py-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${bill.utility === "electricity" ? "bg-amber-50 text-amber-700" : "bg-sky-50 text-sky-700"}`}>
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
              <Button type="button" variant="danger-ghost" size="xs" aria-label="Xóa" onClick={() => setConfirmRemoveBill({ id: bill.id, label: bill.description })} className="h-8 w-8 px-0">
                <Trash2 size={15} />
              </Button>
            </div>
          ))}
        </div>
      </Card>

      {confirmRemoveBill && (
        <ConfirmDialog
          title="Xóa hóa đơn điện/nước đã trả?"
          description={`Xóa khoản "${confirmRemoveBill.label}"? Số dư ví tương ứng sẽ được hoàn lại.`}
          isLoading={removingBill}
          onConfirm={executeRemoveBill}
          onCancel={() => setConfirmRemoveBill(null)}
        />
      )}
    </PageContainer>
  );
}

function SummaryCard({ kind, figures, bills, loading }: { kind: UtilityKind; figures?: UtilityFigures; bills: UtilityBill[]; loading: boolean }) {
  const f = figures ?? { revenue: 0, usage: 0, invoices: 0, expense: 0, expenseUsage: 0, profit: 0 };
  const sellPrice = f.usage > 0 ? f.revenue / f.usage : 0;
  // Only bills that state their kWh / m³ can give a unit cost.
  const withUsage = bills.filter((b) => b.utility === kind && (b.usage ?? 0) > 0);
  const usagePaid = withUsage.reduce((sum, b) => sum + (b.usage ?? 0), 0);
  const costPrice = usagePaid > 0 ? withUsage.reduce((sum, b) => sum + b.amount, 0) / usagePaid : 0;
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${kind === "electricity" ? "bg-amber-50 text-amber-700" : "bg-sky-50 text-sky-700"}`}>
          {kind === "electricity" ? <Zap size={18} /> : <Droplets size={18} />}
        </span>
        {NAME[kind]}
      </div>
      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between"><dt className="text-slate-500">Thu của khách</dt><dd className="font-semibold tabular-nums">{loading ? "…" : formatMoney(f.revenue)}</dd></div>
        <div className="flex justify-between"><dt className="text-slate-500">Đã trả {kind === "electricity" ? "EVN" : "công ty nước"}</dt><dd className="font-semibold tabular-nums">{loading ? "…" : formatMoney(f.expense)}</dd></div>
        <div className="flex justify-between border-t border-slate-100 pt-1.5"><dt className="font-semibold text-slate-700">Lời / lỗ</dt><dd className={`text-lg font-semibold tabular-nums ${profitTone(f.profit)}`}>{loading ? "…" : signed(f.profit)}</dd></div>
      </dl>
      {!loading && (f.usage > 0 || costPrice > 0) && (
        <p className="mt-2 text-xs text-slate-500">
          {f.usage > 0 && <>Đã tính khách {fmtNum(f.usage)} {UNIT[kind]}, bình quân {formatMoney(Math.round(sellPrice))}/{UNIT[kind]}. </>}
          {costPrice > 0 && <>Giá bạn trả bình quân {formatMoney(Math.round(costPrice))}/{UNIT[kind]}.</>}
        </p>
      )}
    </Card>
  );
}
