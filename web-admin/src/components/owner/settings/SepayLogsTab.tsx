"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Layers,
  QrCode,
  Receipt,
  RefreshCw,
  Save,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Wallet,
  Webhook,
} from "lucide-react";
import { PaymentChannel } from "@/lib/rentalOps";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label, Select as UISelect } from "@/components/ui/Input";

const BANK_OPTIONS = [
  { id: "970436", label: "Vietcombank" },
  { id: "970418", label: "BIDV" },
  { id: "970422", label: "MB Bank" },
  { id: "970407", label: "Techcombank" },
  { id: "970415", label: "VietinBank" },
  { id: "970416", label: "ACB" },
  { id: "970423", label: "TPBank" },
];

export interface NewPaymentChannelState {
  displayName: string;
  provider: "sepay" | "bank_transfer";
  bankId: string;
  accountNo: string;
  accountName: string;
  walletId: string;
  autoReconcileEnabled: boolean;
  isDefault: boolean;
}

export interface SepayLogsTabProps {
  sepayChannels: PaymentChannel[];
  autoReconcileCount: number;
  sepayEvents: any[];
  unresolvedSepayEvents: number;
  loadingSepayEvents: boolean;
  sepayEventsError: string;
  reprocessingId: string | null;
  wallets: any[];
  saving: boolean;
  savingExtension: boolean;
  sepayWebhookUrl: string;
  newPaymentChannel: NewPaymentChannelState;
  setNewPaymentChannel: React.Dispatch<React.SetStateAction<NewPaymentChannelState>>;
  getValue: (key: string, fallback?: any) => any;
  handleChange: (key: string, value: any, type: string, category: string) => void;
  handleSave: () => Promise<void>;
  handleCreatePaymentChannel: () => Promise<void>;
  handleSetDefaultPaymentChannel: (channel: PaymentChannel) => Promise<void>;
  handleTogglePaymentChannel: (channel: PaymentChannel) => Promise<void>;
  handleDeletePaymentChannel: (channel: PaymentChannel) => void;
  handleReprocessEvent: (eventId: string) => Promise<void>;
}

export default function SepayLogsTab({
  sepayChannels,
  autoReconcileCount,
  sepayEvents,
  unresolvedSepayEvents,
  loadingSepayEvents,
  sepayEventsError,
  reprocessingId,
  wallets,
  saving,
  savingExtension,
  sepayWebhookUrl,
  newPaymentChannel,
  setNewPaymentChannel,
  getValue,
  handleChange,
  handleSave,
  handleCreatePaymentChannel,
  handleSetDefaultPaymentChannel,
  handleTogglePaymentChannel,
  handleDeletePaymentChannel,
  handleReprocessEvent,
}: SepayLogsTabProps) {
  const [sepaySubTab, setSepaySubTab] = useState<"sepay" | "static">("sepay");
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50">
            <Webhook size={20} className="text-emerald-600" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-black tracking-tight text-slate-900">SePay, mã thanh toán và API đối soát</h2>
            <p className="mt-1 max-w-2xl text-xs font-medium leading-5 text-slate-500">Quản lý tài khoản nhận tiền, webhook SePay, token xác thực và nhật ký tự động gạch nợ hóa đơn.</p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <SepayMetric icon={<Wallet size={16} />} label="Kênh SePay" value={`${sepayChannels.length}`} tone="blue" />
        <SepayMetric icon={<ShieldCheck size={16} />} label="Tự đối soát" value={`${autoReconcileCount}`} tone="emerald" />
        <SepayMetric icon={<Receipt size={16} />} label="Webhook đã nhận" value={`${sepayEvents.length}`} tone="slate" />
        <SepayMetric icon={<Info size={16} />} label="Cần xử lý" value={`${unresolvedSepayEvents}`} tone={unresolvedSepayEvents ? "amber" : "emerald"} />
      </div>

      <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit">
        <Button
          type="button"
          size="sm"
          variant={sepaySubTab === "sepay" ? "outline" : "ghost"}
          aria-pressed={sepaySubTab === "sepay"}
          icon={<Webhook size={13} />}
          onClick={() => setSepaySubTab("sepay")}
        >
          Cấu hình SePay
        </Button>
        <Button
          type="button"
          size="sm"
          variant={sepaySubTab === "static" ? "outline" : "ghost"}
          aria-pressed={sepaySubTab === "static"}
          icon={<CreditCard size={13} />}
          onClick={() => setSepaySubTab("static")}
        >
          Thanh toán tĩnh
        </Button>
      </div>

      {sepaySubTab === "sepay" && (
        <>
          <section className="space-y-4 bg-slate-50/40 rounded-xl border border-slate-200/50 p-5">
            <div className="flex items-center gap-2">
              <Wallet size={16} className="text-blue-600" />
              <span className="text-xs font-black uppercase text-slate-700 tracking-wider">Kênh ngân hàng SePay hoạt động</span>
            </div>

            <div className="grid gap-3">
              {sepayChannels.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-slate-500 text-xs font-medium">
                  Chưa có kênh đối soát SePay nào. Vui lòng thêm tài khoản đối soát phía dưới.
                </div>
              ) : sepayChannels.map((channel) => {
                const wallet = wallets.find((item) => String(item.id) === String(channel.wallet_id || channel.walletId));
                return (
                  <div key={channel.id} className={`rounded-xl border p-4 transition-colors ${channel.enabled === false ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white"}`}>
                    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">{channel.displayName || channel.display_name}</span>
                          {(channel.isDefault || channel.is_default) && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[9px] font-black uppercase text-blue-700">Mặc định</span>}
                          {channel.provider === "sepay" && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-black uppercase text-emerald-700">SePay</span>}
                          {!channel.enabled && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-black uppercase text-slate-500">Đã tắt</span>}
                        </div>
                        <div className="mt-1.5 text-xs text-slate-500 font-medium">
                          {channel.bank_id || channel.bankId || "-"} · {channel.account_no || channel.accountNo || "-"} · Ghi nhận vào: <span className="font-bold text-slate-700">{wallet?.name || "Chưa cấu hình Ví"}</span>
                        </div>
                        {(channel.autoReconcileEnabled || channel.auto_reconcile_enabled) ? (
                          <div className="mt-1 text-[10px] font-semibold text-emerald-600 flex items-center gap-1">
                            <ShieldCheck size={12} /> Tự động đối soát và ghi nhận doanh thu khi SePay báo tiền vào.
                          </div>
                        ) : (
                          <div className="mt-1 text-[10px] font-semibold text-amber-600 flex items-center gap-1">
                            <Info size={12} /> Chỉ ghi nhận nhật ký Webhook (Không gạch nợ tự động).
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          onClick={() => handleSetDefaultPaymentChannel(channel)}
                          disabled={savingExtension}
                          aria-pressed={Boolean(channel.isDefault || channel.is_default)}
                          className={`gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${(channel.isDefault || channel.is_default) ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}
                        >
                          {(channel.isDefault || channel.is_default) ? <ToggleRight size={15} /> : <ToggleLeft size={15} />}
                          Mặc định
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => handleTogglePaymentChannel(channel)}
                          disabled={savingExtension}
                          aria-pressed={channel.enabled === false}
                          className="gap-1.5 rounded-lg border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          {channel.enabled === false ? <Eye size={14} /> : <EyeOff size={14} />}
                          {channel.enabled === false ? "Hiện" : "Ẩn"}
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => handleDeletePaymentChannel(channel)}
                          disabled={savingExtension}
                          className="gap-1.5 rounded-lg border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 size={14} />
                          Xóa
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-4 p-5 bg-white border border-slate-200 rounded-xl">
              <span className="text-xs font-bold text-slate-600">Thêm tài khoản ngân hàng đối soát SePay</span>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="font-semibold text-slate-600 text-xs">Tên hiển thị gợi nhớ</Label>
                  <Input value={newPaymentChannel.displayName} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, displayName: e.target.value })} className="mt-1" />
                </div>
                <div>
                  <Label className="font-semibold text-slate-600 text-xs">Ví ghi nhận doanh thu *</Label>
                  <div className="relative mt-1">
                    <UISelect value={newPaymentChannel.walletId} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, walletId: e.target.value })}>
                      <option value="">Chọn ví ghi nhận tiền</option>
                      {wallets.map((wallet) => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}
                    </UISelect>
                  </div>
                </div>
                <div>
                  <Label className="font-semibold text-slate-600 text-xs">Ngân hàng đối soát</Label>
                  <div className="relative mt-1">
                    <UISelect value={newPaymentChannel.bankId} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, bankId: e.target.value })}>
                      {BANK_OPTIONS.map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
                    </UISelect>
                  </div>
                </div>
                <div>
                  <Label className="font-semibold text-slate-600 text-xs">Số tài khoản</Label>
                  <Input value={newPaymentChannel.accountNo} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, accountNo: e.target.value })} className="mt-1" />
                </div>
                <div className="sm:col-span-2">
                  <Label className="font-semibold text-slate-600 text-xs">Tên chủ tài khoản (NGUYEN VAN A)</Label>
                  <Input value={newPaymentChannel.accountName} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, accountName: e.target.value })} className="mt-1 uppercase" />
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-6 py-2">
                  <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-600 cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500" checked={newPaymentChannel.autoReconcileEnabled} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, autoReconcileEnabled: e.target.checked })} />
                    Tự động đối soát chuyển khoản
                  </label>
                  <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-600 cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500" checked={newPaymentChannel.isDefault} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, isDefault: e.target.checked })} />
                    Đặt làm kênh nhận tiền mặc định
                  </label>
                </div>
              </div>
              <div className="flex justify-end pt-2 border-t border-slate-100">
                <Button onClick={handleCreatePaymentChannel} disabled={savingExtension} loading={savingExtension} className="bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs px-4 py-2 transition-all">
                  Tạo Kênh Thanh Toán SePay
                </Button>
              </div>
            </div>
          </section>

          <section className="space-y-4 pt-6 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <KeyRound size={16} className="text-slate-600" />
              <span className="text-xs font-black uppercase text-slate-700 tracking-wider">Thông số kỹ thuật SePay.vn</span>
            </div>

            <Card className="grid gap-5 p-5 bg-slate-50/50 border border-slate-200/50 rounded-lg">
              <div className="rounded-xl bg-blue-50/60 p-4 space-y-2">
                <p className="text-xs font-black text-blue-800">Hướng dẫn cấu hình SePay của bạn</p>
                <ol className="space-y-1.5 text-xs text-blue-700 font-medium list-decimal list-inside leading-relaxed">
                  <li>Đăng nhập <span className="font-mono font-bold">SePay.vn</span> → Webhook → Thêm webhook mới</li>
                  <li>Dán <strong>URL Webhook bên dưới</strong> vào ô &ldquo;URL nhận dữ liệu&rdquo;</li>
                  <li>SePay sẽ tạo <strong>Webhook Secret</strong> và <strong>API Token</strong> cho tài khoản của bạn</li>
                  <li>Copy 2 giá trị đó vào ô bên dưới rồi nhấn <strong>Lưu thay đổi</strong></li>
                </ol>
              </div>

              <div>
                <Label className="font-bold text-slate-700 text-xs mb-1.5 block">URL Webhook của bạn (dán vào SePay)</Label>
                <div className="flex gap-2">
                  <input type="text" readOnly className="input min-w-0 flex-1 font-mono text-xs" value={sepayWebhookUrl} />
                  <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => { try { navigator.clipboard.writeText(sepayWebhookUrl); setCopiedWebhook(true); setTimeout(() => setCopiedWebhook(false), 2000); } catch {} }}>
                    {copiedWebhook ? <Check size={14} /> : <Copy size={14} />}
                    {copiedWebhook ? "Đã chép!" : "Sao chép"}
                  </Button>
                </div>
                <p className="text-xs text-slate-500 mt-1 font-medium">
                  URL riêng của tài khoản bạn. SePay sẽ gửi thông báo thanh toán đến địa chỉ này.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 pt-2 border-t border-slate-200/70">
                <div>
                  <Label className="font-bold text-slate-700 text-xs">SePay API Key (Token API)</Label>
                  <div className="relative mt-1.5">
                    <input
                      type={showApiKey ? "text" : "password"}
                      placeholder="Nhập API Token từ SePay.vn..."
                      className="input pr-10 font-mono text-xs"
                      value={getValue("sepay_api_key", "")}
                      onChange={(e) => handleChange("sepay_api_key", e.target.value, "string", "payment")}
                    />
                    <button
                      aria-pressed={showApiKey}
                      aria-label={showApiKey ? "Ẩn API Key" : "Hiện API Key"}
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors"
                    >
                      {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 font-medium">Token API từ trang quản lý SePay của bạn.</p>
                </div>
                <div>
                  <Label className="font-bold text-slate-700 text-xs">Webhook Secret (Mã xác thực chữ ký)</Label>
                  <div className="relative mt-1.5">
                    <input
                      type={showWebhookSecret ? "text" : "password"}
                      placeholder="Nhập Webhook Secret từ SePay.vn..."
                      className="input pr-10 font-mono text-xs"
                      value={getValue("sepay_webhook_secret", "")}
                      onChange={(e) => handleChange("sepay_webhook_secret", e.target.value, "string", "payment")}
                    />
                    <button
                      aria-pressed={showWebhookSecret}
                      aria-label={showWebhookSecret ? "Ẩn Webhook Secret" : "Hiện Webhook Secret"}
                      type="button"
                      onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors"
                    >
                      {showWebhookSecret ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 font-medium">Secret dùng để xác minh chữ ký webhook. Lưu của bạn, không chia sẻ.</p>
                </div>
                <div className="sm:col-span-2">
                  <Label className="font-bold text-slate-700 text-xs">Cú pháp chuyển khoản (Tiền tố mã hóa đơn)</Label>
                  <Input
                    type="text"
                    placeholder="TCINV (Mặc định nếu để trống)"
                    value={getValue("sepay_payment_prefix", "TCINV")}
                    onChange={(e) => handleChange("sepay_payment_prefix", e.target.value, "string", "payment")}
                    className="mt-1.5"
                  />
                  <p className="text-xs text-slate-500 mt-1 font-medium">
                    Tiền tố đi kèm mã hóa đơn trong nội dung chuyển khoản (Ví dụ: <span className="font-mono font-bold text-slate-600">TCINV</span>AB12CD). Hệ thống dùng tiền tố này để tự động khớp giao dịch với hóa đơn.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-slate-200/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs font-medium text-slate-500">Thay đổi chỉ có hiệu lực sau khi bạn lưu cấu hình.</p>
                <Button
                  type="button"
                  variant="primary"
                  icon={<Save size={14} />}
                  onClick={handleSave}
                  disabled={saving}
                  loading={saving}
                  className="shrink-0 bg-blue-600 px-5 font-bold text-white hover:bg-blue-700"
                >
                  Lưu thông số SePay
                </Button>
              </div>
            </Card>
          </section>

          <section className="space-y-4 pt-6 border-t border-slate-100 font-medium">
            <div className="flex items-center gap-2">
              <Info size={16} className="text-slate-600" />
              <span className="text-xs font-black uppercase text-slate-700 tracking-wider">Nhật ký Webhook liên kết</span>
            </div>

            {sepayEventsError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700">
                {sepayEventsError}
              </div>
            )}

            {loadingSepayEvents ? (
              <div className="py-10 text-center text-slate-400">
                <RefreshCw className="animate-spin mx-auto text-slate-400 mb-2" size={24} />
                <span className="text-xs">Đang tải nhật ký webhook mới...</span>
              </div>
            ) : sepayEvents.length === 0 ? (
              <Card className="p-8 text-center text-slate-500 border border-dashed border-slate-200 bg-slate-50/20 rounded-xl">
                <Layers size={36} className="mx-auto text-slate-300 mb-3" />
                <p className="font-bold text-slate-600 text-xs">Chưa nhận giao dịch nào qua Webhook</p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Các sự kiện chuyển khoản thực tế qua SePay sẽ tự động ghi chép và đối soát hiển thị chi tiết tại đây.
                </p>
              </Card>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-wider text-slate-500 select-none">
                    <tr>
                      <th className="px-4 py-3">Thời gian</th>
                      <th className="px-4 py-3">Mã giao dịch / Cú pháp</th>
                      <th className="px-4 py-3 text-right">Số tiền nhận</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3 text-center">Hành động</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                    {sepayEvents.map((event) => {
                      const isExpanded = expandedEventId === event.id;
                      const isReconciled = ["paid", "partial", "overpaid"].includes(event.status);
                      return (
                        <React.Fragment key={event.id}>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                              {new Date(event.created_at).toLocaleString("vi-VN")}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col">
                                <span className="font-bold text-slate-900 font-mono">{event.sepay_transaction_id}</span>
                                <span className="text-[9px] text-slate-400 mt-0.5">
                                  Cú pháp: <span className="font-bold text-slate-600 font-mono">{event.payment_code || "Không rõ"}</span>
                                  {(event.deposit_id || String(event.payment_code || "").startsWith("TCDEP")) && (
                                    <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700">Tiền cọc</span>
                                  )}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-emerald-600 whitespace-nowrap">
                              +{new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(event.transfer_amount)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase ${
                                isReconciled
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                                  : event.status === "pending_wallet"
                                  ? "bg-blue-50 text-blue-700 border border-blue-100"
                                  : event.status === "ignored"
                                  ? "bg-slate-100 text-slate-700 border border-slate-200"
                                  : event.status === "unmatched"
                                  ? "bg-amber-50 text-amber-700 border border-amber-100"
                                  : "bg-red-50 text-red-700 border border-red-100"
                              }`}>
                                {event.status === "paid"
                                  ? "Thành công"
                                  : event.status === "partial"
                                  ? "Thanh toán một phần"
                                  : event.status === "overpaid"
                                  ? "Thanh toán dư"
                                  : event.status === "pending_wallet"
                                  ? "Chờ nạp ví"
                                  : event.status === "ignored"
                                  ? "Bỏ qua"
                                  : event.status === "unmatched"
                                  ? "Không khớp"
                                  : "Lỗi hệ thống"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-3">
                                <Button variant="ghost" size="sm" onClick={() => setExpandedEventId(isExpanded ? null : event.id)}>
                                  {isExpanded ? "Đóng lại" : "Dữ liệu JSON"}
                                </Button>
                                {["pending_wallet", "unmatched", "error"].includes(event.status) && (
                                  <Button variant="ghost" size="sm" loading={reprocessingId === event.id} onClick={() => handleReprocessEvent(event.id)}>
                                    {reprocessingId === event.id ? "Đang xử lý..." : "Thử lại đối soát"}
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr>
                              <td colSpan={5} className="bg-slate-950 text-slate-300 p-6 border-t border-b border-slate-900 select-all rounded-b-2xl">
                                <div className="space-y-5">
                                  <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4">
                                    <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest block">QUY TRÌNH ĐỐI SOÁT TỰ ĐỘNG</span>
                                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 sm:gap-2 relative">
                                      <div className="absolute top-1/2 left-0 right-0 h-[2px] bg-slate-800 -translate-y-1/2 hidden sm:block z-0" />
                                      <div className="flex items-center gap-3 sm:flex-col sm:text-center z-10 w-full sm:w-1/4">
                                        <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500 flex items-center justify-center text-emerald-400 font-extrabold text-xs shrink-0 shadow-lg shadow-emerald-500/10">✓</div>
                                        <div className="flex flex-col sm:items-center">
                                          <span className="text-xs font-bold text-white">Nhận Webhook</span>
                                          <span className="text-[9px] text-slate-400 mt-0.5">Payload hợp lệ</span>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-3 sm:flex-col sm:text-center z-10 w-full sm:w-1/4">
                                        {event.invoice_id || event.deposit_id ? (
                                          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500 flex items-center justify-center text-emerald-400 font-extrabold text-xs shrink-0 shadow-lg shadow-emerald-500/10">✓</div>
                                        ) : event.status === "unmatched" ? (
                                          <div className="w-8 h-8 rounded-full bg-rose-500/20 border border-rose-500 flex items-center justify-center text-rose-400 font-extrabold text-xs shrink-0 shadow-lg shadow-rose-500/10">✗</div>
                                        ) : (
                                          <div className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-500 flex items-center justify-center text-blue-400 font-extrabold text-xs shrink-0 animate-pulse">⚡</div>
                                        )}
                                        <div className="flex flex-col sm:items-center">
                                          <span className="text-xs font-bold text-white">{event.deposit_id ? "Khớp phiếu cọc" : "Khớp hóa đơn"}</span>
                                          <span className="text-[9px] text-slate-400 mt-0.5">
                                            {event.deposit_id ? "Đã khớp tiền cọc" : event.invoice_id ? "Đã khớp hóa đơn" : event.status === "unmatched" ? "Không tìm thấy" : "Nạp ví thành viên"}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-3 sm:flex-col sm:text-center z-10 w-full sm:w-1/4">
                                        {isReconciled ? (
                                          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500 flex items-center justify-center text-emerald-400 font-extrabold text-xs shrink-0 shadow-lg shadow-emerald-500/10">✓</div>
                                        ) : event.status === "ignored" ? (
                                          <div className="w-8 h-8 rounded-full bg-slate-700 border border-slate-600 flex items-center justify-center text-slate-400 font-extrabold text-xs shrink-0">Ø</div>
                                        ) : event.status === "pending_wallet" ? (
                                          <div className="w-8 h-8 rounded-full bg-amber-500/20 border border-amber-500 flex items-center justify-center text-amber-400 font-extrabold text-xs shrink-0">!</div>
                                        ) : (
                                          <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-500 font-extrabold text-xs shrink-0">3</div>
                                        )}
                                        <div className="flex flex-col sm:items-center">
                                          <span className="text-xs font-bold text-white">Đối soát gạch nợ</span>
                                          <span className="text-[9px] text-slate-400 mt-0.5">
                                            {isReconciled ? "Gạch nợ thành công" : event.status === "ignored" ? "Bỏ qua" : event.status === "pending_wallet" ? "Thiếu ví nhận tiền" : "Chưa hoàn tất"}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-3 sm:flex-col sm:text-center z-10 w-full sm:w-1/4">
                                        {isReconciled ? (
                                          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500 flex items-center justify-center text-emerald-400 font-extrabold text-xs shrink-0 shadow-lg shadow-emerald-500/10">✓</div>
                                        ) : (
                                          <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-500 font-extrabold text-xs shrink-0">4</div>
                                        )}
                                        <div className="flex flex-col sm:items-center">
                                          <span className="text-xs font-bold text-white">Ghi nhận doanh thu</span>
                                          <span className="text-[9px] text-slate-400 mt-0.5">
                                            {isReconciled ? "Đã ghi nhận vào ví" : "Chưa ghi nhận"}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="space-y-2">
                                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest block">PAYLOAD JSON GỐC</span>
                                    <pre className="text-[10px] font-mono text-emerald-400 leading-relaxed overflow-x-auto max-h-[250px] scrollbar-thin bg-slate-900 border border-slate-800 rounded-xl p-4">
                                      {JSON.stringify(event.raw_payload, null, 2)}
                                    </pre>
                                    {event.error_message && (
                                      <div className="mt-2 text-[10px] font-semibold text-red-400 bg-red-950/40 border border-red-900/50 rounded-xl p-2.5">
                                        <span className="font-black text-red-300 uppercase">LỖI HỆ THỐNG: </span>
                                        {event.error_message}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {sepaySubTab === "static" && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="rounded-xl bg-amber-50/60 border border-amber-100 p-4 space-y-1.5">
            <p className="text-[11px] font-black text-amber-800 uppercase tracking-wider">Thanh toán tĩnh là gì?</p>
            <p className="text-[11px] text-amber-700 font-medium leading-relaxed">
              Thanh toán tĩnh cho phép khách thuê chuyển khoản qua số tài khoản ngân hàng hoặc quét mã QR cố định của bạn. Không cần tích hợp API — bạn tự kiểm tra và xác nhận thanh toán thủ công.
            </p>
          </div>

          <Card className="grid gap-5 p-5 bg-slate-50/50 border border-slate-200/50 rounded-lg">
            <div className="flex items-center gap-2">
              <CreditCard size={16} className="text-slate-600" />
              <span className="text-xs font-black uppercase text-slate-700 tracking-wider">Thông tin tài khoản ngân hàng</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label className="font-bold text-slate-700 text-xs">Ngân hàng</Label>
                <Input type="text" placeholder="Vd: Vietcombank, MB Bank, Techcombank..." value={getValue("static_bank_name", "")} onChange={(e) => handleChange("static_bank_name", e.target.value, "string", "payment")} className="mt-1.5" />
              </div>
              <div>
                <Label className="font-bold text-slate-700 text-xs">Số tài khoản</Label>
                <Input type="text" placeholder="Vd: 0123456789" value={getValue("static_bank_account_number", "")} onChange={(e) => handleChange("static_bank_account_number", e.target.value, "string", "payment")} className="mt-1.5" />
              </div>
              <div className="sm:col-span-2">
                <Label className="font-bold text-slate-700 text-xs">Tên chủ tài khoản</Label>
                <Input type="text" placeholder="Vd: NGUYEN VAN A" value={getValue("static_bank_account_name", "")} onChange={(e) => handleChange("static_bank_account_name", e.target.value, "string", "payment")} className="mt-1.5" />
              </div>
              <div className="sm:col-span-2">
                <Label className="font-bold text-slate-700 text-xs">Nội dung chuyển khoản mẫu</Label>
                <Input type="text" placeholder="Vd: [Phòng] [Họ tên] Tháng [MM/YYYY]" value={getValue("static_payment_note_template", "")} onChange={(e) => handleChange("static_payment_note_template", e.target.value, "string", "payment")} className="mt-1.5" />
                <p className="text-xs text-slate-500 mt-1 font-medium">Hướng dẫn nội dung CK hiển thị cho khách thuê trên hóa đơn.</p>
              </div>
            </div>
          </Card>

          <Card className="grid gap-5 p-5 bg-slate-50/50 border border-slate-200/50 rounded-lg">
            <div className="flex items-center gap-2">
              <QrCode size={16} className="text-slate-600" />
              <span className="text-xs font-black uppercase text-slate-700 tracking-wider">Mã QR thanh toán (tùy chọn)</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 items-start">
              <div>
                <Label className="font-bold text-slate-700 text-xs">URL ảnh QR tĩnh</Label>
                <Input type="text" placeholder="https://... (link ảnh QR từ ngân hàng)" value={getValue("static_qr_image_url", "")} onChange={(e) => handleChange("static_qr_image_url", e.target.value, "string", "payment")} className="mt-1.5" />
                <p className="text-xs text-slate-500 mt-1 font-medium">Dán URL ảnh QR do ngân hàng cấp (hoặc tạo từ VietQR.io). Hiển thị trên hóa đơn PDF.</p>
              </div>
              {getValue("static_qr_image_url", "") && (
                <div className="flex flex-col items-center gap-2">
                  <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Xem trước QR</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={getValue("static_qr_image_url", "")}
                    alt="QR preview"
                    className="w-36 h-36 object-contain rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                  />
                </div>
              )}
            </div>
          </Card>

          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => handleSave()} loading={saving} icon={<Check size={13} />}>
              Lưu cấu hình thanh toán tĩnh
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function SepayMetric({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: "blue" | "emerald" | "amber" | "slate" }) {
  const toneClass = {
    blue: "border-blue-100 bg-blue-50 text-blue-700",
    emerald: "border-emerald-100 bg-emerald-50 text-emerald-700",
    amber: "border-amber-100 bg-amber-50 text-amber-700",
    slate: "border-slate-200 bg-slate-50 text-slate-700",
  }[tone];

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${toneClass}`}>
        {icon}
      </div>
      <div className="mt-3 text-2xl font-semibold text-slate-950">{value}</div>
      <div className="mt-1 text-xs font-semibold text-slate-500">{label}</div>
    </div>
  );
}
