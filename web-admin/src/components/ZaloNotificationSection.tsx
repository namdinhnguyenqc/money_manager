"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, BellRing, CheckCircle2, Clock3, Phone, Send } from "lucide-react";
import { Invoice } from "@/lib/rentalOps";
import { apiGet, apiPost } from "@/utils/apiClient";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label } from "@/components/ui/Input";

interface ZaloNotificationSectionProps {
  invoice: Invoice;
  onStatusChange?: () => void;
  primaryCta?: boolean;
}

const normalizePhone = (value: string) => {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("84") && digits.length === 11) return `0${digits.slice(2)}`;
  return digits.slice(0, 10);
};

export default function ZaloNotificationSection({
  invoice,
  onStatusChange,
  primaryCta = false,
}: ZaloNotificationSectionProps) {
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [phoneInput, setPhoneInput] = useState(normalizePhone(invoice.tenant_phone || ""));
  const [message, setMessage] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<any>(`/api/invoices/${invoice.id}/zalo-history`);
      setHistory(res?.data || []);
    } catch (err: any) {
      setMessage({ type: "error", text: err?.message || "Không tải được lịch sử gửi Zalo." });
    } finally {
      setLoading(false);
    }
  }, [invoice.id]);

  useEffect(() => {
    setPhoneInput(normalizePhone(invoice.tenant_phone || ""));
  }, [invoice.tenant_phone]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleSend = async () => {
    const phone = normalizePhone(phoneInput);
    if (!/^0\d{9}$/.test(phone)) {
      setMessage({ type: "error", text: "Số Zalo khách thuê phải là số Việt Nam 10 chữ số." });
      return;
    }

    setSending(true);
    setMessage(null);
    try {
      const res = await apiPost<any>(`/api/invoices/${invoice.id}/send-zalo`, { phoneNumber: phone });
      if (!res?.success) throw new Error(res?.error || "Gửi Zalo thất bại.");
      setMessage({
        type: "success",
        text: `Đã gửi ảnh hóa đơn PNG tới Zalo ${res?.data?.recipient?.name || phone}.`,
      });
      await fetchHistory();
      onStatusChange?.();
    } catch (err: any) {
      setMessage({ type: "error", text: err?.message || "Không gửi được ảnh hóa đơn qua Zalo." });
    } finally {
      setSending(false);
    }
  };

  const handleReminder = async () => {
    const phone = normalizePhone(phoneInput);
    if (!/^0\d{9}$/.test(phone)) {
      setMessage({ type: "error", text: "Số Zalo khách thuê phải là số Việt Nam 10 chữ số." });
      return;
    }
    if (!window.confirm("Gửi tin nhắn nhắc nợ cho khách thuê? Tin này không kèm ảnh hóa đơn.")) return;

    setReminding(true);
    setMessage(null);
    try {
      const res = await apiPost<any>(`/api/invoices/${invoice.id}/send-reminder-zalo`, { phoneNumber: phone });
      if (!res?.success) throw new Error(res?.error || "Gửi nhắc nợ thất bại.");
      setMessage({
        type: "success",
        text: `Đã gửi tin nhắn nhắc nợ tới Zalo ${res?.data?.recipient?.name || phone}.`,
      });
      await fetchHistory();
    } catch (err: any) {
      setMessage({ type: "error", text: err?.message || "Không gửi được nhắc nợ qua Zalo." });
    } finally {
      setReminding(false);
    }
  };

  const latest = history[0];
  const isFullyPaid =
    Number(invoice.paid_amount || 0) >= Number(invoice.total_amount || 0) &&
    Number(invoice.total_amount || 0) > 0;

  return (
    <Card className="space-y-3 p-4">
      <div>
        <h2 className="text-xs font-bold text-slate-900">Gửi hóa đơn qua Zalo</h2>
        <p className="mt-0.5 text-[11px] leading-4 text-slate-500">
          Tìm Zalo theo số điện thoại khách thuê và gửi ảnh hóa đơn PNG.
        </p>
      </div>

      {message && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
            message.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : message.type === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-blue-200 bg-blue-50 text-blue-700"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
          ) : (
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <div>
        <Label htmlFor="invoice-zalo-phone">
          <span className="inline-flex items-center gap-1">
            <Phone size={12} /> Số Zalo khách thuê
          </span>
        </Label>
        <Input
          id="invoice-zalo-phone"
          inputMode="numeric"
          placeholder="0901234567"
          value={phoneInput}
          onChange={(event) => setPhoneInput(normalizePhone(event.target.value))}
        />
      </div>

      <div className={`grid gap-2 ${!isFullyPaid ? "grid-cols-2" : "grid-cols-1"}`}>
        <Button
          type="button"
          variant={primaryCta ? "primary" : "outline"}
          size="md"
          icon={<Send size={14} />}
          onClick={handleSend}
          disabled={sending}
          loading={sending}
          className="w-full"
        >
          {sending ? "Đang gửi..." : "Gửi Zalo"}
        </Button>
        {!isFullyPaid && (
          <Button
            type="button"
            variant="outline"
            size="md"
            icon={<BellRing size={14} />}
            onClick={handleReminder}
            disabled={sending || reminding}
            loading={reminding}
            className="w-full"
          >
            {reminding ? "Đang nhắc..." : "Nhắc nợ"}
          </Button>
        )}
      </div>

      <div className="border-t border-slate-100 pt-2.5">
        <div className="mb-1.5 text-[11px] font-semibold text-slate-500">Lịch sử gửi Zalo</div>
        {loading ? (
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-center text-xs text-slate-500">
            Đang tải lịch sử...
          </div>
        ) : history.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-center text-xs text-slate-500">
            Chưa gửi hóa đơn này qua Zalo.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {history.slice(0, 4).map((log) => (
              <div key={log.id} className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold tabular-nums text-slate-800">
                    {log.phone_number || log.phone || phoneInput}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                    <Clock3 size={11} />
                    {new Date(log.sent_at || log.created_at || log.sentAt).toLocaleString("vi-VN")}
                  </div>
                  {log.error_message && (
                    <div className="mt-0.5 text-[11px] text-red-600">{log.error_message}</div>
                  )}
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                    log.send_status === "SENT" || log.status === "SENT"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : log.send_status === "PENDING"
                      ? "border-blue-200 bg-blue-50 text-blue-700"
                      : "border-red-200 bg-red-50 text-red-700"
                  }`}
                >
                  {log.send_status === "SENT" || log.status === "SENT"
                    ? "Đã gửi"
                    : log.send_status === "PENDING"
                    ? "Đang gửi"
                    : "Lỗi"}
                </span>
              </div>
            ))}
          </div>
        )}
        {latest?.send_status === "FAILED" && (
          <p className="mt-1.5 text-[11px] text-slate-500">
            Có lỗi gần nhất. Kiểm tra phiên Zalo trong Cài đặt rồi gửi lại.
          </p>
        )}
      </div>
    </Card>
  );
}
