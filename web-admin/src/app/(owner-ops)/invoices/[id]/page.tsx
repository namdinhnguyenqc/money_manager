"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Check, Copy, Wallet, Trash2, History, PlusCircle, X, Layers, Unlink } from "lucide-react";
import { Invoice, Transaction, invoicePaymentView, formatMoney, loadInvoice, normalizeInvoiceStatus, loadTransactionsByInvoice, addInvoiceItem, mergeInvoice, unmergeInvoice, mergeStateLabel, type MergeState } from "@/lib/rentalOps";
import { apiDelete } from "@/utils/apiClient";
import { useToast } from "@/components/ui/Toast";
import Button from "@/components/ui/Button";
import FeeSignToggle, { cleanAmountInput, signedFeeAmount, type FeeSign } from "@/components/ops/FeeSignToggle";
import Input, { Label } from "@/components/ui/Input";
import PageContainer from "@/components/ui/PageContainer";
import ZaloNotificationSection from "@/components/ZaloNotificationSection";

const BANK_LABELS: Record<string, string> = {
  "970416": "ACB", "ACB": "ACB", "970436": "Vietcombank", "970418": "BIDV",
  "970422": "MB Bank", "970407": "Techcombank", "970415": "VietinBank", "970423": "TPBank",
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
  const [feeForm, setFeeForm] = useState<{ name: string; amount: string; note: string; sign: FeeSign }>({ name: "", amount: "", note: "", sign: "charge" });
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
        // The invoice already carries its payment account and QR (resolved on the server).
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
      ...items.map((item: any) => ({ name: item.name || "Khoản phí", detail: item.detail || "", amount: Number(item.amount || 0) })),
    ];
  }, [invoice]);

  if (loading) return <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Đang tải hóa đơn...</div>;
  if (error || !invoice) return <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error || "Không tìm thấy hóa đơn."}</div>;

  const total = Number(invoice.total_amount || 0);
  const paid = Number(invoice.paid_amount || 0);
  const outstanding = Math.max(0, total - paid);
  const status = normalizeInvoiceStatus(invoice);
  const isPaid = status === "paid";
  // Part of this bill moved onto a later invoice ("cấn công nợ kỳ trước"), so
  // nothing is left to collect here; the later invoice holds that debt now.
  const carriedAmount = Number(invoice.carried_forward_amount || 0);
  const carriedTo = invoice.carriedTo;
  const isCarriedForward = carriedAmount > 0 || (Boolean(invoice.carriedForward) && !isPaid);
  // Gộp hóa đơn: this bill went into a later one, or took over earlier ones.
  const mergedInto = invoice.mergedInto ?? null;
  const mergedFrom = invoice.mergedFrom ?? [];
  const payVia = invoice.paymentInvoice ?? null;

  // Account, amount and QR come from the server, the same on every screen.
  const pay = invoicePaymentView(invoice);
  const { bankId, accountNo, accountName } = pay;
  const paymentCode = pay.content;
  const qrUrl = pay.qrUrl || pay.staticQrUrl || "";

  const previousDebt = Number((invoice as any).previous_debt || 0);
  const previousCredit = Number((invoice as any).previous_credit || 0);
  const currentPayable = Math.max(0, total + carriedAmount - previousDebt + previousCredit);
  // Rows that make the table add up to its total, not just the line items.
  const mergedTotal = mergedFrom.reduce((sum, m) => sum + m.amount, 0);
  const debtRows = mergedFrom.length > 0
    ? [
        ...mergedFrom.map((m) => ({ name: "Nợ cũ", detail: `Gộp từ hóa đơn T${m.month}/${m.year}`, amount: m.amount })),
        // Tenant credit that already covered part of the old debt.
        ...(mergedTotal > previousDebt + 0.5 ? [{ name: "Trừ nợ cũ", detail: "Tiền khách trả dư trước đó", amount: previousDebt - mergedTotal }] : []),
      ]
    : previousDebt > 0 ? [{ name: "Nợ kỳ trước", detail: "Cộng từ hóa đơn kỳ trước", amount: previousDebt }] : [];
  const tableRows = [
    ...invoiceRows,
    ...debtRows,
    ...(previousCredit > 0 ? [{ name: "Số dư", detail: "Tiền trả dư kỳ trước", amount: -previousCredit }] : []),
    ...(carriedAmount > 0
      ? [{ name: mergedInto ? "Đã gộp" : "Chuyển kỳ sau", detail: carriedTo ? `Gộp vào hóa đơn T${carriedTo.month}/${carriedTo.year}` : "Sang hóa đơn kỳ sau", amount: -carriedAmount }]
      : []),
  ];

  const copyText = async (field: string, value: string) => {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setCopied(field);
    setTimeout(() => setCopied(null), 1500);
  };

  // Capture the invoice card as a PNG and share/download it — so the owner can
  // send the actual bill image to Zalo/Messenger (matches the mobile app).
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

      // Prefer native share sheet with the image file (mobile → Zalo/Messenger).
      const nav = navigator as any;
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({
          files: [file],
          title: "Hóa đơn TrọCare",
          text: `Hóa đơn ${invoice.room_name || ""} T${invoice.month}/${invoice.year}`,
        });
      } else {
        // Desktop / unsupported: download the PNG so the owner can attach it.
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        showToast("Đã tải ảnh hóa đơn — gửi qua Zalo/Messenger.", "success");
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return; // user cancelled the share sheet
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
    if (!confirm(`Gộp ${formatMoney(outstanding)} còn nợ của hóa đơn này vào hóa đơn T${target.month}/${target.year}?\nKhách chỉ cần quét QR của hóa đơn T${target.month}/${target.year} để trả cả hai.`)) return;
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
    if (!confirm(`Tách hóa đơn này khỏi hóa đơn T${mergedInto.month}/${mergedInto.year}?\n${formatMoney(mergedInto.amount)} sẽ quay về thu trên hóa đơn này.`)) return;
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
    ? mergedInto.state === "paid" ? "text-emerald-700" : "text-blue-600"
    : isCarriedForward ? "text-blue-600" : isPaid ? "text-emerald-700" : status === "partial" ? "text-amber-600" : "text-red-600";

  return (
    <PageContainer width="narrow">
      {/* Back */}
      <Link href="/invoices" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-blue-700">
        <ArrowLeft size={15} /> Quay lại hóa đơn
      </Link>

      {/* Paper card — match mobile style */}
      <div ref={cardRef} className="rounded-xl border border-slate-300 bg-[#FFFEFB] shadow-sm overflow-hidden">
        {/* Title */}
        <div className="border-b border-slate-200 px-5 py-4 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">TrọCare</p>
          <h1 className="mt-1 text-base font-black uppercase tracking-wide text-slate-900">
            THÔNG BÁO TIỀN PHÒNG TRỌ T{invoice.month}/{invoice.year}
          </h1>
        </div>

        <div className="px-5 py-4">
          {/* Recipient grid — 2×2 like mobile */}
          <div className="mb-5 grid grid-cols-2 gap-x-6 gap-y-3">
            <RecipientCell label="Kính gửi:" value={invoice.tenant_name || "Khách thuê"} bold />
            <RecipientCell label="Số điện thoại:" value={(invoice as any).tenant_phone || "-"} />
            <RecipientCell label="Ở phòng số:">
              <span className="inline-flex items-center gap-1 rounded-sm bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                {invoice.room_name || "Phòng"}
              </span>
            </RecipientCell>
            <RecipientCell label="Trạng thái:">
              <span className={`text-sm font-bold ${statusColor}`}>{statusLabel}</span>
            </RecipientCell>
          </div>

          {/* Fee table — border style like paper */}
          <div className="mb-5 overflow-hidden border border-slate-900 text-[11px]">
            <div className="grid grid-cols-[36px_80px_1fr_96px] border-b border-slate-900 bg-slate-50 font-black uppercase">
              <Cell center border>STT</Cell>
              <Cell border>Khoản</Cell>
              <Cell border>Chi tiết</Cell>
              <Cell center>Thành tiền</Cell>
            </div>
            {tableRows.map((row, i) => (
              <div key={i} className="grid grid-cols-[36px_80px_1fr_96px] border-b border-slate-900 last:border-b-0">
                <Cell center border>{i + 1}</Cell>
                <Cell border>{row.name}</Cell>
                <Cell border muted>{row.detail}</Cell>
                <Cell center>{formatMoney(row.amount)}</Cell>
              </div>
            ))}
            <div className="grid grid-cols-[36px_80px_1fr_96px] bg-slate-50">
              <Cell center border>{tableRows.length + 1}</Cell>
              <Cell border />
              <Cell border><span className="font-black">Cộng:</span></Cell>
              <Cell center><span className="font-black">{formatMoney(total)}</span></Cell>
            </div>
          </div>

          {/* Payment section — left text, right QR */}
          <div className="flex flex-col sm:flex-row gap-4 items-start">
            {/* Left: payment breakdown + bank info */}
            <div className="flex-1 min-w-0 text-[11px] text-slate-900">
              <p className="mb-2 font-black underline">Phần Thanh toán:</p>
              {previousCredit > 0 && (
                <PaymentLine label="Số dư kỳ trước (đã trừ vào bill):" value={`${formatMoney(previousCredit)} đ`} />
              )}
              <PaymentLine label="Số tiền còn nợ tháng trước:" value={`${formatMoney(previousDebt)} đ`} />
              <PaymentLine label="Phải trả tháng này:" value={`${formatMoney(currentPayable)} đ`} />
              {carriedAmount > 0 && (
                <PaymentLine
                  label={carriedTo ? `Đã chuyển sang HĐ T${carriedTo.month}/${carriedTo.year}:` : "Đã chuyển sang kỳ sau:"}
                  value={`${formatMoney(carriedAmount)} đ`}
                />
              )}
              <PaymentLine label="Trả cọc:" value="0 đ" />
              <div className="mt-2 mb-3 flex justify-between gap-2 border-t border-slate-300 pt-2">
                <span className="font-black">Thành tiền phải trả:</span>
                <span className="font-black">{formatMoney(outstanding)} đ</span>
              </div>

              {/* Bank info with copy */}
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3">
                <CopyLine
                  label="Mã QR Code:"
                  value={paymentCode || "-"}
                  mono
                  copied={copied === "code"}
                  onCopy={() => copyText("code", paymentCode)}
                />
                <div className="text-[11px]"><span className="font-semibold text-slate-500">Ngân hàng: </span><span className="font-bold">{getBankLabel(bankId) || "-"}</span></div>
                <CopyLine
                  label="Số tài khoản:"
                  value={accountNo || "-"}
                  mono
                  copied={copied === "account"}
                  onCopy={() => copyText("account", accountNo)}
                />
                <div className="text-[11px]"><span className="font-semibold text-slate-500">Người thụ hưởng: </span><span className="font-bold uppercase">{accountName || "-"}</span></div>
              </div>
            </div>

            {/* Right: QR */}
            <div className="shrink-0 flex flex-col items-center gap-1.5">
              {qrUrl ? (
                <div className="rounded-lg border border-slate-200 bg-white p-2 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element -- Direct external QR image needed for html2canvas export */}
                  <img src={qrUrl} alt="QR thanh toán" className="h-64 w-64 object-contain" />
                </div>
              ) : (
                <div className="flex h-64 w-64 items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center text-[10px] font-semibold text-slate-400">
                  {pay.amount <= 0 ? (mergedInto?.state === "paid" ? `Đã thanh toán qua HĐ T${mergedInto.month}/${mergedInto.year}` : "Hóa đơn không còn tiền phải thu") : pay.hasAccount ? "Chưa có mã chuyển khoản" : "Chưa cấu hình tài khoản nhận tiền (Cài đặt → Thanh toán)"}
                </div>
              )}
              {payVia && pay.qrUrl && (
                <p className="max-w-64 rounded-md bg-blue-50 px-2 py-1 text-center text-[10px] font-semibold text-blue-700">
                  QR của HĐ T{payVia.month}/{payVia.year} (đã gộp) · một lần quét trả cả hóa đơn này
                </p>
              )}
              <p className="text-[10px] text-slate-400 text-center">
                {pay.qrUrl ? `Quét để thanh toán ${formatMoney(pay.amount)}` : pay.staticQrUrl ? `QR tĩnh: nhập ${formatMoney(pay.amount)}, ghi nội dung ${paymentCode}` : ""}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Transaction history */}
      {transactions.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700">
            <History size={15} /> Lịch sử thanh toán
          </div>
          <div className="divide-y divide-slate-100">
            {transactions.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                <div>
                  <div className="font-medium text-slate-900">{tx.description || "Thanh toán hóa đơn"}</div>
                  <div className="text-xs text-slate-500">{tx.date} · Ví {tx.wallet_name || "#" + tx.wallet_id}</div>
                </div>
                <div className="font-bold text-emerald-700">+{formatMoney(tx.amount)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="mt-4 flex flex-col gap-3">
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={handleShare}
          loading={sharing}
          icon={<Copy size={17} />}
        >
          {sharing ? "Đang tạo ảnh..." : "Chia sẻ ảnh hóa đơn (Zalo / Messenger)"}
        </Button>
        {mergedInto && <MergedIntoCard merged={mergedInto} unmerge={invoice.unmerge ?? null} busy={merging} onUnmerge={handleUnmerge} />}
        {mergedFrom.length > 0 && <MergedFromCard items={mergedFrom} />}
        {mergedInto && payVia && pay.amount > 0 && (
          <Button
            href={`/payments/new?invoice_id=${payVia.id}`}
            variant="primary"
            size="lg"
            icon={<Wallet size={17} />}
            className="w-full bg-emerald-600 border-emerald-600 hover:bg-emerald-700 hover:border-emerald-700"
          >
            Thu tiền trên HĐ T{payVia.month}/{payVia.year} ({formatMoney(pay.amount)})
          </Button>
        )}
        {!mergedInto && invoice.mergeCandidate && outstanding > 0 && (
          <Button variant="outline" size="lg" className="w-full border-blue-200 text-blue-700" onClick={handleMerge} loading={merging} icon={<Layers size={17} />}>
            Gộp vào hóa đơn T{invoice.mergeCandidate.month}/{invoice.mergeCandidate.year} (một QR trả cả hai)
          </Button>
        )}
        {outstanding > 0 && !isCarriedForward && (
          <Button
            href={`/payments/new?invoice_id=${invoice.id}`}
            variant="primary"
            size="lg"
            icon={<Wallet size={17} />}
            className="w-full bg-emerald-600 border-emerald-600 hover:bg-emerald-700 hover:border-emerald-700"
          >
            Thu tiền
          </Button>
        )}
        {isCarriedForward && !mergedInto && (
          <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-center text-xs font-semibold text-blue-700">
            {carriedAmount > 0 ? `${formatMoney(carriedAmount)} còn thiếu` : "Phần còn thiếu"} của hóa đơn này đã được cộng vào{" "}
            {carriedTo ? (
              <Link href={`/invoices/${carriedTo.id}`} className="underline">hóa đơn T{carriedTo.month}/{carriedTo.year}</Link>
            ) : "hóa đơn kỳ sau"}
            {" "}— thu tiền trên hóa đơn đó.
          </p>
        )}
        {!isPaid && !isCarriedForward && (
          <Button
            variant="warning"
            size="lg"
            className="w-full"
            onClick={() => setAddFeeOpen(true)}
            icon={<PlusCircle size={17} />}
          >
            Thêm phí phát sinh / giảm trừ
          </Button>
        )}
        {!isPaid && !isCarriedForward && paid <= 0 && (
          <Button
            variant="danger-ghost"
            size="lg"
            className="w-full border border-red-200 bg-red-50"
            onClick={handleDelete}
            loading={deleting}
            icon={<Trash2 size={17} />}
          >
            {deleting ? "Đang xóa..." : "Xóa hóa đơn"}
          </Button>
        )}
      </div>

      {addFeeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setAddFeeOpen(false); }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="add-fee-title" className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <h2 id="add-fee-title" className="text-xl font-bold text-slate-950">Phí phát sinh / giảm trừ</h2>
              <Button type="button" variant="ghost" size="sm" onClick={() => setAddFeeOpen(false)} aria-label="Đóng" icon={<X size={18} />} />
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const amount = signedFeeAmount(feeForm.sign, feeForm.amount);
                if (!feeForm.name.trim()) return showToast("Vui lòng nhập nội dung khoản phí.", "error");
                if (!amount) return showToast("Vui lòng nhập số tiền hợp lệ.", "error");
                if (total + amount < paid) return showToast("Khoản giảm trừ làm tổng hóa đơn thấp hơn số tiền đã thu.", "error");
                const verb = amount < 0 ? `Giảm ${formatMoney(-amount)}` : `Thu thêm ${formatMoney(amount)}`;
                if (!confirm(`${verb} — "${feeForm.name.trim()}"?\nTổng hóa đơn mới: ${formatMoney(total + amount)}`)) return;
                setSavingFee(true);
                try {
                  await addInvoiceItem(String(invoice.id), { name: feeForm.name.trim(), amount, note: feeForm.note.trim() || undefined });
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
              className="space-y-4"
            >
              <div>
                <Label>Loại khoản</Label>
                <FeeSignToggle value={feeForm.sign} onChange={(sign) => setFeeForm((p) => ({ ...p, sign }))} />
              </div>
              <div>
                <Label>Nội dung *</Label>
                <Input
                  placeholder={feeForm.sign === "discount" ? "Vd: Giảm do mất nước 2 ngày" : "Vd: Sửa khóa, vệ sinh máy lạnh..."}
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
                  <p className={`mt-1.5 text-xs font-medium ${feeForm.sign === "discount" ? "text-emerald-700" : "text-slate-500"}`}>
                    Tổng hóa đơn: {formatMoney(total)} → <span className="font-bold">{formatMoney(total + signedFeeAmount(feeForm.sign, feeForm.amount))}</span>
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
              <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setAddFeeOpen(false)}>Hủy</Button>
                <Button type="submit" variant="primary" loading={savingFee} disabled={savingFee}>Thêm vào hóa đơn</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ZaloNotificationSection invoice={invoice} onStatusChange={loadInvoiceOnly} />
    </PageContainer>
  );
}

/* Small helper components */
function RecipientCell({ label, value, bold, children }: { label: string; value?: string; bold?: boolean; children?: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] font-semibold text-slate-700">{label}</div>
      {children ?? <div className={`mt-0.5 text-sm ${bold ? "font-bold" : "font-medium"} text-slate-900`}>{value}</div>}
    </div>
  );
}

function Cell({ children, center, border, muted }: { children?: React.ReactNode; center?: boolean; border?: boolean; muted?: boolean }) {
  return (
    <div className={`px-1.5 py-1.5 ${center ? "text-center" : ""} ${border ? "border-r border-slate-900" : ""} ${muted ? "text-slate-500" : "text-slate-900"}`}>
      {children}
    </div>
  );
}

function PaymentLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2 mb-1 text-[11px]">
      <span className="text-slate-700">- {label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

function CopyLine({ label, value, mono, copied, onCopy }: { label: string; value: string; mono?: boolean; copied: boolean; onCopy: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <div className="min-w-0">
        <span className="font-semibold text-slate-500">{label} </span>
        <span className={`font-bold ${mono ? "font-mono" : ""} text-slate-900`}>{value}</span>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={onCopy}>
        {copied ? <Check size={10} /> : <Copy size={10} />}
      </Button>
    </div>
  );
}

const MERGE_CHIP: Record<MergeState, string> = {
  paid: "bg-emerald-100 text-emerald-800",
  partial: "bg-amber-100 text-amber-800",
  pending: "bg-slate-100 text-slate-600",
};
const MERGE_CHIP_LABEL: Record<MergeState, string> = { paid: "Đã trả", partial: "Trả một phần", pending: "Chờ trả" };

function MergeProgress({ settled, amount }: { settled: number; amount: number }) {
  const pct = amount > 0 ? Math.min(100, Math.round((settled / amount) * 100)) : 100;
  return (
    <div className="mt-2">
      <div className="h-1.5 overflow-hidden rounded-full bg-blue-100">
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] font-medium text-slate-500">
        <span>Đã thu {formatMoney(settled)}</span>
        <span>/ {formatMoney(amount)}</span>
      </div>
    </div>
  );
}

/** On a bill merged into a later one: where its debt went and how much of it is paid. */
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
        <div className="mt-0.5 rounded-lg bg-blue-600 p-1.5 text-white"><Layers size={16} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-slate-900">
              Đã gộp {formatMoney(merged.amount)} vào{" "}
              <Link href={`/invoices/${merged.id}`} className="text-blue-700 underline">hóa đơn T{merged.month}/{merged.year}</Link>
            </p>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${MERGE_CHIP[merged.state]}`}>{MERGE_CHIP_LABEL[merged.state]}</span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Khách quét QR của hóa đơn T{via.month}/{via.year} (hoặc QR trên hóa đơn này, giống nhau) là trả luôn cả hai.
            Tiền về sẽ trừ nợ cũ trước, hóa đơn này tự chuyển sang &quot;Đã thanh toán&quot;.
          </p>
          <MergeProgress settled={merged.settledAmount} amount={merged.amount} />
          {unmerge && (
            unmerge.allowed ? (
              <button type="button" onClick={onUnmerge} disabled={busy} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-red-600 disabled:opacity-50">
                <Unlink size={13} /> Tách khỏi hóa đơn T{merged.month}/{merged.year}
              </button>
            ) : merged.state !== "paid" && unmerge.reason ? (
              <p className="mt-3 text-[11px] text-slate-400">Không tách được: {unmerge.reason}</p>
            ) : null
          )}
        </div>
      </div>
    </div>
  );
}

/** On a bill that took over earlier bills: each one and whether it is paid yet. */
function MergedFromCard({ items }: { items: NonNullable<Invoice["mergedFrom"]> }) {
  const total = items.reduce((sum, m) => sum + m.amount, 0);
  const settled = items.reduce((sum, m) => sum + m.settledAmount, 0);
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <Layers size={16} className="text-blue-600" /> Hóa đơn đã gộp vào đây
      </div>
      <p className="mt-1 text-xs text-slate-500">Một QR trả tất cả. Tiền về trừ nợ cũ trước (hóa đơn cũ nhất trước), rồi tới tiền tháng này.</p>
      <div className="mt-3 divide-y divide-slate-100">
        {items.map((m) => (
          <Link key={m.id} href={`/invoices/${m.id}`} className="flex items-center justify-between gap-3 py-2 text-sm hover:bg-slate-50">
            <span className="font-semibold text-blue-700">Hóa đơn T{m.month}/{m.year}</span>
            <span className="flex items-center gap-2">
              <span className="font-semibold text-slate-900">{formatMoney(m.amount)}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${MERGE_CHIP[m.state]}`}>{MERGE_CHIP_LABEL[m.state]}</span>
            </span>
          </Link>
        ))}
      </div>
      <MergeProgress settled={settled} amount={total} />
    </div>
  );
}
