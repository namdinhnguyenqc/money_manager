"use client";

import React, { useEffect, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Bell, Clock, Lock, Plus, Receipt, RefreshCw, RotateCcw, Save, ShieldAlert, Trash2, Wifi, Zap } from "lucide-react";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import ConfirmDialog from "@/components/ops/ConfirmDialog";
import { apiGet, apiPost, apiPatch, apiDelete } from "@/utils/apiClient";
import { PRODUCTION_API_URL } from "@/lib/apiUrl";
import {
  PaymentChannel,
  ServiceConfig,
  TransactionCategory,
  createCategory,
  createPaymentChannel,
  deleteCategory,
  disablePaymentChannel,
  formatMoney,
  loadCategories,
  loadPaymentChannels,
  updatePaymentChannel,
} from "@/lib/rentalOps";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Input, { Label, Select } from "@/components/ui/Input";
import Switch from "@/components/ui/Switch";
import Card from "@/components/ui/Card";
import PageHeader from "@/components/ui/PageHeader";
import FilterToolbar from "@/components/ui/FilterToolbar";
import PageContainer from "@/components/ui/PageContainer";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import {
  FixedMonthlyCostItem,
  FixedMonthlyCostKind,
  MONTHLY_COST_KEYS,
  MONTHLY_COST_UPDATED_EVENT,
  evaluateMonthlyCostStatus,
  parseMonthlyCostConfig,
} from "@/lib/monthlyCosts";
import type { NewPaymentChannelState } from "@/components/owner/settings/SepayLogsTab";

function SettingsTabLoader({ label }: { label: string }) {
  return (
    <div className="py-16 text-center">
      <RefreshCw className="mx-auto mb-3 animate-spin text-slate-400" size={24} />
      <span className="text-xs font-medium text-slate-500">{label}</span>
    </div>
  );
}

const SepayLogsTab = dynamic(() => import("@/components/owner/settings/SepayLogsTab"), {
  ssr: false,
  loading: () => <SettingsTabLoader label="Đang tải cấu hình SePay & đối soát..." />,
});

const ZaloSettingsTab = dynamic(() => import("@/components/owner/settings/ZaloSettingsTab"), {
  ssr: false,
  loading: () => <SettingsTabLoader label="Đang tải cấu hình Zalo..." />,
});

const PricingServicesTab = dynamic(() => import("@/components/owner/settings/PricingServicesTab"), {
  ssr: false,
  loading: () => <SettingsTabLoader label="Đang tải bảng giá dịch vụ..." />,
});

const WalletsExtensionTab = dynamic(() => import("@/components/owner/settings/WalletsExtensionTab"), {
  ssr: false,
  loading: () => <SettingsTabLoader label="Đang tải quản lý ví tiền..." />,
});

const CategoriesTab = dynamic(() => import("@/components/owner/settings/CategoriesTab"), {
  ssr: false,
  loading: () => <SettingsTabLoader label="Đang tải danh mục thu chi..." />,
});

type SettingItem = { key: string; value: any; type: string; category: string };

export default function OwnerSettingsPage() {
  const queryClient = useQueryClient();
  const {
    subscribed,
    loading: pushLoading,
    isSupported: pushSupported,
    subscribe: subscribePush,
    unsubscribe: unsubscribePush,
  } = usePushNotifications();
  const router = useRouter();
  const searchParams = useSearchParams();
  const normalizeTab = (t: string | null) => (!t || t === "sepay" ? "sepay-logs" : t);
  const tabParam = normalizeTab(searchParams.get("tab"));
  const [activeTab, setActiveTab] = useState(tabParam);

  const settingsTabs = [
    { value: "sepay-logs", label: "Kết nối SePay" },
    { value: "zalo", label: "Kết nối Zalo" },
    { value: "pricing", label: "Bảng giá dịch vụ" },
    { value: "monthly-costs", label: "Chốt chi phí tháng" },
    { value: "overdue", label: "Hạn thanh toán" },
    { value: "categories", label: "Danh mục thu chi" },
    { value: "extension", label: "Ví & Dòng tiền" },
    { value: "notifications", label: "Thông báo" },
  ];

  const switchTab = (tab: string) => {
    setActiveTab(tab);
    router.replace(`/owner/settings?tab=${encodeURIComponent(tab)}`);
  };

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t) setActiveTab(normalizeTab(t));
  }, [searchParams]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<Record<string, SettingItem>>({});
  const [services, setServices] = useState<any[]>([]);
  const [showAddService, setShowAddService] = useState(false);
  const [newService, setNewService] = useState({ name: "", type: "metered", unitPrice: 0, unitPriceAc: 0, unit: "" });
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [editingService, setEditingService] = useState<any>({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmAction, setConfirmAction] = useState<{ title: string; description: string; onConfirm: () => void } | null>(null);

  // Extension states (Wallets & Payment Channels)
  const [wallets, setWallets] = useState<any[]>([]);
  const [newWallet, setNewWallet] = useState({ name: "", type: "personal" });
  const [savingExtension, setSavingExtension] = useState(false);
  const [paymentChannels, setPaymentChannels] = useState<PaymentChannel[]>([]);
  const [newPaymentChannel, setNewPaymentChannel] = useState<NewPaymentChannelState>({
    displayName: "SePay tự động",
    provider: "sepay",
    bankId: "970436",
    accountNo: "",
    accountName: "",
    walletId: "",
    autoReconcileEnabled: true,
    isDefault: true,
  });

  // SePay Webhook Events logs state
  const [sepayEvents, setSepayEvents] = useState<any[]>([]);
  const [loadingSepayEvents, setLoadingSepayEvents] = useState(false);
  const [sepayEventsError, setSepayEventsError] = useState("");
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);
  const [ownerId, setOwnerId] = useState("");

  // Category states
  const [categories, setCategories] = useState<TransactionCategory[]>([]);
  const [activeCategoryTab, setActiveCategoryTab] = useState<"income" | "expense">("income");
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [categoryForm, setCategoryForm] = useState({ name: "", icon: "💰", color: "#6366f1", walletId: "" });
  const [confirmDeleteCategoryId, setConfirmDeleteCategoryId] = useState<string | null>(null);
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);

  const fetchSepayEvents = async () => {
    setLoadingSepayEvents(true);
    setSepayEventsError("");
    try {
      const res = await apiGet<any>("/owner/sepay/events");
      setSepayEvents(res?.data || []);
    } catch (err: any) {
      setSepayEventsError(err?.message || "Không thể tải lịch sử giao dịch SePay.");
    } finally {
      setLoadingSepayEvents(false);
    }
  };

  const handleReprocessEvent = async (eventId: string) => {
    setReprocessingId(eventId);
    try {
      await apiPost(`/owner/sepay/events/${eventId}/reprocess`, {});
      await fetchSepayEvents();
    } catch (err: any) {
      setError(err?.message || "Thử lại đối soát thất bại.");
    } finally {
      setReprocessingId(null);
    }
  };

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [settingsRes, servicesRes, walletsRes, channelsRes, profileRes, categoriesRes] = await Promise.all([
        apiGet<any>("/owner/settings"),
        apiGet<any>("/rental/services?activeOnly=0"),
        apiGet<any>("/wallets"),
        loadPaymentChannels(true),
        apiGet<any>("/me/profile"),
        loadCategories(),
      ]);
      const map: Record<string, SettingItem> = {};
      (settingsRes?.data || []).forEach((s: SettingItem) => {
        map[s.key] = s;
      });
      setSettings(map);
      setServices(servicesRes?.data || []);
      setWallets(walletsRes?.data || []);
      setCategories(categoriesRes || []);

      const user = profileRes?.data?.user || profileRes?.user || profileRes;
      if (user?.id) {
        setOwnerId(user.id);
      }

      setPaymentChannels(channelsRes || []);
    } catch (err: any) {
      setError(err?.message || "Lỗi tải cài đặt hệ thống.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlTab = params.get("tab");
      if (urlTab) {
        setActiveTab(urlTab);
      }
    }
  }, []);

  useEffect(() => {
    if (activeTab === "sepay-logs") {
      fetchSepayEvents();
    }
  }, [activeTab]);

  const handleChange = (key: string, value: any, type: string, category: string) => {
    setSettings((prev) => ({
      ...prev,
      [key]: { key, value, type, category },
    }));
  };

  const getValue = (key: string, fallback: any = "") => {
    return settings[key]?.value ?? fallback;
  };

  const getBooleanValue = (key: string, fallback: boolean) => {
    const value = getValue(key, fallback);
    if (typeof value === "boolean") return value;
    return String(value).trim().toLowerCase() === "true";
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      await apiPost<any>("/owner/settings", { settings: Object.values(settings) });
      await invalidateOwnerOpsQueries(queryClient);
      window.dispatchEvent(new Event(MONTHLY_COST_UPDATED_EVENT));
      setSuccess("Đã lưu cấu hình thành công!");
      setTimeout(() => setSuccess(""), 3000);
    } catch (err: any) {
      setError(err?.message || "Lỗi khi lưu cài đặt.");
    } finally {
      setSaving(false);
    }
  };

  const resetCategoryForm = () => {
    setCategoryForm({ name: "", icon: "💰", color: "#6366f1", walletId: wallets[0]?.id ?? "" });
    setCategoryFormOpen(false);
  };

  const handleCreateCategory = async () => {
    if (!categoryForm.name.trim()) {
      setError("Vui lòng nhập tên danh mục.");
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      await createCategory({
        name: categoryForm.name.trim(),
        icon: categoryForm.icon,
        color: categoryForm.color,
        type: activeCategoryTab,
        walletId: categoryForm.walletId || wallets[0]?.id,
      });
      const updated = await loadCategories();
      setCategories(updated);
      setSuccess("Đã thêm danh mục mới thành công!");
      resetCategoryForm();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err: any) {
      setError(err?.message || "Không thể tạo danh mục.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    setDeletingCategoryId(id);
    setError("");
    setSuccess("");
    try {
      await deleteCategory(id);
      const updated = await loadCategories();
      setCategories(updated);
      setSuccess("Đã xóa danh mục thành công.");
      setTimeout(() => setSuccess(""), 3000);
    } catch (err: any) {
      setError(err?.message || "Không thể xóa danh mục.");
    } finally {
      setDeletingCategoryId(null);
      setConfirmDeleteCategoryId(null);
    }
  };

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.type === activeCategoryTab),
    [categories, activeCategoryTab]
  );

  const handleToggleServiceStatus = async (service: ServiceConfig) => {
    try {
      await apiPatch(`/rental/services/${service.id}`, { active: !service.active });
      setSuccess(`Đã ${!service.active ? "kích hoạt" : "tạm ngưng"} dịch vụ ${service.name}.`);
      setTimeout(() => setSuccess(""), 3000);
      await invalidateOwnerOpsQueries(queryClient);
      load();
    } catch (err: any) {
      setError(err?.message || "Lỗi cập nhật trạng thái dịch vụ.");
    }
  };

  const handleDeleteService = (serviceId: string) => {
    setConfirmAction({
      title: "Xoá dịch vụ?",
      description: "Bạn có chắc chắn muốn xoá dịch vụ này?",
      onConfirm: async () => {
        setConfirmAction(null);
        try {
          await apiDelete(`/rental/services/${serviceId}`);
          setSuccess("Đã xoá dịch vụ.");
          setTimeout(() => setSuccess(""), 3000);
          await invalidateOwnerOpsQueries(queryClient);
          load();
        } catch (err: any) {
          setError(err?.message || "Không thể xoá dịch vụ.");
        }
      },
    });
  };

  const handleCreateService = async () => {
    if (!newService.name) return setError("Vui lòng nhập tên dịch vụ.");
    try {
      setSaving(true);
      await apiPost("/rental/services", {
        name: newService.name,
        type: newService.type,
        unitPrice: newService.unitPrice,
        unitPriceAc: newService.unitPriceAc || undefined,
        unit: newService.unit || undefined,
      });
      setSuccess("Đã thêm dịch vụ mới.");
      setTimeout(() => setSuccess(""), 3000);
      setShowAddService(false);
      setNewService({ name: "", type: "metered", unitPrice: 0, unitPriceAc: 0, unit: "" });
      await invalidateOwnerOpsQueries(queryClient);
      load();
    } catch (err: any) {
      setError(err?.message || "Lỗi khi thêm dịch vụ.");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateService = async () => {
    if (!editingServiceId || !editingService.name) return;
    try {
      setSaving(true);
      await apiPatch(`/rental/services/${editingServiceId}`, {
        name: editingService.name,
        type: editingService.type,
        unitPrice: editingService.unit_price,
        unitPriceAc: editingService.unit_price_ac || undefined,
        unit: editingService.unit || undefined,
        active: editingService.active,
      });
      setSuccess("Đã cập nhật dịch vụ.");
      setTimeout(() => setSuccess(""), 3000);
      setEditingServiceId(null);
      await invalidateOwnerOpsQueries(queryClient);
      load();
    } catch (err: any) {
      setError(err?.message || "Lỗi khi cập nhật dịch vụ.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWallet.name) return;
    try {
      setSavingExtension(true);
      await apiPost("/wallets", newWallet);
      setNewWallet({ name: "", type: "personal" });
      setSuccess("Đã tạo ví mới.");
      await invalidateOwnerOpsQueries(queryClient);
      load();
    } catch (err: any) {
      setError(err.message || "Không tạo được ví.");
    } finally {
      setSavingExtension(false);
    }
  };

  const handleDeleteWallet = (id: string) => {
    setConfirmAction({
      title: "Xoá ví?",
      description: "Bạn có chắc chắn muốn xoá ví này?",
      onConfirm: async () => {
        setConfirmAction(null);
        try {
          setSavingExtension(true);
          await apiDelete(`/wallets/${id}`);
          setSuccess("Đã xoá ví.");
          await invalidateOwnerOpsQueries(queryClient);
          load();
        } catch (err: any) {
          setError(err.message || "Không xoá được ví.");
        } finally {
          setSavingExtension(false);
        }
      },
    });
  };

  const bootstrapWallets = async () => {
    try {
      setSavingExtension(true);
      const DEFAULT_WALLETS = [
        { name: "Ví cá nhân", type: "personal" },
        { name: "Quỹ nhà trọ", type: "rental" },
        { name: "Vốn nhập hàng", type: "trading" },
      ];
      const existingTypes = new Set(wallets.map((w) => w.type));
      const missing = DEFAULT_WALLETS.filter((w) => !existingTypes.has(w.type));

      for (const wallet of missing) {
        await apiPost("/wallets", wallet);
      }
      setSuccess("Đã khởi tạo bộ ví mặc định.");
      await invalidateOwnerOpsQueries(queryClient);
      load();
    } catch (err: any) {
      setError(err.message || "Không tạo được bộ ví mặc định.");
    } finally {
      setSavingExtension(false);
    }
  };

  const handleCreatePaymentChannel = async () => {
    if (!newPaymentChannel.displayName || !newPaymentChannel.accountNo || !newPaymentChannel.accountName) {
      setError("Vui lòng nhập đủ tên kênh, số tài khoản và tên chủ tài khoản.");
      return;
    }
    try {
      setSavingExtension(true);
      await createPaymentChannel({
        displayName: newPaymentChannel.displayName,
        provider: newPaymentChannel.provider,
        bankId: newPaymentChannel.bankId,
        accountNo: newPaymentChannel.accountNo,
        accountName: newPaymentChannel.accountName,
        walletId: newPaymentChannel.walletId || null,
        autoReconcileEnabled: newPaymentChannel.autoReconcileEnabled,
        isDefault: newPaymentChannel.isDefault,
        enabled: true,
      });
      setSuccess("Đã tạo kênh thanh toán.");
      setNewPaymentChannel((prev) => ({ ...prev, accountNo: "", accountName: "" }));
      await invalidateOwnerOpsQueries(queryClient);
      load();
    } catch (err: any) {
      setError(err.message || "Không tạo được kênh thanh toán.");
    } finally {
      setSavingExtension(false);
    }
  };

  const handleTogglePaymentChannel = async (channel: PaymentChannel) => {
    try {
      setSavingExtension(true);
      await updatePaymentChannel(channel.id, {
        enabled: !channel.enabled,
        displayName: channel.displayName || channel.display_name || "Kênh thanh toán",
      });
      setSuccess("Đã cập nhật kênh thanh toán.");
      await invalidateOwnerOpsQueries(queryClient);
      load();
    } catch (err: any) {
      setError(err.message || "Không cập nhật được kênh thanh toán.");
    } finally {
      setSavingExtension(false);
    }
  };

  const handleSetDefaultPaymentChannel = async (channel: PaymentChannel) => {
    try {
      setSavingExtension(true);
      await updatePaymentChannel(channel.id, {
        isDefault: !(channel.isDefault || channel.is_default),
      });
      setSuccess((channel.isDefault || channel.is_default) ? "Đã bỏ kênh mặc định." : "Đã đặt kênh mặc định.");
      await invalidateOwnerOpsQueries(queryClient);
      load();
    } catch (err: any) {
      setError(err.message || "Không cập nhật được kênh thanh toán.");
    } finally {
      setSavingExtension(false);
    }
  };

  const handleDeletePaymentChannel = (channel: PaymentChannel) => {
    setConfirmAction({
      title: "Xoá kênh SePay?",
      description: "Xóa vĩnh viễn kênh SePay này? Hành động không thể hoàn tác.",
      onConfirm: async () => {
        setConfirmAction(null);
        try {
          setSavingExtension(true);
          await disablePaymentChannel(channel.id);
          setSuccess("Đã xóa kênh SePay.");
          await invalidateOwnerOpsQueries(queryClient);
          load();
        } catch (err: any) {
          setError(err.message || "Không xóa được kênh SePay.");
        } finally {
          setSavingExtension(false);
        }
      },
    });
  };

  const sepayWebhookUrl = ownerId
    ? `${PRODUCTION_API_URL}/webhooks/sepay?user_id=${ownerId}`
    : `${PRODUCTION_API_URL}/webhooks/sepay`;
  const sepayChannels = paymentChannels.filter((channel) => channel.provider === "sepay");
  const autoReconcileCount = sepayChannels.filter(
    (channel) => channel.autoReconcileEnabled || channel.auto_reconcile_enabled
  ).length;
  const unresolvedSepayEvents = sepayEvents.filter((event) =>
    ["pending_wallet", "unmatched", "error"].includes(event.status)
  ).length;

  return (
    <PageContainer width="default" className="pb-12">
      <PageHeader
        title="Cài đặt hệ thống"
        description="Quản lý đối soát tự động SePay, kết nối Zalo, bảng giá dịch vụ và cấu hình vận hành."
      />

      <FilterToolbar
        ariaLabel="Chọn mục cài đặt"
        tabs={settingsTabs}
        activeTab={activeTab}
        onTabChange={switchTab}
      />

      {(error || success) && (
        <div
          role={error ? "alert" : "status"}
          aria-live="polite"
          className={`mb-4 rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2.5 border ${
            error
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          <div className={`w-2 h-2 rounded-full ${error ? "bg-red-500" : "bg-emerald-500"}`} />
          <span className="flex-1">{error || success}</span>
        </div>
      )}

      {loading ? (
        <div className="py-20 text-center">
          <RefreshCw className="animate-spin mx-auto text-slate-400 mb-3" size={28} />
          <span className="text-xs font-medium text-slate-500">Đang tải cấu hình hệ thống...</span>
        </div>
      ) : (
        <div className="w-full">
          <Card className="w-full min-w-0 p-4 sm:p-6">
            <div key={activeTab} className="w-full">
              {activeTab === "monthly-costs" && (() => {
                const mcConfig = parseMonthlyCostConfig(Object.values(settings));
                const mcStatus = evaluateMonthlyCostStatus(mcConfig);
                const fixedTotal = mcConfig.fixedItems
                  .filter((item) => item.enabled)
                  .reduce((sum, item) => sum + Math.max(0, Number(item.amount) || 0), 0);

                const setFixedItems = (nextItems: FixedMonthlyCostItem[]) => {
                  handleChange(
                    MONTHLY_COST_KEYS.fixedItems,
                    JSON.stringify(nextItems),
                    "string",
                    "monthly_costs",
                  );
                };

                const updateFixedItem = (id: string, patch: Partial<FixedMonthlyCostItem>) => {
                  setFixedItems(
                    mcConfig.fixedItems.map((item) => (item.id === id ? { ...item, ...patch } : item)),
                  );
                };

                const removeFixedItem = (id: string) => {
                  setFixedItems(mcConfig.fixedItems.filter((item) => item.id !== id));
                };

                const addFixedItem = (preset?: { name: string; kind: FixedMonthlyCostKind; amount: number }) => {
                  setFixedItems([
                    ...mcConfig.fixedItems,
                    {
                      id: `fixed-${Date.now()}-${mcConfig.fixedItems.length}`,
                      name: preset?.name ?? "",
                      kind: preset?.kind ?? "other",
                      amount: preset?.amount ?? 0,
                      enabled: true,
                    },
                  ]);
                };

                const renderFixedIcon = (kind: FixedMonthlyCostKind) => {
                  if (kind === "wifi") return <Wifi size={15} className="text-indigo-600" />;
                  if (kind === "trash") return <Trash2 size={15} className="text-emerald-600" />;
                  if (kind === "police") return <ShieldAlert size={15} className="text-rose-600" />;
                  return <Receipt size={15} className="text-blue-600" />;
                };

                const handleResetCurrentPeriod = async () => {
                  const filtered = mcConfig.completedPeriods.filter((p) => p !== mcStatus.periodKey);
                  const nextSettings = {
                    ...settings,
                    [MONTHLY_COST_KEYS.enabled]: { key: MONTHLY_COST_KEYS.enabled, value: true, type: "boolean", category: "monthly_costs" },
                    [MONTHLY_COST_KEYS.lockEnabled]: { key: MONTHLY_COST_KEYS.lockEnabled, value: true, type: "boolean", category: "monthly_costs" },
                    [MONTHLY_COST_KEYS.completedPeriods]: {
                      key: MONTHLY_COST_KEYS.completedPeriods,
                      value: JSON.stringify(filtered),
                      type: "string",
                      category: "monthly_costs",
                    },
                  };
                  setSettings(nextSettings);
                  setSaving(true);
                  setError("");
                  setSuccess("");
                  try {
                    await apiPost<any>("/owner/settings", { settings: Object.values(nextSettings) });
                    await invalidateOwnerOpsQueries(queryClient);
                    window.dispatchEvent(new Event(MONTHLY_COST_UPDATED_EVENT));
                    setSuccess(`Đã đặt lại trạng thái kỳ ${mcStatus.periodLabel} sang chưa chốt để kiểm tra ping & khóa thao tác.`);
                    setTimeout(() => setSuccess(""), 4000);
                  } catch (err: any) {
                    setError(err?.message || "Không thể đặt lại trạng thái kỳ này.");
                  } finally {
                    setSaving(false);
                  }
                };

                return (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50">
                          <Lock size={18} className="text-blue-600" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-base font-semibold text-slate-900">
                            Nhắc & Khóa chốt chi phí vận hành hằng tháng
                          </h3>
                          <p className="text-xs text-slate-500">
                            Tự động ping nhắc liên tục và khóa thao tác nếu quá ngày cấu hình mà chủ nhà chưa nhập điện, nước, wifi, rác và chi phí khác (công an, tạm trú...).
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        icon={<Save size={14} />}
                        onClick={handleSave}
                        disabled={saving}
                        loading={saving}
                        className="shrink-0"
                      >
                        Lưu cấu hình
                      </Button>
                    </div>

                    {/* Current Period Live Status Banner */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/75 p-4">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                          <span>Kỳ hiện tại: {mcStatus.periodLabel}</span>
                          {mcStatus.isCompleted ? (
                            <Badge variant="success">Đã chốt chi phí</Badge>
                          ) : mcStatus.isDue ? (
                            <Badge variant="danger">
                              {mcStatus.isLocked ? "Chưa chốt · Đang khóa & ping" : "Chưa chốt · Đang ping nhắc"}
                            </Badge>
                          ) : (
                            <Badge variant="neutral">Chưa tới ngày chốt (ngày {mcConfig.reminderDay})</Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-600">
                          {mcStatus.isCompleted
                            ? `Bạn đã nhập đủ chi phí vận hành kỳ ${mcStatus.periodLabel}. Hệ thống sẽ tự nhắc lại vào ngày ${mcConfig.reminderDay} tháng sau.`
                            : `Khi đến ngày ${mcConfig.reminderDay} hằng tháng mà chưa nhập, hệ thống nhắc nhập Điện EVN, Nước, Wifi, Rác và Chi khác (Công an, tạm trú...) để tính đúng lợi nhuận thực.`}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="soft-primary"
                          size="sm"
                          icon={<Zap size={14} />}
                          onClick={() => window.dispatchEvent(new Event("trocare-open-monthly-cost-modal"))}
                        >
                          Nhập chi phí {mcStatus.periodLabel}
                        </Button>
                        {mcStatus.isCompleted && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            icon={<RotateCcw size={14} />}
                            onClick={handleResetCurrentPeriod}
                            disabled={saving}
                          >
                            Mở lại khóa kỳ này
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Config Controls */}
                    <div className="grid gap-4 md:grid-cols-5">
                      <div className="space-y-4 rounded-xl border border-slate-200/90 bg-white p-4 md:col-span-2">
                        <div>
                          <Label htmlFor="monthly-cost-day">Ngày bắt đầu nhắc hằng tháng</Label>
                          <Select
                            id="monthly-cost-day"
                            value={String(mcConfig.reminderDay)}
                            onChange={(e) =>
                              handleChange(MONTHLY_COST_KEYS.reminderDay, Number(e.target.value), "number", "monthly_costs")
                            }
                          >
                            {Array.from({ length: 28 }, (_, idx) => idx + 1).map((day) => (
                              <option key={day} value={day}>
                                Ngày {day} hằng tháng
                              </option>
                            ))}
                          </Select>
                        </div>
                        <p className="text-xs leading-5 text-slate-500">
                          Ví dụ chọn <strong>Ngày 5</strong>: từ 00:00 ngày 5 hằng tháng, nếu chưa ghi nhận chi phí điện nước, wifi, rác, chi khác (công an...) cho tháng đó, hệ thống sẽ bật cảnh báo liên tục.
                        </p>
                      </div>

                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/90 bg-white md:col-span-3">
                        <div className="flex items-center justify-between gap-4 p-4">
                          <div className="space-y-0.5">
                            <div className="text-sm font-medium text-slate-900">Bật nhắc nhập chi phí vận hành hằng tháng</div>
                            <p className="text-xs text-slate-500">
                              Hiển thị ping đỏ trên chuông thông báo và thanh nhắc liên tục trên toàn bộ hệ thống.
                            </p>
                          </div>
                          <Switch
                            checked={mcConfig.enabled}
                            onChange={() =>
                              handleChange(MONTHLY_COST_KEYS.enabled, !mcConfig.enabled, "boolean", "monthly_costs")
                            }
                            ariaLabel="Bật nhắc nhập chi phí vận hành hằng tháng"
                            tone="primary"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-4 p-4">
                          <div className="space-y-0.5">
                            <div className="text-sm font-medium text-slate-900">Khóa thao tác cho đến khi nhập xong</div>
                            <p className="text-xs text-slate-500">
                              Khi quá ngày cấu hình, tự động hiện bảng chốt Điện, Nước, Wifi, Rác, Chi khác (Công an...) và chặn thao tác các trang khác cho đến khi lưu xong.
                            </p>
                          </div>
                          <Switch
                            checked={mcConfig.lockEnabled}
                            onChange={() =>
                              handleChange(MONTHLY_COST_KEYS.lockEnabled, !mcConfig.lockEnabled, "boolean", "monthly_costs")
                            }
                            disabled={!mcConfig.enabled}
                            ariaLabel="Khóa thao tác cho đến khi nhập xong chi phí"
                            tone="primary"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-4 p-4">
                          <div className="space-y-0.5">
                            <div className="text-sm font-medium text-slate-900">Phát âm thanh ping nhắc định kỳ (15 giây/lần)</div>
                            <p className="text-xs text-slate-500">
                              Phát tiếng chuông nhẹ khi đang mở trang quản trị mà chưa hoàn tất chốt chi phí tháng.
                            </p>
                          </div>
                          <Switch
                            checked={mcConfig.pingSound}
                            onChange={() =>
                              handleChange(MONTHLY_COST_KEYS.pingSound, !mcConfig.pingSound, "boolean", "monthly_costs")
                            }
                            disabled={!mcConfig.enabled}
                            ariaLabel="Bật âm thanh ping nhắc định kỳ"
                            tone="success"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Fixed Recurring Monthly Operating Costs Config */}
                    <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-3.5">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                            <span>Khoản chi vận hành cố định hằng tháng</span>
                            <Badge variant="primary">
                              Tổng cố định: {formatMoney(fixedTotal)}/tháng
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-500">
                            Cấu hình 1 lần các khoản cố định (Internet, Rác, Công an / tạm trú 400k, Vệ sinh chung...). Khi đến kỳ chốt tháng, hệ thống tự động điền sẵn — chủ trọ chỉ cần nhập thêm điện, nước.
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="soft-primary"
                          size="sm"
                          icon={<Plus size={14} />}
                          onClick={() => addFixedItem()}
                          className="shrink-0"
                        >
                          Thêm khoản cố định
                        </Button>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {mcConfig.fixedItems.length === 0 ? (
                          <div className="px-4 py-6 text-center text-xs text-slate-500">
                            Chưa có khoản chi cố định nào. Nhấn &ldquo;Thêm khoản cố định&rdquo; hoặc chọn nhanh bên dưới.
                          </div>
                        ) : (
                          mcConfig.fixedItems.map((item, idx) => (
                            <div
                              key={item.id}
                              className={`flex flex-wrap items-center gap-2.5 px-4 py-3 sm:flex-nowrap ${
                                item.enabled ? "bg-white" : "bg-slate-50/70 opacity-70"
                              }`}
                            >
                              <Switch
                                checked={item.enabled}
                                onChange={() => updateFixedItem(item.id, { enabled: !item.enabled })}
                                ariaLabel={`Bật hoặc tắt ${item.name || `khoản cố định ${idx + 1}`}`}
                                tone="primary"
                              />
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                                {renderFixedIcon(item.kind)}
                              </span>
                              <div className="min-w-[200px] flex-1">
                                <Input
                                  aria-label={`Tên khoản cố định ${idx + 1}`}
                                  placeholder="VD: Phí công an / tạm trú, Internet, Rác..."
                                  value={item.name}
                                  onChange={(e) => updateFixedItem(item.id, { name: e.target.value })}
                                />
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <div className="w-36">
                                  <Input
                                    aria-label={`Số tiền cố định ${idx + 1}`}
                                    type="number"
                                    min="0"
                                    step="any"
                                    placeholder="Số tiền"
                                    value={item.amount === 0 ? "" : String(item.amount)}
                                    onChange={(e) =>
                                      updateFixedItem(item.id, {
                                        amount: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className="text-right tabular-nums"
                                  />
                                </div>
                                <span className="text-xs text-slate-500 whitespace-nowrap">₫/tháng</span>
                              </div>
                              <Button
                                type="button"
                                variant="danger-ghost"
                                size="xs"
                                aria-label={`Xóa ${item.name || `khoản cố định ${idx + 1}`}`}
                                onClick={() => removeFixedItem(item.id)}
                                className="h-9 w-9 p-0 shrink-0"
                              >
                                <Trash2 size={15} />
                              </Button>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <span>Gợi ý thêm nhanh:</span>
                          {[
                            { name: "Phí Internet / Wifi", kind: "wifi" as const, amount: 350000 },
                            { name: "Phí Rác / Vệ sinh môi trường", kind: "trash" as const, amount: 120000 },
                            { name: "Phí công an / tạm trú", kind: "police" as const, amount: 400000 },
                            { name: "Vệ sinh hành lang chung", kind: "other" as const, amount: 200000 },
                            { name: "Bảo vệ / Camera an ninh", kind: "other" as const, amount: 300000 },
                          ]
                            .filter(
                              (preset) =>
                                !mcConfig.fixedItems.some(
                                  (existing) => existing.name.trim().toLowerCase() === preset.name.toLowerCase(),
                                ),
                            )
                            .map((preset) => (
                              <Button
                                key={preset.name}
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => addFixedItem(preset)}
                              >
                                + {preset.name} ({Math.round(preset.amount / 1000)}k)
                              </Button>
                            ))}
                        </div>
                        <span className="text-[11px] text-slate-500">
                          Nhấn <strong>Lưu cấu hình</strong> ở góc trên để áp dụng.
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {activeTab === "overdue" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-100 bg-amber-50">
                        <Clock size={18} className="text-amber-700" />
                      </div>
                      <div>
                        <h3 className="text-base font-semibold text-slate-900">Hạn thanh toán & Quá hạn</h3>
                        <p className="text-xs text-slate-500">
                          Thiết lập ngày đến hạn mặc định cho hóa đơn mới và quy tắc đánh dấu công nợ quá hạn.
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<Save size={14} />}
                      onClick={handleSave}
                      disabled={saving}
                      loading={saving}
                    >
                      Lưu cấu hình
                    </Button>
                  </div>

                  <div className="grid gap-4 md:grid-cols-5">
                    <div className="space-y-3 rounded-xl border border-slate-200/90 bg-white p-4 md:col-span-2">
                      <div>
                        <Label htmlFor="invoice-due-day">Ngày đến hạn thanh toán hằng tháng</Label>
                        <Select
                          id="invoice-due-day"
                          value={String(getValue("invoice_due_day", 5))}
                          onChange={(event) =>
                            handleChange("invoice_due_day", Number(event.target.value), "number", "overdue")
                          }
                        >
                          {Array.from({ length: 28 }, (_, index) => index + 1).map((day) => (
                            <option key={day} value={day}>
                              Ngày {day} hằng tháng
                            </option>
                          ))}
                        </Select>
                      </div>
                      <p className="text-xs leading-5 text-slate-500">
                        Ví dụ chọn <strong>Ngày 10</strong>: hóa đơn kỳ T8 có hạn <span className="tabular-nums">10/08</span>; từ ngày <span className="tabular-nums">11/08</span> nếu chưa thu đủ sẽ tự chuyển sang trạng thái <strong>Quá hạn</strong>.
                      </p>
                    </div>

                    <div className="space-y-2.5 rounded-xl border border-slate-300/80 bg-[#FFFEFB] p-4 text-xs text-slate-700 md:col-span-3">
                      <div className="font-semibold text-slate-900">Quy tắc phân loại công nợ tự động</div>
                      <div className="divide-y divide-slate-200/70">
                        <div className="flex items-start justify-between gap-3 py-2">
                          <div>
                            <span className="font-semibold text-slate-900">Chưa đến hạn</span>
                            <p className="mt-0.5 text-slate-500">
                              Hóa đơn còn số dư chưa thu nhưng ngày hiện tại chưa vượt qua ngày đến hạn.
                            </p>
                          </div>
                          <Badge variant="neutral">Đang chờ thu</Badge>
                        </div>
                        <div className="flex items-start justify-between gap-3 py-2">
                          <div>
                            <span className="font-semibold text-slate-900">Quá hạn thanh toán</span>
                            <p className="mt-0.5 text-slate-500">
                              Tự động cảnh báo trên Dashboard, bộ lọc Hóa đơn và kích hoạt mẫu tin nhắc nợ Zalo.
                            </p>
                          </div>
                          <Badge variant="danger">Quá hạn</Badge>
                        </div>
                        <div className="py-2 text-slate-500">
                          Lưu ý: Các hóa đơn đã phát hành trước đó giữ nguyên hạn thanh toán cũ để đảm bảo tính nhất quán chứng từ.
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "notifications" && (
                <div className="space-y-5">
                  <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-blue-100 bg-blue-50">
                      <Bell size={18} className="text-blue-600" />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">Thông báo hệ thống</h3>
                      <p className="text-xs text-slate-500">
                        Cấu hình nhận thông báo tức thời khi có giao dịch SePay gạch nợ tự động hoặc cảnh báo hợp đồng.
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/90 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
                      <div className="max-w-xl space-y-1">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          Thông báo đẩy trên trình duyệt (Web Push)
                          <Badge variant={subscribed ? "success" : "neutral"}>
                            {subscribed ? "Đang bật" : "Đang tắt"}
                          </Badge>
                        </div>
                        <p className="text-xs leading-5 text-slate-500">
                          Hiển thị thông báo ngay trên màn hình máy tính hoặc điện thoại khi khách chuyển khoản thành công qua mã QR hóa đơn / phiếu đặt cọc SePay.
                        </p>
                      </div>

                      {pushSupported ? (
                        <Switch
                          checked={subscribed}
                          onChange={subscribed ? unsubscribePush : subscribePush}
                          disabled={pushLoading}
                          ariaLabel="Bật hoặc tắt thông báo trình duyệt"
                          tone="success"
                        />
                      ) : (
                        <Badge variant="warning">Trình duyệt không hỗ trợ Web Push</Badge>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "zalo" && (
                <ZaloSettingsTab
                  saving={saving}
                  getValue={getValue}
                  getBooleanValue={getBooleanValue}
                  handleChange={handleChange}
                  handleSave={handleSave}
                />
              )}

              {activeTab === "sepay-logs" && (
                <SepayLogsTab
                  sepayChannels={sepayChannels}
                  autoReconcileCount={autoReconcileCount}
                  sepayEvents={sepayEvents}
                  unresolvedSepayEvents={unresolvedSepayEvents}
                  loadingSepayEvents={loadingSepayEvents}
                  sepayEventsError={sepayEventsError}
                  reprocessingId={reprocessingId}
                  wallets={wallets}
                  saving={saving}
                  savingExtension={savingExtension}
                  sepayWebhookUrl={sepayWebhookUrl}
                  newPaymentChannel={newPaymentChannel}
                  setNewPaymentChannel={setNewPaymentChannel}
                  getValue={getValue}
                  handleChange={handleChange}
                  handleSave={handleSave}
                  handleCreatePaymentChannel={handleCreatePaymentChannel}
                  handleSetDefaultPaymentChannel={handleSetDefaultPaymentChannel}
                  handleTogglePaymentChannel={handleTogglePaymentChannel}
                  handleDeletePaymentChannel={handleDeletePaymentChannel}
                  handleReprocessEvent={handleReprocessEvent}
                />
              )}

              {activeTab === "pricing" && (
                <PricingServicesTab
                  services={services}
                  saving={saving}
                  showAddService={showAddService}
                  setShowAddService={setShowAddService}
                  newService={newService}
                  setNewService={setNewService}
                  editingServiceId={editingServiceId}
                  setEditingServiceId={setEditingServiceId}
                  editingService={editingService}
                  setEditingService={setEditingService}
                  handleCreateService={handleCreateService}
                  handleUpdateService={handleUpdateService}
                  handleDeleteService={handleDeleteService}
                  handleToggleServiceStatus={handleToggleServiceStatus}
                />
              )}

              {activeTab === "extension" && (
                <WalletsExtensionTab
                  wallets={wallets}
                  newWallet={newWallet}
                  setNewWallet={setNewWallet}
                  savingExtension={savingExtension}
                  bootstrapWallets={bootstrapWallets}
                  handleCreateWallet={handleCreateWallet}
                  handleDeleteWallet={handleDeleteWallet}
                />
              )}

              {activeTab === "categories" && (
                <CategoriesTab
                  wallets={wallets}
                  visibleCategories={visibleCategories}
                  activeCategoryTab={activeCategoryTab}
                  setActiveCategoryTab={setActiveCategoryTab}
                  categoryFormOpen={categoryFormOpen}
                  setCategoryFormOpen={setCategoryFormOpen}
                  categoryForm={categoryForm}
                  setCategoryForm={setCategoryForm}
                  saving={saving}
                  confirmDeleteCategoryId={confirmDeleteCategoryId}
                  setConfirmDeleteCategoryId={setConfirmDeleteCategoryId}
                  deletingCategoryId={deletingCategoryId}
                  resetCategoryForm={resetCategoryForm}
                  handleCreateCategory={handleCreateCategory}
                  handleDeleteCategory={handleDeleteCategory}
                />
              )}
            </div>
          </Card>
        </div>
      )}

      {confirmAction && (
        <ConfirmDialog
          title={confirmAction.title}
          description={confirmAction.description}
          onConfirm={confirmAction.onConfirm}
          onCancel={() => setConfirmAction(null)}
        />
      )}
    </PageContainer>
  );
}
