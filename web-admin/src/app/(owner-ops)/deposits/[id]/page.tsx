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
  FileText,
  History,
  Phone,
  QrCode,
  RefreshCw,
  Send,
  ShieldAlert,
  Wallet as WalletIcon,
  XCircle,
} from "lucide-react";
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
import Input, { Label, Select } from "@/components/ui/Input";
import PageContainer from "@/components/ui/PageContainer";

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

  const depositQuery = useQuery({
    queryKey: ["deposit", depositId],
    queryFn: () => loadDeposit(depositId),
    enabled: Boolean(depositId),
    // Auto-poll every 8s while waiting for tenant QR transfer via SePay
    refetchInterval: (query) => {
      const d = query.state.data as Deposit | undefined;
      if (!d) return false;
      const payable = Number(d.qr_payable_amount ?? Math.max(0, Number(d.amount || 0) - Number(d.paid_amount || 0)));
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
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Đang tải phiếu đặt cọc...
      </div>
    );
  }

  if (depositQuery.isError || !deposit) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {(depositQuery.error as any)?.message || "Không tìm thấy phiếu đặt cọc."}
      </div>
    );
  }

  const paid = Math.max(0, Number(deposit.paid_amount ?? (deposit.status === "holding" || deposit.status === "held" ? deposit.amount : 0)));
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
        showToast("Đã tải ảnh phiếu đặt cọc — gửi qua Zalo / Messenger cho khách.", "success");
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
        `Đã gửi phiếu đặt cọc qua Zalo tới ${res?.data?.recipient?.name || phone}!`,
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
      showToast(
        `Đã tạo mã QR mới thu nốt ${formatMoney(remainingToTargetNow)} tiền cọc còn thiếu!`,
        "success",
      );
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

  const handleForfeit = async () => {
    if (
      !window.confirm(
        `Xác nhận khách ${deposit.tenant_name} KHÔNG nhận phòng?\n• Giữ lại ${formatMoney(paid)} tiền cọc đã đóng (khách mất cọc).\n• Mở lại phòng ${deposit.room_name} về trạng thái Trống.`,
      )
    ) {
      return;
    }
    setProcessingClose(true);
    try {
      await forfeitReservationDeposit(deposit.id);
      await depositQuery.refetch();
      await invalidateOwnerOpsQueries(queryClient, { roomId: deposit.room_id });
      showToast("Đã ghi nhận khách bỏ cọc và mở lại phòng trống.", "success");
    } catch (err: any) {
      showToast(err?.message || "Không xử lý được bỏ cọc.", "error");
    } finally {
      setProcessingClose(false);
    }
  };

  const handleCancelUnpaid = async () => {
    if (!window.confirm(`Hủy phiếu đặt cọc QR chưa thanh toán này và mở lại phòng ${deposit.room_name}?`)) {
      return;
    }
    setProcessingClose(true);
    try {
      await cancelDeposit(deposit.id, "Hủy phiếu đặt cọc chưa thanh toán");
      await invalidateOwnerOpsQueries(queryClient, { roomId: deposit.room_id });
      showToast("Đã hủy phiếu cọc và mở lại phòng trống.", "success");
      router.push("/deposits");
    } catch (err: any) {
      showToast(err?.message || "Không hủy được phiếu đặt cọc.", "error");
    } finally {
      setProcessingClose(false);
    }
  };

  return (
    <PageContainer width="narrow">
      <div className="mb-4 flex items-center justify-between gap-2">
        <Link
          href="/deposits"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-blue-700"
        >
          <ArrowLeft size={15} /> Quay lại danh sách tiền cọc
        </Link>
        {!isClosed && qrPayable > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
            <RefreshCw size={12} className="animate-spin" />
            Tự động cập nhật khi khách quét QR SePay
          </span>
        )}
      </div>

      {/* ── PAPER DEPOSIT BILL CARD (Matches Invoice Bill style for PNG export) ── */}
      <div
        ref={cardRef}
        className="overflow-hidden rounded-xl border border-slate-300 bg-[#FFFEFB] shadow-sm"
      >
        {/* Header */}
        <div className="border-b border-slate-200 px-5 py-4 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">TrọCare</p>
          <h1 className="mt-1 text-base font-black uppercase tracking-wide text-slate-900">
            {paid >= requested && qrPayable === 0
              ? "BIÊN NHẬN ĐẶT CỌC GIỮ PHÒNG TRỌ"
              : isTopupQrActive
              ? "THÔNG BÁO ĐÓNG THÊM TIỀN CỌC NHẬN PHÒNG"
              : "PHIẾU ĐẶT CỌC GIỮ PHÒNG TRỌ"}
          </h1>
          {deposit.facility_name && (
            <p className="mt-0.5 text-xs font-medium text-slate-500">{deposit.facility_name}</p>
          )}
        </div>

        <div className="px-5 py-4">
          {/* Recipient 2x2 grid */}
          <div className="mb-5 grid grid-cols-2 gap-x-6 gap-y-3">
            <RecipientCell label="Người đặt cọc:" value={deposit.tenant_name || "Khách thuê"} bold />
            <RecipientCell label="Số điện thoại:" value={deposit.tenant_phone || "-"} />
            <RecipientCell label="Giữ phòng số:">
              <span className="inline-flex items-center gap-1 rounded-sm bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                {deposit.room_name || "Phòng"}
              </span>
            </RecipientCell>
            <RecipientCell label="Trạng thái:">
              <span className={`text-sm font-bold ${statusMeta.color}`}>{statusMeta.label}</span>
            </RecipientCell>
          </div>

          {/* Deposit Table */}
          <div className="mb-4 overflow-hidden border border-slate-900 text-[11px]">
            <div className="grid grid-cols-[36px_92px_1fr_100px] border-b border-slate-900 bg-slate-50 font-black uppercase">
              <Cell center border>STT</Cell>
              <Cell border>Hạng mục</Cell>
              <Cell border>Chi tiết thỏa thuận</Cell>
              <Cell center>Số tiền</Cell>
            </div>
            {tableRows.map((row, idx) => (
              <div
                key={idx}
                className="grid grid-cols-[36px_92px_1fr_100px] border-b border-slate-900 last:border-b-0"
              >
                <Cell center border>{idx + 1}</Cell>
                <Cell border>{row.name}</Cell>
                <Cell border muted>{row.detail}</Cell>
                <Cell center>{formatMoney(row.amount)}</Cell>
              </div>
            ))}
            <div className="grid grid-cols-[36px_92px_1fr_100px] bg-slate-50">
              <Cell center border />
              <Cell border />
              <Cell border>
                <span className="font-black">Tổng mức cọc khi vào ở:</span>
              </Cell>
              <Cell center>
                <span className="font-black">{formatMoney(target)}</span>
              </Cell>
            </div>
          </div>

          {/* Reservation Terms Box */}
          <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] leading-4 text-slate-800">
            <div className="font-bold text-amber-950">Điều khoản đặt cọc & giữ phòng:</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
              {deposit.hold_until && (
                <li>
                  Hạn giữ phòng đến hết ngày: <strong>{formatViDate(deposit.hold_until)}</strong>.
                </li>
              )}
              {target > paid && (
                <li>
                  Khi ký hợp đồng nhận phòng, khách đóng đủ tổng mức cọc{" "}
                  <strong>{formatMoney(target)}</strong>
                  {paid > 0 ? ` (còn đóng thêm ${formatMoney(target - paid)})` : ""}.
                </li>
              )}
              <li>
                Nếu khách đổi ý hoặc quá hạn hẹn không nhận phòng, khoản tiền cọc giữ chỗ đã đóng sẽ{" "}
                <strong>không được hoàn lại</strong>.
              </li>
              {deposit.note && <li>Ghi chú: {deposit.note}</li>}
            </ul>
          </div>

          {/* Payment & QR Section (Left breakdown + bank info, Right VietQR) */}
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <div className="min-w-0 flex-1 text-[11px] text-slate-900">
              <p className="mb-2 font-black underline">Phần Thanh toán Đặt cọc:</p>
              <PaymentLine label="Ngày lập phiếu:" value={formatViDate(deposit.deposit_date)} />
              <PaymentLine label="Tổng mức cọc chuẩn:" value={formatMoney(target)} />
              <PaymentLine label="Đã thanh toán:" value={formatMoney(paid)} />
              {remainingMoveInAfterThisQr > 0 && (
                <PaymentLine
                  label="Đóng thêm khi nhận phòng:"
                  value={formatMoney(remainingMoveInAfterThisQr)}
                />
              )}
              <div className="mt-2 mb-3 flex justify-between gap-2 border-t border-slate-300 pt-2">
                <span className="font-black">
                  {qrPayable > 0 ? "Cần chuyển khoản đợt này:" : "Cần chuyển khoản đợt này:"}
                </span>
                <span className="font-black text-blue-700">{formatMoney(qrPayable)}</span>
              </div>

              {/* Bank info with copy */}
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3">
                <CopyLine
                  label="Nội dung CK (Mã tự đối soát):"
                  value={paymentCode || "-"}
                  mono
                  copied={copied === "code"}
                  onCopy={() => copyText("code", paymentCode)}
                />
                <div className="text-[11px]">
                  <span className="font-semibold text-slate-500">Ngân hàng: </span>
                  <span className="font-bold">{getBankLabel(bankId) || "-"}</span>
                </div>
                <CopyLine
                  label="Số tài khoản:"
                  value={accountNo || "-"}
                  mono
                  copied={copied === "account"}
                  onCopy={() => copyText("account", accountNo)}
                />
                <div className="text-[11px]">
                  <span className="font-semibold text-slate-500">Người thụ hưởng: </span>
                  <span className="font-bold uppercase">{accountName || "-"}</span>
                </div>
              </div>
            </div>

            {/* Right: VietQR */}
            <div className="flex shrink-0 flex-col items-center gap-1.5 self-center sm:self-start">
              {qrPayable > 0 && qrUrl ? (
                <div className="rounded-lg border border-slate-200 bg-white p-2 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element -- Direct external QR image needed for html2canvas export */}
                  <img src={qrUrl} alt="QR đặt cọc" className="h-60 w-60 object-contain" />
                </div>
              ) : (
                <div className="flex h-60 w-60 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs font-semibold text-slate-500">
                  {qrPayable <= 0 && paid > 0 ? (
                    <>
                      <CheckCircle2 size={32} className="text-emerald-600" />
                      <span className="font-bold text-emerald-700">
                        Đã nhận {formatMoney(paid)}
                      </span>
                      {remainingToTargetNow > 0 && !isClosed && (
                        <span className="text-[11px] font-medium text-amber-700">
                          Còn {formatMoney(remainingToTargetNow)} đóng thêm khi nhận phòng
                        </span>
                      )}
                    </>
                  ) : isClosed ? (
                    <span>Phiếu đặt cọc đã kết thúc</span>
                  ) : (
                    <span>
                      Chưa cấu hình tài khoản ngân hàng nhận tiền (Cài đặt → Kết nối SePay)
                    </span>
                  )}
                </div>
              )}
              <p className="max-w-60 text-center text-[10px] text-slate-500">
                {qrPayable > 0 && pay.qrUrl
                  ? `Quét mã để chuyển ${formatMoney(qrPayable)} (giữ nguyên mã ${paymentCode})`
                  : qrPayable > 0 && pay.staticQrUrl
                  ? `QR tĩnh: nhập ${formatMoney(qrPayable)}, nội dung ${paymentCode}`
                  : ""}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── SHARE PNG & DIRECT ZALO SEND SECTION ── */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Gửi phiếu đặt cọc & mã QR cho khách thuê</h2>
            <p className="text-xs text-slate-500">
              Tải / chia sẻ ảnh PNG tờ phiếu trên hoặc gửi thẳng qua Zalo đã kết nối.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={handleSharePng}
            loading={sharing}
            icon={<Copy size={15} />}
          >
            {sharing ? "Đang xuất ảnh..." : "Tải / Chia sẻ ảnh PNG"}
          </Button>
        </div>

        <div className="mt-3 grid gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-[1fr_auto]">
          <div>
            <Label>
              <span className="inline-flex items-center gap-1.5">
                <Phone size={13} /> Số Zalo người đặt cọc
              </span>
            </Label>
            <Input
              inputMode="numeric"
              placeholder="0901234567"
              value={phoneInput}
              onChange={(e) => setPhoneInput(normalizePhone(e.target.value))}
            />
          </div>
          <div className="flex items-end">
            <Button
              type="button"
              variant="primary"
              icon={<Send size={14} />}
              onClick={handleSendZalo}
              loading={sendingZalo}
              disabled={sendingZalo}
              className="w-full sm:w-auto"
            >
              {sendingZalo ? "Đang gửi Zalo..." : "Gửi phiếu QR qua Zalo"}
            </Button>
          </div>
        </div>
      </section>

      {/* ── LIFECYCLE OPERATIONS (TOP-UP QR, MOVE-IN CONTRACT, MANUAL CONFIRM, FORFEIT) ── */}
      {!isClosed && (
        <section className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Xử lý nghiệp vụ đặt cọc & nhận phòng</h2>

          {/* 1. Generate Top-up QR when partial holding deposit is paid and tenant wants to pay remaining deposit via QR */}
          {paid > 0 && remainingToTargetNow > 0 && qrPayable === 0 && (
            <Button
              type="button"
              variant="primary"
              size="lg"
              className="w-full"
              icon={<QrCode size={17} />}
              onClick={handleRequestTopupQr}
              loading={generatingTopup}
            >
              Tạo mã QR thu nốt cọc đủ ({formatMoney(remainingToTargetNow)}) — Tự đối soát SePay
            </Button>
          )}

          {/* 2. Move-in -> Create Contract */}
          {paid > 0 && (
            <Button
              href={`/contracts/new?room_id=${deposit.room_id}`}
              variant={remainingToTargetNow === 0 ? "primary" : "outline"}
              size="lg"
              className="w-full"
              icon={<FileText size={17} />}
            >
              {remainingToTargetNow > 0
                ? `Khách vào ở → Tạo hợp đồng (thu bù ${formatMoney(remainingToTargetNow)} cọc còn thiếu)`
                : "Khách vào ở → Tạo hợp đồng nhận phòng (Đã đóng đủ cọc)"}
            </Button>
          )}

          {/* 3. Manual Payment Confirmation (when tenant pays cash or transfers outside SePay) */}
          {(qrPayable > 0 || remainingToTargetNow > 0) && (
            <>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="w-full"
                icon={<WalletIcon size={17} />}
                onClick={() => {
                  setManualAmount(String(qrPayable > 0 ? qrPayable : remainingToTargetNow));
                  setManualPayOpen((v) => !v);
                }}
              >
                Xác nhận đã thu tiền thủ công ({formatMoney(qrPayable > 0 ? qrPayable : remainingToTargetNow)})
              </Button>

              {manualPayOpen && (
                <form
                  onSubmit={handleConfirmManualPayment}
                  className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3.5"
                >
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <Label>Số tiền thực thu (₫)</Label>
                      <Input
                        type="number"
                        min={1}
                        value={manualAmount}
                        onChange={(e) => setManualAmount(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <Label>Ví nhận tiền</Label>
                      <Select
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
                    <div>
                      <Label>Hình thức</Label>
                      <Select
                        value={manualMethod}
                        onChange={(e) => setManualMethod(e.target.value as "bank_transfer" | "cash")}
                      >
                        <option value="bank_transfer">Chuyển khoản</option>
                        <option value="cash">Tiền mặt</option>
                      </Select>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setManualPayOpen(false)}>
                      Đóng
                    </Button>
                    <Button type="submit" variant="primary" size="sm" loading={confirmingPay}>
                      Ghi nhận vào ví
                    </Button>
                  </div>
                </form>
              )}
            </>
          )}

          {/* 4. Tenant does not move in -> Forfeit deposit (if paid > 0) or Cancel QR slip (if paid === 0) */}
          {paid > 0 ? (
            <Button
              type="button"
              variant="danger-ghost"
              size="lg"
              className="w-full border border-red-200 bg-red-50"
              icon={<ShieldAlert size={17} />}
              onClick={handleForfeit}
              loading={processingClose}
            >
              Khách không nhận phòng → Bỏ cọc (Giữ {formatMoney(paid)} & Mở lại phòng)
            </Button>
          ) : (
            <Button
              type="button"
              variant="danger-ghost"
              size="lg"
              className="w-full border border-red-200 bg-red-50"
              icon={<XCircle size={17} />}
              onClick={handleCancelUnpaid}
              loading={processingClose}
            >
              Hủy phiếu QR chưa thanh toán & Mở lại phòng trống
            </Button>
          )}
        </section>
      )}

      {/* ── DEPOSIT PAYMENT HISTORY ── */}
      {(deposit.transactions || []).length > 0 && (
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700">
            <History size={15} /> Lịch sử thu tiền cọc
          </div>
          <div className="divide-y divide-slate-100">
            {(deposit.transactions || []).map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                <div>
                  <div className="font-medium text-slate-900">{tx.description || "Thu tiền cọc"}</div>
                  <div className="text-xs text-slate-500">
                    {formatViDate(tx.date)} · {tx.wallet_name || "Ví chủ trọ"}
                    {tx.source === "sepay" ? " · Tự động đối soát SePay" : ""}
                  </div>
                </div>
                <div className="font-bold text-emerald-700">+{formatMoney(tx.amount)}</div>
              </div>
            ))}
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
    <div>
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      {children ?? (
        <div className={`mt-0.5 text-sm text-slate-900 ${bold ? "font-bold" : "font-medium"}`}>
          {value}
        </div>
      )}
    </div>
  );
}

function Cell({
  children,
  center,
  border,
  muted,
}: {
  children?: React.ReactNode;
  center?: boolean;
  border?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={`px-2 py-1.5 ${center ? "text-center" : ""} ${
        border ? "border-r border-slate-900" : ""
      } ${muted ? "text-slate-600" : "font-semibold text-slate-900"}`}
    >
      {children}
    </div>
  );
}

function PaymentLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2 py-0.5">
      <span className="text-slate-600">{label}</span>
      <span className="font-semibold text-slate-900">{value}</span>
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
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <div className="min-w-0 truncate">
        <span className="font-semibold text-slate-500">{label} </span>
        <span className={`font-bold text-slate-900 ${mono ? "font-mono" : ""}`}>{value}</span>
      </div>
      {value && value !== "-" && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onCopy}
          aria-label={`Sao chép ${label}`}
          className="!h-6 !px-1.5"
        >
          {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
        </Button>
      )}
    </div>
  );
}
