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
import Input, { Label, Select } from "@/components/ui/Input";
import PageHeader from "@/components/ui/PageHeader";
import PageContainer from "@/components/ui/PageContainer";
import { surfacePadding } from "@/components/ui/design-tokens";

function addDaysIso(baseIso: string, days: number): string {
  const base = baseIso ? new Date(`${baseIso}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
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

  // Auto-sync targetAmount / amount defaults when room or depositMode changes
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
    <PageContainer width="narrow" className="animate-in fade-in duration-300">
      <PageHeader
        subtitle="Quản lý tài chính"
        title="Tạo phiếu đặt cọc & Mã QR"
        description="Hỗ trợ cọc giữ chỗ 1 phần hoặc cọc đủ 100%, xuất phiếu QR gửi khách và tự động đối soát SePay."
        breadcrumb={
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Link href="/deposits" className="font-medium hover:text-blue-700">
              Tiền cọc
            </Link>
            <span className="text-slate-300">/</span>
            <span className="font-semibold text-slate-900">Tạo phiếu cọc</span>
          </div>
        }
        actions={
          <Link href="/deposits">
            <Button variant="outline" icon={<ArrowLeft size={15} />}>
              Quay lại
            </Button>
          </Link>
        }
      />

      <Card className={surfacePadding}>
        {error && (
          <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* 1. Chọn phòng */}
          <div>
            <Label>Chọn phòng trống *</Label>
            {loadingData ? (
              <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
            ) : (
              <Select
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

          {/* 2. Thông tin khách đặt cọc */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Họ tên khách đặt cọc *</Label>
              <Input
                placeholder="Nguyễn Văn A"
                value={form.tenantName}
                onChange={(e) => setForm((p) => ({ ...p, tenantName: e.target.value }))}
                required
              />
            </div>
            <div>
              <Label>Số điện thoại / Zalo</Label>
              <Input
                placeholder="0901234567"
                value={form.tenantPhone}
                onChange={(e) => setForm((p) => ({ ...p, tenantPhone: e.target.value }))}
              />
            </div>
          </div>

          {/* 3. Hình thức đặt cọc: Cọc 1 phần vs Cọc đầy đủ */}
          <div>
            <Label>Hình thức đặt cọc *</Label>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Button
                type="button"
                variant={depositMode === "partial" ? "primary" : "outline"}
                onClick={() => setDepositMode("partial")}
                className="w-full justify-start"
              >
                Cọc giữ chỗ 1 phần (vào ở đóng đủ)
              </Button>
              <Button
                type="button"
                variant={depositMode === "full" ? "primary" : "outline"}
                onClick={() => setDepositMode("full")}
                className="w-full justify-start"
              >
                Cọc đầy đủ 1 lần (100%)
              </Button>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {depositMode === "partial"
                ? "VD: Khách cọc giữ chỗ trước 500.000 ₫. Nếu nhận phòng thì đóng bù cho đủ 1 tháng cọc; nếu không vào ở thì mất tiền cọc giữ chỗ."
                : "Khách đóng đủ toàn bộ tiền cọc ngay từ đầu; khi vào ở lập hợp đồng không cần thu thêm tiền cọc."}
            </p>
          </div>

          {/* 4. Số tiền cọc & Mức cọc chuẩn khi nhận phòng */}
          {depositMode === "partial" ? (
            <div className="grid gap-4 rounded-xl border border-blue-100 bg-blue-50/40 p-4 sm:grid-cols-2">
              <div>
                <Label>Tiền cọc giữ chỗ thu trước (₫) *</Label>
                <Input
                  type="number"
                  min={1}
                  placeholder="500000"
                  value={form.amount}
                  onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                  required
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {partialSuggestions.map((amt) => (
                    <Button
                      key={amt}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setForm((p) => ({ ...p, amount: String(amt) }))}
                    >
                      {formatMoney(amt)}
                    </Button>
                  ))}
                </div>
              </div>

              <div>
                <Label>Mức cọc đủ khi vào ở (₫) *</Label>
                <Input
                  type="number"
                  min={1}
                  placeholder={selectedRoom?.price ? String(selectedRoom.price) : "3500000"}
                  value={form.targetAmount}
                  onChange={(e) => setForm((p) => ({ ...p, targetAmount: e.target.value }))}
                  required
                />
                {fullSuggestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {fullSuggestions.map((amt, idx) => (
                      <Button
                        key={amt}
                        type="button"
                        variant="outline"
                        size="sm"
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
              <Label>Số tiền cọc đầy đủ (₫) *</Label>
              <Input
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
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="self-center text-xs text-slate-400">Gợi ý:</span>
                  {fullSuggestions.map((amt, idx) => (
                    <Button
                      key={amt}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setForm((p) => ({ ...p, amount: String(amt), targetAmount: String(amt) }))
                      }
                    >
                      {idx === 0 ? "1 tháng" : "2 tháng"} ({formatMoney(amt)})
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. Ngày lập phiếu & Hạn giữ phòng */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Ngày lập phiếu *</Label>
              <Input
                type="date"
                value={form.depositDate}
                onChange={(e) => setForm((p) => ({ ...p, depositDate: e.target.value }))}
                required
              />
            </div>
            <div>
              <Label>Hạn giữ chỗ đến ngày</Label>
              <Input
                type="date"
                value={form.holdUntil}
                onChange={(e) => setForm((p) => ({ ...p, holdUntil: e.target.value }))}
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[3, 5, 7].map((days) => (
                  <Button
                    key={days}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setForm((p) => ({ ...p, holdUntil: addDaysIso(p.depositDate || today, days) }))
                    }
                  >
                    +{days} ngày
                  </Button>
                ))}
              </div>
            </div>
          </div>

          {/* 6. Phương thức thanh toán: Tạo QR tự đối soát vs Đã thu tiền ngay */}
          <div>
            <Label>Phương thức thu tiền cọc *</Label>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Button
                type="button"
                variant={collectMode === "qr" ? "primary" : "outline"}
                icon={<QrCode size={16} />}
                onClick={() => setCollectMode("qr")}
                className="w-full justify-start"
              >
                Tạo mã QR gửi khách (Tự đối soát SePay)
              </Button>
              <Button
                type="button"
                variant={collectMode === "immediate" ? "primary" : "outline"}
                icon={<CheckCircle2 size={16} />}
                onClick={() => setCollectMode("immediate")}
                className="w-full justify-start"
              >
                Đã nhận tiền ngay (Tiền mặt / CK tay)
              </Button>
            </div>

            {collectMode === "qr" ? (
              <p className="mt-1.5 text-xs text-slate-500">
                Hệ thống xuất <strong>Phiếu Đặt Cọc kèm mã VietQR</strong> giống Bill hóa đơn để bạn gửi Zalo/Messenger cho khách. Khi khách chuyển khoản đúng mã <code>TCDEP...</code>, SePay tự động gạch phiếu và cộng tiền vào ví.
              </p>
            ) : (
              <div className="mt-3 grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
                <div>
                  <Label>Ví nhận tiền cọc *</Label>
                  <Select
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
                  <Label>Hình thức đã nhận</Label>
                  <Select
                    value={form.paymentMethod}
                    onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value }))}
                  >
                    <option value="cash">Tiền mặt</option>
                    <option value="bank_transfer">Chuyển khoản ngân hàng</option>
                  </Select>
                </div>
              </div>
            )}
          </div>

          {/* 7. Ghi chú */}
          <div>
            <Label>Ghi chú / Thỏa thuận thêm</Label>
            <textarea
              rows={2}
              placeholder="VD: Hẹn khách ngày 15 nhận phòng, trang bị thêm nệm..."
              value={form.note}
              onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
              className="input resize-none"
            />
          </div>

          {/* 8. Khung Tóm tắt điều khoản phiếu cọc */}
          {numericAmount > 0 && form.roomId && (
            <Card className="border-blue-200 bg-blue-50/70 p-4">
              <div className="mb-2.5 flex items-center gap-2 font-bold text-blue-950">
                <ShieldCheck size={17} className="text-blue-600" />
                Tóm tắt Phiếu Đặt Cọc sẽ gửi khách
              </div>
              <div className="space-y-1.5 text-sm text-slate-700">
                <div className="flex justify-between gap-2">
                  <span>Phòng giữ chỗ:</span>
                  <span className="font-semibold text-slate-950">
                    {selectedRoom?.name || "—"} ({formatMoney(selectedRoom?.price || 0)}/tháng)
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Số tiền QR yêu cầu khách chuyển ngay:</span>
                  <span className="text-base font-bold text-blue-700">{formatMoney(numericAmount)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Tổng mức cọc chuẩn khi nhận phòng:</span>
                  <span className="font-semibold text-slate-900">{formatMoney(numericTarget)}</span>
                </div>
                {depositMode === "partial" && remainingMoveIn > 0 && (
                  <div className="flex justify-between gap-2 border-t border-blue-200/70 pt-1.5">
                    <span className="font-medium text-amber-900">Đóng thêm khi vào ở:</span>
                    <span className="font-bold text-amber-800">{formatMoney(remainingMoveIn)}</span>
                  </div>
                )}
              </div>
              <p className="mt-2.5 text-xs text-slate-600">
                • Tiền cọc được quản lý tách biệt, không tính vào doanh thu hay phí dịch vụ.{" "}
                {depositMode === "partial"
                  ? "Nếu quá hạn không nhận phòng, khách mất khoản cọc giữ chỗ đã đóng."
                  : ""}
              </p>
            </Card>
          )}

          <div className="flex gap-3 pt-1">
            <Link href="/deposits" className="flex-1">
              <Button type="button" variant="outline" className="w-full">
                Hủy
              </Button>
            </Link>
            <Button
              type="submit"
              variant="primary"
              loading={saving}
              disabled={saving}
              icon={collectMode === "qr" ? <QrCode size={16} /> : <WalletIcon size={16} />}
              className="flex-[2]"
            >
              {saving
                ? "Đang tạo phiếu..."
                : collectMode === "qr"
                ? "Tạo phiếu & Xuất mã QR"
                : "Xác nhận đã thu & Xuất biên nhận"}
            </Button>
          </div>
        </form>
      </Card>
    </PageContainer>
  );
}
