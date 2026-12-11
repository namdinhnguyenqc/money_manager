"use client";

import React from "react";
import { ChevronDown, Plus, Trash2, Wallet } from "lucide-react";
import Button from "@/components/ui/Button";
import { Label } from "@/components/ui/Input";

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
    <div className="space-y-8 animate-in fade-in duration-300">
      <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center border border-blue-100">
          <Wallet size={20} className="text-blue-600" />
        </div>
        <div>
          <h3 className="text-lg font-black text-slate-900 tracking-tight">Mở rộng (Quản lý Ví tiền)</h3>
          <p className="text-xs text-slate-500 font-medium">Thiết lập các quỹ doanh thu, ví cá nhân phục vụ ghi nhận thanh toán.</p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3 items-start">
        <div className="md:col-span-2 space-y-4">
          <div className="flex justify-between items-center pb-2">
            <span className="text-xs font-extrabold uppercase text-slate-400 tracking-wider">Danh sách ví tiền đang hoạt động</span>
            {wallets.length === 0 && (
              <Button variant="ghost" size="sm" icon={<Plus size={12} />} onClick={bootstrapWallets}>Khởi tạo bộ ví mặc định</Button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {wallets.length === 0 ? (
              <div className="sm:col-span-2 rounded-xl border border-dashed border-slate-200 p-6 text-center text-slate-500 text-xs font-medium bg-slate-50/50">
                Chưa cấu hình ví nhận tiền nào. Hãy khởi tạo mặc định hoặc thêm thủ công.
              </div>
            ) : wallets.map((wallet) => (
              <div key={wallet.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex items-center justify-between hover:shadow-md transition-all">
                <div>
                  <span className="font-bold text-slate-900 text-sm block">{wallet.name}</span>
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[8px] font-black uppercase mt-1.5 ${
                    wallet.type === "rental"
                      ? "bg-indigo-50 text-indigo-700 border border-indigo-100"
                      : wallet.type === "trading"
                      ? "bg-amber-50 text-amber-700 border border-amber-100"
                      : "bg-slate-50 text-slate-700 border border-slate-200"
                  }`}>
                    {wallet.type === "rental" ? "Quỹ phòng trọ" :
                      wallet.type === "trading" ? "Ví nhập hàng" : "Ví cá nhân"}
                  </span>
                </div>
                <Button variant="danger-ghost" size="sm" title="Xóa ví" aria-label="Xóa ví" onClick={() => handleDeleteWallet(wallet.id)}>
                  <Trash2 size={14} />
                </Button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-slate-50/50 border border-slate-200/50 rounded-xl p-5 space-y-4">
          <span className="text-xs font-extrabold uppercase text-slate-400 tracking-wider block">Thêm ví nhận tiền mới</span>
          <form onSubmit={handleCreateWallet} className="space-y-4">
            <div>
              <Label className="font-semibold text-slate-600 text-xs">Tên ví *</Label>
              <input
                type="text"
                placeholder="Tên ví, VD: Quỹ nhà trọ 2..."
                className="input mt-1.5 text-xs"
                value={newWallet.name}
                onChange={(e) => setNewWallet({ ...newWallet, name: e.target.value })}
              />
            </div>
            <div>
              <Label className="font-semibold text-slate-600 text-xs">Phân loại ví</Label>
              <div className="relative mt-1.5">
                <select
                  className="input text-xs appearance-none pr-8"
                  value={newWallet.type}
                  onChange={(e) => setNewWallet({ ...newWallet, type: e.target.value })}
                >
                  <option value="personal">Ví cá nhân / Chi tiêu</option>
                  <option value="rental">Ví thu tiền phòng trọ</option>
                  <option value="trading">Ví vốn buôn bán / Nhập hàng</option>
                </select>
                <ChevronDown size={12} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>
            <Button
              type="submit"
              disabled={savingExtension}
              loading={savingExtension}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs py-3.5 shadow-md shadow-slate-900/10 transition-all mt-2"
            >
              Tạo ví tiền mới
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
