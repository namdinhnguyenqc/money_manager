"use client";

import React from "react";
import { Plus, Tag, Trash2, X } from "lucide-react";
import { TransactionCategory } from "@/lib/rentalOps";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { Label } from "@/components/ui/Input";

const EMOJI_PALETTE = [
  "💰", "🏠", "💡", "💧", "🚗", "🍔", "🎁", "🔧",
  "🛡️", "💼", "🗑️", "📶", "🩺", "🎓", "📈", "💬",
  "⚡", "🔑", "🧹", "📦", "🛏️", "🍽️", "🛒", "🎟️",
];

const COLOR_PALETTE = [
  "#6366f1", "#059669", "#dc2626", "#d97706", "#2563eb",
  "#7c3aed", "#db2777", "#0891b2", "#0d9488", "#475569",
];

export interface CategoriesTabProps {
  wallets: any[];
  visibleCategories: TransactionCategory[];
  activeCategoryTab: "income" | "expense";
  setActiveCategoryTab: (tab: "income" | "expense") => void;
  categoryFormOpen: boolean;
  setCategoryFormOpen: React.Dispatch<React.SetStateAction<boolean>>;
  categoryForm: { name: string; icon: string; color: string; walletId: string };
  setCategoryForm: React.Dispatch<React.SetStateAction<{ name: string; icon: string; color: string; walletId: string }>>;
  saving: boolean;
  confirmDeleteCategoryId: string | null;
  setConfirmDeleteCategoryId: (id: string | null) => void;
  deletingCategoryId: string | null;
  resetCategoryForm: () => void;
  handleCreateCategory: () => Promise<void>;
  handleDeleteCategory: (id: string) => Promise<void>;
}

export default function CategoriesTab({
  wallets,
  visibleCategories,
  activeCategoryTab,
  setActiveCategoryTab,
  categoryFormOpen,
  setCategoryFormOpen,
  categoryForm,
  setCategoryForm,
  saving,
  confirmDeleteCategoryId,
  setConfirmDeleteCategoryId,
  deletingCategoryId,
  resetCategoryForm,
  handleCreateCategory,
  handleDeleteCategory,
}: CategoriesTabProps) {
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center border border-indigo-100">
            <Tag size={20} className="text-indigo-600" />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 tracking-tight">Danh mục thu chi</h3>
            <p className="text-xs text-slate-500 font-medium">Quản lý danh mục cho các khoản thu nhập và chi phí vận hành.</p>
          </div>
        </div>
        <Button
          variant="primary"
          icon={<Plus size={15} />}
          onClick={() => {
            setCategoryForm((f) => ({ ...f, walletId: wallets[0]?.id ?? "" }));
            setCategoryFormOpen((v) => !v);
          }}
          className="rounded-xl font-bold text-xs"
        >
          Thêm danh mục
        </Button>
      </div>

      <div className="flex gap-2 p-1 bg-slate-100/80 rounded-xl border border-slate-200/40">
        {(["income", "expense"] as const).map((t) => (
          <Button
            key={t}
            type="button"
            size="md"
            variant={activeCategoryTab === t ? "outline" : "ghost"}
            onClick={() => setActiveCategoryTab(t)}
            className={`flex-1 uppercase tracking-wider text-xs font-black ${
              activeCategoryTab === t
                ? t === "income"
                  ? "text-emerald-600 border-emerald-100"
                  : "text-red-600 border-red-100"
                : "text-slate-500"
            }`}
          >
            {t === "income" ? "💵 Khoản thu" : "💸 Khoản chi"}
          </Button>
        ))}
      </div>

      {categoryFormOpen && (
        <div className="overflow-hidden animate-fade-in">
          <Card className="p-5 border border-slate-200/80 bg-white rounded-xl space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase text-slate-700 tracking-wider">
                Tạo danh mục {activeCategoryTab === "income" ? "thu" : "chi"} mới
              </span>
              <Button type="button" variant="ghost" size="sm" aria-label="Đóng" onClick={resetCategoryForm}>
                <X size={18} />
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 items-end">
              <div className="sm:col-span-2">
                <Label className="font-bold text-slate-700 text-xs mb-1.5 block">Tên danh mục *</Label>
                <input
                  type="text"
                  value={categoryForm.name}
                  onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
                  placeholder="VD: Tiền điện, Tiền nước, Tiền vệ sinh..."
                  className="input text-xs"
                />
              </div>

              <div>
                <Label className="font-bold text-slate-700 text-xs mb-1.5 block">Liên kết ví lưu trữ</Label>
                <select
                  value={categoryForm.walletId}
                  onChange={(e) => setCategoryForm({ ...categoryForm, walletId: e.target.value })}
                  className="input text-xs"
                >
                  {wallets.length === 0 && <option value="">Chưa có ví</option>}
                  {wallets.map((w: any) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <Label className="font-bold text-slate-700 text-xs mb-2 block">Chọn biểu tượng (Icon)</Label>
              <div className="flex flex-wrap gap-2">
                {EMOJI_PALETTE.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`Chọn biểu tượng ${emoji}`}
                    onClick={() => setCategoryForm({ ...categoryForm, icon: emoji })}
                    className={`w-[36px] h-[36px] rounded-xl flex items-center justify-center text-sm transition-all border ${
                      categoryForm.icon === emoji
                        ? "bg-indigo-50 border-indigo-400 scale-110 shadow-sm"
                        : "bg-white hover:bg-slate-50 border-slate-200"
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label className="font-bold text-slate-700 text-xs mb-2 block">Chọn màu chủ đạo</Label>
              <div className="flex flex-wrap gap-3">
                {COLOR_PALETTE.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Chọn màu ${color}`}
                    onClick={() => setCategoryForm({ ...categoryForm, color })}
                    className="w-7 h-7 rounded-full transition-all border-2 flex items-center justify-center shadow-inner relative"
                    style={{
                      backgroundColor: color,
                      borderColor: categoryForm.color === color ? "#0f172a" : "transparent",
                    }}
                  >
                    {categoryForm.color === color && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button variant="outline" onClick={resetCategoryForm} className="rounded-xl font-bold text-xs border-slate-200">
                Hủy bỏ
              </Button>
              <Button variant="primary" onClick={handleCreateCategory} disabled={saving} className="rounded-xl font-bold text-xs">
                {saving ? "Đang lưu..." : "Lưu danh mục"}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {visibleCategories.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/40 p-12 text-center text-slate-500 text-xs font-semibold">
          Chưa có danh mục {activeCategoryTab === "income" ? "thu" : "chi"} nào được cấu hình.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 font-semibold">
          {visibleCategories.map((c) => {
            const linkedWallet = wallets.find((w: any) => w.id === c.wallet_id);
            return (
              <div
                key={c.id}
                className="group rounded-xl border border-slate-200/70 bg-white p-4.5 flex items-center justify-between shadow-sm hover:shadow-md transition-all duration-300"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-lg shadow-inner shrink-0 border"
                    style={{ backgroundColor: `${c.color}15`, borderColor: `${c.color}35` }}
                  >
                    {c.icon || "💰"}
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-slate-800 text-xs truncate">{c.name}</h4>
                    <p className="text-xs text-slate-500 font-semibold mt-0.5 truncate">
                      {linkedWallet ? `Ví liên kết: ${linkedWallet.name}` : "Chưa liên kết ví"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                  {confirmDeleteCategoryId === c.id ? (
                    <div className="flex items-center gap-1">
                      <Button variant="danger" size="sm" loading={deletingCategoryId === c.id} onClick={() => handleDeleteCategory(c.id)}>
                        Xác nhận
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setConfirmDeleteCategoryId(null)}>
                        Hủy
                      </Button>
                    </div>
                  ) : (
                    <Button variant="danger-ghost" size="sm" title="Xóa danh mục" aria-label="Xóa danh mục" onClick={() => setConfirmDeleteCategoryId(c.id)}>
                      <Trash2 size={15} />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
