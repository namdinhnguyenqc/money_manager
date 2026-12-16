"use client";

import React from "react";
import { Plus, Tag, Trash2, X } from "lucide-react";
import { TransactionCategory } from "@/lib/rentalOps";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Input, { Label, Select } from "@/components/ui/Input";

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
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center border border-blue-100">
            <Tag size={18} className="text-blue-600" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">Danh mục thu chi</h3>
            <p className="text-xs text-slate-500">Quản lý danh mục cho các khoản thu nhập và chi phí vận hành.</p>
          </div>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon={<Plus size={14} />}
          onClick={() => {
            setCategoryForm((f) => ({ ...f, walletId: wallets[0]?.id ?? "" }));
            setCategoryFormOpen((v) => !v);
          }}
        >
          Thêm danh mục
        </Button>
      </div>

      <SegmentedControl
        fullWidth
        size="md"
        ariaLabel="Loại danh mục thu chi"
        value={activeCategoryTab}
        onChange={setActiveCategoryTab}
        options={[
          { value: "income", label: "Khoản thu" },
          { value: "expense", label: "Khoản chi" },
        ]}
      />

      {categoryFormOpen && (
        <div>
          <Card className="p-4 border border-slate-200/90 bg-slate-50/40 rounded-xl space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Tạo danh mục {activeCategoryTab === "income" ? "thu" : "chi"} mới
              </span>
              <Button type="button" variant="ghost" size="xs" aria-label="Đóng" onClick={resetCategoryForm} className="h-7 w-7 px-0">
                <X size={16} />
              </Button>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-3 items-end">
              <div className="sm:col-span-2">
                <Label>Tên danh mục *</Label>
                <Input
                  type="text"
                  value={categoryForm.name}
                  onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
                  placeholder="VD: Tiền điện, Tiền nước, Tiền vệ sinh..."
                />
              </div>

              <div>
                <Label>Liên kết ví lưu trữ</Label>
                <Select
                  value={categoryForm.walletId}
                  onChange={(e) => setCategoryForm({ ...categoryForm, walletId: e.target.value })}
                >
                  {wallets.length === 0 && <option value="">Chưa có ví</option>}
                  {wallets.map((w: any) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </Select>
              </div>
            </div>

            <div>
              <Label>Chọn biểu tượng (Icon)</Label>
              <div className="flex flex-wrap gap-1.5">
                {EMOJI_PALETTE.map((emoji) => (
                  <Button
                    key={emoji}
                    type="button"
                    variant="outline"
                    size="xs"
                    aria-label={`Chọn biểu tượng ${emoji}`}
                    onClick={() => setCategoryForm({ ...categoryForm, icon: emoji })}
                    className={`h-8 w-8 px-0 text-sm ${
                      categoryForm.icon === emoji
                        ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    {emoji}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <Label>Chọn màu nhãn</Label>
              <div className="flex flex-wrap gap-2.5">
                {COLOR_PALETTE.map((color) => (
                  <Button
                    key={color}
                    type="button"
                    variant="ghost"
                    size="xs"
                    aria-label={`Chọn màu ${color}`}
                    onClick={() => setCategoryForm({ ...categoryForm, color })}
                    className="h-7 w-7 rounded-full border-2 p-0"
                    style={{
                      backgroundColor: color,
                      borderColor: categoryForm.color === color ? "#0f172a" : "transparent",
                    }}
                  >
                    {categoryForm.color === color && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200/70 pt-3">
              <Button variant="outline" size="sm" onClick={resetCategoryForm}>
                Hủy
              </Button>
              <Button variant="primary" size="sm" onClick={handleCreateCategory} disabled={saving} loading={saving}>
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
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          {visibleCategories.map((c) => {
            const linkedWallet = wallets.find((w: any) => w.id === c.wallet_id);
            return (
              <div
                key={c.id}
                className="group flex items-center justify-between rounded-xl border border-slate-200/90 bg-white px-4 py-3 transition-colors hover:border-slate-300"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-base"
                    style={{ backgroundColor: `${c.color}15`, borderColor: `${c.color}35` }}
                  >
                    {c.icon || "💰"}
                  </div>
                  <div className="min-w-0">
                    <h4 className="truncate text-xs font-semibold text-slate-900">{c.name}</h4>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {linkedWallet ? `Ví liên kết: ${linkedWallet.name}` : "Chưa liên kết ví"}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                  {confirmDeleteCategoryId === c.id ? (
                    <div className="flex items-center gap-1">
                      <Button variant="danger" size="xs" loading={deletingCategoryId === c.id} onClick={() => handleDeleteCategory(c.id)}>
                        Xóa
                      </Button>
                      <Button variant="outline" size="xs" onClick={() => setConfirmDeleteCategoryId(null)}>
                        Hủy
                      </Button>
                    </div>
                  ) : (
                    <Button variant="danger-ghost" size="xs" title="Xóa danh mục" aria-label="Xóa danh mục" onClick={() => setConfirmDeleteCategoryId(c.id)}>
                      <Trash2 size={14} />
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
