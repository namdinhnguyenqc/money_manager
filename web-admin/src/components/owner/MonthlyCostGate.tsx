"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Droplets,
  Lock,
  Plus,
  Receipt,
  Settings,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
} from "lucide-react";
import {
  BoardingHouse,
  TransactionCategory,
  Wallet,
  createTransaction,
  formatMoney,
  loadBoardingHouses,
  loadCategories,
  loadWallets,
  recordUtilityBill,
} from "@/lib/rentalOps";
import {
  FixedMonthlyCostKind,
  MONTHLY_COST_KEYS,
  MONTHLY_COST_UPDATED_EVENT,
  MonthlyCostStatus,
  playGentlePingChime,
} from "@/lib/monthlyCosts";
import { apiPost } from "@/utils/apiClient";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import Button from "@/components/ui/Button";
import Input, { Label, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

type FixedDraftRow = {
  id: string;
  name: string;
  kind: FixedMonthlyCostKind;
  amount: string;
  checked: boolean;
};

type ExtraCostRow = {
  id: string;
  name: string;
  amount: string;
};

type Props = {
  status: MonthlyCostStatus | null;
  pathname: string;
  forceOpen?: boolean;
  onCloseForceOpen?: () => void;
  onCompleted?: () => void;
};

export default function MonthlyCostGate({
  status,
  pathname,
  forceOpen = false,
  onCloseForceOpen,
  onCompleted,
}: Props) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [houses, setHouses] = useState<BoardingHouse[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<TransactionCategory[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [pingCount, setPingCount] = useState(1);

  // Scope & variable meter utilities
  const [facilityId, setFacilityId] = useState("");
  const [walletId, setWalletId] = useState("");
  const [elecAmount, setElecAmount] = useState("");
  const [elecUsage, setElecUsage] = useState("");
  const [waterAmount, setWaterAmount] = useState("");
  const [waterUsage, setWaterUsage] = useState("");

  // Auto-prefilled recurring fixed monthly costs (from Settings)
  const [fixedRows, setFixedRows] = useState<FixedDraftRow[]>([]);
  // Optional one-off extra costs for this month only
  const [extraRows, setExtraRows] = useState<ExtraCostRow[]>([]);

  const [confirmZeroMonth, setConfirmZeroMonth] = useState(false);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isOnSettingsPage = pathname === "/owner/settings" || pathname.startsWith("/owner/settings/");
  const isHardBlocked = Boolean(status?.isLocked && !isOnSettingsPage);
  const showModal = isHardBlocked || modalOpen || forceOpen;

  const fixedItemsFingerprint = useMemo(
    () => JSON.stringify(status?.config.fixedItems ?? []),
    [status?.config.fixedItems],
  );

  // Sync fixed recurring items from Settings whenever config changes or modal opens
  useEffect(() => {
    if (!status) return;
    const enabledFixed = status.config.fixedItems.filter((item) => item.enabled);
    setFixedRows(
      enabledFixed.map((item) => ({
        id: item.id,
        name: item.name,
        kind: item.kind,
        amount: item.amount > 0 ? String(item.amount) : "",
        checked: true,
      })),
    );
  }, [status, fixedItemsFingerprint, showModal]);

  useEffect(() => {
    if (status?.config.pingSound !== undefined) {
      setSoundEnabled(status.config.pingSound);
    }
  }, [status?.config.pingSound]);

  // Continuous ping heartbeat while monthly costs are overdue
  useEffect(() => {
    if (!status?.isDue) return;
    const interval = window.setInterval(() => {
      setPingCount((c) => c + 1);
      if (soundEnabled) {
        playGentlePingChime();
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [status?.isDue, soundEnabled]);

  // Load facilities, wallets, and expense categories only when modal becomes visible
  useEffect(() => {
    if (!showModal) return;
    let active = true;
    Promise.all([loadBoardingHouses(), loadWallets(), loadCategories()])
      .then(([bh, ws, cats]) => {
        if (!active) return;
        setHouses(bh || []);
        setWallets(ws || []);
        setCategories(cats || []);
        const rentalWallet = (ws || []).find((w) => w.type === "rental") || (ws || [])[0];
        if (rentalWallet && !walletId) {
          setWalletId(rentalWallet.id);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showModal, walletId]);

  const fixedSubtotal = useMemo(
    () =>
      fixedRows.reduce(
        (sum, row) => (row.checked ? sum + Math.max(0, Number(row.amount) || 0) : sum),
        0,
      ),
    [fixedRows],
  );

  const variableSubtotal = useMemo(() => {
    const elec = Math.max(0, Number(elecAmount) || 0);
    const water = Math.max(0, Number(waterAmount) || 0);
    const extras = extraRows.reduce((sum, row) => sum + Math.max(0, Number(row.amount) || 0), 0);
    return elec + water + extras;
  }, [elecAmount, waterAmount, extraRows]);

  const parsedTotal = fixedSubtotal + variableSubtotal;

  const filledItemCount = useMemo(() => {
    let count = 0;
    if ((Number(elecAmount) || 0) > 0) count += 1;
    if ((Number(waterAmount) || 0) > 0) count += 1;
    fixedRows.forEach((row) => {
      if (row.checked && (Number(row.amount) || 0) > 0) count += 1;
    });
    extraRows.forEach((row) => {
      if ((Number(row.amount) || 0) > 0 && row.name.trim()) count += 1;
    });
    return count;
  }, [elecAmount, waterAmount, fixedRows, extraRows]);

  if (!status) return null;

  const findCategoryId = (patterns: RegExp[]): string | undefined => {
    const expenseCats = categories.filter((c) => c.type === "expense");
    for (const pat of patterns) {
      const match = expenseCats.find((c) => pat.test(c.name));
      if (match) return match.id;
    }
    return undefined;
  };

  const categoryForKind = (kind: FixedMonthlyCostKind) => {
    if (kind === "wifi") return findCategoryId([/wifi|mạng|internet/i]);
    if (kind === "trash") return findCategoryId([/rác|vệ sinh/i]);
    if (kind === "police") return findCategoryId([/công an|tạm trú|khác/i]);
    return findCategoryId([/khác|bảo trì|vật tư/i]);
  };

  const renderKindIcon = (kind: FixedMonthlyCostKind) => {
    if (kind === "wifi") return <Wifi size={14} className="text-indigo-600" />;
    if (kind === "trash") return <Trash2 size={14} className="text-emerald-600" />;
    if (kind === "police") return <ShieldAlert size={14} className="text-rose-600" />;
    return <Receipt size={14} className="text-blue-600" />;
  };

  const updateFixedRow = (id: string, patch: Partial<FixedDraftRow>) => {
    setFixedRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const addExtraRow = () => {
    setExtraRows((prev) => [
      ...prev,
      { id: `extra-${Date.now()}-${prev.length}`, name: "", amount: "" },
    ]);
  };

  const updateExtraRow = (id: string, patch: Partial<ExtraCostRow>) => {
    setExtraRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeExtraRow = (id: string) => {
    setExtraRows((prev) => prev.filter((row) => row.id !== id));
  };

  const handleClose = () => {
    if (isHardBlocked) return;
    setModalOpen(false);
    onCloseForceOpen?.();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (!confirmZeroMonth && parsedTotal <= 0) {
      setFormError(
        "Vui lòng nhập ít nhất tiền điện, tiền nước hoặc 1 khoản chi phí vận hành (hoặc tick xác nhận tháng này không phát sinh).",
      );
      return;
    }

    const chosenWalletId = walletId || wallets[0]?.id || "w2";
    const facilityName = houses.find((h) => String(h.id) === String(facilityId))?.name || "";
    const todayStr = new Date().toISOString().slice(0, 10);
    const periodSuffix = `${status.periodLabel}${facilityName ? ` – ${facilityName}` : ""}`;

    setSubmitting(true);
    try {
      const elec = Math.max(0, Number(elecAmount) || 0);
      const water = Math.max(0, Number(waterAmount) || 0);
      const jobs: Array<Promise<unknown>> = [];

      if (elec > 0) {
        jobs.push(
          recordUtilityBill({
            utility: "electricity",
            month: status.month,
            year: status.year,
            amount: elec,
            usage: elecUsage.trim() === "" ? null : Number(elecUsage),
            facilityId: facilityId || null,
            facilityName,
            walletId: chosenWalletId,
            date: todayStr,
            note: "Chốt chi phí điện đầu nguồn hằng tháng",
          }),
        );
      }

      if (water > 0) {
        jobs.push(
          recordUtilityBill({
            utility: "water",
            month: status.month,
            year: status.year,
            amount: water,
            usage: waterUsage.trim() === "" ? null : Number(waterUsage),
            facilityId: facilityId || null,
            facilityName,
            walletId: chosenWalletId,
            date: todayStr,
            note: "Chốt chi phí nước đầu nguồn hằng tháng",
          }),
        );
      }

      for (const row of fixedRows) {
        if (!row.checked) continue;
        const amt = Math.max(0, Number(row.amount) || 0);
        const label = row.name.trim() || "Chi phí cố định";
        if (amt > 0) {
          jobs.push(
            createTransaction({
              type: "expense",
              amount: amt,
              description: `${label} ${periodSuffix}`,
              categoryId: categoryForKind(row.kind),
              walletId: chosenWalletId,
              date: todayStr,
              metadata: {
                costKind: row.kind,
                costLabel: label,
                isFixed: true,
                month: status.month,
                year: status.year,
                facilityId: facilityId || null,
              },
            }),
          );
        }
      }

      for (const row of extraRows) {
        const amt = Math.max(0, Number(row.amount) || 0);
        const label = row.name.trim() || "Chi phí phát sinh";
        if (amt > 0) {
          jobs.push(
            createTransaction({
              type: "expense",
              amount: amt,
              description: `${label} ${periodSuffix}`,
              categoryId: findCategoryId([/khác|công an|tạm trú|sửa chữa|bảo trì/i]),
              walletId: chosenWalletId,
              date: todayStr,
              metadata: {
                costKind: "other",
                costLabel: label,
                month: status.month,
                year: status.year,
                facilityId: facilityId || null,
              },
            }),
          );
        }
      }

      const nextCompleted = Array.from(new Set([...status.config.completedPeriods, status.periodKey]));
      jobs.push(
        apiPost("/owner/settings", {
          settings: [
            {
              key: MONTHLY_COST_KEYS.completedPeriods,
              value: JSON.stringify(nextCompleted),
              type: "string",
              category: "monthly_costs",
            },
          ],
        }),
      );

      await Promise.all(jobs);

      await invalidateOwnerOpsQueries(queryClient);
      window.dispatchEvent(new Event(MONTHLY_COST_UPDATED_EVENT));
      setModalOpen(false);
      onCloseForceOpen?.();
      onCompleted?.();
      showToast(
        parsedTotal > 0
          ? `Đã chốt ${filledItemCount} khoản chi (${formatMoney(parsedTotal)}) kỳ ${status.periodLabel} và mở khóa hệ thống.`
          : `Đã xác nhận chốt kỳ ${status.periodLabel} và mở khóa hệ thống.`,
        "success",
      );
    } catch (err: any) {
      setFormError(err?.message || "Không lưu được chi phí vận hành. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* Persistent Continuous Ping Bar */}
      {status.isDue && !showModal && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2.5 border-b border-rose-200 bg-rose-50/95 px-4 py-2 text-rose-950 sm:px-6"
        >
          <div className="flex min-w-0 items-center gap-2.5 text-xs">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600" />
            </span>
            <span className="font-semibold text-rose-800">
              Chưa chốt chi phí vận hành {status.periodLabel}
            </span>
            <span className="hidden text-rose-700 md:inline">
              (đến hạn từ ngày {status.config.reminderDay}/{status.month} · nhắc lần {pingCount} — điện nước & các khoản cố định đã cấu hình)
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playGentlePingChime();
              }}
              aria-label={soundEnabled ? "Tắt âm thanh ping nhắc" : "Bật âm thanh ping nhắc"}
              title={soundEnabled ? "Tắt âm thanh ping nhắc" : "Bật âm thanh ping nhắc"}
              className="h-7 w-7 p-0 text-rose-700 hover:bg-rose-100"
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </Button>
            <Button
              type="button"
              variant="danger"
              size="xs"
              icon={<Zap size={13} />}
              onClick={() => setModalOpen(true)}
            >
              Nhập chi phí ngay
            </Button>
            {!isOnSettingsPage && (
              <Button
                href="/owner/settings?tab=monthly-costs"
                variant="outline"
                size="xs"
                className="bg-white"
              >
                Cấu hình
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Blocking Monthly Operating Cost Entry Gate */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="monthly-cost-gate-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[3px] sm:p-5"
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            {/* Live Continuous Ping Header Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200/80 bg-rose-50 px-5 py-2.5 text-xs text-rose-900">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600" />
                </span>
                <span className="font-semibold text-rose-800">
                  {isHardBlocked
                    ? "Đang khóa thao tác · Ping nhắc liên tục"
                    : `Nhắc chốt chi phí vận hành ${status.periodLabel}`}
                </span>
                <span className="hidden rounded-full border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-medium tabular-nums text-rose-700 sm:inline">
                  Nhắc lần #{pingCount}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    if (next) playGentlePingChime();
                  }}
                  aria-label={soundEnabled ? "Tắt âm thanh ping" : "Bật âm thanh ping"}
                  className="h-7 px-2 text-[11px] text-rose-700 hover:bg-rose-100"
                  icon={soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                >
                  {soundEnabled ? "Đang bật tiếng ping" : "Bật tiếng ping"}
                </Button>
                {!isHardBlocked && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={handleClose}
                    aria-label="Đóng hộp thoại"
                    className="h-7 w-7 p-0 text-rose-700 hover:bg-rose-100"
                  >
                    <X size={16} />
                  </Button>
                )}
              </div>
            </div>

            {/* Modal Title */}
            <div className="border-b border-slate-100 px-5 py-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  {isHardBlocked ? <Lock size={20} /> : <BellRing size={20} />}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 id="monthly-cost-gate-title" className="text-base font-semibold text-slate-900 sm:text-lg">
                    Chốt chi phí vận hành kỳ {status.periodLabel}
                  </h2>
                  <p className="mt-0.5 text-xs leading-5 text-slate-600">
                    Đến hạn ngày <strong className="text-slate-900">{status.config.reminderDay}/{status.month}</strong>. Các khoản cố định (Internet, Rác, Công an...) đã được tự điền sẵn từ cấu hình — bạn chỉ cần nhập thêm điện nước tháng này
                    {isHardBlocked ? " để mở khóa thao tác." : "."}
                  </p>
                </div>
              </div>
            </div>

            {/* Scrollable Entry Form */}
            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                {formError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                  >
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Scope: Facility + Wallet */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="mc-facility">Cơ sở áp dụng</Label>
                    <Select
                      id="mc-facility"
                      value={facilityId}
                      onChange={(e) => setFacilityId(e.target.value)}
                    >
                      <option value="">Tất cả cơ sở (Ghi nhận chung)</option>
                      {houses.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="mc-wallet">Ví trích tiền chi</Label>
                    <Select
                      id="mc-wallet"
                      value={walletId}
                      onChange={(e) => setWalletId(e.target.value)}
                    >
                      {wallets.length === 0 && <option value="w2">Quỹ nhà trọ</option>}
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                {/* Section 1: Variable Utilities (Metered each month) */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                      <Zap size={15} className="text-amber-600" />
                      Tiền điện đầu nguồn (EVN)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor="mc-elec-amount">Số tiền (₫)</Label>
                        <Input
                          id="mc-elec-amount"
                          type="number"
                          min="0"
                          step="any"
                          placeholder="VD: 1254500"
                          value={elecAmount}
                          onChange={(e) => setElecAmount(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label htmlFor="mc-elec-usage">Sản lượng (kWh)</Label>
                        <Input
                          id="mc-elec-usage"
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Tùy chọn"
                          value={elecUsage}
                          onChange={(e) => setElecUsage(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-sky-900">
                      <Droplets size={15} className="text-sky-600" />
                      Tiền nước đầu nguồn
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor="mc-water-amount">Số tiền (₫)</Label>
                        <Input
                          id="mc-water-amount"
                          type="number"
                          min="0"
                          step="any"
                          placeholder="VD: 325500"
                          value={waterAmount}
                          onChange={(e) => setWaterAmount(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label htmlFor="mc-water-usage">Sản lượng (m³)</Label>
                        <Input
                          id="mc-water-usage"
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Tùy chọn"
                          value={waterUsage}
                          onChange={(e) => setWaterUsage(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 2: Auto-prefilled Fixed Recurring Monthly Operating Costs */}
                <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <span>Khoản chi cố định hằng tháng</span>
                      <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-medium tabular-nums text-blue-700">
                        Tự điền · {formatMoney(fixedSubtotal)}
                      </span>
                    </div>
                    <Link
                      href="/owner/settings?tab=monthly-costs"
                      onClick={() => {
                        setModalOpen(false);
                        onCloseForceOpen?.();
                      }}
                      className="text-[11px] font-medium text-blue-600 hover:underline"
                    >
                      Sửa định mức cố định →
                    </Link>
                  </div>

                  {fixedRows.length === 0 ? (
                    <div className="px-3.5 py-4 text-xs text-slate-500">
                      Chưa cấu hình khoản chi cố định nào (Internet, Rác, Công an...). Bạn có thể thêm tại mục <strong>Cài đặt → Chốt chi phí tháng</strong>.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {fixedRows.map((row) => (
                        <div
                          key={row.id}
                          className={`flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 sm:flex-nowrap ${
                            row.checked ? "bg-white" : "bg-slate-50/70 opacity-60"
                          }`}
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={row.checked}
                              onChange={(e) => updateFixedRow(row.id, { checked: e.target.checked })}
                              className="h-4 w-4 shrink-0 rounded accent-blue-600"
                            />
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                              {renderKindIcon(row.kind)}
                            </span>
                            <span className="min-w-0 truncate text-xs font-medium text-slate-800">
                              {row.name}
                            </span>
                          </label>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Input
                              aria-label={`Số tiền ${row.name}`}
                              type="number"
                              min="0"
                              step="any"
                              disabled={!row.checked}
                              value={row.amount}
                              onChange={(e) => updateFixedRow(row.id, { amount: e.target.value })}
                              className="h-8 w-32 text-right text-xs tabular-nums sm:w-36"
                            />
                            <span className="text-xs text-slate-400">₫</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Section 3: One-off extra expenses for this month only */}
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-800">
                      Chi phí phát sinh thêm trong {status.periodLabel} (nếu có)
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      icon={<Plus size={13} />}
                      onClick={addExtraRow}
                      className="bg-white"
                    >
                      Thêm phát sinh
                    </Button>
                  </div>

                  {extraRows.length > 0 && (
                    <div className="space-y-2">
                      {extraRows.map((row, idx) => (
                        <div key={row.id} className="flex items-center gap-2">
                          <div className="min-w-0 flex-1">
                            <Input
                              aria-label={`Tên khoản phát sinh ${idx + 1}`}
                              placeholder="VD: Sửa máy bơm, thay bóng đèn hành lang..."
                              value={row.name}
                              onChange={(e) => updateExtraRow(row.id, { name: e.target.value })}
                              className="bg-white"
                            />
                          </div>
                          <div className="w-36 shrink-0 sm:w-40">
                            <Input
                              aria-label={`Số tiền khoản phát sinh ${idx + 1}`}
                              type="number"
                              min="0"
                              step="any"
                              placeholder="Số tiền (₫)"
                              value={row.amount}
                              onChange={(e) => updateExtraRow(row.id, { amount: e.target.value })}
                              className="bg-white text-right tabular-nums"
                            />
                          </div>
                          <Button
                            type="button"
                            variant="danger-ghost"
                            size="xs"
                            aria-label="Xóa dòng phát sinh"
                            onClick={() => removeExtraRow(row.id)}
                            className="h-9 w-9 p-0 shrink-0"
                          >
                            <X size={15} />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Live Total Preview */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200/80 bg-blue-50/60 px-4 py-3">
                  <div>
                    <div className="text-xs font-semibold text-blue-950">
                      Tổng chi phí vận hành {status.periodLabel} ({filledItemCount} khoản)
                    </div>
                    <p className="text-[11px] text-blue-700/90 tabular-nums">
                      Cố định: {formatMoney(fixedSubtotal)} · Điện, nước & phát sinh: {formatMoney(variableSubtotal)}
                    </p>
                  </div>
                  <div className="text-lg font-semibold tabular-nums text-blue-950">
                    {formatMoney(parsedTotal)}
                  </div>
                </div>

                {parsedTotal === 0 && (
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={confirmZeroMonth}
                      onChange={(e) => setConfirmZeroMonth(e.target.checked)}
                      className="h-4 w-4 rounded accent-blue-600"
                    />
                    <span>Tháng này cơ sở không phát sinh khoản chi vận hành nào (chốt 0 ₫).</span>
                  </label>
                )}
              </div>

              {/* Sticky Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-slate-50/80 px-5 py-3.5">
                <Link
                  href="/owner/settings?tab=monthly-costs"
                  onClick={() => {
                    setModalOpen(false);
                    onCloseForceOpen?.();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-blue-600"
                >
                  <Settings size={14} />
                  Cấu hình ngày nhắc / khoản cố định
                </Link>

                <div className="flex items-center gap-2">
                  {!isHardBlocked && (
                    <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                      Để sau
                    </Button>
                  )}
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={submitting}
                    disabled={submitting}
                    icon={<CheckCircle2 size={15} />}
                  >
                    {isHardBlocked ? "Lưu chi phí & Mở khóa hệ thống" : "Lưu chi phí kỳ này"}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
