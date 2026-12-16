"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  History,
  Phone,
  QrCode,
  Send,
  ShieldAlert,
  Wallet as WalletIcon,
  XCircle,
} from "lucide-react";
import ConfirmDialog from "@/components/ops/ConfirmDialog";
import {
  cancelDeposit,
  confirmDepositPayment,
  Deposit,
  depositPaymentView,
  forfeitReservationDeposit,
  formatMoney,
  loadDeposit,
  loadWallets,
  requestDepositTopupQr,
  sendDepositBillZalo,
} from "@/lib/rentalOps";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import { useToast } from "@/components/ui/Toast";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label, Select } from "@/components/ui/Input";
import PageContainer from "@/components/ui/PageContainer";
import SplitWorkspace from "@/components/ui/SplitWorkspace";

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

const normalizePhone = (value: string) => {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("84") && digits.length === 11) return `0${digits.slice(2)}`;
  return digits.slice(0, 10);
};

function formatViDate(value?: string | null): string {
  if (!value) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!m) return String(value);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export default function DepositDetailQrBillPage() {
  const { id } = useParams();
  const depositId = String(id || "");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const cardRef = useRef<HTMLDivElement>(null);

  const [copied, setCopied] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [sendingZalo, setSendingZalo] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [manualPayOpen, setManualPayOpen] = useState(false);
  const [manualWalletId, setManualWalletId] = useState("");
  const [manualMethod, setManualMethod] = useState<"bank_transfer" | "cash">("bank_transfer");
  const [manualAmount, setManualAmount] = useState("");
  const [confirmingPay, setConfirmingPay] = useState(false);
  const [generatingTopup, setGeneratingTopup] = useState(false);
  const [processingClose, setProcessingClose] = useState(false);
  const [confirmMode, setConfirmMode] = useState<"forfeit" | "cancel" | null>(null);

  const depositQuery = useQuery({
    queryKey: ["deposit", depositId],
    queryFn: () => loadDeposit(depositId),
    enabled: Boolean(depositId),
    refetchInterval: (query) => {
      const d = query.state.data as Deposit | undefined;
      if (!d) return false;
      const payable = Number(
        d.qr_payable_amount ?? Math.max(0, Number(d.amount || 0) - Number(d.paid_amount || 0)),
      );
      const open = d.status === "pending" || d.status === "holding" || d.status === "held";
      return open && payable > 0 ? 8_000 : false;
    },
  });

  const walletsQuery = useQuery({
    queryKey: ["wallets"],
    queryFn: loadWallets,
    staleTime: 60_000,
  });

  const deposit = depositQuery.data;
  const wallets = useMemo(() => walletsQuery.data ?? [], [walletsQuery.data]);

  useEffect(() => {
    if (deposit?.tenant_phone && !phoneInput) {
      setPhoneInput(normalizePhone(deposit.tenant_phone));
    }
  }, [deposit?.tenant_phone, phoneInput]);

  useEffect(() => {
    if (wallets.length > 0 && !manualWalletId) {
      setManualWalletId(deposit?.wallet_id || wallets[0].id);
    }
  }, [wallets, manualWalletId, deposit?.wallet_id]);

  const captureBillCanvas = useCallback(async () => {
    const node = cardRef.current;
    if (!node) throw new Error("Không tìm thấy khung phiếu đặt cọc.");
    const html2canvas = (await import("html2canvas")).default;
    return html2canvas(node, {
      backgroundColor: "#FFFEFB",
      scale: 2,
      useCORS: true,
      logging: false,
    });
  }, []);

  if (depositQuery.isLoading) {
    return (
      <PageContainer width="split">
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Đang tải phiếu đặt cọc...
        </div>
      </PageContainer>
    );
  }

  if (depositQuery.isError || !deposit) {
    return (
      <PageContainer width="split">
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {(depositQuery.error as any)?.message || "Không tìm thấy phiếu đặt cọc."}
        </div>
      </PageContainer>
    );
  }

  const paid = Math.max(
    0,
    Number(
      deposit.paid_amount ??
        (deposit.status === "holding" || deposit.status === "held" ? deposit.amount : 0),
    ),
  );
  const requested = Math.max(0, Number(deposit.amount || 0));
  const target = Math.max(requested, Number(deposit.target_amount || requested));
  const isClosed = ["cancelled", "refunded", "forfeited", "transferred"].includes(deposit.status);
  const pay = depositPaymentView(deposit);
  const qrPayable = isClosed ? 0 : pay.amount;
  const remainingMoveInAfterThisQr = isClosed ? 0 : Math.max(0, target - Math.max(requested, paid));
  const remainingToTargetNow = isClosed ? 0 : Math.max(0, target - paid);
  const isPartialSetup = target > requested || (deposit.deposit_mode === "partial" && paid < target);
  const isFullyFunded = paid >= target && target > 0;
  const isTopupQrActive = paid > 0 && qrPayable > 0;
  const fundedPercent = target > 0 ? Math.min(100, Math.round((paid / target) * 100)) : 0;

  const { bankId, accountNo, accountName } = pay;
  const paymentCode = pay.content || deposit.payment_code || "";
  const qrUrl = pay.qrUrl || pay.staticQrUrl || "";

  const statusMeta = (() => {
    if (deposit.status === "forfeited") return { label: "Khách bỏ cọc (Mất cọc)", color: "text-red-600" };
    if (deposit.status === "cancelled") return { label: "Đã hủy phiếu", color: "text-slate-500" };
    if (deposit.status === "transferred") return { label: "Đã chuyển vào Hợp đồng", color: "text-blue-700" };
    if (deposit.status === "refunded") return { label: "Đã hoàn trả cọc", color: "text-emerald-700" };
    if (isFullyFunded) return { label: "Đã thu đủ tiền cọc (100%)", color: "text-emerald-700" };
    if (isTopupQrActive) return { label: "Chờ đóng thêm đủ cọc", color: "text-amber-600" };
    if (paid > 0) return { label: "Đã nhận cọc giữ chỗ (1 phần)", color: "text-blue-700" };
    return { label: "Chờ chuyển khoản QR", color: "text-amber-600" };
  })();

  const tableRows = [
    {
      name: isTopupQrActive ? "Đã đặt cọc" : isPartialSetup ? "Cọc giữ chỗ" : "Tiền đặt cọc",
      detail: isTopupQrActive
        ? `Đã nhận giữ chỗ phòng ${deposit.room_name || ""}`
        : isPartialSetup
        ? `Giữ chỗ phòng ${deposit.room_name || ""}${deposit.hold_until ? ` đến ${formatViDate(deposit.hold_until)}` : ""}`
        : `Đặt cọc đủ giữ phòng ${deposit.room_name || ""}`,
      amount: isTopupQrActive ? paid : requested,
    },
    ...(isTopupQrActive
      ? [
          {
            name: "Cọc đóng thêm",
            detail: `Đóng bù cho đủ mức cọc chuẩn (${formatMoney(target)})`,
            amount: qrPayable,
          },
        ]
      : []),
    ...(remainingMoveInAfterThisQr > 0
      ? [
          {
            name: "Khi nhận phòng",
            detail: `Đóng thêm để đủ tổng cọc ${formatMoney(target)}`,
            amount: remainingMoveInAfterThisQr,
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

  const handleSharePng = async () => {
    setSharing(true);
    try {
      const canvas = await captureBillCanvas();
      const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("no-blob");

      const fileName = `PhieuCoc_${(deposit.room_name || "phong").replace(/\s+/g, "")}_${deposit.tenant_name.replace(/\s+/g, "")}.png`;
      const file = new File([blob], fileName, { type: "image/png" });

      const nav = navigator as any;
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({
          files: [file],
          title: "Phiếu Đặt Cọc TrọCare",
          text: `Phiếu đặt cọc ${deposit.room_name || ""} — ${deposit.tenant_name}`,
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        showToast("Đã tải ảnh phiếu đặt cọc PNG.", "success");
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      showToast("Không tạo được ảnh phiếu đặt cọc. Vui lòng thử lại.", "error");
    } finally {
      setSharing(false);
    }
  };

  const handleSendZalo = async () => {
    const phone = normalizePhone(phoneInput);
    if (!/^0\d{9}$/.test(phone)) {
      showToast("Số Zalo khách đặt cọc phải đủ 10 chữ số (bắt đầu bằng 0).", "error");
      return;
    }
    setSendingZalo(true);
    try {
      let imageBase64: string | undefined;
      try {
        const canvas = await captureBillCanvas();
        imageBase64 = canvas.toDataURL("image/png");
      } catch {
        imageBase64 = undefined;
      }
      const res = await sendDepositBillZalo(deposit.id, { phoneNumber: phone, imageBase64 });
      showToast(
        `Đã gửi phiếu QR qua Zalo tới ${res?.data?.recipient?.name || phone}!`,
        "success",
      );
    } catch (err: any) {
      showToast(err?.message || "Gửi Zalo thất bại. Kiểm tra kết nối Zalo trong Cài đặt.", "error");
    } finally {
      setSendingZalo(false);
    }
  };

  const handleRequestTopupQr = async () => {
    setGeneratingTopup(true);
    try {
      await requestDepositTopupQr(deposit.id, target);
      await depositQuery.refetch();
      await invalidateOwnerOpsQueries(queryClient, { roomId: deposit.room_id });
      showToast(`Đã tạo mã QR thu nốt ${formatMoney(remainingToTargetNow)} cọc còn thiếu!`, "success");
    } catch (err: any) {
      showToast(err?.message || "Không tạo được mã QR thu cọc bổ sung.", "error");
    } finally {
      setGeneratingTopup(false);
    }
  };

  const handleConfirmManualPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualWalletId) {
      showToast("Vui lòng chọn ví nhận tiền.", "error");
      return;
    }
    const amt = Number(manualAmount || qrPayable || remainingToTargetNow);
    if (!amt || amt <= 0) {
      showToast("Số tiền thu không hợp lệ.", "error");
      return;
    }
    setConfirmingPay(true);
    try {
      await confirmDepositPayment(deposit.id, {
        walletId: manualWalletId,
        amount: amt,
        paymentMethod: manualMethod,
      });
      setManualPayOpen(false);
      await depositQuery.refetch();
      await invalidateOwnerOpsQueries(queryClient, { roomId: deposit.room_id });
      showToast(`Đã ghi nhận ${formatMoney(amt)} tiền cọc vào ví!`, "success");
    } catch (err: any) {
      showToast(err?.message || "Không ghi nhận được thanh toán tiền cọc.", "error");
    } finally {
      setConfirmingPay(false);
    }
  };

  const executeForfeit = async () => {
    setProcessingClose(true);
    try {
      await forfeitReservationDeposit(deposit.id);
      setConfirmMode(null);
      await depositQuery.refetch();
      await invalidateOwnerOpsQueries(queryClient, { roomId: deposit.room_id });
      showToast("Đã ghi nhận khách bỏ cọc và mở lại phòng trống.", "success");
    } catch (err: any) {
      showToast(err?.message || "Không xử lý được bỏ cọc.", "error");
    } finally {
      setProcessingClose(false);
    }
  };

  const executeCancelUnpaid = async () => {
    setProcessingClose(true);
    try {
      await cancelDeposit(deposit.id, "Hủy phiếu đặt cọc chưa thanh toán");
      setConfirmMode(null);
      await invalidateOwnerOpsQueries(queryClient, { roomId: deposit.room_id });
      showToast("Đã hủy phiếu cọc và mở lại phòng trống.", "success");
      router.push("/deposits");
    } catch (err: any) {
      showToast(err?.message || "Không hủy được phiếu đặt cọc.", "error");
    } finally {
      setProcessingClose(false);
    }
  };

  // Enforce One Action Color Rule: pick the single primary blue CTA for the current state
  const showTopupQrPrimary = !isClosed && paid > 0 && remainingToTargetNow > 0 && qrPayable === 0;
  const showCreateContractPrimary = !isClosed && paid > 0 && remainingToTargetNow === 0 && qrPayable === 0;
  const showZaloPrimary = !showTopupQrPrimary && !showCreateContractPrimary;

  // 3-step Deposit Lifecycle Stepper state
  const isApplied = deposit.status === "transferred";
  const lifecycleSteps = [
    {
      label: "Giữ chỗ",
      state: paid > 0 ? "done" : !isClosed ? "active" : "idle",
    },
    {
      label: "Đủ cọc 100%",
      state: isFullyFunded || isApplied ? "done" : paid > 0 && !isClosed ? "active" : "idle",
    },
    {
      label: "Ký hợp đồng",
      state: isApplied ? "done" : isFullyFunded && !isClosed ? "active" : "idle",
    },
  ] as const;

  const voucherAccentClass = isFullyFunded || isApplied
    ? "bg-emerald-600"
    : isClosed
    ? "bg-slate-400"
    : "bg-blue-600";

  return (
    <PageContainer width="split">
      {/* Top breadcrumb + calm live SePay status badge */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/deposits"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-blue-700"
        >
          <ArrowLeft size={14} /> Danh sách tiền cọc
        </Link>
        {!isClosed && qrPayable > 0 && (
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/90 bg-emerald-50/90 px-3 py-1 text-[11px] font-semibold text-emerald-800">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
            </span>
            SePay tự đối soát trực tiếp
          </span>
        )}
      </div>

      <SplitWorkspace
        asideWidth="wide"
        aside={
          <>
            {/* 1. Operational Status, 3-Step Lifecycle & Short-label Actions Card */}
            <Card className="divide-y divide-[#EBECE9]">
              <div className="space-y-3.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-slate-600">Tiến độ tiền cọc</div>
                    <div className={`mt-0.5 text-sm font-semibold ${statusMeta.color}`}>
                      {statusMeta.label}
                    </div>
                  </div>
                  <span className="rounded-md bg-[#EEF0ED] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#0B1220]">
                    {fundedPercent}%
                  </span>
                </div>

                {/* 3-Step Lifecycle Stepper */}
                <ol className="grid grid-cols-3 gap-1.5" aria-label="Quy trình đặt cọc">
                  {lifecycleSteps.map((step, index) => (
                    <li
                      key={step.label}
                      className={`flex flex-col items-center rounded-lg border px-1.5 py-2 text-center transition-colors ${
                        step.state === "done"
                          ? "border-emerald-200/80 bg-emerald-50/60"
                          : step.state === "active"
                          ? "border-blue-200 bg-blue-50/70"
                          : "border-[#E6E7E4] bg-[#F7F8F7]"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold ${
                          step.state === "done"
                            ? "bg-emerald-600 text-white"
                            : step.state === "active"
                            ? "bg-blue-600 text-white"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {step.state === "done" ? <Check size={11} strokeWidth={3} /> : index + 1}
                      </span>
                      <span
                        className={`mt-1 text-[11px] font-semibold leading-tight ${
                          step.state === "done"
                            ? "text-emerald-900"
                            : step.state === "active"
                            ? "text-blue-900"
                            : "text-slate-600"
                        }`}
                      >
                        {step.label}
                      </span>
                    </li>
                  ))}
                </ol>

                {/* Progress bar */}
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E9EBE8]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isFullyFunded ? "bg-emerald-500" : "bg-blue-600"
                    }`}
                    style={{ width: `${fundedPercent}%` }}
                  />
                </div>

                {/* Explicit numbers OUTSIDE buttons so buttons stay ≤ 4 words */}
                <div className="space-y-1.5 rounded-lg border border-[#ECECE9] bg-[#F8F9F8] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Đã thu vào ví</span>
                    <span className="font-semibold tabular-nums text-[#0B1220]">{formatMoney(paid)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Mức cọc đủ (100%)</span>
                    <span className="font-semibold tabular-nums text-slate-800">{formatMoney(target)}</span>
                  </div>
                  {!isClosed && remainingToTargetNow > 0 && (
                    <div className="flex items-center justify-between border-t border-[#E4E6E3] pt-1.5">
                      <span className="font-medium text-amber-900">Cọc còn thiếu khi vào ở</span>
                      <span className="font-semibold tabular-nums text-amber-800">
                        {formatMoney(remainingToTargetNow)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Action hierarchy (≤ 4-word labels, zero mobile overflow) */}
                {!isClosed && (
                  <div className="space-y-2 pt-0.5">
                    {showTopupQrPrimary && (
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        className="w-full"
                        icon={<QrCode size={15} />}
                        onClick={handleRequestTopupQr}
                        loading={generatingTopup}
                      >
                        Tạo QR thu nốt cọc
                      </Button>
                    )}

                    <div
                      className={`grid gap-2 ${
                        paid > 0 && (qrPayable > 0 || remainingToTargetNow > 0)
                          ? "grid-cols-2"
                          : "grid-cols-1"
                      }`}
                    >
                      {paid > 0 && (
                        <Button
                          href={`/contracts/new?room_id=${deposit.room_id}`}
                          variant={showCreateContractPrimary ? "primary" : "outline"}
                          size="md"
                          className="w-full"
                          icon={<FileText size={15} />}
                        >
                          Tạo hợp đồng
                        </Button>
                      )}

                      {(qrPayable > 0 || remainingToTargetNow > 0) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="md"
                          className="w-full"
                          icon={<WalletIcon size={15} />}
                          onClick={() => {
                            setManualAmount(String(qrPayable > 0 ? qrPayable : remainingToTargetNow));
                            setManualPayOpen((v) => !v);
                          }}
                        >
                          Thu tiền tay
                        </Button>
                      )}
                    </div>

                    {manualPayOpen && (
                      <form
                        onSubmit={handleConfirmManualPayment}
                        className="space-y-2.5 rounded-lg border border-blue-200 bg-blue-50/40 p-3"
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <Label htmlFor="manual-deposit-amt">Thực thu (₫)</Label>
                            <Input
                              id="manual-deposit-amt"
                              type="number"
                              min={1}
                              value={manualAmount}
                              onChange={(e) => setManualAmount(e.target.value)}
                              required
                            />
                          </div>
                          <div>
                            <Label htmlFor="manual-deposit-method">Hình thức</Label>
                            <Select
                              id="manual-deposit-method"
                              value={manualMethod}
                              onChange={(e) =>
                                setManualMethod(e.target.value as "bank_transfer" | "cash")
                              }
                            >
                              <option value="bank_transfer">Chuyển khoản</option>
                              <option value="cash">Tiền mặt</option>
                            </Select>
                          </div>
                        </div>
                        <div>
                          <Label htmlFor="manual-deposit-wallet">Ví nhận tiền</Label>
                          <Select
                            id="manual-deposit-wallet"
                            value={manualWalletId}
                            onChange={(e) => setManualWalletId(e.target.value)}
                          >
                            {wallets.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="flex justify-end gap-2 pt-0.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setManualPayOpen(false)}
                          >
                            Đóng
                          </Button>
                          <Button type="submit" variant="primary" size="sm" loading={confirmingPay}>
                            Ghi nhận vào ví
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>

              {/* Compact destructive footer row */}
              {!isClosed && (
                <div className="flex items-center justify-between gap-2 bg-[#F8F9F8] px-4 py-2.5">
                  <span className="text-xs text-slate-600">
                    {paid > 0 ? "Khách đổi ý không vào ở?" : "Khách không chuyển khoản?"}
                  </span>
                  {paid > 0 ? (
                    <Button
                      type="button"
                      variant="danger-outline"
                      size="xs"
                      icon={<ShieldAlert size={13} />}
                      onClick={() => setConfirmMode("forfeit")}
                      loading={processingClose}
                    >
                      Bỏ cọc
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="danger-outline"
                      size="xs"
                      icon={<XCircle size={13} />}
                      onClick={() => setConfirmMode("cancel")}
                      loading={processingClose}
                    >
                      Hủy phiếu
                    </Button>
                  )}
                </div>
              )}
            </Card>

            {/* 2. Share PNG & Direct Zalo Delivery Card */}
            <Card className="space-y-3 p-4">
              <div>
                <h2 className="text-xs font-semibold text-slate-900">Gửi phiếu QR cho khách thuê</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Gửi trực tiếp qua Zalo đã kết nối hoặc tải ảnh PNG sắc nét.
                </p>
              </div>

              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Label htmlFor="deposit-zalo-phone">
                    <span className="inline-flex items-center gap-1">
                      <Phone size={12} /> Số Zalo nhận phiếu
                    </span>
                  </Label>
                  <Input
                    id="deposit-zalo-phone"
                    inputMode="numeric"
                    placeholder="0901234567"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(normalizePhone(e.target.value))}
                  />
                </div>
                <Button
                  type="button"
                  variant={showZaloPrimary ? "primary" : "outline"}
                  size="md"
                  icon={<Send size={14} />}
                  onClick={handleSendZalo}
                  loading={sendingZalo}
                  disabled={sendingZalo}
                >
                  Gửi Zalo
                </Button>
              </div>

              <Button
                type="button"
                variant="outline"
                size="md"
                className="w-full"
                onClick={handleSharePng}
                loading={sharing}
                icon={<Download size={14} />}
              >
                {sharing ? "Đang xuất ảnh..." : "Tải ảnh PNG"}
              </Button>
            </Card>
          </>
        }
      >
        {/* ── LEFT COLUMN: BANK-GRADE DEPOSIT VOUCHER (Exported cleanly via html2canvas) ── */}
        <div className="space-y-4">
          <div
            ref={cardRef}
            className="overflow-hidden rounded-2xl border border-[#DFDFDB] bg-[#FFFEFB] shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.05)]"
          >
            {/* Subtle top architectural voucher strip */}
            <div className={`h-1 w-full ${voucherAccentClass}`} />

            {/* Structured Bank-Grade Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8E8E3] px-5 py-4 sm:px-6 sm:py-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold tracking-tight text-blue-700">TrọCare</span>
                  {deposit.facility_name && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="truncate text-xs font-medium text-slate-600">{deposit.facility_name}</span>
                    </>
                  )}
                </div>
                <h1 className="mt-1 text-base font-semibold tracking-tight text-[#0B1220] sm:text-lg">
                  {paid >= requested && qrPayable === 0
                    ? "Biên nhận đặt cọc giữ phòng"
                    : isTopupQrActive
                    ? "Thông báo đóng thêm tiền cọc nhận phòng"
                    : "Phiếu đặt cọc giữ phòng"}
                </h1>
              </div>
              <div className="text-left sm:text-right">
                {paymentCode && (
                  <div className="inline-flex items-center rounded-md border border-[#E4E5E2] bg-[#F5F5F2] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0B1220]">
                    {paymentCode}
                  </div>
                )}
                <div className="mt-1 text-[11px] font-medium tabular-nums text-slate-600">
                  Ngày lập: {formatViDate(deposit.deposit_date)}
                </div>
              </div>
            </div>

            <div className="px-5 py-5 sm:px-6">
              {/* Recipient architectural metadata band */}
              <div className="mb-5 grid grid-cols-2 gap-3 rounded-xl border border-[#EAEAE5] bg-[#F8F8F5] p-3.5 sm:grid-cols-4">
                <RecipientCell label="Người đặt cọc" value={deposit.tenant_name || "Khách thuê"} bold />
                <RecipientCell label="Số điện thoại" value={deposit.tenant_phone || "—"} />
                <RecipientCell label="Phòng giữ chỗ">
                  <span className="mt-0.5 inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                    {deposit.room_name || "Phòng"}
                  </span>
                </RecipientCell>
                <RecipientCell label="Trạng thái">
                  <span className={`mt-0.5 block text-xs font-semibold ${statusMeta.color}`}>
                    {statusMeta.label}
                  </span>
                </RecipientCell>
              </div>

              {/* Hairline Bank-Grade Deposit Table */}
              <div className="mb-5 overflow-hidden rounded-xl border border-[#E4E5E2]">
                <div className="grid grid-cols-[24px_72px_1fr_86px] border-b border-[#E4E5E2] bg-[#F5F5F2] text-[11px] font-semibold text-slate-600 sm:grid-cols-[36px_100px_1fr_108px]">
                  <Cell center>#</Cell>
                  <Cell>Hạng mục</Cell>
                  <Cell>Nội dung thỏa thuận</Cell>
                  <Cell right>Số tiền</Cell>
                </div>
                <div className="divide-y divide-[#ECECE8] bg-white text-[11px] sm:text-xs">
                  {tableRows.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-[24px_72px_1fr_86px] items-center sm:grid-cols-[36px_100px_1fr_108px]"
                    >
                      <Cell center muted>{idx + 1}</Cell>
                      <Cell bold>{row.name}</Cell>
                      <Cell muted>{row.detail}</Cell>
                      <Cell right bold>{formatMoney(row.amount)}</Cell>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-[24px_72px_1fr_86px] items-center border-t border-[#E4E5E2] bg-[#F8F8F5] text-[11px] sm:grid-cols-[36px_100px_1fr_108px] sm:text-xs">
                  <Cell />
                  <Cell />
                  <Cell bold>Tổng mức cọc khi nhận phòng</Cell>
                  <Cell right bold>{formatMoney(target)}</Cell>
                </div>
              </div>

              {/* Reservation Terms Box (AA contrast, semantic amber ink on amber surface) */}
              <div className="mb-5 rounded-xl border border-amber-200/90 bg-amber-50/75 px-3.5 py-3 text-xs leading-relaxed text-amber-950">
                <div className="font-semibold text-amber-950">Điều khoản đặt cọc & giữ phòng</div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-amber-900">
                  {deposit.hold_until && (
                    <li>
                      Hạn giữ phòng đến hết ngày: <strong className="text-amber-950">{formatViDate(deposit.hold_until)}</strong>.
                    </li>
                  )}
                  {target > paid && (
                    <li>
                      Khi ký hợp đồng nhận phòng, khách đóng đủ tổng mức cọc{" "}
                      <strong className="text-amber-950">{formatMoney(target)}</strong>
                      {paid > 0 ? ` (còn đóng thêm ${formatMoney(target - paid)})` : ""}.
                    </li>
                  )}
                  <li>
                    Nếu khách đổi ý hoặc quá hạn hẹn không nhận phòng, khoản tiền cọc giữ chỗ đã đóng sẽ{" "}
                    <strong className="text-amber-950">không được hoàn lại</strong>.
                  </li>
                  {deposit.note && <li>Ghi chú: {deposit.note}</li>}
                </ul>
              </div>

              {/* Payment & QR Section */}
              <div className="flex flex-col items-start gap-5 sm:flex-row">
                <div className="min-w-0 w-full flex-1 text-xs text-[#0B1220]">
                  <p className="mb-2 text-xs font-semibold text-[#0B1220]">Thông tin thanh toán đặt cọc</p>
                  <div className="space-y-1">
                    <PaymentLine label="Tổng mức cọc chuẩn" value={formatMoney(target)} />
                    <PaymentLine label="Đã thanh toán" value={formatMoney(paid)} />
                    {remainingMoveInAfterThisQr > 0 && (
                      <PaymentLine
                        label="Đóng thêm khi nhận phòng"
                        value={formatMoney(remainingMoveInAfterThisQr)}
                      />
                    )}
                  </div>

                  {/* Payable Hero Box */}
                  <div className="my-3 flex items-baseline justify-between gap-2 rounded-xl border border-blue-200/80 bg-blue-50/60 px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-blue-950">Cần chuyển khoản đợt này</span>
                    <span className="text-lg font-semibold tracking-tight tabular-nums text-blue-700">
                      {formatMoney(qrPayable)}
                    </span>
                  </div>

                  {/* Bank info with export-safe copy buttons */}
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

                {/* Right: VietQR */}
                <div className="flex shrink-0 flex-col items-center gap-2 self-center sm:self-start">
                  {qrPayable > 0 && qrUrl ? (
                    <div className="rounded-xl border border-[#E4E5E2] bg-white p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                      {/* eslint-disable-next-line @next/next/no-img-element -- Direct external QR image needed for html2canvas export */}
                      <img src={qrUrl} alt="QR đặt cọc" className="h-52 w-52 object-contain" />
                    </div>
                  ) : (
                    <div className="flex h-52 w-52 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-[#F8F8F5] p-4 text-center text-xs font-semibold text-slate-600">
                      {qrPayable <= 0 && paid > 0 ? (
                        <>
                          <CheckCircle2 size={28} className="text-emerald-600" />
                          <span className="font-semibold text-emerald-700">
                            Đã nhận {formatMoney(paid)}
                          </span>
                          {remainingToTargetNow > 0 && !isClosed && (
                            <span className="text-[11px] font-medium text-amber-800">
                              Còn {formatMoney(remainingToTargetNow)} khi nhận phòng
                            </span>
                          )}
                        </>
                      ) : isClosed ? (
                        <span>Phiếu đặt cọc đã kết thúc</span>
                      ) : (
                        <span>
                          Chưa cấu hình ngân hàng nhận tiền (Cài đặt → Kết nối SePay)
                        </span>
                      )}
                    </div>
                  )}
                  <p className="max-w-52 text-center text-[11px] leading-snug text-slate-600">
                    {qrPayable > 0 && pay.qrUrl
                      ? `Quét VietQR chuyển ${formatMoney(qrPayable)} (${paymentCode})`
                      : qrPayable > 0 && pay.staticQrUrl
                      ? `QR tĩnh: nhập ${formatMoney(qrPayable)}, nội dung ${paymentCode}`
                      : ""}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ── DEPOSIT PAYMENT HISTORY ── */}
          {(deposit.transactions || []).length > 0 && (
            <Card className="overflow-hidden">
              <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-2.5 text-xs font-semibold text-slate-700">
                <History size={14} /> Lịch sử thu tiền cọc
              </div>
              <div className="divide-y divide-slate-100">
                {(deposit.transactions || []).map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {tx.description || "Thu tiền cọc"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatViDate(tx.date)} · {tx.wallet_name || "Ví chủ trọ"}
                        {tx.source === "sepay" ? " · Tự đối soát SePay" : ""}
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

      {confirmMode === "forfeit" && (
        <ConfirmDialog
          title="Xác nhận khách bỏ cọc?"
          description={`Giữ lại ${formatMoney(paid)} tiền cọc khách ${deposit.tenant_name || ""} đã đóng và mở lại phòng ${deposit.room_name || ""} về trạng thái Trống.`}
          onConfirm={executeForfeit}
          onCancel={() => setConfirmMode(null)}
          isLoading={processingClose}
        />
      )}

      {confirmMode === "cancel" && (
        <ConfirmDialog
          title="Hủy phiếu đặt cọc chưa thanh toán?"
          description={`Phiếu QR này sẽ bị hủy và phòng ${deposit.room_name || ""} sẽ được mở lại về trạng thái Trống.`}
          onConfirm={executeCancelUnpaid}
          onCancel={() => setConfirmMode(null)}
          isLoading={processingClose}
        />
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
        <div className={`mt-0.5 truncate text-xs text-[#0B1220] sm:text-sm ${bold ? "font-semibold" : "font-medium"}`}>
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
  copied?: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="shrink-0 text-slate-600">{label}</span>
      <div className="flex min-w-0 items-center gap-1.5">
        <span className={`truncate font-semibold text-[#0B1220] ${mono ? "font-mono" : ""}`}>{value}</span>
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
