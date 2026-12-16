"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, QrCode, ShieldCheck, Wallet as WalletIcon } from "lucide-react";
import {
  createDeposit,
  DepositMode,
  formatMoney,
  loadRentalRooms,
  loadWallets,
  RentalRoom,
  Wallet,
} from "@/lib/rentalOps";
import { useToast } from "@/components/ui/Toast";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label, Select, Textarea } from "@/components/ui/Input";
import PageHeader from "@/components/ui/PageHeader";
import PageContainer from "@/components/ui/PageContainer";
import SegmentedControl from "@/components/ui/SegmentedControl";
import SplitWorkspace from "@/components/ui/SplitWorkspace";

function addDaysIso(baseIso: string, days: number): string {
  const base = baseIso ? new Date(`${baseIso}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatViDate(value?: string): string {
  if (!value) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
}

export default function NewDepositPage() {
  const { showToast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlRoomId = searchParams.get("room_id") || "";

  const [rooms, setRooms] = useState<RentalRoom[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const today = new Date().toISOString().split("T")[0];
  const [depositMode, setDepositMode] = useState<DepositMode>("partial");
  const [collectMode, setCollectMode] = useState<"qr" | "immediate">("qr");
  const [form, setForm] = useState({
    roomId: urlRoomId,
    tenantName: "",
    tenantPhone: "",
    amount: "500000",
    targetAmount: "",
    holdUntil: addDaysIso(today, 5),
    depositDate: today,
    paymentMethod: "cash",
    note: "",
    walletId: "",
  });

  useEffect(() => {
    Promise.all([loadRentalRooms(), loadWallets()])
      .then(([r, w]) => {
        const vacantRooms = r.filter((room) => {
          const s = String(room.status || "").toLowerCase();
          return s === "vacant" || s === "available" || s === "" || String(room.id) === String(urlRoomId);
        });
        setRooms(vacantRooms);
        setWallets(w);
        if (w.length > 0) setForm((p) => ({ ...p, walletId: w[0].id }));
      })
      .catch(() => {})
      .finally(() => setLoadingData(false));
  }, [urlRoomId]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => String(r.id) === String(form.roomId)),
    [rooms, form.roomId],
  );

  useEffect(() => {
    const roomPrice = Number(selectedRoom?.price || 0);
    if (!roomPrice) return;
    if (depositMode === "full") {
      setForm((prev) => ({
        ...prev,
        amount: String(roomPrice),
        targetAmount: String(roomPrice),
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        amount: !prev.amount || Number(prev.amount) >= roomPrice ? "500000" : prev.amount,
        targetAmount: prev.targetAmount && Number(prev.targetAmount) > 0 ? prev.targetAmount : String(roomPrice),
      }));
    }
  }, [selectedRoom?.id, selectedRoom?.price, depositMode]);

  const numericAmount = Math.max(0, Number(form.amount || 0));
  const numericTarget =
    depositMode === "full"
      ? numericAmount
      : Math.max(numericAmount, Number(form.targetAmount || selectedRoom?.price || numericAmount));
  const remainingMoveIn = Math.max(0, numericTarget - numericAmount);

  const partialSuggestions = useMemo(() => {
    const list = [500_000, 1_000_000];
    if (selectedRoom?.price && selectedRoom.price > 2_000_000) {
      list.push(Math.round(selectedRoom.price / 2));
    }
    return Array.from(new Set(list));
  }, [selectedRoom?.price]);

  const fullSuggestions = useMemo(() => {
    if (!selectedRoom?.price) return [];
    return [selectedRoom.price, selectedRoom.price * 2];
  }, [selectedRoom?.price]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!form.roomId) return setError("Vui lòng chọn phòng trống.");
    if (!form.tenantName.trim()) return setError("Vui lòng nhập họ tên khách đặt cọc.");
    if (!numericAmount || numericAmount <= 0) return setError("Vui lòng nhập số tiền đặt cọc hợp lệ.");
    if (depositMode === "partial" && numericTarget < numericAmount) {
      return setError("Mức cọc đủ khi nhận phòng phải lớn hơn hoặc bằng số tiền cọc giữ chỗ.");
    }
    if (collectMode === "immediate" && !form.walletId) {
      return setError("Vui lòng chọn ví thu tiền khi xác nhận đã nhận tiền ngay.");
    }

    setSaving(true);
    try {
      const created = await createDeposit({
        roomId: form.roomId,
        tenantName: form.tenantName.trim(),
        tenantPhone: form.tenantPhone.trim() || undefined,
        depositMode,
        amount: numericAmount,
        targetAmount: numericTarget,
        holdUntil: form.holdUntil || undefined,
        depositDate: form.depositDate,
        collectNow: collectMode === "immediate",
        createQr: collectMode === "qr",
        paymentMethod: collectMode === "qr" ? "qr" : form.paymentMethod,
        note: form.note.trim() || undefined,
        walletId: form.walletId || undefined,
      });

      showToast(
        collectMode === "qr"
          ? "Đã tạo phiếu đặt cọc kèm mã QR tự đối soát!"
          : "Đã ghi nhận tiền cọc và tạo biên nhận!",
        "success",
      );
      router.push(created?.id ? `/deposits/${created.id}` : "/deposits");
    } catch (err: any) {
      setError(err?.message || "Lỗi khi tạo phiếu đặt cọc.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageContainer width="split">
      <PageHeader
        title="Tạo phiếu đặt cọc & Mã QR"
        description="Hỗ trợ cọc giữ chỗ 1 phần hoặc cọc đủ 100%, xuất phiếu VietQR gửi khách và tự đối soát SePay."
        breadcrumb={
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Link href="/deposits" className="font-medium hover:text-blue-700">
              Tiền cọc
            </Link>
            <span className="text-slate-300">/</span>
            <span className="font-semibold text-slate-800">Tạo phiếu cọc</span>
          </div>
        }
        actions={
          <Button href="/deposits" variant="outline" size="sm" icon={<ArrowLeft size={14} />}>
            Quay lại
          </Button>
        }
      />

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <SplitWorkspace
          asideWidth="wide"
          aside={
            <div className="overflow-hidden rounded-xl border border-slate-300/90 bg-[#FFFEFB]">
              <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <ShieldCheck size={15} className="text-blue-600" />
                  Tóm tắt Phiếu Đặt Cọc sẽ gửi khách
                </div>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                  {selectedRoom?.name || "Chưa chọn phòng"}
                </span>
              </div>

              <div className="space-y-3 p-4">
                {/* Visual QR / Receipt mode indicator */}
                <div className="flex items-center gap-3 rounded-lg border border-slate-200/90 bg-white p-2.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 border border-blue-100">
                    {collectMode === "qr" ? <QrCode size={22} /> : <CheckCircle2 size={22} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900">
                      {collectMode === "qr"
                        ? "Phiếu VietQR tự đối soát SePay"
                        : "Biên nhận đã thu tiền cọc"}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {collectMode === "qr"
                        ? "Tự sinh mã TCDEP... & gạch phiếu khi khách quét"
                        : "Cộng ngay vào ví đã chọn sau khi bấm lưu"}
                    </div>
                  </div>
                </div>

                {/* Financial breakdown */}
                <div className="divide-y divide-slate-200/70 text-xs">
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-500">Khách đặt cọc</span>
                    <span className="font-semibold text-slate-900 truncate max-w-[180px]">
                      {form.tenantName.trim() || "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-500">Giá thuê phòng</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {selectedRoom ? `${formatMoney(selectedRoom.price)}/tháng` : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-500">
                      {collectMode === "qr" ? "Yêu cầu chuyển ngay (QR)" : "Số tiền thu ngay"}
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-blue-700">
                      {formatMoney(numericAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-500">Tổng mức cọc khi vào ở</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {formatMoney(numericTarget)}
                    </span>
                  </div>
                  {depositMode === "partial" && remainingMoveIn > 0 && (
                    <div className="flex items-center justify-between py-2">
                      <span className="font-medium text-amber-800">Đóng thêm khi nhận phòng</span>
                      <span className="font-semibold tabular-nums text-amber-700">
                        {formatMoney(remainingMoveIn)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-500">Hạn giữ phòng</span>
                    <span className="font-semibold tabular-nums text-slate-800">
                      {formatViDate(form.holdUntil)}
                    </span>
                  </div>
                </div>

                <p className="rounded-lg bg-slate-100/80 px-3 py-2 text-[11px] leading-4 text-slate-600">
                  Tiền cọc được hạch toán tách biệt, không cộng vào doanh thu hay phí vận hành.
                  {depositMode === "partial"
                    ? " Quá hạn không nhận phòng khách mất khoản cọc giữ chỗ."
                    : ""}
                </p>

                {/* Single Primary CTA on the entire screen */}
                <div className="flex items-center gap-2 pt-1">
                  <Button href="/deposits" type="button" variant="outline" size="lg">
                    Hủy
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={saving}
                    disabled={saving}
                    icon={collectMode === "qr" ? <QrCode size={16} /> : <WalletIcon size={16} />}
                    className="flex-1"
                  >
                    {saving
                      ? "Đang tạo..."
                      : collectMode === "qr"
                      ? "Tạo phiếu & Xuất mã QR"
                      : "Ghi nhận & Xuất biên nhận"}
                  </Button>
                </div>
              </div>
            </div>
          }
        >
          {/* Main Left Form Card — Flat divide-y structure, zero nested cards */}
          <Card className="divide-y divide-slate-100">
            {/* Section 1: Phòng & Khách */}
            <div className="space-y-3.5 p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-[#0B1220]">1. Phòng trống & Người đặt cọc</h2>
              <div>
                <Label htmlFor="deposit-room">Chọn phòng trống *</Label>
                {loadingData ? (
                  <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                ) : (
                  <Select
                    id="deposit-room"
                    value={form.roomId}
                    onChange={(e) => setForm((p) => ({ ...p, roomId: e.target.value }))}
                    required
                  >
                    <option value="">— Chọn phòng cần giữ chỗ —</option>
                    {rooms.map((room) => (
                      <option key={room.id} value={room.id}>
                        {room.name} — {formatMoney(room.price)}/tháng
                      </option>
                    ))}
                  </Select>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="deposit-tenant-name">Họ tên khách đặt cọc *</Label>
                  <Input
                    id="deposit-tenant-name"
                    placeholder="Nguyễn Văn A"
                    value={form.tenantName}
                    onChange={(e) => setForm((p) => ({ ...p, tenantName: e.target.value }))}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="deposit-tenant-phone">Số điện thoại / Zalo</Label>
                  <Input
                    id="deposit-tenant-phone"
                    placeholder="0901234567"
                    inputMode="tel"
                    value={form.tenantPhone}
                    onChange={(e) => setForm((p) => ({ ...p, tenantPhone: e.target.value }))}
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Hình thức & Định mức tiền cọc */}
            <div className="space-y-3.5 p-4 sm:p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-sm font-semibold text-[#0B1220]">2. Hình thức & Mức tiền cọc</h2>
                <SegmentedControl
                  size="sm"
                  ariaLabel="Hình thức đặt cọc"
                  value={depositMode}
                  onChange={setDepositMode}
                  options={[
                    { value: "partial", label: "Cọc giữ chỗ 1 phần" },
                    { value: "full", label: "Cọc đầy đủ 100%" },
                  ]}
                />
              </div>

              {depositMode === "partial" ? (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="deposit-amount">Cọc giữ chỗ thu trước (₫) *</Label>
                    <Input
                      id="deposit-amount"
                      type="number"
                      min={1}
                      placeholder="500000"
                      value={form.amount}
                      onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                      required
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {partialSuggestions.map((amt) => (
                        <Button
                          key={amt}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => setForm((p) => ({ ...p, amount: String(amt) }))}
                        >
                          {formatMoney(amt)}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="deposit-target">Mức cọc đủ khi vào ở (₫) *</Label>
                    <Input
                      id="deposit-target"
                      type="number"
                      min={1}
                      placeholder={selectedRoom?.price ? String(selectedRoom.price) : "3500000"}
                      value={form.targetAmount}
                      onChange={(e) => setForm((p) => ({ ...p, targetAmount: e.target.value }))}
                      required
                    />
                    {fullSuggestions.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {fullSuggestions.map((amt, idx) => (
                          <Button
                            key={amt}
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => setForm((p) => ({ ...p, targetAmount: String(amt) }))}
                          >
                            {idx === 0 ? "1 tháng" : "2 tháng"} ({formatMoney(amt)})
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <Label htmlFor="deposit-full-amount">Số tiền cọc đầy đủ (₫) *</Label>
                  <Input
                    id="deposit-full-amount"
                    type="number"
                    min={1}
                    placeholder="3500000"
                    value={form.amount}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, amount: e.target.value, targetAmount: e.target.value }))
                    }
                    required
                  />
                  {fullSuggestions.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {fullSuggestions.map((amt, idx) => (
                        <Button
                          key={amt}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              amount: String(amt),
                              targetAmount: String(amt),
                            }))
                          }
                        >
                          {idx === 0 ? "1 tháng" : "2 tháng"} ({formatMoney(amt)})
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Section 3: Thời hạn & Phương thức thu */}
            <div className="space-y-3.5 p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-[#0B1220]">3. Thời hạn giữ phòng & Thu tiền</h2>

              {/* 2-column date pair even on 390px mobile to eliminate 1-field-per-row bloat */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="deposit-date">Ngày lập phiếu *</Label>
                  <Input
                    id="deposit-date"
                    type="date"
                    value={form.depositDate}
                    onChange={(e) => setForm((p) => ({ ...p, depositDate: e.target.value }))}
                    required
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <Label htmlFor="deposit-hold-until" className="mb-0">
                      Giữ đến ngày
                    </Label>
                    <div className="hidden sm:flex items-center gap-1">
                      {[3, 5, 7].map((days) => (
                        <button
                          key={days}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              holdUntil: addDaysIso(p.depositDate || today, days),
                            }))
                          }
                          className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-50"
                        >
                          +{days}n
                        </button>
                      ))}
                    </div>
                  </div>
                  <Input
                    id="deposit-hold-until"
                    type="date"
                    value={form.holdUntil}
                    onChange={(e) => setForm((p) => ({ ...p, holdUntil: e.target.value }))}
                  />
                </div>
              </div>

              <div>
                <Label>Phương thức thu tiền cọc *</Label>
                <SegmentedControl
                  fullWidth
                  size="md"
                  ariaLabel="Phương thức thu tiền cọc"
                  value={collectMode}
                  onChange={setCollectMode}
                  options={[
                    { value: "qr", label: "Tạo mã QR gửi khách", icon: <QrCode size={14} /> },
                    { value: "immediate", label: "Đã nhận tiền ngay", icon: <CheckCircle2 size={14} /> },
                  ]}
                />
              </div>

              {collectMode === "immediate" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="deposit-wallet">Ví nhận tiền cọc *</Label>
                    <Select
                      id="deposit-wallet"
                      value={form.walletId}
                      onChange={(e) => setForm((p) => ({ ...p, walletId: e.target.value }))}
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({formatMoney(w.balance ?? 0)})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="deposit-method">Hình thức đã nhận</Label>
                    <Select
                      id="deposit-method"
                      value={form.paymentMethod}
                      onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value }))}
                    >
                      <option value="cash">Tiền mặt</option>
                      <option value="bank_transfer">Chuyển khoản ngân hàng</option>
                    </Select>
                  </div>
                </div>
              )}

              <div>
                <Label htmlFor="deposit-note">Ghi chú / Thỏa thuận thêm</Label>
                <Textarea
                  id="deposit-note"
                  rows={2}
                  placeholder="VD: Hẹn khách ngày 15 nhận phòng, trang bị thêm nệm..."
                  value={form.note}
                  onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
                />
              </div>
            </div>
          </Card>
        </SplitWorkspace>
      </form>
    </PageContainer>
  );
}
