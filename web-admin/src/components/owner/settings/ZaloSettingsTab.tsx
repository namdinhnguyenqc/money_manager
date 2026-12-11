"use client";

import React from "react";
import dynamic from "next/dynamic";
import { Save, Sparkles } from "lucide-react";
import Button from "@/components/ui/Button";
import Switch from "@/components/ui/Switch";

const ZcaQrLoginPanel = dynamic(() => import("@/components/ZcaQrLoginPanel"), {
  ssr: false,
  loading: () => (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs font-medium text-slate-500">
      Đang tải kết nối Zalo...
    </div>
  ),
});

const DEFAULT_ZALO_INVOICE_TEMPLATE =
  "Chào {tenant_name}, TrọCare gửi hóa đơn phòng {room_name} T{month}/{year}.\n" +
  "Số tiền cần thanh toán: {total_amount}.\n" +
  "Hạn thanh toán: {due_date}.\n" +
  "Mã chuyển khoản: {payment_code}.\n" +
  "Vui lòng quét QR trong ảnh để thanh toán. Cảm ơn anh/chị.";

const DEFAULT_ZALO_REMINDER_TEMPLATE =
  "Chào {tenant_name}, hóa đơn phòng {room_name} {reminder_status}.\n" +
  "Số tiền còn lại: {amount_due}.\n" +
  "Hạn thanh toán: {due_date}.\n" +
  "Mã chuyển khoản: {payment_code}.\n" +
  "Nếu đã thanh toán, vui lòng bỏ qua tin này. Cảm ơn anh/chị.";

const DEFAULT_ZALO_PAYMENT_RECEIVED_TEMPLATE =
  "Chào {tenant_name}, TrọCare đã nhận {received_amount} tiền phòng {room_name} tháng {month}/{year}.\n" +
  "Trạng thái hóa đơn: {payment_status}.\n" +
  "Số tiền còn lại: {remaining_amount}.\n" +
  "Mã thanh toán: {payment_code}.\n" +
  "Cảm ơn anh/chị đã thanh toán.";

export interface ZaloSettingsTabProps {
  saving: boolean;
  getValue: (key: string, fallback?: any) => any;
  getBooleanValue: (key: string, fallback: boolean) => boolean;
  handleChange: (key: string, value: any, type: string, category: string) => void;
  handleSave: () => Promise<void>;
}

export default function ZaloSettingsTab({
  saving,
  getValue,
  getBooleanValue,
  handleChange,
  handleSave,
}: ZaloSettingsTabProps) {
  return (
    <div className="space-y-6 animate-in fade-in duration-300 font-sans">
      <div className="flex items-center border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center border border-blue-100">
            <Sparkles size={20} className="text-blue-600" />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 tracking-tight">Kết nối Zalo gửi hóa đơn</h3>
            <p className="text-xs text-slate-500 font-medium">Quét QR một lần, sau đó gửi ảnh hóa đơn PNG cho khách theo số điện thoại.</p>
          </div>
        </div>
      </div>

      <ZcaQrLoginPanel />

      <div className="space-y-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <span className="text-sm font-bold text-slate-900">Nội dung mẫu tin nhắn hóa đơn Zalo</span>
              <p className="mt-1 text-xs font-medium leading-5 text-slate-500">
                Tin nhắn đi kèm ảnh hóa đơn PNG. Nội dung nên ngắn để khách đọc nhanh, QR nằm trong ảnh hóa đơn.
              </p>
            </div>
            <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={() => handleChange("zalo_invoice_template", DEFAULT_ZALO_INVOICE_TEMPLATE, "string", "zalo")}>Khôi phục mẫu mặc định</Button>
          </div>

          <textarea
            rows={6}
            className="input min-h-24 leading-6"
            value={getValue("zalo_invoice_template", DEFAULT_ZALO_INVOICE_TEMPLATE)}
            onChange={(e) => handleChange("zalo_invoice_template", e.target.value, "string", "zalo")}
          />

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs font-medium text-slate-600">
            <span className="font-bold text-slate-800">Biến tự động:</span>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {["{tenant_name}", "{room_name}", "{month}/{year}", "{total_amount}", "{payment_code}", "{due_date}"].map((token) => (
                <code key={token} className="rounded-lg bg-white px-2 py-1 font-mono text-[11px] text-slate-700 ring-1 ring-slate-200">
                  {token}
                </code>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <span className="text-sm font-bold text-slate-900">Xác nhận đã nhận tiền qua Zalo</span>
              <p className="mt-1 max-w-2xl text-xs font-medium leading-5 text-slate-600">
                Tự gửi tin nhắn sau khi SePay gạch nợ và ghi nhận tiền vào ví thành công. Webhook gửi lại sẽ không làm khách nhận trùng tin.
              </p>
            </div>
            <Switch
              checked={getBooleanValue("zalo_payment_received_enabled", true)}
              onChange={() => handleChange(
                "zalo_payment_received_enabled",
                !getBooleanValue("zalo_payment_received_enabled", true),
                "boolean",
                "zalo"
              )}
              ariaLabel="Tự gửi Zalo khi nhận tiền"
            />
          </div>

          <label className="block space-y-2">
            <span className="text-xs font-bold text-slate-700">Nội dung tin xác nhận thanh toán</span>
            <textarea
              rows={6}
              className="input min-h-24 leading-6"
              value={getValue("zalo_payment_received_template", DEFAULT_ZALO_PAYMENT_RECEIVED_TEMPLATE)}
              onChange={(e) => handleChange("zalo_payment_received_template", e.target.value, "string", "zalo")}
            />
          </label>

          <div className="flex flex-col gap-3 rounded-xl bg-slate-50 p-3 text-xs font-medium text-slate-600 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <span className="font-bold text-slate-800">Biến tự động:</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {["{tenant_name}", "{room_name}", "{month}/{year}", "{received_amount}", "{remaining_amount}", "{payment_status}", "{payment_code}", "{payment_date}"].map((token) => (
                  <code key={token} className="rounded-lg bg-white px-2 py-1 font-mono text-[11px] text-slate-700 ring-1 ring-slate-200">
                    {token}
                  </code>
                ))}
              </div>
            </div>
            <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={() => handleChange("zalo_payment_received_template", DEFAULT_ZALO_PAYMENT_RECEIVED_TEMPLATE, "string", "zalo")}>Khôi phục mẫu mặc định</Button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <span className="text-sm font-bold text-slate-900">Nhắc nợ thủ công qua Zalo</span>
              <p className="mt-1 text-xs font-medium leading-5 text-slate-500">
                Khi cần, mở hóa đơn chưa thanh toán và bấm <strong>Nhắc nợ</strong>. Hệ thống dùng SĐT hiện tại của khách để tìm Zalo và gửi tin nhắn, không kèm ảnh hóa đơn.
              </p>
            </div>
            <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={() => handleChange("zalo_reminder_template", DEFAULT_ZALO_REMINDER_TEMPLATE, "string", "zalo")}>Khôi phục mẫu mặc định</Button>
          </div>

          <label className="block space-y-2">
            <span className="text-xs font-bold text-slate-700">Nội dung mẫu tin nhắn nhắc nợ</span>
            <textarea
              rows={6}
              className="input min-h-24 leading-6"
              value={getValue("zalo_reminder_template", DEFAULT_ZALO_REMINDER_TEMPLATE)}
              onChange={(e) => handleChange("zalo_reminder_template", e.target.value, "string", "zalo")}
            />
          </label>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs font-medium text-slate-600">
            <span className="font-bold text-slate-800">Tin nhắc nợ gồm:</span> tên khách, phòng, trạng thái hạn, số tiền còn lại, hạn thanh toán và mã chuyển khoản. Nếu khách đã thanh toán thì họ có hướng dẫn bỏ qua tin.
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button
            variant="primary"
            icon={<Save size={14} />}
            onClick={handleSave}
            disabled={saving}
            loading={saving}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl px-6"
          >
            Lưu cấu hình Zalo (zca-js)
          </Button>
        </div>
      </div>
    </div>
  );
}
