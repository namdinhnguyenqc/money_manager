"use client";

import React, { useEffect, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Bell, Clock, RefreshCw, Save } from "lucide-react";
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
  loadCategories,
  loadPaymentChannels,
  updatePaymentChannel,
} from "@/lib/rentalOps";
import Button from "@/components/ui/Button";
import Switch from "@/components/ui/Switch";
import Card from "@/components/ui/Card";
import PageContainer from "@/components/ui/PageContainer";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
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
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab") || "sepay-logs";
  const [activeTab, setActiveTab] = useState(tabParam);

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t) setActiveTab(t);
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
    <PageContainer width="wide" className="animate-in fade-in duration-500 pb-16">
      {(error || success) && (
        <div
          role={error ? "alert" : "status"}
          aria-live="polite"
          className={`mb-6 rounded-xl p-4 text-sm font-semibold flex items-center gap-3 border shadow-sm transition-all animate-in slide-in-from-top-2 ${
            error
              ? "border-red-100 bg-red-50/70 text-red-700"
              : "border-emerald-100 bg-emerald-50/70 text-emerald-700"
          }`}
        >
          <div className={`w-2 h-2 rounded-full ${error ? "bg-red-500" : "bg-emerald-500"}`} />
          <span className="flex-1">{error || success}</span>
        </div>
      )}

      {loading ? (
        <div className="py-24 text-center">
          <RefreshCw className="animate-spin mx-auto text-slate-400 mb-3" size={32} />
          <span className="text-sm font-medium text-slate-500">Đang tải cấu hình hệ thống...</span>
        </div>
      ) : (
        <div className="w-full animate-in fade-in duration-300">
          <Card className="flex-1 w-full lg:w-auto min-w-0 p-6 sm:p-8 rounded-xl border border-slate-200/70 shadow-sm bg-white relative overflow-hidden transition-all duration-300">
            <div className="absolute top-0 right-0 w-64 h-64 bg-slate-100/30 rounded-full -mr-32 -mt-32 pointer-events-none blur-3xl" />

            <div key={activeTab} className="w-full h-full animate-fade-in">
              {activeTab === "overdue" && (
                <div className="space-y-6 animate-in fade-in duration-300">
                  <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center border border-amber-100">
                      <Clock size={20} className="text-amber-700" />
                    </div>
                    <div>
                      <h3 className="text-lg font-black text-slate-900 tracking-tight">Hạn thanh toán & quá hạn</h3>
                      <p className="text-xs text-slate-500 font-medium">
                        Thiết lập hạn mặc định cho hóa đơn mới. Qua hạn này, hóa đơn chưa đủ tiền sẽ được đánh dấu quá hạn.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
                    <label className="block max-w-sm space-y-2">
                      <span className="text-sm font-bold text-slate-800">Ngày đến hạn thanh toán mỗi tháng</span>
                      <select
                        value={String(getValue("invoice_due_day", 5))}
                        onChange={(event) => handleChange("invoice_due_day", Number(event.target.value), "number", "overdue")}
                        className="input"
                      >
                        {Array.from({ length: 28 }, (_, index) => index + 1).map((day) => (
                          <option key={day} value={day}>
                            Ngày {day} hằng tháng
                          </option>
                        ))}
                      </select>
                      <p className="text-xs leading-5 text-slate-500">
                        Ví dụ chọn ngày 10: hóa đơn mới của tháng 8 có hạn ngày 10/08; từ 11/08 nếu chưa thanh toán đủ sẽ là quá hạn.
                      </p>
                    </label>

                    <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-700 space-y-2">
                      <div className="font-bold text-slate-900">Cách hệ thống xử lý</div>
                      <p>• <strong>Chưa đến hạn:</strong> hóa đơn chưa thanh toán nhưng hôm nay chưa qua ngày đến hạn.</p>
                      <p>• <strong>Quá hạn:</strong> hóa đơn còn nợ và hôm nay sau ngày đến hạn. Dashboard, danh sách hóa đơn và nhắc nợ sẽ hiển thị đúng trạng thái này.</p>
                      <p>• Hạn thanh toán đã tạo trên từng hóa đơn được giữ nguyên; thay đổi này chỉ là mặc định cho hóa đơn tạo sau.</p>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      variant="primary"
                      icon={<Save size={14} />}
                      onClick={handleSave}
                      disabled={saving}
                      loading={saving}
                      className="bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl px-6"
                    >
                      Lưu cấu hình hạn thanh toán
                    </Button>
                  </div>
                </div>
              )}

              {activeTab === "notifications" && (
                <div className="space-y-6 animate-in fade-in duration-300">
                  <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center border border-blue-100">
                      <Bell size={20} className="text-blue-600" />
                    </div>
                    <div>
                      <h3 className="text-lg font-black text-slate-900 tracking-tight">Thông báo hệ thống</h3>
                      <p className="text-xs text-slate-500 font-medium">
                        Cấu hình nhận thông tin cảnh báo, nhắc nợ và giao dịch tự động.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                    <div className="flex items-center justify-between gap-4">
                      <div className="space-y-1">
                        <span className="text-sm font-bold text-slate-800 flex items-center gap-2">
                          Thông báo trình duyệt đẩy (Push Notifications)
                        </span>
                        <p className="text-xs text-slate-400 font-medium leading-relaxed max-w-xl">
                          Bật tính năng này để nhận thông báo tức thời ngay trên màn hình khi có sự kiện thanh toán hóa đơn, đối soát SePay thành công, hoặc các cảnh báo quan trọng từ TrọCare.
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
                        <span className="text-xs text-amber-600 font-bold bg-amber-50 px-3 py-2 rounded-xl border border-amber-100 shrink-0">
                          Trình duyệt không hỗ trợ thông báo đẩy
                        </span>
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
