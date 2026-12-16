"use client";

import React, { useRef, useState } from "react";
import { apiPost } from "@/utils/apiClient";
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
  RefreshCw,
  Save,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Upload,
  ImagePlus,
  Link2,
  Wallet,
  Webhook,
} from "lucide-react";
import { PaymentChannel } from "@/lib/rentalOps";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import MetricStrip from "@/components/ui/MetricStrip";
import SegmentedControl from "@/components/ui/SegmentedControl";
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
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-100 bg-emerald-50">
            <Webhook size={18} className="text-emerald-600" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900">
              {sepaySubTab === "sepay" ? "SePay, mã thanh toán và API đối soát" : "Thanh toán tĩnh"}
            </h2>
            <p className="mt-0.5 max-w-2xl text-xs leading-5 text-slate-500">
              {sepaySubTab === "sepay"
                ? "Quản lý tài khoản nhận tiền, webhook SePay, token xác thực và nhật ký tự động gạch nợ hóa đơn & phiếu cọc."
                : "Khách chuyển khoản vào tài khoản hoặc quét mã QR của bạn; bạn tự xác nhận đã nhận tiền."}
            </p>
          </div>
        </div>
        <SegmentedControl
          size="sm"
          ariaLabel="Chế độ cấu hình thanh toán"
          value={sepaySubTab}
          onChange={setSepaySubTab}
          options={[
            { value: "sepay", label: "Cấu hình SePay", icon: <Webhook size={13} /> },
            { value: "static", label: "Thanh toán tĩnh", icon: <CreditCard size={13} /> },
          ]}
        />
      </div>

      {sepaySubTab === "sepay" && (sepayChannels.length === 0 && sepayEvents.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="text-xs font-semibold text-slate-900">3 bước bật tự động gạch nợ qua SePay</div>
          <ol className="mt-3 grid gap-2.5 sm:grid-cols-3">
            {[
              { step: "1", title: "Thêm tài khoản ngân hàng", desc: "Chọn ngân hàng, số tài khoản và ví ghi nhận doanh thu bên dưới." },
              { step: "2", title: "Dán Webhook vào SePay.vn", desc: "Sao chép đường dẫn Webhook và Token xác thực sang trang quản trị SePay." },
              { step: "3", title: "Tự động gạch nợ VietQR", desc: "Khách quét QR hóa đơn hoặc phiếu cọc, hệ thống tự đối soát và cộng vào ví." },
            ].map((item) => (
              <li key={item.step} className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-semibold text-blue-700">
                    {item.step}
                  </span>
                  <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{item.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <MetricStrip
          className="mb-0"
          items={[
            { label: "Kênh SePay", value: `${sepayChannels.length}`, tone: "primary" },
            { label: "Tự đối soát", value: `${autoReconcileCount}`, tone: "success" },
            { label: "Webhook đã nhận", value: `${sepayEvents.length}` },
            {
              label: "Cần xử lý",
              value: `${unresolvedSepayEvents}`,
              tone: unresolvedSepayEvents ? "warning" : "success",
            },
          ]}
        />
      ))}

      {sepaySubTab === "sepay" && (
        <>
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Wallet size={16} className="text-blue-600" />
              <span className="text-sm font-semibold text-slate-900">Kênh ngân hàng SePay hoạt động</span>
            </div>

            <div className="grid gap-3">
              {sepayChannels.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-xs font-medium text-slate-600">
                  Chưa có kênh đối soát SePay nào. Thêm tài khoản nhận tiền ở khung phía dưới để bắt đầu.
                </div>
              ) : sepayChannels.map((channel) => {
                const wallet = wallets.find((item) => String(item.id) === String(channel.wallet_id || channel.walletId));
                return (
                  <div key={channel.id} className={`rounded-xl border p-4 transition-colors ${channel.enabled === false ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white"}`}>
                    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 text-sm">{channel.displayName || channel.display_name}</span>
                          {(channel.isDefault || channel.is_default) && <Badge variant="primary">Mặc định</Badge>}
                          {channel.provider === "sepay" && <Badge variant="success">SePay</Badge>}
                          {!channel.enabled && <Badge variant="neutral">Đã tắt</Badge>}
                        </div>
                        <div className="mt-1.5 text-xs text-slate-500 font-medium">
                          {channel.bank_id || channel.bankId || "-"} · {channel.account_no || channel.accountNo || "-"} · Ghi nhận vào: <span className="font-semibold text-slate-700">{wallet?.name || "Chưa cấu hình Ví"}</span>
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
                          className={`gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${(channel.isDefault || channel.is_default) ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}
                        >
                          {(channel.isDefault || channel.is_default) ? <ToggleRight size={15} /> : <ToggleLeft size={15} />}
                          Mặc định
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => handleTogglePaymentChannel(channel)}
                          disabled={savingExtension}
                          aria-pressed={channel.enabled === false}
                          className="gap-1.5 rounded-lg border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {channel.enabled === false ? <Eye size={14} /> : <EyeOff size={14} />}
                          {channel.enabled === false ? "Hiện" : "Ẩn"}
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => handleDeletePaymentChannel(channel)}
                          disabled={savingExtension}
                          className="gap-1.5 rounded-lg border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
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

            <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5">
              <span className="text-xs font-semibold text-slate-600">Thêm tài khoản ngân hàng đối soát SePay</span>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-slate-600 text-xs">Tên hiển thị gợi nhớ</Label>
                  <Input value={newPaymentChannel.displayName} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, displayName: e.target.value })} className="mt-1" />
                </div>
                <div>
                  <Label className="text-slate-600 text-xs">Ví ghi nhận doanh thu *</Label>
                  <div className="relative mt-1">
                    <UISelect value={newPaymentChannel.walletId} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, walletId: e.target.value })}>
                      <option value="">Chọn ví ghi nhận tiền</option>
                      {wallets.map((wallet) => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}
                    </UISelect>
                  </div>
                </div>
                <div>
                  <Label className="text-slate-600 text-xs">Ngân hàng đối soát</Label>
                  <div className="relative mt-1">
                    <UISelect value={newPaymentChannel.bankId} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, bankId: e.target.value })}>
                      {BANK_OPTIONS.map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
                    </UISelect>
                  </div>
                </div>
                <div>
                  <Label className="text-slate-600 text-xs">Số tài khoản</Label>
                  <Input value={newPaymentChannel.accountNo} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, accountNo: e.target.value })} className="mt-1" />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-slate-600 text-xs">Tên chủ tài khoản (NGUYEN VAN A)</Label>
                  <Input value={newPaymentChannel.accountName} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, accountName: e.target.value })} className="mt-1 uppercase" />
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-6 py-2">
                  <label className="flex items-center gap-2.5 text-xs font-normal text-slate-700 cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500" checked={newPaymentChannel.autoReconcileEnabled} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, autoReconcileEnabled: e.target.checked })} />
                    Tự động đối soát chuyển khoản
                  </label>
                  <label className="flex items-center gap-2.5 text-xs font-normal text-slate-700 cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500" checked={newPaymentChannel.isDefault} onChange={(e) => setNewPaymentChannel({ ...newPaymentChannel, isDefault: e.target.checked })} />
                    Đặt làm kênh nhận tiền mặc định
                  </label>
                </div>
              </div>
              <div className="flex justify-end pt-2 border-t border-slate-100">
                <Button variant="primary" size="md" onClick={handleCreatePaymentChannel} disabled={savingExtension} loading={savingExtension}>
                  Tạo kênh thanh toán SePay
                </Button>
              </div>
            </div>
          </section>

          <section className="space-y-4 pt-6 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <KeyRound size={16} className="text-slate-600" />
              <span className="text-sm font-semibold text-slate-900">Thông số kỹ thuật SePay.vn</span>
            </div>

            <Card className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5">
              <div className="rounded-xl bg-blue-50/60 p-4 space-y-2">
                <p className="text-xs font-semibold text-blue-800">Hướng dẫn cấu hình SePay của bạn</p>
                <ol className="space-y-1.5 text-xs text-blue-700 font-medium list-decimal list-inside leading-relaxed">
                  <li>Đăng nhập <span className="font-mono font-semibold">SePay.vn</span> → Webhook → Thêm webhook mới</li>
                  <li>Dán <strong>URL Webhook bên dưới</strong> vào ô &ldquo;URL nhận dữ liệu&rdquo;</li>
                  <li>SePay sẽ tạo <strong>Webhook Secret</strong> và <strong>API Token</strong> cho tài khoản của bạn</li>
                  <li>Copy 2 giá trị đó vào ô bên dưới rồi nhấn <strong>Lưu thay đổi</strong></li>
                </ol>
              </div>

              <div>
                <Label>URL Webhook của bạn (dán vào SePay)</Label>
                <div className="mt-1 flex w-full items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <Input type="text" readOnly className="w-full font-mono text-xs" value={sepayWebhookUrl} />
                  </div>
                  <Button type="button" variant="outline" size="md" className="shrink-0" onClick={() => { try { navigator.clipboard.writeText(sepayWebhookUrl); setCopiedWebhook(true); setTimeout(() => setCopiedWebhook(false), 2000); } catch {} }}>
                    {copiedWebhook ? <Check size={14} /> : <Copy size={14} />}
                    {copiedWebhook ? "Đã chép!" : "Sao chép"}
                  </Button>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  URL riêng của tài khoản bạn. SePay sẽ gửi thông báo thanh toán đến địa chỉ này.
                </p>
              </div>

              <div className="grid gap-4 border-t border-slate-200/70 pt-3 sm:grid-cols-2">
                <div>
                  <Label>SePay API Key (Token API)</Label>
                  <div className="relative">
                    <Input
                      type={showApiKey ? "text" : "password"}
                      placeholder="Nhập API Token từ SePay.vn..."
                      className="pr-10 font-mono text-xs"
                      value={getValue("sepay_api_key", "")}
                      onChange={(e) => handleChange("sepay_api_key", e.target.value, "string", "payment")}
                    />
                    <Button
                      aria-pressed={showApiKey}
                      aria-label={showApiKey ? "Ẩn API Key" : "Hiện API Key"}
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-1.5 top-1/2 h-7 w-7 -translate-y-1/2 px-0 text-slate-400 hover:text-slate-700"
                    >
                      {showApiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                    </Button>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Token API từ trang quản lý SePay của bạn.</p>
                </div>
                <div>
                  <Label>Webhook Secret (Mã xác thực chữ ký)</Label>
                  <div className="relative">
                    <Input
                      type={showWebhookSecret ? "text" : "password"}
                      placeholder="Nhập Webhook Secret từ SePay.vn..."
                      className="pr-10 font-mono text-xs"
                      value={getValue("sepay_webhook_secret", "")}
                      onChange={(e) => handleChange("sepay_webhook_secret", e.target.value, "string", "payment")}
                    />
                    <Button
                      aria-pressed={showWebhookSecret}
                      aria-label={showWebhookSecret ? "Ẩn Webhook Secret" : "Hiện Webhook Secret"}
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                      className="absolute right-1.5 top-1/2 h-7 w-7 -translate-y-1/2 px-0 text-slate-400 hover:text-slate-700"
                    >
                      {showWebhookSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                    </Button>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Secret dùng để xác minh chữ ký webhook.</p>
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-slate-700 text-xs">Cú pháp chuyển khoản (Tiền tố mã hóa đơn)</Label>
                  <Input
                    type="text"
                    placeholder="TCINV (Mặc định nếu để trống)"
                    value={getValue("sepay_payment_prefix", "TCINV")}
                    onChange={(e) => handleChange("sepay_payment_prefix", e.target.value, "string", "payment")}
                    className="mt-1.5"
                  />
                  <p className="text-xs text-slate-500 mt-1 font-medium">
                    Tiền tố đi kèm mã hóa đơn trong nội dung chuyển khoản (Ví dụ: <span className="font-mono font-semibold text-slate-600">TCINV</span>AB12CD). Hệ thống dùng tiền tố này để tự động khớp giao dịch với hóa đơn.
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
                  className="shrink-0 bg-blue-600 px-5 font-semibold text-white hover:bg-blue-700"
                >
                  Lưu thông số SePay
                </Button>
              </div>
            </Card>
          </section>

          <section className="space-y-4 pt-6 border-t border-slate-100 font-medium">
            <div className="flex items-center gap-2">
              <Info size={16} className="text-slate-600" />
              <span className="text-sm font-semibold text-slate-900">Nhật ký Webhook liên kết</span>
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
                <p className="font-semibold text-slate-600 text-xs">Chưa nhận giao dịch nào qua Webhook</p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Các sự kiện chuyển khoản thực tế qua SePay sẽ tự động ghi chép và đối soát hiển thị chi tiết tại đây.
                </p>
              </Card>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-600 select-none">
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
                                <span className="font-semibold text-slate-900 font-mono">{event.sepay_transaction_id}</span>
                                <span className="text-[9px] text-slate-400 mt-0.5">
                                  Cú pháp: <span className="font-semibold text-slate-600 font-mono">{event.payment_code || "Không rõ"}</span>
                                  {(event.deposit_id || String(event.payment_code || "").startsWith("TCDEP")) && (
                                    <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold text-amber-700">Tiền cọc</span>
                                  )}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-emerald-600 whitespace-nowrap">
                              +{new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(event.transfer_amount)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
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
                                    <span className="block text-[11px] font-semibold text-slate-400">Quy trình đối soát tự động</span>
                                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 sm:gap-2 relative">
                                      <div className="absolute top-1/2 left-0 right-0 h-[2px] bg-slate-800 -translate-y-1/2 hidden sm:block z-0" />
                                      <div className="flex items-center gap-3 sm:flex-col sm:text-center z-10 w-full sm:w-1/4">
                                        <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500 flex items-center justify-center text-emerald-400 font-semibold text-xs shrink-0 shadow-lg shadow-emerald-500/10">✓</div>
                                        <div className="flex flex-col sm:items-center">
                                          <span className="text-xs font-semibold text-white">Nhận Webhook</span>
                                          <span className="text-[9px] text-slate-400 mt-0.5">Payload hợp lệ</span>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-3 sm:flex-col sm:text-center z-10 w-full sm:w-1/4">
                                        {event.invoice_id || event.deposit_id ? (
                                          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500 flex items-center justify-center text-emerald-400 font-semibold text-xs shrink-0 shadow-lg shadow-emerald-500/10">✓</div>
                                        ) : event.status === "unmatched" ? (
                                          <div className="w-8 h-8 rounded-full bg-rose-500/20 border border-rose-500 flex items-center justify-center text-rose-400 font-semibold text-xs shrink-0 shadow-lg shadow-rose-500/10">✗</div>
                                        ) : (
                                          <div className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-500 flex items-center justify-center text-blue-400 font-semibold text-xs shrink-0 animate-pulse">⚡</div>
                                        )}
                                        <div className="flex flex-col sm:items-center">
                                          <span className="text-xs font-semibold text-white">{event.deposit_id ? "Khớp phiếu cọc" : "Khớp hóa đơn"}</span>
                                          <span className="text-[9px] text-slate-400 mt-0.5">
                                            {event.deposit_id ? "Đã khớp tiền cọc" : event.invoice_id ? "Đã khớp hóa đơn" : event.status === "unmatched" ? "Không tìm thấy" : "Nạp ví thành viên"}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-3 sm:flex-col sm:text-center z-10 w-full sm:w-1/4">
                                        {isReconciled ? (
                                          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500 flex items-center justify-center text-emerald-400 font-semibold text-xs shrink-0 shadow-lg shadow-emerald-500/10">✓</div>
                                        ) : event.status === "ignored" ? (
                                          <div className="w-8 h-8 rounded-full bg-slate-700 border border-slate-600 flex items-center justify-center text-slate-400 font-semibold text-xs shrink-0">Ø</div>
                                        ) : event.status === "pending_wallet" ? (
                                          <div className="w-8 h-8 rounded-full bg-amber-500/20 border border-amber-500 flex items-center justify-center text-amber-400 font-semibold text-xs shrink-0">!</div>
                                        ) : (
                                          <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-500 font-semibold text-xs shrink-0">3</div>
                                        )}
                                        <div className="flex flex-col sm:items-center">
                                          <span className="text-xs font-semibold text-white">Đối soát gạch nợ</span>
                                          <span className="text-[9px] text-slate-400 mt-0.5">
                                            {isReconciled ? "Gạch nợ thành công" : event.status === "ignored" ? "Bỏ qua" : event.status === "pending_wallet" ? "Thiếu ví nhận tiền" : "Chưa hoàn tất"}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-3 sm:flex-col sm:text-center z-10 w-full sm:w-1/4">
                                        {isReconciled ? (
                                          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500 flex items-center justify-center text-emerald-400 font-semibold text-xs shrink-0 shadow-lg shadow-emerald-500/10">✓</div>
                                        ) : (
                                          <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-500 font-semibold text-xs shrink-0">4</div>
                                        )}
                                        <div className="flex flex-col sm:items-center">
                                          <span className="text-xs font-semibold text-white">Ghi nhận doanh thu</span>
                                          <span className="text-[9px] text-slate-400 mt-0.5">
                                            {isReconciled ? "Đã ghi nhận vào ví" : "Chưa ghi nhận"}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="space-y-2">
                                    <span className="block text-[11px] font-semibold text-slate-400">Payload JSON gốc</span>
                                    <pre className="text-[10px] font-mono text-emerald-400 leading-relaxed overflow-x-auto max-h-[250px] scrollbar-thin bg-slate-900 border border-slate-800 rounded-xl p-4">
                                      {JSON.stringify(event.raw_payload, null, 2)}
                                    </pre>
                                    {event.error_message && (
                                      <div className="mt-2 text-[10px] font-semibold text-red-400 bg-red-950/40 border border-red-900/50 rounded-xl p-2.5">
                                        <span className="font-semibold text-red-300 uppercase">LỖI HỆ THỐNG: </span>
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
        <StaticPaymentPanel getValue={getValue} handleChange={handleChange} handleSave={handleSave} saving={saving} />
      )}
    </div>
  );
}

const QR_ACCEPT = ["image/png", "image/jpeg", "image/webp"];
const QR_MAX_SIDE = 1000;
const QR_MAX_BYTES = 1.8 * 1024 * 1024;

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Không đọc được ảnh."));
    reader.readAsDataURL(blob);
  });

/** Shrinks large photos/screenshots so the QR stays sharp but uploads fast. */
async function prepareQrImage(file: File): Promise<string> {
  const original = await readAsDataUrl(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("File không phải ảnh hợp lệ."));
    el.src = original;
  });
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  if (longest <= QR_MAX_SIDE && file.size <= QR_MAX_BYTES) return original;
  const scale = Math.min(1, QR_MAX_SIDE / longest);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return original;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false; // keep QR modules crisp
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const png = canvas.toDataURL("image/png");
  return png.length * 0.75 <= QR_MAX_BYTES ? png : canvas.toDataURL("image/jpeg", 0.92);
}

function StaticPaymentPanel({
  getValue,
  handleChange,
  handleSave,
  saving,
}: Pick<SepayLogsTabProps, "getValue" | "handleChange" | "handleSave" | "saving">) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [qrError, setQrError] = useState("");
  const [qrNotice, setQrNotice] = useState("");
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [brokenPreview, setBrokenPreview] = useState(false);
  const qrUrl = String(getValue("static_qr_image_url", "") || "");
  const hasAccount = Boolean(String(getValue("static_bank_name", "")).trim() && String(getValue("static_bank_account_number", "")).trim());

  const upload = async (file?: File | null) => {
    setQrError("");
    setQrNotice("");
    if (!file) return;
    if (!QR_ACCEPT.includes(file.type)) {
      setQrError("Chỉ nhận ảnh PNG, JPG hoặc WebP.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setQrError("Ảnh quá lớn (tối đa 10MB).");
      return;
    }
    setUploading(true);
    try {
      const fileUrl = await prepareQrImage(file);
      const res = await apiPost<any>("/bank-config/static-qr", { fileUrl });
      const url = res?.data?.url ?? res?.url;
      if (!url) throw new Error("Không nhận được đường dẫn ảnh.");
      handleChange("static_qr_image_url", url, "string", "payment");
      setBrokenPreview(false);
      setQrNotice("Đã tải lên và lưu mã QR.");
    } catch (err: any) {
      setQrError(err?.message || "Không tải được ảnh QR lên.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removeQr = async () => {
    setQrError("");
    setQrNotice("");
    handleChange("static_qr_image_url", "", "string", "payment");
    try {
      await apiPost<any>("/owner/settings", {
        settings: [{ key: "static_qr_image_url", value: "", type: "string", category: "payment" }],
      });
      setQrNotice("Đã gỡ mã QR.");
    } catch (err: any) {
      setQrError(err?.message || "Không gỡ được mã QR.");
    }
  };

  const field = (key: string, label: string, placeholder: string, extra?: string) => (
    <div className={extra}>
      <Label htmlFor={key} className="text-xs text-slate-700">{label}</Label>
      <Input
        id={key}
        type="text"
        placeholder={placeholder}
        value={getValue(key, "")}
        onChange={(e) => handleChange(key, e.target.value, "string", "payment")}
        className={`mt-1.5 ${key === "static_bank_account_name" ? "uppercase" : ""}`}
      />
    </div>
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <CreditCard size={16} className="text-blue-600" />
          <span className="text-sm font-semibold text-slate-900">Tài khoản nhận tiền</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("static_bank_name", "Ngân hàng", "Vd: Vietcombank, MB Bank, Techcombank...")}
          {field("static_bank_account_number", "Số tài khoản", "Vd: 0123456789")}
          {field("static_bank_account_name", "Tên chủ tài khoản", "Vd: NGUYEN VAN A", "sm:col-span-2")}
          <div className="sm:col-span-2">
            {field("static_payment_note_template", "Nội dung chuyển khoản mẫu", "Vd: [Phòng] [Họ tên] Tháng [MM/YYYY]")}
            <p className="mt-1 text-xs text-slate-500">Hướng dẫn nội dung chuyển khoản hiển thị cho khách trên hóa đơn.</p>
          </div>
        </div>
        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">Thông tin tài khoản chỉ được áp dụng sau khi bạn lưu.</p>
          <Button variant="primary" onClick={() => handleSave()} loading={saving} icon={<Save size={14} />}>
            Lưu tài khoản nhận tiền
          </Button>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <QrCode size={16} className="text-blue-600" />
          <span className="text-sm font-semibold text-slate-900">Mã QR của bạn</span>
          {qrUrl && !brokenPreview && <Badge variant="success" className="ml-auto">Đang dùng</Badge>}
        </div>

        <input
          ref={fileRef}
          type="file"
          accept={QR_ACCEPT.join(",")}
          className="hidden"
          onChange={(e) => upload(e.target.files?.[0])}
        />

        {qrUrl ? (
          <div className="space-y-3">
            <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-50 p-4">
              {brokenPreview ? (
                <div className="flex h-44 w-44 items-center justify-center text-center text-xs text-rose-600">
                  Không mở được ảnh này. Hãy tải ảnh khác.
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrUrl}
                  alt="Mã QR nhận tiền"
                  className="h-44 w-44 rounded-lg bg-white object-contain p-2 shadow-sm"
                  onError={() => setBrokenPreview(true)}
                />
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm" icon={<Upload size={14} />} loading={uploading} onClick={() => fileRef.current?.click()}>
                Đổi ảnh
              </Button>
              <Button variant="danger-outline" size="sm" icon={<Trash2 size={14} />} disabled={uploading} onClick={removeQr}>
                Gỡ mã QR
              </Button>
            </div>
          </div>
        ) : (
          <div
            role="button"
            tabIndex={0}
            aria-label="Tải ảnh mã QR lên"
            onClick={() => !uploading && fileRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !uploading) {
                e.preventDefault();
                fileRef.current?.click();
              }
            }}
            onPaste={(e) => upload(Array.from(e.clipboardData.files)[0])}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files?.[0]); }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              dragging ? "border-blue-400 bg-blue-50" : "border-slate-300 bg-slate-50 hover:border-blue-300 hover:bg-blue-50/40"
            }`}
          >
            {uploading ? (
              <RefreshCw size={26} className="animate-spin text-blue-600" />
            ) : (
              <ImagePlus size={28} className="text-slate-400" />
            )}
            <div className="text-sm font-semibold text-slate-800">{uploading ? "Đang tải lên..." : "Tải ảnh QR lên"}</div>
            <div className="text-xs text-slate-500">Bấm để chọn, kéo thả hoặc dán ảnh (Ctrl/⌘+V)</div>
            <div className="text-[11px] text-slate-400">PNG, JPG, WebP</div>
          </div>
        )}

        {qrError && <p role="alert" className="text-xs font-medium text-rose-600">{qrError}</p>}
        {qrNotice && <p role="status" className="text-xs font-medium text-emerald-600">{qrNotice}</p>}

        <div className="border-t border-slate-100 pt-3">
          {showLinkInput ? (
            <div>
              <Label htmlFor="static_qr_image_url" className="text-xs text-slate-700">Link ảnh QR</Label>
              <Input
                id="static_qr_image_url"
                type="url"
                placeholder="https://..."
                value={qrUrl.startsWith("data:") ? "" : qrUrl}
                onChange={(e) => { setBrokenPreview(false); handleChange("static_qr_image_url", e.target.value.trim(), "string", "payment"); }}
                className="mt-1.5"
              />
              <p className="mt-1 text-xs text-slate-500">Dán link rồi bấm “Lưu tài khoản nhận tiền”.</p>
            </div>
          ) : (
            <Button variant="ghost" size="xs" icon={<Link2 size={13} />} onClick={() => setShowLinkInput(true)}>
              Dùng link ảnh thay vì tải lên
            </Button>
          )}
        </div>

        <p className="rounded-lg bg-slate-50 p-3 text-[11px] leading-5 text-slate-600">
          <Info size={12} className="mr-1 inline -mt-0.5 text-slate-400" />
          {hasAccount
            ? "Hóa đơn ưu tiên mã VietQR tự điền số tiền theo tài khoản bên trái; mã QR này dùng khi không tạo được VietQR."
            : "Mã QR này hiển thị trên hóa đơn và phiếu cọc để khách quét chuyển khoản."}
        </p>
      </section>
    </div>
  );
}
