"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Printer } from "lucide-react";
import {
  Invoice,
  Transaction,
  formatMoney,
  invoicePaymentView,
  loadInvoice,
  loadTransactionsByInvoice,
} from "@/lib/rentalOps";
import LoadingSkeleton from "@/components/ops/LoadingSkeleton";
import Button from "@/components/ui/Button";

function fmtViDate(value?: string | null): string {
  if (!value) {
    const now = new Date();
    return `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!m) return String(value);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export default function ReceiptViewPage() {
  const { id } = useParams();
  const router = useRouter();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const [invoiceData, txs] = await Promise.all([
          loadInvoice(String(id)),
          loadTransactionsByInvoice(String(id)),
        ]);
        setInvoice(invoiceData);
        setTransactions((txs || []).filter((t) => String(t.invoice_id) === String(id)));
      } catch (err: any) {
        setError(err?.message || "Không tải được biên lai thu tiền.");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[21cm] p-6 sm:p-10">
        <LoadingSkeleton rows={8} />
      </div>
    );
  }
  if (error || !invoice) {
    return (
      <div className="mx-auto max-w-[21cm] p-10 text-center text-sm font-medium text-rose-700">
        {error || "Không tìm thấy dữ liệu hóa đơn."}
      </div>
    );
  }

  const handlePrint = () => {
    window.print();
  };

  const elecUsed = Math.max(0, (invoice.elec_new || 0) - (invoice.elec_old || 0));
  const waterUsed = Math.max(0, (invoice.water_new || 0) - (invoice.water_old || 0));

  const feeRows: Array<{ name: string; detail: string; amount: number }> = [
    {
      name: "Tiền thuê phòng",
      detail: `Phòng ${invoice.room_name || ""} · Kỳ T${invoice.month}/${invoice.year}`,
      amount: Number(invoice.room_fee || 0),
    },
    ...(invoice.items || []).map((item) => {
      const lower = String(item.name || "").toLowerCase();
      let detail = item.detail || "Phí dịch vụ";
      if (lower.includes("điện") && (invoice.elec_new || invoice.elec_old)) {
        detail = `${invoice.elec_old ?? 0} → ${invoice.elec_new ?? 0} (${elecUsed} kWh)`;
      } else if (lower.includes("nước") && (invoice.water_new || invoice.water_old)) {
        detail = `${invoice.water_old ?? 0} → ${invoice.water_new ?? 0} (${waterUsed} m³)`;
      }
      return {
        name: item.name,
        detail,
        amount: Number(item.amount || 0),
      };
    }),
  ];

  const pay = invoicePaymentView(invoice);
  const bankName1 = pay.bankId;
  const bankAccount1 = pay.accountNo;
  const bankOwner1 = pay.accountName;
  const paymentNote = pay.content || "";
  const qrUrl = pay.qrUrl || pay.staticQrUrl || "";

  const paid = Math.max(0, Number(invoice.paid_amount || 0));
  const total = Math.max(0, Number(invoice.total_amount || 0));
  const outstanding = Math.max(0, total - paid);
  const isPaid = invoice.status === "paid" || paid >= total;
  const isPartial = paid > 0 && !isPaid;

  const facilityTitle = (invoice as any).facility_name || "Quản lý nhà trọ";
  const issuerName =
    (typeof window !== "undefined" ? window.localStorage.getItem("userName") : null) ||
    bankOwner1 ||
    "Đại diện chủ trọ";

  return (
    <div className="min-h-screen bg-[#F4F5F4] py-6 px-4 sm:py-8 print:bg-white print:p-0">
      {/* Top Action Bar (hidden when printing) */}
      <div className="mx-auto mb-5 flex max-w-[21cm] flex-wrap items-center justify-between gap-3 print:hidden">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => router.back()}
          icon={<ArrowLeft size={15} />}
        >
          Quay lại
        </Button>
        <div className="flex items-center gap-2.5">
          {isPartial && (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
              Thanh toán một phần
            </span>
          )}
          <Button type="button" variant="primary" size="md" onClick={handlePrint} icon={<Printer size={15} />}>
            In {isPaid ? "biên lai" : "thông báo"}
          </Button>
        </div>
      </div>

      {/* Bank-Grade A4 Printable Receipt */}
      <article className="mx-auto max-w-[21cm] overflow-hidden rounded-2xl border border-[#DFDFDB] bg-[#FFFEFB] shadow-[0_1px_2px_rgba(11,18,32,0.04),0_12px_32px_rgba(11,18,32,0.06)] print:max-w-none print:rounded-none print:border-0 print:bg-white print:shadow-none">
        {/* Top architectural document accent strip */}
        <div className={`h-1.5 w-full ${isPaid ? "bg-emerald-600" : "bg-blue-600"}`} />

        <div className="p-6 sm:p-10 print:p-[1.2cm_1.6cm]">
          {/* Header */}
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E7E2] pb-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                <span>TrọCare</span>
                <span className="text-slate-300">·</span>
                <span className="font-medium text-slate-600">{facilityTitle}</span>
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#0B1220] sm:text-[26px]">
                {isPaid ? "Biên lai thu tiền phòng" : "Thông báo tiền phòng"}
              </h1>
              <p className="mt-1 text-sm font-medium text-slate-600">
                Kỳ thanh toán tháng {invoice.month}/{invoice.year}
              </p>
            </div>

            <div className="flex flex-col items-start gap-1.5 sm:items-end">
              <span className="inline-flex items-center rounded-md border border-[#E4E5E2] bg-[#F5F5F2] px-2.5 py-1 font-mono text-xs font-semibold text-[#0B1220]">
                Mã hóa đơn: #{String(invoice.id).toUpperCase()}
              </span>
              <span className="text-xs font-medium tabular-nums text-slate-600">
                Ngày xuất: {fmtViDate()}
              </span>
              {isPaid && (
                <span className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  Đã nhận đủ tiền
                </span>
              )}
            </div>
          </header>

          {/* Recipient 3-Column Strip */}
          <section className="my-6 grid gap-3 rounded-xl border border-[#EAEAE5] bg-[#F8F8F5] p-4 sm:grid-cols-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-600">Khách thuê</div>
              <div className="mt-0.5 truncate text-sm font-semibold text-[#0B1220]">
                {invoice.tenant_name || "Khách thuê"}
              </div>
              <div className="mt-0.5 text-xs tabular-nums text-slate-600">
                {invoice.tenant_phone || "—"}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-600">Phòng thuê</div>
              <div className="mt-1">
                <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-sm font-semibold text-blue-700">
                  {invoice.room_name || "—"}
                </span>
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-600">Trạng thái thanh toán</div>
              <div className="mt-1">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    isPaid
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : isPartial
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-rose-200 bg-rose-50 text-rose-800"
                  }`}
                >
                  {isPaid ? "Hoàn tất" : isPartial ? "Thanh toán một phần" : "Chưa thanh toán"}
                </span>
              </div>
            </div>
          </section>

          {/* Hairline Fee Breakdown Table */}
          <section className="mb-6">
            <h2 className="mb-3 text-sm font-semibold text-[#0B1220]">Chi tiết các khoản phí</h2>
            <div className="overflow-hidden rounded-xl border border-[#E4E5E2]">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E4E5E2] bg-[#F5F5F2] text-xs font-semibold text-slate-600">
                    <th className="w-12 px-3.5 py-2.5 text-center">#</th>
                    <th className="px-3.5 py-2.5">Khoản mục</th>
                    <th className="px-3.5 py-2.5">Chỉ số / Chi tiết</th>
                    <th className="w-36 px-3.5 py-2.5 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECE8] bg-white text-xs sm:text-sm">
                  {feeRows.map((row, idx) => (
                    <tr key={`${row.name}-${idx}`}>
                      <td className="px-3.5 py-3 text-center font-medium tabular-nums text-slate-600">
                        {String(idx + 1).padStart(2, "0")}
                      </td>
                      <td className="px-3.5 py-3 font-semibold text-[#0B1220]">{row.name}</td>
                      <td className="px-3.5 py-3 text-slate-600">{row.detail}</td>
                      <td className="whitespace-nowrap px-3.5 py-3 text-right font-semibold tabular-nums text-[#0B1220]">
                        {formatMoney(row.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-[#E4E5E2] bg-[#F8F8F5] text-sm">
                    <td colSpan={3} className="px-3.5 py-3 text-right font-semibold text-[#0B1220]">
                      Tổng phát sinh kỳ này
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3 text-right font-semibold tabular-nums text-[#0B1220]">
                      {formatMoney(total)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Payment Summary & Optional VietQR */}
          <section className="mb-10 flex flex-col gap-6 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1 space-y-5">
              <div className="rounded-xl border border-[#E4E5E2] bg-[#F8F8F5] p-5">
                <div className="flex items-center justify-between border-b border-[#E5E6E2] pb-3">
                  <span className="text-xs font-semibold text-[#0B1220]">Tổng kết thanh toán</span>
                  <span className="rounded-md border border-[#E2E4E1] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                    VND
                  </span>
                </div>
                <div className="mt-3 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-600">Tổng tiền kỳ này</span>
                    <span className="whitespace-nowrap font-semibold tabular-nums text-[#0B1220]">
                      {formatMoney(total)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-600">Đã thanh toán</span>
                    <span className="whitespace-nowrap font-semibold tabular-nums text-emerald-700">
                      {formatMoney(paid)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 border-t border-dashed border-[#D6D8D4] pt-3">
                    <span className="text-sm font-semibold text-[#0B1220]">
                      {isPaid ? "Tổng tiền đã thu đủ" : "Còn phải thanh toán"}
                    </span>
                    <span
                      className={`whitespace-nowrap text-xl font-semibold tracking-tight tabular-nums ${
                        isPaid ? "text-emerald-700" : "text-blue-700"
                      }`}
                    >
                      {formatMoney(isPaid ? paid : outstanding)}
                    </span>
                  </div>
                </div>
              </div>

              {transactions.length > 0 && (
                <div>
                  <h3 className="mb-2.5 text-xs font-semibold text-[#0B1220]">Lịch sử nhận tiền</h3>
                  <div className="divide-y divide-[#ECECE8] rounded-xl border border-[#E4E5E2] bg-white">
                    {transactions.map((tx, idx) => (
                      <div key={tx.id || idx} className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs">
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#0B1220]">
                            {tx.description || "Thanh toán tiền phòng"}
                          </div>
                          <div className="mt-0.5 tabular-nums text-slate-600">
                            {fmtViDate(tx.date)}
                            {tx.wallet_name ? ` · ${tx.wallet_name}` : ""}
                          </div>
                        </div>
                        <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-emerald-700">
                          +{formatMoney(tx.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {!isPaid && (bankAccount1 || qrUrl) && (
              <div className="flex w-full shrink-0 flex-col items-center rounded-xl border border-[#E4E5E2] bg-white p-4 sm:w-60">
                <span className="text-xs font-semibold text-slate-600">Quét VietQR để thanh toán</span>
                {qrUrl && (
                  <div className="my-3 rounded-lg border border-[#ECECE8] bg-white p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element -- Printable QR image must remain raw img for print fidelity */}
                    <img src={qrUrl} alt="Mã VietQR thanh toán" className="h-44 w-44 object-contain" />
                  </div>
                )}
                <div className="w-full space-y-1 text-center text-xs">
                  {bankName1 && <div className="font-semibold text-[#0B1220]">{bankName1}</div>}
                  {bankAccount1 && (
                    <div className="font-mono text-sm font-semibold text-blue-700">{bankAccount1}</div>
                  )}
                  {bankOwner1 && (
                    <div className="text-[11px] font-medium uppercase text-slate-600">{bankOwner1}</div>
                  )}
                  {paymentNote && (
                    <div className="mt-2 rounded-md border border-[#E4E5E2] bg-[#F5F5F2] px-2 py-1 font-mono text-xs font-semibold text-[#0B1220]">
                      {paymentNote}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Signature Footer */}
          <footer className="grid grid-cols-2 gap-8 border-t border-[#EAEAE5] pt-8 text-center">
            <div>
              <div className="text-xs font-semibold text-slate-600">Người nộp tiền</div>
              <div className="mt-14 text-xs font-semibold text-[#0B1220]">{invoice.tenant_name || ""}</div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-600">Người lập phiếu</div>
              <div className="mt-14 text-xs font-semibold text-[#0B1220]">{issuerName}</div>
            </div>
          </footer>

          <div className="mt-8 text-center text-[11px] font-medium text-slate-500">
            Xuất từ hệ thống quản lý nhà trọ TrọCare · {new Date().getFullYear()}
          </div>
        </div>
      </article>
    </div>
  );
}
