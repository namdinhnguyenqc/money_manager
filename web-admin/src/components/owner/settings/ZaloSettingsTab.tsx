"use client";

import React from "react";
import dynamic from "next/dynamic";
import { Save, Sparkles } from "lucide-react";
import Button from "@/components/ui/Button";
import { Label, Textarea } from "@/components/ui/Input";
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
    <div className="space-y-5 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-blue-100 bg-blue-50">
            <Sparkles size={18} className="text-blue-600" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">Kết nối Zalo gửi hóa đơn</h3>
            <p className="text-xs text-slate-500">
              Quét QR một lần, sau đó gửi ảnh hóa đơn và phiếu đặt cọc PNG cho khách theo số điện thoại.
            </p>
          </div>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon={<Save size={14} />}
          onClick={handleSave}
          disabled={saving}
          loading={saving}
        >
          Lưu cấu hình Zalo
        </Button>
      </div>

      <ZcaQrLoginPanel />

      <div className="space-y-4">
        <div className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/40 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <span className="text-sm font-semibold text-[#0B1220]">1. Mẫu tin nhắn gửi hóa đơn Zalo</span>
              <p className="mt-0.5 text-xs leading-5 text-slate-500">
                Tin nhắn đi kèm ảnh hóa đơn PNG. Nội dung nên ngắn gọn, mã QR nằm sẵn trong ảnh.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="shrink-0"
              onClick={() =>
                handleChange("zalo_invoice_template", DEFAULT_ZALO_INVOICE_TEMPLATE, "string", "zalo")
              }
            >
              Khôi phục mặc định
            </Button>
          </div>

          <Textarea
            rows={5}
            value={getValue("zalo_invoice_template", DEFAULT_ZALO_INVOICE_TEMPLATE)}
            onChange={(e) => handleChange("zalo_invoice_template", e.target.value, "string", "zalo")}
          />

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Biến tự động:</span>
            {[
              "{tenant_name}",
              "{room_name}",
              "{month}/{year}",
              "{total_amount}",
              "{payment_code}",
              "{due_date}",
            ].map((token) => (
              <code
                key={token}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700"
              >
                {token}
              </code>
            ))}
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/40 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <span className="text-sm font-semibold text-[#0B1220]">2. Tự động báo khách khi đã nhận tiền</span>
              <p className="mt-0.5 max-w-2xl text-xs leading-5 text-slate-500">
                Tự gửi xác nhận sau khi SePay gạch nợ thành công. Webhook lặp lại không làm khách bị nhận trùng tin.
              </p>
            </div>
            <Switch
              checked={getBooleanValue("zalo_payment_received_enabled", true)}
              onChange={() =>
                handleChange(
                  "zalo_payment_received_enabled",
                  !getBooleanValue("zalo_payment_received_enabled", true),
                  "boolean",
                  "zalo",
                )
              }
              ariaLabel="Tự gửi Zalo khi nhận tiền"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <Label className="mb-0">Nội dung tin xác nhận thanh toán</Label>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() =>
                  handleChange(
                    "zalo_payment_received_template",
                    DEFAULT_ZALO_PAYMENT_RECEIVED_TEMPLATE,
                    "string",
                    "zalo",
                  )
                }
              >
                Khôi phục mặc định
              </Button>
            </div>
            <Textarea
              rows={5}
              value={getValue("zalo_payment_received_template", DEFAULT_ZALO_PAYMENT_RECEIVED_TEMPLATE)}
              onChange={(e) =>
                handleChange("zalo_payment_received_template", e.target.value, "string", "zalo")
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Biến tự động:</span>
            {[
              "{tenant_name}",
              "{room_name}",
              "{month}/{year}",
              "{received_amount}",
              "{remaining_amount}",
              "{payment_status}",
              "{payment_code}",
              "{payment_date}",
            ].map((token) => (
              <code
                key={token}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700"
              >
                {token}
              </code>
            ))}
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/40 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <span className="text-sm font-semibold text-[#0B1220]">3. Mẫu tin nhắc nợ thủ công qua Zalo</span>
              <p className="mt-0.5 text-xs leading-5 text-slate-500">
                Dùng khi bấm nút <strong>Nhắc nợ</strong> trong trang chi tiết hóa đơn quá hạn.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="shrink-0"
              onClick={() =>
                handleChange("zalo_reminder_template", DEFAULT_ZALO_REMINDER_TEMPLATE, "string", "zalo")
              }
            >
              Khôi phục mặc định
            </Button>
          </div>

          <Textarea
            rows={5}
            value={getValue("zalo_reminder_template", DEFAULT_ZALO_REMINDER_TEMPLATE)}
            onChange={(e) => handleChange("zalo_reminder_template", e.target.value, "string", "zalo")}
          />
        </div>

        <div className="flex justify-end pt-1">
          <Button
            variant="primary"
            size="md"
            icon={<Save size={14} />}
            onClick={handleSave}
            disabled={saving}
            loading={saving}
          >
            Lưu cấu hình Zalo
          </Button>
        </div>
      </div>
    </div>
  );
}
