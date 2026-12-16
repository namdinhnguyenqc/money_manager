"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Droplets, Home, Loader2, Package, Plus, Receipt, X, Zap } from "lucide-react";
import LoadingSkeleton from "@/components/ops/LoadingSkeleton";
import {
  createInvoiceFromInputs,
  currentPeriod,
  formatMoney,
  loadContract,
  loadMergeableDebts,
  previewInvoice,
  type InvoiceDraftLine,
  type InvoiceInputs,
} from "@/lib/rentalOps";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label } from "@/components/ui/Input";
import PageHeader from "@/components/ui/PageHeader";
import PageContainer from "@/components/ui/PageContainer";
import SegmentedControl from "@/components/ui/SegmentedControl";
import SplitWorkspace from "@/components/ui/SplitWorkspace";
import FeeSignToggle, { cleanAmountInput, signedFeeAmount, type FeeSign } from "@/components/ops/FeeSignToggle";

const period = currentPeriod();

function useDebounced<T>(value: T, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    if (debounced == null && value != null) {
      setDebounced(value);
      return;
    }
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, ms]);
  return debounced;
}

type ExtraFee = { label: string; amount: string; note: string; sign: FeeSign };

export default function NewInvoicePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const contractId = searchParams.get("contract_id");
  const [error, setError] = useState("");
  const [readings, setReadings] = useState<{
    electricOld: string;
    electricNew: string;
    waterOld: string;
    waterNew: string;
  } | null>(null);
  const [readingsEdited, setReadingsEdited] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [fees, setFees] = useState<ExtraFee[]>([]);
  const updateFee = (index: number, patch: Partial<ExtraFee>) =>
    setFees((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const [applyPreviousDebt, setApplyPreviousDebt] = useState(true);
  const [prorateServices, setProrateServices] = useState(true);
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!contractId) router.replace("/contracts");
  }, [contractId, router]);

  const contractQuery = useQuery({
    queryKey: ["contracts", contractId],
    queryFn: () => loadContract(String(contractId)),
    enabled: Boolean(contractId),
    staleTime: 60_000,
  });
  const contract = contractQuery.data;

  const previousDebtQuery = useQuery({
    queryKey: ["previous-debt", contract?.room_id, period.month, period.year],
    queryFn: () => loadMergeableDebts(String(contract?.room_id), period.month, period.year),
    enabled: Boolean(contract?.room_id),
    staleTime: 30_000,
  });
  const previousDebt = previousDebtQuery.data?.amount || 0;

  const inputs: InvoiceInputs | null = useMemo(() => {
    if (!contractId) return null;
    const toNumber = (value: string) => (value.trim() === "" ? null : Number(value));
    return {
      contractId: String(contractId),
      month: period.month,
      year: period.year,
      ...(readings && readingsEdited
        ? {
            elecOld: toNumber(readings.electricOld),
            elecNew: toNumber(readings.electricNew),
            waterOld: toNumber(readings.waterOld),
            waterNew: toNumber(readings.waterNew),
          }
        : {}),
      applyPreviousDebt,
      prorateFirstMonthServices: prorateServices,
      excludeServiceIds: Object.keys(skipped).filter((key) => skipped[key] && key !== "rent"),
      skipRent: Boolean(skipped.rent),
      extraItems: fees
        .filter((fee) => fee.label.trim() && Number(fee.amount || 0) > 0)
        .map((fee) => ({
          name: fee.label.trim(),
          detail: fee.note.trim() || undefined,
          amount: signedFeeAmount(fee.sign, fee.amount),
        })),
    };
  }, [contractId, readings, readingsEdited, applyPreviousDebt, prorateServices, skipped, fees]);

  const debouncedInputs = useDebounced(inputs, 300);
  const previewQuery = useQuery({
    queryKey: ["invoice-preview", debouncedInputs],
    queryFn: () => previewInvoice(debouncedInputs as InvoiceInputs),
    enabled: Boolean(debouncedInputs),
    placeholderData: (previous) => previous,
    retry: false,
  });
  const draft = previewQuery.data;
  const mergeSources = draft?.mergeSources ?? previousDebtQuery.data?.sources ?? [];
  const isStale = previewQuery.isFetching || inputs !== debouncedInputs;
  const previewError = previewQuery.error ? (previewQuery.error as Error).message : "";

  useEffect(() => {
    if (!draft || readings) return;
    setReadings({
      electricOld: String(draft.readings.elecOld),
      electricNew: String(draft.readings.elecNew ?? draft.readings.elecOld),
      waterOld: String(draft.readings.waterOld),
      waterNew: String(draft.readings.waterNew ?? draft.readings.waterOld),
    });
  }, [draft, readings]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!contract || !inputs) throw new Error("Không tìm thấy hợp đồng.");
      if (fees.some((fee) => !fee.label.trim() && Number(fee.amount || 0) > 0)) {
        throw new Error("Vui lòng nhập tên cho khoản phí phát sinh.");
      }
      return createInvoiceFromInputs({
        ...inputs,
        dueDate: dueDate || undefined,
        invoiceNote: note.trim() || undefined,
      });
    },
    onSuccess: async (invoice) => {
      await invalidateOwnerOpsQueries(queryClient, {
        facilityId: contract?.facility_id,
        roomId: contract?.room_id,
        contractId,
        invoiceId: invoice?.id,
      });
      router.push(`/invoices/${invoice.id}`);
    },
    onError: (err: any) => setError(err?.message || "Không tạo được hóa đơn."),
  });

  if (contractQuery.isLoading) {
    return (
      <PageContainer width="split">
        <LoadingSkeleton rows={5} />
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

  const proration = draft?.rent.proration ?? null;
  const canSkip = Boolean(proration);
  const lines = draft?.lines ?? [];
  const electricity = lines.find((line) => line.kind === "electricity");
  const water = lines.find((line) => line.kind === "water");
  const services = lines.filter((line) => line.kind === "service");
  const roomLines = lines.filter((line) => line.kind === "room_service" || line.kind === "adjustment");
  const extraTotal = lines.filter((line) => line.kind === "extra").reduce((sum, line) => sum + line.amount, 0);
  const skipKey = (line: InvoiceDraftLine) => line.key.replace(/^svc-/, "");

  const chargeToggle = (key: string, label: string) =>
    canSkip ? (
      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-600">
        <input
          type="checkbox"
          className="h-4 w-4 accent-blue-600"
          checked={!skipped[key]}
          onChange={() => setSkipped((prev) => ({ ...prev, [key]: !prev[key] }))}
          aria-label={`Tính ${label}`}
        />
        Tính
      </label>
    ) : null;

  const amountText = (line: InvoiceDraftLine) => (
    <span
      className={`text-sm font-semibold tabular-nums ${
        line.skipped ? "text-slate-400 line-through" : line.amount < 0 ? "text-emerald-700" : "text-slate-900"
      }`}
    >
      {formatMoney(line.skipped ? line.fullAmount : line.amount)}
    </span>
  );

  const meterSection = (line: InvoiceDraftLine | undefined, kind: "electricity" | "water") => {
    if (!line || !readings) return null;
    const oldKey = kind === "electricity" ? "electricOld" : "waterOld";
    const newKey = kind === "electricity" ? "electricNew" : "waterNew";
    const unit = line.unit || (kind === "electricity" ? "kWh" : "m³");
    return (
      <div className="space-y-3 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          {kind === "electricity" ? (
            <Zap size={14} className="text-amber-500" />
          ) : (
            <Droplets size={14} className="text-blue-500" />
          )}
          <span className="text-xs font-semibold text-slate-900">{line.name}</span>
          <span className="ml-auto flex items-center gap-3">
            {chargeToggle(skipKey(line), line.name)}
            {amountText(line)}
          </span>
        </div>
        {line.metered ? (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Chỉ số đầu</Label>
              <Input
                aria-label="Chỉ số đầu"
                type="number"
                inputMode="decimal"
                value={readings[oldKey]}
                onChange={(e) => {
                  setReadingsEdited(true);
                  setReadings((p) => p && { ...p, [oldKey]: e.target.value });
                }}
              />
            </div>
            <div>
              <Label>Chỉ số cuối</Label>
              <Input
                aria-label="Chỉ số cuối"
                type="number"
                inputMode="decimal"
                value={readings[newKey]}
                onChange={(e) => {
                  setReadingsEdited(true);
                  setReadings((p) => p && { ...p, [newKey]: e.target.value });
                }}
              />
            </div>
            <div className="col-span-2 text-xs text-slate-500">
              Tiêu thụ: <strong className="tabular-nums">{line.usageValue ?? 0} {unit}</strong> ×{" "}
              {formatMoney(line.unitPrice)}/{unit}
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500">{line.detail || formatMoney(line.unitPrice)}</div>
        )}
      </div>
    );
  };

  return (
    <PageContainer width="split">
      <PageHeader
        title={`Tạo hóa đơn T${period.month}/${period.year}`}
        description={`Phòng ${contract.room_name} · Khách thuê ${contract.tenant_name}`}
        breadcrumb={
          <Link
            href={`/contracts/${contract.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft size={14} />
            Quay lại hợp đồng
          </Link>
        }
      />

      {error && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}
      {previewError && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {previewError}
        </div>
      )}

      {draft && (!draft.electricity.configured || !draft.water.configured) && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3">
          <p className="text-xs font-semibold text-amber-900">
            Hợp đồng này chưa áp dụng dịch vụ{" "}
            {!draft.electricity.configured && !draft.water.configured
              ? "điện và nước"
              : !draft.electricity.configured
              ? "điện"
              : "nước"}
          </p>
          <p className="mt-0.5 text-xs text-amber-800">
            Hóa đơn sẽ không có khoản này. Hãy tạo dịch vụ rồi cập nhật hợp đồng để tính đúng.{" "}
            <Link href="/owner/services" className="font-semibold text-blue-700 hover:underline">
              Cấu hình dịch vụ →
            </Link>
          </p>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        <SplitWorkspace
          asideWidth="wide"
          aside={
            <div className="overflow-hidden rounded-xl border border-slate-300/90 bg-[#FFFEFB]">
              <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Receipt size={15} className="text-blue-600" />
                  Bản xem trước hóa đơn
                </div>
                <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 border border-blue-200">
                  T{period.month}/{period.year}
                </span>
              </div>

              <div className="space-y-3 p-4">
                <div className="divide-y divide-slate-200/70 text-xs">
                  {draft && (
                    <div className="flex items-center justify-between py-2">
                      <span className="text-slate-600">Tiền phòng {contract.room_name}</span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {formatMoney(draft.rent.skipped ? 0 : draft.rent.amount)}
                      </span>
                    </div>
                  )}
                  {electricity && (
                    <div className="flex items-center justify-between py-2">
                      <span className="text-slate-600">{electricity.name}</span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {formatMoney(electricity.skipped ? 0 : electricity.amount)}
                      </span>
                    </div>
                  )}
                  {water && (
                    <div className="flex items-center justify-between py-2">
                      <span className="text-slate-600">{water.name}</span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {formatMoney(water.skipped ? 0 : water.amount)}
                      </span>
                    </div>
                  )}
                  {services.length > 0 && (
                    <div className="flex items-center justify-between py-2">
                      <span className="text-slate-600">Dịch vụ khác ({services.length})</span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {formatMoney(services.reduce((s, l) => s + (l.skipped ? 0 : l.amount), 0))}
                      </span>
                    </div>
                  )}
                  {fees.length > 0 && (
                    <div className="flex items-center justify-between py-2">
                      <span className="text-slate-600">Phí phát sinh / giảm trừ</span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {formatMoney(extraTotal)}
                      </span>
                    </div>
                  )}
                  {draft && draft.previousDebt > 0 && (
                    <div className="flex items-center justify-between py-2">
                      <span className="text-amber-800">Cộng nợ kỳ trước</span>
                      <span className="font-semibold tabular-nums text-amber-700">
                        +{formatMoney(draft.previousDebt)}
                      </span>
                    </div>
                  )}
                  {draft && draft.previousCredit > 0 && (
                    <div className="flex items-center justify-between py-2">
                      <span className="text-emerald-800">Trừ dư kỳ trước</span>
                      <span className="font-semibold tabular-nums text-emerald-700">
                        -{formatMoney(draft.previousCredit)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="rounded-lg bg-slate-100/80 p-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                      Tổng hóa đơn
                      {isStale && <Loader2 size={12} className="animate-spin text-blue-600" />}
                    </span>
                    <span
                      className={`text-lg font-semibold tabular-nums text-blue-700 ${
                        isStale ? "opacity-60" : ""
                      }`}
                    >
                      {draft ? formatMoney(draft.total) : "—"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button href={`/contracts/${contract.id}`} variant="outline" size="lg">
                    Hủy
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    className="flex-1"
                    loading={mutation.isPending}
                    disabled={!draft || Boolean(previewError) || isStale}
                  >
                    {mutation.isPending ? "Đang tạo..." : "Tạo hóa đơn"}
                  </Button>
                </div>
              </div>
            </div>
          }
        >
          {!draft && !previewError && <LoadingSkeleton rows={3} />}
          <Card className="divide-y divide-slate-100">
            {/* Room rent & proration */}
            <div className="space-y-3 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900">
                  Tiền phòng {contract.room_name} · {contract.tenant_name}
                </div>
                {draft && (
                  <span className="flex items-center gap-3">
                    {chargeToggle("rent", "tiền phòng")}
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        draft.rent.skipped ? "text-slate-400 line-through" : "text-slate-900"
                      }`}
                    >
                      {formatMoney(draft.rent.skipped ? draft.rent.fullAmount : draft.rent.amount)}
                    </span>
                  </span>
                )}
              </div>

              {draft && proration && (
                <div className="space-y-2 rounded-lg border border-blue-100 bg-blue-50/60 p-3 text-xs text-blue-800">
                  <div>
                    Tháng đầu (từ {new Date(contract.start_date!).toLocaleDateString("vi-VN")}):{" "}
                    {formatMoney(draft.rent.monthly)} × {proration.stayedDays}/{proration.daysInMonth} ngày ={" "}
                    <strong>{formatMoney(draft.rent.fullAmount)}</strong>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">Dịch vụ tháng đầu:</span>
                    <SegmentedControl
                      size="sm"
                      ariaLabel="Cách tính dịch vụ tháng đầu"
                      value={prorateServices ? "prorate" : "full"}
                      onChange={(v) => setProrateServices(v === "prorate")}
                      options={[
                        {
                          value: "prorate",
                          label: `Theo ngày (${proration.stayedDays}/${proration.daysInMonth})`,
                        },
                        { value: "full", label: "Cả tháng" },
                      ]}
                    />
                  </div>
                </div>
              )}
            </div>

            {meterSection(electricity, "electricity")}
            {meterSection(water, "water")}

            {/* Other contract services */}
            {services.length > 0 && (
              <div className="space-y-2.5 p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <Package size={14} className="text-slate-400" />
                  <span className="text-xs font-semibold text-slate-900">Dịch vụ khác</span>
                  <span className="ml-auto text-sm font-semibold tabular-nums text-slate-900">
                    {formatMoney(services.reduce((sum, line) => sum + line.amount, 0))}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {services.map((line) => (
                    <div key={line.key} className="flex items-center justify-between gap-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800">{line.name}</span>
                        <span className="ml-2 text-slate-500">
                          {line.detail || formatMoney(line.unitPrice)}
                        </span>
                      </div>
                      <span className="flex shrink-0 items-center gap-3">
                        {chargeToggle(skipKey(line), line.name)}
                        {amountText(line)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {roomLines.length > 0 && (
              <div className="space-y-2.5 p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <Home size={14} className="text-slate-400" />
                  <span className="text-xs font-semibold text-slate-900">Dịch vụ theo phòng & phí đã ghi</span>
                  <span className="ml-auto text-sm font-semibold tabular-nums text-slate-900">
                    {formatMoney(roomLines.reduce((sum, line) => sum + line.amount, 0))}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {roomLines.map((line) => (
                    <div key={line.key} className="flex items-center justify-between gap-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800">{line.name}</span>
                        {line.detail && <span className="ml-2 text-slate-500">{line.detail}</span>}
                      </div>
                      {amountText(line)}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Extra fees */}
            <div className="space-y-3 p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Phí phát sinh / Giảm trừ</span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  icon={<Plus size={12} />}
                  onClick={() =>
                    setFees((prev) => [...prev, { label: "", amount: "", note: "", sign: "charge" }])
                  }
                >
                  Thêm khoản
                </Button>
              </div>
              {fees.map((fee, index) => {
                const signed = signedFeeAmount(fee.sign, fee.amount);
                return (
                  <div
                    key={index}
                    className={`space-y-2 rounded-lg border p-3 ${
                      fee.sign === "discount" ? "border-emerald-200 bg-emerald-50/30" : "border-slate-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <FeeSignToggle
                        size="sm"
                        value={fee.sign}
                        onChange={(sign) => updateFee(index, { sign })}
                      />
                      <span className="flex items-center gap-2">
                        {signed !== 0 && (
                          <span
                            className={`text-xs font-semibold tabular-nums ${
                              signed < 0 ? "text-emerald-700" : "text-slate-900"
                            }`}
                          >
                            {signed < 0 ? "−" : "+"}
                            {formatMoney(Math.abs(signed))}
                          </span>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="h-7 w-7 px-0"
                          onClick={() => setFees((prev) => prev.filter((_, i) => i !== index))}
                          aria-label="Xóa khoản phí"
                        >
                          <X size={13} />
                        </Button>
                      </span>
                    </div>
                    <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] gap-2">
                      <Input
                        placeholder={
                          fee.sign === "discount" ? "Vd: Giảm do mất nước" : "Vd: Sửa khóa"
                        }
                        value={fee.label}
                        onChange={(e) => updateFee(index, { label: e.target.value })}
                      />
                      <Input
                        className="text-right tabular-nums"
                        inputMode="numeric"
                        placeholder="Số tiền"
                        aria-label="Số tiền"
                        value={
                          fee.amount
                            ? new Intl.NumberFormat("vi-VN").format(Number(fee.amount))
                            : ""
                        }
                        onChange={(e) =>
                          updateFee(index, { amount: cleanAmountInput(e.target.value) })
                        }
                      />
                    </div>
                    <Input
                      placeholder="Ghi chú (tuỳ chọn) — hiện trên hóa đơn"
                      value={fee.note}
                      onChange={(e) => updateFee(index, { note: e.target.value })}
                    />
                  </div>
                );
              })}
            </div>

            {/* Due date & note */}
            <div className="space-y-3 p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <CalendarDays size={14} className="text-slate-400" />
                <span className="text-xs font-semibold text-slate-900">Hạn thanh toán & Ghi chú</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Hạn thanh toán</Label>
                  <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </div>
                <div>
                  <Label>Ghi chú hóa đơn</Label>
                  <Input
                    placeholder="Không bắt buộc"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              </div>

              {previousDebt > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 rounded border-amber-300"
                      checked={applyPreviousDebt}
                      onChange={(e) => setApplyPreviousDebt(e.target.checked)}
                    />
                    <span className="min-w-0 text-xs">
                      <span className="block font-semibold text-amber-900">
                        Gộp nợ cũ vào hóa đơn này: {formatMoney(previousDebt)}
                      </span>
                      {mergeSources.length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1.5">
                          {mergeSources.map((m) => (
                            <span
                              key={m.id}
                              className="rounded-full border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                            >
                              HĐ T{m.month}/{m.year} · {formatMoney(m.amount)}
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                  </label>
                </div>
              )}
            </div>
          </Card>
        </SplitWorkspace>
      </form>
    </PageContainer>
  );
}
