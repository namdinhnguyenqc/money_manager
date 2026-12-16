"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  History,
  Plus,
  Search,
  Trash2,
  Wallet as WalletIcon,
} from "lucide-react";
import {
  loadTransactions,
  loadWallets,
  loadCategories,
  createCategory,
  formatMoney,
  deleteTransaction,
  createTransaction,
  TransactionCategory,
} from "@/lib/rentalOps";
import LoadingSkeleton from "@/components/ops/LoadingSkeleton";
import EmptyState from "@/components/ops/EmptyState";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Input, { Label, Select } from "@/components/ui/Input";
import PageHeader from "@/components/ui/PageHeader";
import MetricStrip from "@/components/ui/MetricStrip";
import FilterToolbar, { type FilterTabItem } from "@/components/ui/FilterToolbar";
import SegmentedControl from "@/components/ui/SegmentedControl";
import DataTable from "@/components/ui/DataTable";
import Pagination from "@/components/ui/Pagination";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import { useToast } from "@/components/ui/Toast";
import PageContainer from "@/components/ui/PageContainer";
import ConfirmDialog from "@/components/ops/ConfirmDialog";

const pageSize = 10;
type TypeFilter = "all" | "income" | "expense";

export default function OwnerTransactionsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [selectedWalletId, setSelectedWalletId] = useState("all");
  // Default open date range so existing cashflow entries never hide behind an empty 0 ₫ month
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const walletsQuery = useQuery({ queryKey: ["wallets"], queryFn: loadWallets, staleTime: 60_000 });
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: loadCategories, staleTime: 30_000 });
  const txQuery = useQuery({
    queryKey: ["transactions", selectedWalletId],
    queryFn: loadTransactions,
    staleTime: 30_000,
  });

  const transactions = useMemo(() => txQuery.data ?? [], [txQuery.data]);
  const wallets = walletsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];

  const scopedTxs = useMemo(() => {
    let result = transactions;
    if (selectedWalletId !== "all") {
      result = result.filter((tx) => String(tx.wallet_id) === String(selectedWalletId));
    }
    if (from) result = result.filter((tx) => tx.date >= from);
    if (to) result = result.filter((tx) => tx.date <= to);
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (tx) =>
          tx.description?.toLowerCase().includes(q) ||
          tx.wallet_name?.toLowerCase().includes(q) ||
          tx.category_name?.toLowerCase().includes(q),
      );
    }
    return result;
  }, [transactions, selectedWalletId, search, from, to]);

  const filteredTxs = useMemo(
    () => (typeFilter === "all" ? scopedTxs : scopedTxs.filter((tx) => tx.type === typeFilter)),
    [scopedTxs, typeFilter],
  );

  const visibleTxs = useMemo(
    () => filteredTxs.slice((page - 1) * pageSize, page * pageSize),
    [filteredTxs, page],
  );

  useEffect(() => setPage(1), [search, selectedWalletId, from, to, typeFilter]);

  const summary = useMemo(() => {
    return scopedTxs.reduce(
      (acc, tx) => {
        const amount = Number(tx.amount || 0);
        if (tx.type === "income") acc.income += amount;
        else acc.expense += amount;
        return acc;
      },
      { income: 0, expense: 0 },
    );
  }, [scopedTxs]);

  const typeTabs: FilterTabItem<TypeFilter>[] = [
    { label: "Tất cả", value: "all", count: scopedTxs.length },
    {
      label: "Khoản thu",
      value: "income",
      count: scopedTxs.filter((t) => t.type === "income").length,
    },
    {
      label: "Khoản chi",
      value: "expense",
      count: scopedTxs.filter((t) => t.type === "expense").length,
    },
  ];

  const handleDelete = (id: string) => setConfirmDeleteId(id);

  const confirmDelete = async () => {
    const id = confirmDeleteId;
    if (!id) return;
    setConfirmDeleteId(null);
    setDeletingId(id);
    try {
      await deleteTransaction(id);
      await invalidateOwnerOpsQueries(queryClient);
    } catch (err: any) {
      showToast(err?.message || "Lỗi khi xóa giao dịch.", "error");
    } finally {
      setDeletingId(null);
    }
  };

  if (txQuery.isLoading || walletsQuery.isLoading || categoriesQuery.isLoading) {
    return (
      <div className="p-6">
        <LoadingSkeleton rows={10} />
      </div>
    );
  }

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Sổ thu chi"
        description="Quản lý dòng tiền vận hành, các khoản thu chi phát sinh và biến động số dư ví."
        actions={
          <Button variant="primary" size="md" icon={<Plus size={15} />} onClick={() => setFormOpen(true)}>
            Thêm giao dịch
          </Button>
        }
      />

      <MetricStrip
        items={[
          { label: "Tổng khoản thu", value: formatMoney(summary.income), tone: "success" },
          { label: "Tổng khoản chi", value: formatMoney(summary.expense), tone: "danger" },
          {
            label: "Chênh lệch thu - chi",
            value: formatMoney(summary.income - summary.expense),
            tone: "primary",
          },
        ]}
      />

      <FilterToolbar
        tabs={typeTabs}
        activeTab={typeFilter}
        onTabChange={setTypeFilter}
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="w-full sm:w-60">
              <Input
                icon={<Search size={14} />}
                placeholder="Tìm mô tả, ví, danh mục..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select
              aria-label="Tài khoản ví"
              className="w-full sm:w-44"
              value={selectedWalletId}
              onChange={(e) => setSelectedWalletId(e.target.value)}
            >
              <option value="all">Tất cả ví ({wallets.length})</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <Input
                type="date"
                aria-label="Từ ngày"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="sm:w-36"
              />
              <Input
                type="date"
                aria-label="Đến ngày"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="sm:w-36"
              />
            </div>
          </div>
        }
      />

      {filteredTxs.length === 0 ? (
        <EmptyState
          icon={<History size={28} />}
          message="Không tìm thấy giao dịch"
          action={<span className="text-xs text-slate-500">Thử điều chỉnh bộ lọc hoặc thêm giao dịch mới</span>}
        />
      ) : (
        <>
          {/* Desktop clean DataTable (replaces thick colored left-stripe cards) */}
          <DataTable
            className="hidden lg:block"
            headers={["Ngày", "Nội dung giao dịch", "Danh mục", "Ví", "Số tiền", "Thao tác"]}
          >
            {visibleTxs.map((tx) => (
              <tr key={tx.id} className="transition-colors hover:bg-[#F7F8F7]">
                <td className="px-3.5 py-3 text-xs tabular-nums text-slate-600 whitespace-nowrap">
                  {/^(\d{4})-(\d{2})-(\d{2})/.test(String(tx.date || ""))
                    ? String(tx.date).replace(/^(\d{4})-(\d{2})-(\d{2}).*/, "$3/$2/$1")
                    : tx.date}
                </td>
                <td className="px-3.5 py-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        tx.type === "income"
                          ? "bg-emerald-50 text-emerald-600"
                          : "bg-rose-50 text-rose-600"
                      }`}
                    >
                      {tx.type === "income" ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                    </span>
                    <span className="font-medium text-[#0B1220]">
                      {tx.description || "Giao dịch không tên"}
                    </span>
                  </div>
                </td>
                <td className="px-3.5 py-3">
                  {tx.category_name ? (
                    <Badge variant="neutral">{tx.category_name}</Badge>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </td>
                <td className="px-3.5 py-3 text-xs font-normal text-slate-600 whitespace-nowrap">
                  {tx.wallet_name || "Ví chính"}
                </td>
                <td
                  className={`px-3.5 py-3 font-medium tabular-nums whitespace-nowrap ${
                    tx.type === "income" ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {tx.type === "income" ? "+" : "-"}
                  {formatMoney(tx.amount)}
                </td>
                <td className="px-3.5 py-3">
                  <Button
                    type="button"
                    variant="danger-ghost"
                    size="xs"
                    aria-label="Xóa giao dịch"
                    onClick={() => handleDelete(tx.id)}
                  >
                    <Trash2 size={14} />
                  </Button>
                </td>
              </tr>
            ))}
          </DataTable>

          {/* Mobile compact list */}
          <div className="space-y-2.5 lg:hidden">
            {visibleTxs.map((tx) => (
              <div key={tx.id} className="rounded-xl border border-slate-200/90 bg-white p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        tx.type === "income"
                          ? "bg-emerald-50 text-emerald-600"
                          : "bg-rose-50 text-rose-600"
                      }`}
                    >
                      {tx.type === "income" ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {tx.description || "Giao dịch không tên"}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Calendar size={11} />{" "}
                          {/^(\d{4})-(\d{2})-(\d{2})/.test(String(tx.date || ""))
                            ? String(tx.date).replace(/^(\d{4})-(\d{2})-(\d{2}).*/, "$3/$2/$1")
                            : tx.date}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <WalletIcon size={11} /> {tx.wallet_name || "Ví chính"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <div
                      className={`text-sm font-semibold tabular-nums whitespace-nowrap ${
                        tx.type === "income" ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {tx.type === "income" ? "+" : "-"}
                      {formatMoney(tx.amount)}
                    </div>
                    <Button
                      type="button"
                      variant="danger-ghost"
                      size="xs"
                      aria-label="Xóa giao dịch"
                      onClick={() => handleDelete(tx.id)}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <Pagination page={page} pageSize={pageSize} total={filteredTxs.length} onPageChange={setPage} />

      {formOpen ? (
        <TransactionForm
          wallets={wallets}
          categories={categories}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            invalidateOwnerOpsQueries(queryClient);
          }}
        />
      ) : null}

      {confirmDeleteId && (
        <ConfirmDialog
          title="Xoá giao dịch?"
          description="Xóa giao dịch này? Số dư ví sẽ được điều chỉnh lại."
          isLoading={deletingId === confirmDeleteId}
          onConfirm={confirmDelete}
          onCancel={() => setConfirmDeleteId(null)}
        />
      )}
    </PageContainer>
  );
}

function TransactionForm({
  wallets,
  categories,
  onClose,
  onSaved,
}: {
  wallets: Array<{ id: string; name: string }>;
  categories: TransactionCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    type: "expense" as "income" | "expense",
    amount: "",
    description: "",
    categoryId: "",
    walletId: String(wallets[0]?.id || ""),
    date: today,
  });
  const [availableCategories, setAvailableCategories] = useState(categories);
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(form.amount || 0);
    if (!form.walletId) return setError("Vui lòng tạo hoặc chọn ví.");
    if (amount <= 0) return setError("Số tiền phải lớn hơn 0.");
    setSaving(true);
    setError("");
    try {
      await createTransaction({
        ...form,
        amount,
        categoryId: form.categoryId || undefined,
        description: form.description.trim(),
      });
      onSaved();
    } catch (err: any) {
      setError(err?.message || "Không tạo được giao dịch.");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => setAvailableCategories(categories), [categories]);

  const filteredCategories = availableCategories.filter((category) => category.type === form.type);

  const addCategory = async () => {
    const name = categoryName.trim();
    if (!name) return setError("Nhập tên danh mục trước khi thêm.");
    if (!form.walletId) return setError("Chọn ví trước khi thêm danh mục.");

    setCreatingCategory(true);
    setError("");
    try {
      const category = await createCategory({
        name,
        type: form.type,
        walletId: form.walletId,
        icon: form.type === "income" ? "💰" : "🧾",
        color: form.type === "income" ? "#059669" : "#dc2626",
      });
      setAvailableCategories((current) => [...current, category]);
      setForm((current) => ({ ...current, categoryId: category.id }));
      setCategoryName("");
      setCategoryFormOpen(false);
    } catch (err: any) {
      setError(err?.message || "Không thêm được danh mục.");
    } finally {
      setCreatingCategory(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <form
        onSubmit={save}
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">Thêm thu chi</h2>
            <p className="mt-0.5 text-xs text-slate-500">Ghi một khoản thu hoặc chi vào ví.</p>
          </div>
          <Button type="button" variant="outline" size="xs" onClick={onClose}>
            Đóng
          </Button>
        </div>

        {error ? (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {error}
          </div>
        ) : null}

        <div className="mb-3.5">
          <SegmentedControl
            fullWidth
            size="md"
            ariaLabel="Loại giao dịch"
            value={form.type}
            onChange={(type) => setForm((prev) => ({ ...prev, type, categoryId: "" }))}
            options={[
              { value: "income", label: "Khoản thu" },
              { value: "expense", label: "Khoản chi" },
            ]}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Số tiền *</Label>
            <Input
              type="number"
              min="1"
              value={form.amount}
              onChange={(e) => setForm((prev) => ({ ...prev, amount: e.target.value }))}
            />
          </div>
          <div>
            <Label>Ngày *</Label>
            <Input
              type="date"
              value={form.date}
              onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
            />
          </div>
          <div className="col-span-2">
            <Label>Ví *</Label>
            <Select
              value={form.walletId}
              onChange={(e) => setForm((prev) => ({ ...prev, walletId: e.target.value }))}
            >
              {wallets.map((wallet) => (
                <option key={wallet.id} value={wallet.id}>
                  {wallet.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="col-span-2">
            <div className="mb-1 flex items-center justify-between gap-2">
              <Label className="mb-0">Danh mục</Label>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setCategoryFormOpen((open) => !open)}
              >
                + Thêm danh mục
              </Button>
            </div>
            <Select
              value={form.categoryId}
              onChange={(e) => setForm((prev) => ({ ...prev, categoryId: e.target.value }))}
            >
              <option value="">— Không chọn —</option>
              {filteredCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
            {categoryFormOpen ? (
              <div className="mt-2 flex gap-2 rounded-lg border border-blue-100 bg-blue-50/60 p-2.5">
                <div className="flex-1">
                  <Input
                    value={categoryName}
                    onChange={(e) => setCategoryName(e.target.value)}
                    placeholder={`Tên danh mục ${form.type === "income" ? "thu" : "chi"}`}
                  />
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  loading={creatingCategory}
                  disabled={creatingCategory}
                  onClick={addCategory}
                >
                  Thêm
                </Button>
              </div>
            ) : null}
          </div>
          <div className="col-span-2">
            <Label>Mô tả</Label>
            <Input
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="VD: Mua bóng đèn hành lang..."
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" disabled={saving} loading={saving}>
            Lưu giao dịch
          </Button>
        </div>
      </form>
    </div>
  );
}
