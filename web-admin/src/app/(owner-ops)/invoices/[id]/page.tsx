"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  History,
  Layers,
  PlusCircle,
  Trash2,
  Unlink,
  Wallet,
  X,
} from "lucide-react";
import {
  Invoice,
  Transaction,
  invoicePaymentView,
  formatMoney,
  loadInvoice,
  normalizeInvoiceStatus,
  loadTransactionsByInvoice,
  addInvoiceItem,
  mergeInvoice,
  unmergeInvoice,
  mergeStateLabel,
  type MergeState,
} from "@/lib/rentalOps";
import { apiDelete } from "@/utils/apiClient";
import { useToast } from "@/components/ui/Toast";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import FeeSignToggle, { cleanAmountInput, signedFeeAmount, type FeeSign } from "@/components/ops/FeeSignToggle";
import Input, { Label } from "@/components/ui/Input";
import PageContainer from "@/components/ui/PageContainer";
import SplitWorkspace from "@/components/ui/SplitWorkspace";
import ZaloNotificationSection from "@/components/ZaloNotificationSection";

const BANK_LABELS: Record<string, string> = {
  "970416": "ACB",
  ACB: "ACB",
  "970436": "Vietcombank",
  "970418": "BIDV",
  "970422": "MB Bank",
  "970407": "Techcombank",
  "970415": "VietinBank",
  "970423": "TPBank",
};
const getBankLabel = (id?: string) => BANK_LABELS[String(id || "").trim()] || id || "";

export default function InvoiceDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const { showToast } = useToast();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [addFeeOpen, setAddFeeOpen] = useState(false);
  const [feeForm, setFeeForm] = useState<{ name: string; amount: string; note: string; sign: FeeSign }>({
    name: "",
    amount: "",
    note: "",
    sign: "charge",
  });
  const [savingFee, setSavingFee] = useState(false);
  const [merging, setMerging] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const loadInvoiceOnly = async () => {
    try {
      const inv = await loadInvoice(String(id));
      setInvoice(inv);
    } catch (err: any) {
      showToast(err?.message || "Không tải lại được hóa đơn.", "error");
    }
  };

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [inv, txs] = await Promise.all([
          loadInvoice(String(id)),
          loadTransactionsByInvoice(String(id)),
        ]);
        setInvoice(inv);
        setTransactions((txs || []).filter((t) => String(t.invoice_id) === String(id)));
      } catch (err: any) {
        setError(err?.message || "Không tải được hóa đơn.");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  const invoiceRows = useMemo(() => {
    if (!invoice) return [];
    const items = invoice.items || [];
    return [
      { name: "Phòng", detail: "", amount: Number(invoice.room_fee || 0) },
      ...items.map((item: any) => ({
        name: item.name || "Khoản phí",
        detail: item.detail || "",
        amount: Number(item.amount || 0),
      })),
    ];
  }, [invoice]);

  if (loading) {
    return (
      <PageContainer width="split">
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Đang tải hóa đơn...
        </div>
      </PageContainer>
    );
  }
  if (error || !invoice) {
    return (
      <PageContainer width="split">
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error || "Không tìm thấy hóa đơn."}
        </div>
      </PageContainer>
    );
  }

  const total = Number(invoice.total_amount || 0);
  const paid = Number(invoice.paid_amount || 0);
  const outstanding = Math.max(0, total - paid);
  const status = normalizeInvoiceStatus(invoice);
  const isPaid = status === "paid";
  const carriedAmount = Number(invoice.carried_forward_amount || 0);
  const carriedTo = invoice.carriedTo;
  const isCarriedForward = carriedAmount > 0 || (Boolean(invoice.carriedForward) && !isPaid);
  const mergedInto = invoice.mergedInto ?? null;
  const mergedFrom = invoice.mergedFrom ?? [];
  const payVia = invoice.paymentInvoice ?? null;

  const pay = invoicePaymentView(invoice);
  const { bankId, accountNo, accountName } = pay;
  const paymentCode = pay.content;
  const qrUrl = pay.qrUrl || pay.staticQrUrl || "";

  const previousDebt = Number((invoice as any).previous_debt || 0);
  const previousCredit = Number((invoice as any).previous_credit || 0);
  const currentPayable = Math.max(0, total + carriedAmount - previousDebt + previousCredit);
  const mergedTotal = mergedFrom.reduce((sum, m) => sum + m.amount, 0);
  const debtRows =
    mergedFrom.length > 0
      ? [
          ...mergedFrom.map((m) => ({
            name: "Nợ cũ",
            detail: `Gộp từ hóa đơn T${m.month}/${m.year}`,
            amount: m.amount,
          })),
          ...(mergedTotal > previousDebt + 0.5
            ? [
                {
                  name: "Trừ nợ cũ",
                  detail: "Tiền khách trả dư trước đó",
                  amount: previousDebt - mergedTotal,
                },
              ]
            : []),
        ]
      : previousDebt > 0
      ? [{ name: "Nợ kỳ trước", detail: "Cộng từ hóa đơn kỳ trước", amount: previousDebt }]
      : [];

  const tableRows = [
    ...invoiceRows,
    ...debtRows,
    ...(previousCredit > 0
      ? [{ name: "Số dư", detail: "Tiền trả dư kỳ trước", amount: -previousCredit }]
      : []),
    ...(carriedAmount > 0
      ? [
          {
            name: mergedInto ? "Đã gộp" : "Chuyển kỳ sau",
            detail: carriedTo
              ? `Gộp vào hóa đơn T${carriedTo.month}/${carriedTo.year}`
              : "Sang hóa đơn kỳ sau",
            amount: -carriedAmount,
          },
        ]
      : []),
  ];

  const copyText = async (field: string, value: string) => {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setCopied(field);
    setTimeout(() => setCopied(null), 1500);
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const node = cardRef.current;
      if (!node) throw new Error("no-card");

      const html2canvas = (await import("html2canvas")).default;
      const canvas = await html2canvas(node, {
        backgroundColor: "#FFFEFB",
        scale: 2,
        useCORS: true,
        logging: false,
      });

      const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("no-blob");

      const fileName = `HoaDon_${(invoice.room_name || "phong").replace(/\s+/g, "")}_T${invoice.month}-${invoice.year}.png`;
      const file = new File([blob], fileName, { type: "image/png" });

      const nav = navigator as any;
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({
          files: [file],
          title: "Hóa đơn TrọCare",
          text: `Hóa đơn ${invoice.room_name || ""} T${invoice.month}/${invoice.year}`,
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        showToast("Đã tải ảnh hóa đơn PNG.", "success");
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      showToast("Không tạo được ảnh hóa đơn. Vui lòng thử lại.", "error");
    } finally {
      setSharing(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Bạn có chắc muốn xóa hóa đơn này?")) return;
    setDeleting(true);
    try {
      await apiDelete(`/invoices/${String(id)}`);
      router.push("/invoices");
    } catch (err: any) {
      showToast(err?.message || "Không thể xóa hóa đơn.", "error");
      setDeleting(false);
    }
  };

  const handleMerge = async () => {
    const target = invoice.mergeCandidate;
    if (!target) return;
    if (
      !confirm(
        `Gộp ${formatMoney(outstanding)} còn nợ của hóa đơn này vào hóa đơn T${target.month}/${target.year}?\nKhách chỉ cần quét QR của hóa đơn T${target.month}/${target.year} để trả cả hai.`,
      )
    )
      return;
    setMerging(true);
    try {
      await mergeInvoice(String(invoice.id), target.id);
      await loadInvoiceOnly();
      showToast(`Đã gộp vào hóa đơn T${target.month}/${target.year}.`, "success");
    } catch (err: any) {
      showToast(err?.message || "Không gộp được hóa đơn.", "error");
    } finally {
      setMerging(false);
    }
  };

  const handleUnmerge = async () => {
    if (!mergedInto) return;
    if (
      !confirm(
        `Tách hóa đơn này khỏi hóa đơn T${mergedInto.month}/${mergedInto.year}?\n${formatMoney(mergedInto.amount)} sẽ quay về thu trên hóa đơn này.`,
      )
    )
      return;
    setMerging(true);
    try {
      await unmergeInvoice(String(invoice.id));
      await loadInvoiceOnly();
      showToast("Đã tách hóa đơn.", "success");
    } catch (err: any) {
      showToast(err?.message || "Không tách được hóa đơn.", "error");
    } finally {
      setMerging(false);
    }
  };

  const statusLabel = mergedInto
    ? mergeStateLabel(mergedInto)
    : isCarriedForward
    ? "Đã chuyển nợ sang kỳ sau"
    : isPaid
    ? "Đã thanh toán"
    : status === "partial"
    ? "Còn thiếu"
    : "Chưa thanh toán";

  const statusColor = mergedInto
    ? mergedInto.state === "paid"
      ? "text-emerald-700"
      : "text-blue-600"
    : isCarriedForward
    ? "text-blue-600"
    : isPaid
    ? "text-emerald-700"
    : status === "partial"
    ? "text-amber-600"
    : "text-red-600";

  const canCollectDirect = outstanding > 0 && !isCarriedForward;
  const canCollectMerged = Boolean(mergedInto && payVia && pay.amount > 0);
  const hasPrimaryCollectCta = canCollectDirect || canCollectMerged;

  return (
    <PageContainer width="split">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/invoices"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700"
        >
          <ArrowLeft size={14} /> Danh sách hóa đơn
        </Link>
        <span className="text-xs font-medium text-slate-500">
          Hóa đơn #{String(invoice.id).slice(0, 8)} · Kỳ T{invoice.month}/{invoice.year}
        </span>
      </div>

      <SplitWorkspace
        asideWidth="wide"
        aside={
          <>
            {/* 1. Payment Summary & Short-label Actions Card */}
            <Card className="divide-y divide-slate-100">
              <div className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">
                      {invoice.room_name || "Hóa đơn phòng"} · T{invoice.month}/{invoice.year}
                    </div>
                    <div className={`mt-0.5 text-sm font-semibold ${statusColor}`}>{statusLabel}</div>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Tổng hóa đơn</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {formatMoney(total)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Đã thu</span>
                    <span className="font-semibold tabular-nums text-emerald-700">
                      {formatMoney(paid)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200/80 pt-1.5">
                    <span className="font-medium text-slate-700">Còn phải thu</span>
                    <span className="text-sm font-semibold tabular-nums text-blue-700">
                      {formatMoney(outstanding)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-0.5">
                  {canCollectDirect && (
                    <Button
                      href={`/payments/new?invoice_id=${invoice.id}`}
                      variant="primary"
                      size="md"
                      icon={<Wallet size={15} />}
                      className="w-full"
                    >
                      Ghi nhận thanh toán
                    </Button>
                  )}

                  {canCollectMerged && payVia && (
                    <Button
                      href={`/payments/new?invoice_id=${payVia.id}`}
                      variant="primary"
                      size="md"
                      icon={<Wallet size={15} />}
                      className="w-full"
                    >
                      Thu trên HĐ T{payVia.month}/{payVia.year}
                    </Button>
                  )}

                  <div
                    className={`grid gap-2 ${
                      !isPaid && !isCarriedForward ? "grid-cols-2" : "grid-cols-1"
                    }`}
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      className="w-full"
                      onClick={handleShare}
                      loading={sharing}
                      icon={<Download size={14} />}
                    >
                      {sharing ? "Đang xuất..." : "Tải ảnh PNG"}
                    </Button>

                    {!isPaid && !isCarriedForward && (
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        className="w-full"
                        onClick={() => setAddFeeOpen(true)}
                        icon={<PlusCircle size={14} />}
                      >
                        Phí phát sinh
                      </Button>
                    )}
                  </div>

                  {!mergedInto && invoice.mergeCandidate && outstanding > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full text-blue-700 border-blue-200 hover:bg-blue-50"
                      onClick={handleMerge}
                      loading={merging}
                      icon={<Layers size={14} />}
                    >
                      Gộp vào HĐ T{invoice.mergeCandidate.month}/{invoice.mergeCandidate.year}
                    </Button>
                  )}

                  {isCarriedForward && !mergedInto && (
                    <p className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700">
                      {carriedAmount > 0 ? `${formatMoney(carriedAmount)} còn thiếu` : "Phần còn thiếu"}{" "}
                      đã cộng vào{" "}
                      {carriedTo ? (
                        <Link href={`/invoices/${carriedTo.id}`} className="font-semibold underline">
                          HĐ T{carriedTo.month}/{carriedTo.year}
                        </Link>
                      ) : (
                        "hóa đơn kỳ sau"
                      )}
                      .
                    </p>
                  )}
                </div>
              </div>

              {!isPaid && !isCarriedForward && paid <= 0 && (
                <div className="flex items-center justify-between gap-2 bg-slate-50/60 px-4 py-2.5">
                  <span className="text-xs text-slate-500">Lập nhầm hóa đơn?</span>
                  <Button
                    type="button"
                    variant="danger-outline"
                    size="xs"
                    onClick={handleDelete}
                    loading={deleting}
                    icon={<Trash2 size={13} />}
                  >
                    {deleting ? "Đang xóa..." : "Xóa hóa đơn"}
                  </Button>
                </div>
              )}
            </Card>

            {/* 2. Zalo Delivery Card */}
            <ZaloNotificationSection
              invoice={invoice}
              onStatusChange={loadInvoiceOnly}
              primaryCta={!hasPrimaryCollectCta}
            />
          </>
        }
      >
        {/* ── LEFT COLUMN: BANK-GRADE PAPER INVOICE VOUCHER (Clean #FFFEFB surface for PNG export) ── */}
        <div className="space-y-4">
          <div
            ref={cardRef}
            className="overflow-hidden rounded-2xl border border-[#DFDFDB] bg-[#FFFEFB] shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.05)]"
          >
            {/* Subtle top architectural voucher strip */}
            <div
              className={`h-1 w-full ${
                isPaid ? "bg-emerald-600" : status === "overdue" ? "bg-rose-600" : "bg-blue-600"
              }`}
            />

            {/* Bank-Grade Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8E8E3] px-5 py-4 sm:px-6 sm:py-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold tracking-tight text-blue-700">TrọCare</span>
                  <span className="text-slate-300">·</span>
                  <span className="text-xs font-medium text-slate-600">
                    Kỳ T{invoice.month}/{invoice.year}
                  </span>
                </div>
                <h1 className="mt-1 text-base font-semibold tracking-tight text-[#0B1220] sm:text-lg">
                  Thông báo tiền phòng T{invoice.month}/{invoice.year}
                </h1>
              </div>
              <div className="text-left sm:text-right">
                {paymentCode && (
                  <div className="inline-flex items-center rounded-md border border-[#E4E5E2] bg-[#F5F5F2] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0B1220]">
                    {paymentCode}
                  </div>
                )}
                <div className={`mt-1 text-xs font-semibold ${statusColor}`}>{statusLabel}</div>
              </div>
            </div>

            <div className="px-5 py-5 sm:px-6">
              {/* Recipient architectural metadata band */}
              <div className="mb-5 grid grid-cols-2 gap-3 rounded-xl border border-[#EAEAE5] bg-[#F8F8F5] p-3.5 sm:grid-cols-4">
                <RecipientCell label="Khách thuê" value={invoice.tenant_name || "Khách thuê"} bold />
                <RecipientCell label="Số điện thoại" value={(invoice as any).tenant_phone || "—"} />
                <RecipientCell label="Phòng">
                  <span className="mt-0.5 inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                    {invoice.room_name || "Phòng"}
                  </span>
                </RecipientCell>
                <RecipientCell label="Kỳ thanh toán" value={`Tháng ${invoice.month}/${invoice.year}`} />
              </div>

              {/* Hairline Bank-Grade Fee Table */}
              <div className="mb-5 overflow-hidden rounded-xl border border-[#E4E5E2]">
                <div className="grid grid-cols-[24px_72px_1fr_86px] border-b border-[#E4E5E2] bg-[#F5F5F2] text-[11px] font-semibold text-slate-600 sm:grid-cols-[36px_96px_1fr_108px]">
                  <Cell center>#</Cell>
                  <Cell>Khoản mục</Cell>
                  <Cell>Chi tiết</Cell>
                  <Cell right>Thành tiền</Cell>
                </div>
                <div className="divide-y divide-[#ECECE8] bg-white text-[11px] sm:text-xs">
                  {tableRows.map((row, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-[24px_72px_1fr_86px] items-center sm:grid-cols-[36px_96px_1fr_108px]"
                    >
                      <Cell center muted>{i + 1}</Cell>
                      <Cell bold>{row.name}</Cell>
                      <Cell muted>{row.detail}</Cell>
                      <Cell right bold>{formatMoney(row.amount)}</Cell>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-[24px_72px_1fr_86px] items-center border-t border-[#E4E5E2] bg-[#F8F8F5] text-[11px] sm:grid-cols-[36px_96px_1fr_108px] sm:text-xs">
                  <Cell />
                  <Cell />
                  <Cell bold>Tổng tiền kỳ này</Cell>
                  <Cell right bold>{formatMoney(total)}</Cell>
                </div>
              </div>

              {/* Payment section */}
              <div className="flex flex-col items-start gap-5 sm:flex-row">
                <div className="min-w-0 w-full flex-1 text-xs text-[#0B1220]">
                  <p className="mb-2 text-xs font-semibold text-[#0B1220]">Chi tiết thanh toán</p>
                  <div className="space-y-1">
                    {previousCredit > 0 && (
                      <PaymentLine
                        label="Số dư kỳ trước (đã trừ)"
                        value={formatMoney(previousCredit)}
                      />
                    )}
                    {previousDebt > 0 && (
                      <PaymentLine label="Nợ kỳ trước" value={formatMoney(previousDebt)} />
                    )}
                    <PaymentLine label="Phải trả tháng này" value={formatMoney(currentPayable)} />
                    {carriedAmount > 0 && (
                      <PaymentLine
                        label={
                          carriedTo
                            ? `Đã chuyển sang HĐ T${carriedTo.month}/${carriedTo.year}`
                            : "Đã chuyển sang kỳ sau"
                        }
                        value={formatMoney(carriedAmount)}
                      />
                    )}
                    <PaymentLine label="Đã thu" value={formatMoney(paid)} />
                  </div>

                  {/* Payable Hero Box */}
                  <div className="my-3 flex items-baseline justify-between gap-2 rounded-xl border border-blue-200/80 bg-blue-50/60 px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-blue-950">Cần thanh toán</span>
                    <span className="text-lg font-semibold tracking-tight tabular-nums text-blue-700">
                      {formatMoney(outstanding)}
                    </span>
                  </div>

                  {/* Bank info with export-safe copy */}
                  <div className="space-y-2 rounded-xl border border-[#E4E5E2] bg-white p-3.5">
                    <CopyLine
                      label="Nội dung CK"
                      value={paymentCode || "—"}
                      mono
                      copied={copied === "code"}
                      onCopy={() => copyText("code", paymentCode)}
                    />
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600">Ngân hàng</span>
                      <span className="font-semibold text-[#0B1220]">{getBankLabel(bankId) || "—"}</span>
                    </div>
                    <CopyLine
                      label="Số tài khoản"
                      value={accountNo || "—"}
                      mono
                      copied={copied === "account"}
                      onCopy={() => copyText("account", accountNo)}
                    />
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600">Chủ tài khoản</span>
                      <span className="font-semibold uppercase text-[#0B1220]">{accountName || "—"}</span>
                    </div>
                  </div>
                </div>

                {/* Right: QR */}
                <div className="flex shrink-0 flex-col items-center gap-2 self-center sm:self-start">
                  {qrUrl ? (
                    <div className="rounded-xl border border-[#E4E5E2] bg-white p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                      {/* eslint-disable-next-line @next/next/no-img-element -- Direct external QR image needed for html2canvas export */}
                      <img src={qrUrl} alt="QR thanh toán" className="h-52 w-52 object-contain" />
                    </div>
                  ) : (
                    <div className="flex h-52 w-52 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-[#F8F8F5] p-4 text-center text-xs font-semibold text-slate-600">
                      {pay.amount <= 0
                        ? mergedInto?.state === "paid"
                          ? `Đã thanh toán qua HĐ T${mergedInto.month}/${mergedInto.year}`
                          : "Hóa đơn đã thu đủ"
                        : pay.hasAccount
                        ? "Chưa có mã chuyển khoản"
                        : "Chưa cấu hình tài khoản nhận tiền (Cài đặt → Kết nối SePay)"}
                    </div>
                  )}
                  {payVia && pay.qrUrl && (
                    <p className="max-w-52 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-center text-[11px] font-semibold text-blue-800">
                      QR của HĐ T{payVia.month}/{payVia.year} (đã gộp) · 1 lần quét trả cả hóa đơn này
                    </p>
                  )}
                  <p className="max-w-52 text-center text-[11px] leading-snug text-slate-600">
                    {pay.qrUrl
                      ? `Quét VietQR thanh toán ${formatMoney(pay.amount)}`
                      : pay.staticQrUrl
                      ? `QR tĩnh: nhập ${formatMoney(pay.amount)}, nội dung ${paymentCode}`
                      : ""}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {mergedInto && (
            <MergedIntoCard
              merged={mergedInto}
              unmerge={invoice.unmerge ?? null}
              busy={merging}
              onUnmerge={handleUnmerge}
            />
          )}
          {mergedFrom.length > 0 && <MergedFromCard items={mergedFrom} />}

          {/* Transaction history */}
          {transactions.length > 0 && (
            <Card className="overflow-hidden">
              <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-2.5 text-xs font-semibold text-slate-700">
                <History size={14} /> Lịch sử thanh toán
              </div>
              <div className="divide-y divide-slate-100">
                {transactions.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {tx.description || "Thanh toán hóa đơn"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {tx.date} · Ví {tx.wallet_name || "#" + tx.wallet_id}
                      </div>
                    </div>
                    <div className="shrink-0 text-xs font-semibold tabular-nums text-emerald-700">
                      +{formatMoney(tx.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </SplitWorkspace>

      {addFeeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAddFeeOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-fee-title"
            className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <h2 id="add-fee-title" className="text-lg font-semibold text-slate-950">
                Phí phát sinh / giảm trừ
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAddFeeOpen(false)}
                aria-label="Đóng"
                icon={<X size={16} />}
              />
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const amount = signedFeeAmount(feeForm.sign, feeForm.amount);
                if (!feeForm.name.trim()) return showToast("Vui lòng nhập nội dung khoản phí.", "error");
                if (!amount) return showToast("Vui lòng nhập số tiền hợp lệ.", "error");
                if (total + amount < paid)
                  return showToast("Khoản giảm trừ làm tổng hóa đơn thấp hơn số tiền đã thu.", "error");
                const verb = amount < 0 ? `Giảm ${formatMoney(-amount)}` : `Thu thêm ${formatMoney(amount)}`;
                if (
                  !confirm(
                    `${verb} — "${feeForm.name.trim()}"?\nTổng hóa đơn mới: ${formatMoney(total + amount)}`,
                  )
                )
                  return;
                setSavingFee(true);
                try {
                  await addInvoiceItem(String(invoice.id), {
                    name: feeForm.name.trim(),
                    amount,
                    note: feeForm.note.trim() || undefined,
                  });
                  await loadInvoiceOnly();
                  showToast("Đã thêm khoản phí vào hóa đơn.", "success");
                  setAddFeeOpen(false);
                  setFeeForm({ name: "", amount: "", note: "", sign: "charge" });
                } catch (err: any) {
                  showToast(err?.message || "Lỗi khi thêm khoản phí.", "error");
                } finally {
                  setSavingFee(false);
                }
              }}
              className="space-y-3.5"
            >
              <div>
                <Label>Loại khoản</Label>
                <FeeSignToggle
                  value={feeForm.sign}
                  onChange={(sign) => setFeeForm((p) => ({ ...p, sign }))}
                />
              </div>
              <div>
                <Label>Nội dung *</Label>
                <Input
                  placeholder={
                    feeForm.sign === "discount"
                      ? "Vd: Giảm do mất nước 2 ngày"
                      : "Vd: Sửa khóa, vệ sinh máy lạnh..."
                  }
                  value={feeForm.name}
                  onChange={(e) => setFeeForm((p) => ({ ...p, name: e.target.value }))}
                  required
                />
              </div>
              <div>
                <Label>{feeForm.sign === "discount" ? "Số tiền giảm (₫) *" : "Số tiền (₫) *"}</Label>
                <Input
                  inputMode="numeric"
                  placeholder="0"
                  value={feeForm.amount ? new Intl.NumberFormat("vi-VN").format(Number(feeForm.amount)) : ""}
                  onChange={(e) => setFeeForm((p) => ({ ...p, amount: cleanAmountInput(e.target.value) }))}
                  required
                />
                {Number(feeForm.amount) > 0 && (
                  <p
                    className={`mt-1 text-xs font-medium ${
                      feeForm.sign === "discount" ? "text-emerald-700" : "text-slate-500"
                    }`}
                  >
                    Tổng hóa đơn: {formatMoney(total)} →{" "}
                    <span className="font-semibold">
                      {formatMoney(total + signedFeeAmount(feeForm.sign, feeForm.amount))}
                    </span>
                  </p>
                )}
              </div>
              <div>
                <Label>Ghi chú (tuỳ chọn)</Label>
                <Input
                  placeholder="Hiện ở cột Chi tiết trên hóa đơn"
                  value={feeForm.note}
                  onChange={(e) => setFeeForm((p) => ({ ...p, note: e.target.value }))}
                />
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-3.5 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setAddFeeOpen(false)}>
                  Hủy
                </Button>
                <Button type="submit" variant="primary" loading={savingFee} disabled={savingFee}>
                  Thêm vào hóa đơn
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PageContainer>
  );
}

function RecipientCell({
  label,
  value,
  bold,
  children,
}: {
  label: string;
  value?: string;
  bold?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-medium text-slate-600">{label}</div>
      {children ?? (
        <div className={`mt-0.5 truncate text-xs sm:text-sm ${bold ? "font-semibold" : "font-medium"} text-[#0B1220]`}>
          {value}
        </div>
      )}
    </div>
  );
}

function Cell({
  children,
  center,
  right,
  bold,
  muted,
}: {
  children?: React.ReactNode;
  center?: boolean;
  right?: boolean;
  bold?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={`px-2 py-2 sm:px-3 ${center ? "text-center tabular-nums" : ""} ${
        right ? "whitespace-nowrap text-right tabular-nums" : ""
      } ${bold ? "font-semibold text-[#0B1220]" : muted ? "text-slate-600" : "text-[#0B1220]"}`}
    >
      {children}
    </div>
  );
}

function PaymentLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2 py-0.5 text-xs">
      <span className="text-slate-600">{label}</span>
      <span className="font-semibold tabular-nums text-[#0B1220]">{value}</span>
    </div>
  );
}

function CopyLine({
  label,
  value,
  mono,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  mono?: boolean;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="shrink-0 text-slate-600">{label}</span>
      <div className="flex min-w-0 items-center gap-1.5">
        <span className={`truncate font-semibold ${mono ? "font-mono" : ""} text-[#0B1220]`}>{value}</span>
        {value && value !== "-" && value !== "—" && (
          <span data-html2canvas-ignore="true" className="shrink-0">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onCopy}
              className="min-h-6 h-6 px-1.5 py-0 text-[10px]"
            >
              {copied ? <Check size={10} className="text-emerald-600" /> : <Copy size={10} />}
              {copied ? "Đã chép" : "Chép"}
            </Button>
          </span>
        )}
      </div>
    </div>
  );
}

const MERGE_CHIP: Record<MergeState, string> = {
  paid: "bg-emerald-100 text-emerald-800",
  partial: "bg-amber-100 text-amber-800",
  pending: "bg-slate-100 text-slate-600",
};
const MERGE_CHIP_LABEL: Record<MergeState, string> = {
  paid: "Đã trả",
  partial: "Trả một phần",
  pending: "Chờ trả",
};

function MergeProgress({ settled, amount }: { settled: number; amount: number }) {
  const pct = amount > 0 ? Math.min(100, Math.round((settled / amount) * 100)) : 100;
  return (
    <div className="mt-2">
      <div className="h-1.5 overflow-hidden rounded-full bg-blue-100">
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] font-medium tabular-nums text-slate-500">
        <span>Đã thu {formatMoney(settled)}</span>
        <span>/ {formatMoney(amount)}</span>
      </div>
    </div>
  );
}

function MergedIntoCard({
  merged,
  unmerge,
  busy,
  onUnmerge,
}: {
  merged: NonNullable<Invoice["mergedInto"]>;
  unmerge: Invoice["unmerge"];
  busy: boolean;
  onUnmerge: () => void;
}) {
  const via = merged.payVia;
  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg bg-blue-600 p-1.5 text-white">
          <Layers size={15} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold text-slate-900">
              Đã gộp {formatMoney(merged.amount)} vào{" "}
              <Link href={`/invoices/${merged.id}`} className="text-blue-700 underline">
                hóa đơn T{merged.month}/{merged.year}
              </Link>
            </p>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${MERGE_CHIP[merged.state]}`}>
              {MERGE_CHIP_LABEL[merged.state]}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Khách quét QR của HĐ T{via.month}/{via.year} (hoặc QR trên phiếu này) là trả luôn cả hai.
          </p>
          <MergeProgress settled={merged.settledAmount} amount={merged.amount} />
          {unmerge &&
            (unmerge.allowed ? (
              <button
                type="button"
                onClick={onUnmerge}
                disabled={busy}
                className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-red-600 disabled:opacity-50"
              >
                <Unlink size={12} /> Tách khỏi hóa đơn T{merged.month}/{merged.year}
              </button>
            ) : merged.state !== "paid" && unmerge.reason ? (
              <p className="mt-2 text-[11px] text-slate-400">Không tách được: {unmerge.reason}</p>
            ) : null)}
        </div>
      </div>
    </div>
  );
}

function MergedFromCard({ items }: { items: NonNullable<Invoice["mergedFrom"]> }) {
  const total = items.reduce((sum, m) => sum + m.amount, 0);
  const settled = items.reduce((sum, m) => sum + m.settledAmount, 0);
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
        <Layers size={15} className="text-blue-600" /> Hóa đơn đã gộp vào đây
      </div>
      <p className="mt-0.5 text-[11px] text-slate-500">
        Một QR trả tất cả. Tiền về trừ nợ cũ trước, rồi tới tiền tháng này.
      </p>
      <div className="mt-2.5 divide-y divide-slate-100">
        {items.map((m) => (
          <Link
            key={m.id}
            href={`/invoices/${m.id}`}
            className="flex items-center justify-between gap-3 py-2 text-xs hover:bg-slate-50"
          >
            <span className="font-semibold text-blue-700">Hóa đơn T{m.month}/{m.year}</span>
            <span className="flex items-center gap-2">
              <span className="font-semibold tabular-nums text-slate-900">{formatMoney(m.amount)}</span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${MERGE_CHIP[m.state]}`}>
                {MERGE_CHIP_LABEL[m.state]}
              </span>
            </span>
          </Link>
        ))}
      </div>
      <MergeProgress settled={settled} amount={total} />
    </Card>
  );
}
