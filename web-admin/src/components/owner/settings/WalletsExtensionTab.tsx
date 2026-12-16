"use client";

import React from "react";
import { Plus, Trash2, Wallet } from "lucide-react";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Input, { Label, Select } from "@/components/ui/Input";

export interface WalletsExtensionTabProps {
  wallets: any[];
  newWallet: { name: string; type: string };
  setNewWallet: React.Dispatch<React.SetStateAction<{ name: string; type: string }>>;
  savingExtension: boolean;
  bootstrapWallets: () => Promise<void>;
  handleCreateWallet: (e: React.FormEvent) => Promise<void>;
  handleDeleteWallet: (id: string) => void;
}

export default function WalletsExtensionTab({
  wallets,
  newWallet,
  setNewWallet,
  savingExtension,
  bootstrapWallets,
  handleCreateWallet,
  handleDeleteWallet,
}: WalletsExtensionTabProps) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-blue-100 bg-blue-50">
          <Wallet size={18} className="text-blue-600" />
        </div>
        <div>
          <h3 className="text-base font-semibold text-slate-900">Mở rộng (Quản lý Ví tiền)</h3>
          <p className="text-xs text-slate-500">
            Thiết lập các quỹ doanh thu, ví cá nhân phục vụ ghi nhận thanh toán và tiền cọc.
          </p>
        </div>
      </div>

      <div className="grid items-start gap-5 md:grid-cols-3">
        <div className="space-y-3 md:col-span-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Ví tiền đang hoạt động</span>
            {wallets.length === 0 && (
              <Button variant="outline" size="xs" icon={<Plus size={12} />} onClick={bootstrapWallets}>
                Khởi tạo ví mặc định
              </Button>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {wallets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center text-xs text-slate-500 sm:col-span-2">
                Chưa cấu hình ví nhận tiền nào. Hãy khởi tạo mặc định hoặc thêm thủ công.
              </div>
            ) : (
              wallets.map((wallet) => (
                <div
                  key={wallet.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200/90 bg-white px-4 py-3"
                >
                  <div className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-900">
                      {wallet.name}
                    </span>
                    <div className="mt-1">
                      <Badge
                        variant={
                          wallet.type === "rental"
                            ? "primary"
                            : wallet.type === "trading"
                            ? "warning"
                            : "neutral"
                        }
                      >
                        {wallet.type === "rental"
                          ? "Quỹ phòng trọ"
                          : wallet.type === "trading"
                          ? "Ví nhập hàng"
                          : "Ví cá nhân"}
                      </Badge>
                    </div>
                  </div>
                  <Button
                    variant="danger-ghost"
                    size="xs"
                    title="Xóa ví"
                    aria-label="Xóa ví"
                    onClick={() => handleDeleteWallet(wallet.id)}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-3.5 rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
          <span className="block text-xs font-semibold text-slate-900">Thêm ví nhận tiền mới</span>
          <form onSubmit={handleCreateWallet} className="space-y-3">
            <div>
              <Label>Tên ví *</Label>
              <Input
                type="text"
                placeholder="VD: Quỹ nhà trọ 2..."
                value={newWallet.name}
                onChange={(e) => setNewWallet({ ...newWallet, name: e.target.value })}
              />
            </div>
            <div>
              <Label>Phân loại ví</Label>
              <Select
                value={newWallet.type}
                onChange={(e) => setNewWallet({ ...newWallet, type: e.target.value })}
              >
                <option value="personal">Ví cá nhân / Chi tiêu</option>
                <option value="rental">Ví thu tiền phòng trọ</option>
                <option value="trading">Ví vốn buôn bán / Nhập hàng</option>
              </Select>
            </div>
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={savingExtension}
              loading={savingExtension}
              className="w-full"
            >
              Tạo ví tiền mới
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
