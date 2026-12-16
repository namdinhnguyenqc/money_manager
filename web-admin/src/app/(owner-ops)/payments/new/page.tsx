"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import LoadingSkeleton from "@/components/ops/LoadingSkeleton";
import StatusBadge from "@/components/ops/StatusBadge";
import {
  Invoice,
  formatMoney,
  loadInvoice,
  loadWallets,
  normalizeInvoiceStatus,
  recordPayment,
} from "@/lib/rentalOps";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label, Select } from "@/components/ui/Input";
import PageHeader from "@/components/ui/PageHeader";
import PageContainer from "@/components/ui/PageContainer";
import SegmentedControl from "@/components/ui/SegmentedControl";
import SplitWorkspace from "@/components/ui/SplitWorkspace";

const today = new Date().toISOString().slice(0, 10);
const methods = ["Tiền mặt", "Chuyển khoản", "Ví điện tử"] as const;
type PayMethod = (typeof methods)[number];

export default function NewPaymentPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const invoiceId = searchParams.get("invoice_id");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState<{
    amount: string;
    method: PayMethod;
    date: string;
    collector: string;
    note: string;
    walletId: string;
  }>({
    amount: "",
    method: "Tiền mặt",
    date: today,
    collector: "Owner",
    note: "",
    walletId: "",
  });

  useEffect(() => {
    if (!invoiceId) router.replace("/invoices");
  }, [invoiceId, router]);

  const invoiceQuery = useQuery({
    queryKey: ["invoices", invoiceId],
    queryFn: () => loadInvoice(String(invoiceId)),
    enabled: Boolean(invoiceId),
    staleTime: 60_000,
  });
  const walletsQuery = useQuery({ queryKey: ["wallets"], queryFn: loadWallets, staleTime: 60_000 });
  const invoice = invoiceQuery.data;
  const wallets = useMemo(() => walletsQuery.data || [], [walletsQuery.data]);

  const dueAmount = useMemo(
    () =>
      invoice ? Math.max(0, Number(invoice.total_amount || 0) - Number(invoice.paid_amount || 0)) : 0,
    [invoice],
  );
  const amountPaid = Number(form.amount || 0);
  const shortAmount = Math.max(0, dueAmount - amountPaid);

  useEffect(() => {
    if (!invoice || wallets.length === 0) return;
    setForm((prev) => ({
      ...prev,
      amount: prev.amount || String(dueAmount || invoice.total_amount || 0),
      walletId: prev.walletId || String(wallets[0]?.id || ""),
    }));
  }, [dueAmount, invoice, wallets]);

  const paymentRows = useMemo(() => buildInvoiceRows(invoice), [invoice]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!invoice) throw new Error("Không tìm thấy hóa đơn.");
      if (!form.walletId) throw new Error("Vui lòng chọn ví nhận tiền.");
      if (amountPaid <= 0) throw new Error("Số tiền thu phải lớn hơn 0.");
      if ((form.method === "Chuyển khoản" || form.method === "Ví điện tử") && !form.note.trim()) {
        throw new Error("Vui lòng nhập mã giao dịch.");
      }
      return recordPayment(invoice, {
        amount: amountPaid,
        walletId: form.walletId,
        date: form.date,
        method: form.method,
        collector: form.collector,
        note: form.note,
      });
    },
    onSuccess: async () => {
      await invalidateOwnerOpsQueries(queryClient, {
        invoiceId,
        contractId: invoice?.contract_id,
        roomId: invoice?.room_id,
      });
      setSuccess("Thu tiền thành công.");
      window.setTimeout(() => router.push(`/invoices/${invoiceId}`), 700);
    },
    onError: (err: any) => setError(err?.message || "Không ghi nhận được thanh toán."),
  });

  if (invoiceQuery.isLoading || walletsQuery.isLoading) {
    return (
      <PageContainer width="split">
        <LoadingSkeleton rows={5} />
      </PageContainer>
    );
  }
  if (!invoice) {
    return (
      <PageContainer width="split">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Không tìm thấy hóa đơn.
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer width="split">
      <PageHeader
        title="Ghi nhận thu tiền"
        description={`Phòng ${invoice.room_name || invoice.room_id} · Kỳ T${invoice.month}/${invoice.year}`}
        breadcrumb={
          <Link
            href={`/invoices/${invoice.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft size={14} />
            Quay lại hóa đơn
          </Link>
        }
      />

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 size={15} /> {success}
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          mutation.mutate();
        }}
      >
        <SplitWorkspace
          asideWidth="wide"
          aside={
            <Card className="divide-y divide-slate-100">
              <div className="flex items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900">
                    Phòng {invoice.room_name || invoice.room_id} · {invoice.tenant_name || "Khách thuê"}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    Kỳ tháng {invoice.month}/{invoice.year}
                  </div>
                </div>
                <StatusBadge status={normalizeInvoiceStatus(invoice)} />
              </div>

              <div className="divide-y divide-slate-100 px-4">
                {paymentRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-3 py-2 text-xs"
                  >
                    <span className="text-slate-600">{row.label}</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {formatMoney(row.amount)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-3 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">Tổng cần thu</span>
                  <span className="text-base font-semibold tabular-nums text-slate-950">
                    {formatMoney(dueAmount)}
                  </span>
                </div>
                {shortAmount > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                    Còn thiếu sau lần thu này: {formatMoney(shortAmount)}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <Button href={`/invoices/${invoice.id}`} variant="outline" size="lg">
                    Hủy
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    className="flex-1"
                    loading={mutation.isPending}
                  >
                    {mutation.isPending ? "Đang xác nhận..." : "Xác nhận thu tiền"}
                  </Button>
                </div>
              </div>
            </Card>
          }
        >
          <Card className="divide-y divide-slate-100">
            <div className="space-y-3.5 p-4 sm:p-5">
              <div className="text-xs font-semibold text-slate-900">1. Số tiền & Phương thức thanh toán</div>
              <div>
                <Label htmlFor="pay-amount">Số tiền thu (₫) *</Label>
                <Input
                  id="pay-amount"
                  type="number"
                  value={form.amount}
                  onChange={(e) => setForm((prev) => ({ ...prev, amount: e.target.value }))}
                  required
                />
              </div>

              <div>
                <Label>Phương thức *</Label>
                <SegmentedControl
                  fullWidth
                  size="md"
                  ariaLabel="Phương thức thanh toán"
                  value={form.method}
                  onChange={(method) => setForm((prev) => ({ ...prev, method }))}
                  options={methods.map((m) => ({ value: m, label: m }))}
                />
              </div>
            </div>

            <div className="space-y-3.5 p-4 sm:p-5">
              <div className="text-xs font-semibold text-slate-900">2. Hạch toán ví & Chứng từ</div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="pay-date">Ngày thu *</Label>
                  <Input
                    id="pay-date"
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
                  />
                </div>
                <div>
                  <Label htmlFor="pay-collector">Người thu *</Label>
                  <Input
                    id="pay-collector"
                    value={form.collector}
                    onChange={(e) => setForm((prev) => ({ ...prev, collector: e.target.value }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="pay-wallet">Ví nhận tiền *</Label>
                  <Select
                    id="pay-wallet"
                    value={form.walletId}
                    onChange={(e) => setForm((prev) => ({ ...prev, walletId: e.target.value }))}
                  >
                    {wallets.map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {wallet.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="pay-note">
                    {form.method === "Tiền mặt" ? "Ghi chú" : "Mã giao dịch *"}
                  </Label>
                  <Input
                    id="pay-note"
                    placeholder={form.method === "Tiền mặt" ? "Không bắt buộc" : "Nhập mã tham chiếu CK"}
                    value={form.note}
                    onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))}
                  />
                </div>
              </div>
            </div>
          </Card>
        </SplitWorkspace>
      </form>
    </PageContainer>
  );
}

function buildInvoiceRows(invoice: Invoice | null | undefined) {
  if (!invoice) return [];
  const items = invoice.items || [];
  return [
    { label: "Tiền phòng", amount: Number(invoice.room_fee || 0) },
    ...items.map((item) => ({ label: item.name, amount: Number(item.amount || 0) })),
  ];
}
