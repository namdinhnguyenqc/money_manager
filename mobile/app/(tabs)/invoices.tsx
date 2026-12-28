/**
 * TrọCare Mobile — Invoices Screen (Cohesive Royal Blue Hero + Light/Dark Mode)
 * - Unified Royal Blue Hero Header with Month Switcher + Zalo + Excel + "+ Tạo"
 * - Overlapping 3-column financial KPI card (Tổng kỳ / Đã thu / Còn thiếu)
 * - Clean Search + Compact DropdownPickers + 1-tap "Thu tiền" on unpaid cards
 */

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  TextInput,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';
import StatusBadge from '@/components/ui/StatusBadge';
import DropdownPicker from '@/components/ui/DropdownPicker';
import EmptyState from '@/components/ui/EmptyState';
import DataErrorState from '@/components/ui/DataErrorState';
import BottomSheetModal from '@/components/ui/BottomSheetModal';
import PeriodStepper from '@/components/ui/PeriodStepper';
import { GradientProgressBar } from '@/components/ui/MercuryHeroCard';
import MercuryTopStage, { StageIconBtn, StagePrimaryBtn } from '@/components/ui/MercuryTopStage';
import { useBadgeStore } from '@/store/badgeStore';
import { ListItemSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { StaggerItem, TabScreenTransition } from '@/components/ui/Motion';
import { apiGet, apiPost, getAccessToken, getPersistentApiCache, peekApiCache } from '@/lib/api';
import { useAppResume } from '@/lib/appLifecycle';
import { useAuthStore } from '@/store/authStore';
import { useAppToast } from '@/components/ui/ToastProvider';
import {
  BoardingHouse,
  formatMoney,
  getDisplayInvoiceStatus,
  isInvoiceUnpaid,
  loadBoardingHouses,
  loadPendingBilling,
} from '@/lib/rentalOps';
import { logPerfEvent } from '@/lib/telemetry/appPerformance';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import Config from '@/constants/Config';

type FilterTab = 'all' | 'unpaid' | 'paid' | 'overdue' | 'draft';
const TABS: Array<{ key: FilterTab; label: string }> = [
  { key: 'all', label: 'Tất cả' },
  { key: 'overdue', label: 'Quá hạn' },
  { key: 'unpaid', label: 'Chưa thu' },
  { key: 'paid', label: 'Đã thu' },
  { key: 'draft', label: 'Nháp' },
];

function isInvoiceBeforePeriod(invoice: any, period: { month: number; year: number }): boolean {
  const invoiceYear = Number(invoice.year || 0);
  const invoiceMonth = Number(invoice.month || 0);
  return invoiceYear < period.year || (invoiceYear === period.year && invoiceMonth < period.month);
}

function isInvoiceBeforeCurrentMonth(invoice: any): boolean {
  const now = new Date();
  return isInvoiceBeforePeriod(invoice, { month: now.getMonth() + 1, year: now.getFullYear() });
}

function matchesStatus(
  invoice: any,
  filter: FilterTab,
  period: { month: number; year: number },
): boolean {
  if (filter === 'all') return true;
  const status = getDisplayInvoiceStatus(invoice, period);
  if (filter === 'paid') return status === 'paid' || status === 'merged_paid';
  if (filter === 'unpaid') return isInvoiceUnpaid(invoice);
  if (filter === 'overdue') return status === 'overdue';
  if (filter === 'draft') return status === 'draft';
  return false;
}

const ZALO_ROUND_SIZE = 5;

export default function InvoicesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    filter?: string;
    roomId?: string;
    contractId?: string;
    roomName?: string;
    tenantName?: string;
  }>();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const isDemo = useAuthStore((s) => s.isDemo);
  const { showToast, showSuccess, showError } = useAppToast();

  const [invoices, setInvoices] = useState<any[]>([]);
  const [houses, setHouses] = useState<BoardingHouse[]>([]);
  const [selectedHouseId, setSelectedHouseId] = useState<string>('all');
  const [scopedRoom, setScopedRoom] = useState<{
    id: string;
    contractId?: string;
    roomName?: string;
    tenantName?: string;
  } | null>(() =>
    params.roomId
      ? {
          id: String(params.roomId),
          contractId: params.contractId ? String(params.contractId) : undefined,
          roomName: params.roomName ? String(params.roomName) : undefined,
          tenantName: params.tenantName ? String(params.tenantName) : undefined,
        }
      : null,
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [showExportOptions, setShowExportOptions] = useState(false);
  const [showCreateOptions, setShowCreateOptions] = useState(false);
  const [showMoreSheet, setShowMoreSheet] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const setOverdueInvoiceCount = useBadgeStore((s) => s.setOverdueInvoiceCount);
  const [activeTab, setActiveTab] = useState<FilterTab>(() => {
    const f = String(params.filter || '').toLowerCase();
    return (['all', 'unpaid', 'paid', 'overdue', 'draft'].includes(f) ? f : 'all') as FilterTab;
  });

  useEffect(() => {
    const f = String(params.filter || '').toLowerCase();
    if (['all', 'unpaid', 'paid', 'overdue', 'draft'].includes(f)) {
      setActiveTab(f as FilterTab);
    }
  }, [params.filter]);

  useEffect(() => {
    if (params.roomId) {
      setScopedRoom({
        id: String(params.roomId),
        contractId: params.contractId ? String(params.contractId) : undefined,
        roomName: params.roomName ? String(params.roomName) : undefined,
        tenantName: params.tenantName ? String(params.tenantName) : undefined,
      });
      setActiveTab('all');
      setSearchQuery('');
      setSearchOpen(false);
    } else {
      setScopedRoom(null);
    }
  }, [params.roomId, params.contractId, params.roomName, params.tenantName]);

  const clearRoomScope = useCallback(() => {
    setScopedRoom(null);
    router.setParams({ roomId: '', contractId: '', roomName: '', tenantName: '' } as any);
  }, [router]);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingCount, setPendingCount] = useState(0);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [selectingForZalo, setSelectingForZalo] = useState(false);
  const [zaloSending, setZaloSending] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState(() => {
    const today = new Date();
    return { month: today.getMonth() + 1, year: today.getFullYear() };
  });
  const [revalidating, setRevalidating] = useState(false);

  const cardShadow = useMemo(
    () =>
      isDark
        ? { borderWidth: 1, borderColor: colors.border }
        : Platform.select({
            web: { boxShadow: '0 2px 10px rgba(7, 22, 51, 0.055)' } as any,
            ios: {
              shadowColor: '#071633',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.055,
              shadowRadius: 8,
            },
            android: { elevation: 2 },
          }),
    [isDark, colors.border],
  );

  const exportInvoicesToExcelMobile = async (months: string, selectedPeriodLabel: string) => {
    try {
      setExporting(true);
      const token = await getAccessToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const buildingParam =
        selectedHouseId !== 'all' ? `&buildingId=${encodeURIComponent(selectedHouseId)}` : '';
      const url = `${Config.API_URL}/invoices/export-excel?months=${encodeURIComponent(months)}${buildingParam}`;
      const filename = `Hoa_don_${selectedPeriodLabel.replace(/[\/\s]/g, '_')}.xlsx`;
      if (!FileSystem.documentDirectory) {
        throw new Error('Thiết bị không có thư mục lưu tệp khả dụng.');
      }
      const fileUri = `${FileSystem.documentDirectory}${filename}`;
      const downloadRes = await FileSystem.downloadAsync(url, fileUri, { headers });
      if (downloadRes.status !== 200) {
        throw new Error(`Máy chủ trả về mã ${downloadRes.status}`);
      }
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloadRes.uri, {
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          dialogTitle: `Xuất hóa đơn ${selectedPeriodLabel}`,
          UTI: 'com.microsoft.excel.xlsx',
        });
      } else {
        showSuccess(`Tải thành công. Tệp lưu tại: ${downloadRes.uri}`);
      }
    } catch (err: any) {
      showError(`Xuất file Excel thất bại: ${err?.message || err}`);
    } finally {
      setExporting(false);
    }
  };

  const exportPeriod = (range: 1 | 3 | 6) => {
    setShowExportOptions(false);
    const periods = Array.from({ length: range }, (_, index) => {
      const date = new Date(selectedPeriod.year, selectedPeriod.month - 1 - index, 1);
      return `${date.getMonth() + 1}/${date.getFullYear()}`;
    });
    const label =
      range === 1
        ? `Tháng_${selectedPeriod.month}_${selectedPeriod.year}`
        : `Bao_cao_${range}_thang`;
    exportInvoicesToExcelMobile(periods.join(','), label);
  };

  const fetchData = useCallback(
    async (forceRefresh = false) => {
      const tab = 'invoices';
      logPerfEvent('SECONDARY_DATA_START', {
        tab,
        forceRefresh,
        month: selectedPeriod.month,
        year: selectedPeriod.year,
      });
      try {
        setLoadError('');
        const isScopedRoom = Boolean(scopedRoom?.id);
        const buildingQuery =
          !isScopedRoom && selectedHouseId !== 'all'
            ? `&buildingId=${encodeURIComponent(selectedHouseId)}`
            : '';
        const invoicePath = isScopedRoom
          ? `/invoices?roomId=${encodeURIComponent(scopedRoom!.id)}`
          : `/invoices?month=${selectedPeriod.month}&year=${selectedPeriod.year}&includeOverdueCarryover=true${buildingQuery}`;
        const memCached = !forceRefresh ? peekApiCache<any>(invoicePath) : null;
        if (memCached?.data) {
          setInvoices(memCached.data);
          setLoading(false);
          setRevalidating(true);
        } else if (!forceRefresh && !isScopedRoom) {
          const cached = await getPersistentApiCache<any>(invoicePath, 24 * 60 * 60 * 1000);
          if (cached?.data) {
            setInvoices(cached.data);
            setLoading(false);
            setRevalidating(true);
          } else if (invoices.length > 0) {
            setRevalidating(true);
          }
        } else {
          setRevalidating(true);
        }
        const [res, pending, bhList] = await Promise.all([
          apiGet<any>(invoicePath, { forceRefresh, persistCache: !isScopedRoom }),
          isScopedRoom
            ? Promise.resolve([])
            : loadPendingBilling(
                selectedPeriod.month,
                selectedPeriod.year,
                selectedHouseId !== 'all' ? selectedHouseId : undefined,
              ),
          houses.length === 0
            ? loadBoardingHouses({ silentError: true }).catch(() => [])
            : Promise.resolve(houses),
        ]);
        const rawItems = res?.data ?? [];
        const contractScopedItems =
          isScopedRoom && scopedRoom?.contractId
            ? rawItems.filter((inv: any) => String(inv.contract_id || '') === scopedRoom.contractId)
            : rawItems;
        const effectiveRawItems =
          isScopedRoom && scopedRoom?.contractId && contractScopedItems.length > 0
            ? contractScopedItems
            : rawItems;
        const items = isScopedRoom
          ? [...effectiveRawItems].sort(
              (a, b) =>
                Number(b.year || 0) * 12 +
                Number(b.month || 0) -
                (Number(a.year || 0) * 12 + Number(a.month || 0)),
            )
          : effectiveRawItems;
        setInvoices(items);
        setPendingCount(isScopedRoom ? 0 : pending?.length ?? 0);
        if (bhList.length > 0 && houses.length === 0) setHouses(bhList);
        logPerfEvent('TAB_DATA_READY_INVOICES', {
          success: true,
          itemCount: items.length,
          pendingCount: isScopedRoom ? 0 : pending?.length ?? 0,
        });
      } catch (e: any) {
        setLoadError(e?.message || 'Không thể tải danh sách hóa đơn.');
      } finally {
        setLoading(false);
        setRevalidating(false);
        setRefreshing(false);
      }
    },
    [selectedPeriod.month, selectedPeriod.year, selectedHouseId, scopedRoom?.id, scopedRoom?.contractId],
  );

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData]),
  );

  useAppResume(
    () => {
      void fetchData(true);
    },
    { minAwayMs: 5000 },
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchData(true);
  };

  const handlePrevMonth = () => {
    setSelectedPeriod((prev) => {
      let m = prev.month - 1;
      let y = prev.year;
      if (m < 1) {
        m = 12;
        y -= 1;
      }
      return { month: m, year: y };
    });
  };

  const handleNextMonth = () => {
    setSelectedPeriod((prev) => {
      let m = prev.month + 1;
      let y = prev.year;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      return { month: m, year: y };
    });
  };

  const currentReferencePeriod = useMemo(() => {
    const today = new Date();
    return { month: today.getMonth() + 1, year: today.getFullYear() };
  }, []);

  const effectiveStatusPeriod = scopedRoom ? currentReferencePeriod : selectedPeriod;

  const periodInvoices = useMemo(
    () =>
      scopedRoom
        ? invoices
        : invoices.filter((i) => {
            const matchPeriod =
              Number(i.month) === selectedPeriod.month && Number(i.year) === selectedPeriod.year;
            const carriedOverOverdue = isInvoiceBeforePeriod(i, selectedPeriod) && isInvoiceUnpaid(i);
            return matchPeriod || carriedOverOverdue;
          }),
    [invoices, selectedPeriod, scopedRoom],
  );

  const scopedDisplayLabel = useMemo(() => {
    if (!scopedRoom) return '';
    const first = invoices[0];
    const rName = scopedRoom.roomName || first?.room_name || '';
    const tName = scopedRoom.tenantName || first?.tenant_name || '';
    return [rName ? `Phòng ${rName}` : null, tName || null].filter(Boolean).join(' · ') || 'Phòng đang chọn';
  }, [scopedRoom, invoices]);

  const periodTotals = useMemo(() => {
    let billed = 0;
    let paid = 0;
    let unpaid = 0;
    let carryoverCount = 0;
    let carryoverAmount = 0;
    for (const inv of periodInvoices) {
      const total = Number(inv.total_amount || 0);
      const p = Math.min(total, Number(inv.paid_amount || 0));
      const isCarry = !scopedRoom && isInvoiceBeforePeriod(inv, selectedPeriod) && isInvoiceUnpaid(inv);
      billed += total;
      paid += p;
      if (isInvoiceUnpaid(inv)) {
        const rem = Math.max(0, total - Number(inv.paid_amount || 0));
        unpaid += rem;
        if (isCarry) {
          carryoverCount += 1;
          carryoverAmount += rem;
        }
      }
    }
    return { billed, paid, unpaid, carryoverCount, carryoverAmount };
  }, [periodInvoices, selectedPeriod, scopedRoom]);

  const filterCounts = useMemo(
    () =>
      TABS.reduce(
        (counts, tab) => ({
          ...counts,
          [tab.key]: periodInvoices.filter((invoice) =>
            matchesStatus(invoice, tab.key, effectiveStatusPeriod),
          ).length,
        }),
        {} as Record<FilterTab, number>,
      ),
    [periodInvoices, effectiveStatusPeriod],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodInvoices.filter((invoice) => {
      if (!matchesStatus(invoice, activeTab, effectiveStatusPeriod)) return false;
      if (!q) return true;
      const hay = `${invoice.room_name || ''} ${invoice.tenant_name || ''} t${invoice.month}/${invoice.year}`.toLowerCase();
      return hay.includes(q);
    });
  }, [periodInvoices, activeTab, effectiveStatusPeriod, searchQuery]);

  const overdueCarryCount = useMemo(
    () =>
      periodInvoices.filter((i) => getDisplayInvoiceStatus(i, effectiveStatusPeriod) === 'overdue').length,
    [periodInvoices, effectiveStatusPeriod],
  );

  useEffect(() => {
    if (!scopedRoom) {
      setOverdueInvoiceCount(overdueCarryCount);
    }
  }, [overdueCarryCount, setOverdueInvoiceCount, scopedRoom]);

  const exitZaloSelection = () => {
    setSelectingForZalo(false);
    setSelectedInvoiceIds([]);
  };

  const toggleInvoiceSelection = (invoiceId: string) => {
    setSelectedInvoiceIds((current) =>
      current.includes(invoiceId)
        ? current.filter((id) => id !== invoiceId)
        : [...current, invoiceId],
    );
  };

  const sendInvoicesViaZalo = async (invoiceIds: string[]) => {
    if (!invoiceIds.length || zaloSending) return;
    setZaloSending(true);
    try {
      const summary: any = {
        sent: [],
        paidSkipped: [],
        missingPhone: [],
        zaloNotFound: [],
        failed: [],
      };
      let queue = [...invoiceIds];
      while (queue.length > 0) {
        const round = queue.slice(0, ZALO_ROUND_SIZE);
        const response = await apiPost<any>(
          '/api/invoices/send-zalo-bulk?mode=sync',
          { invoiceIds: round },
          { timeoutMs: 70000 },
        );
        const part = response?.data ?? response;
        for (const key of ['sent', 'paidSkipped', 'missingPhone', 'zaloNotFound', 'failed']) {
          summary[key].push(...(part?.[key] ?? []));
        }
        const deferred: string[] = part?.deferred ?? [];
        if (deferred.length >= round.length) {
          throw new Error('Zalo phản hồi quá chậm. Vui lòng thử lại.');
        }
        queue = [...deferred, ...queue.slice(round.length)];
      }
      const sent = summary?.sent?.length ?? 0;
      const paidSkipped = summary?.paidSkipped?.length ?? 0;
      const missingPhone = summary?.missingPhone ?? [];
      const zaloNotFound = summary?.zaloNotFound ?? [];
      const failed = summary?.failed ?? [];
      const unresolved = [...missingPhone, ...zaloNotFound, ...failed];
      const headline = `Đã chọn ${invoiceIds.length} • Gửi thành công ${sent} • Bỏ qua đã đóng ${paidSkipped} • Thiếu SĐT ${missingPhone.length}`;

      if (sent > 0) showSuccess(headline, 'Đã gửi qua Zalo');
      else showToast(headline, 'warning', 'Chưa gửi được hóa đơn nào');

      if (unresolved.length) {
        const details = unresolved
          .slice(0, 8)
          .map((item: any) => `${item.roomName || 'Phòng'} · ${item.tenantName || 'Khách thuê'}${item.reason ? `: ${item.reason}` : ''}`)
          .join('\n');
        Alert.alert('Cần xử lý trước khi gửi lại', `${headline}\n\n${details}`);
      }
      exitZaloSelection();
    } catch (error: any) {
      showToast(error?.message || 'Không gửi được hóa đơn.', 'error', 'Gửi Zalo thất bại');
    } finally {
      setZaloSending(false);
    }
  };

  const handleQuickZaloRemind = async (invoice: any) => {
    if (remindingId) return;
    setRemindingId(String(invoice.id));
    try {
      await apiPost(`/api/invoices/${invoice.id}/send-reminder-zalo`, {});
      showSuccess(`Đã gửi tin nhắc thanh toán qua Zalo cho ${invoice.room_name || 'phòng'}.`, 'Đã nhắc Zalo');
    } catch (e: any) {
      showError(e?.message || 'Chưa gửi được tin nhắc Zalo. Kiểm tra kết nối Zalo.');
    } finally {
      setRemindingId(null);
    }
  };

  const topPad = isDemo ? 14 : Math.max(insets.top + 10, 18);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <MercuryTopStage title="Hóa đơn" />
        <View style={{ padding: 16, gap: 10 }}>
          {[1, 2, 3, 4].map((i) => (
            <ListItemSkeleton key={i} />
          ))}
        </View>
      </View>
    );
  }

  if (loadError && invoices.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <DataErrorState message={loadError} onRetry={() => fetchData(true)} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <TopLoadingBar visible={revalidating && !refreshing} />

      <TabScreenTransition style={styles.container}>
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          initialNumToRender={10}
          windowSize={7}
          maxToRenderPerBatch={10}
          updateCellsBatchingPeriod={50}
          onContentSizeChange={() =>
            logPerfEvent('LIST_RENDER_DONE', { screen: 'invoices', itemCount: filtered.length })
          }
          extraData={`${activeTab}-${selectedPeriod.month}-${selectedPeriod.year}-${overdueCarryCount}-${selectedInvoiceIds.length}-${isDark}-${scopedRoom?.id || 'all'}`}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View>
              {/* ─── Seamless Full-Bleed Obsidian-Indigo Top Stage ─── */}
              <MercuryTopStage
                title="Hóa đơn"
                right={
                  selectingForZalo ? (
                    <TouchableOpacity
                      style={styles.stageCancelPill}
                      onPress={exitZaloSelection}
                      disabled={zaloSending}
                      activeOpacity={0.76}
                      accessibilityRole="button"
                      accessibilityLabel="Hủy chọn gửi Zalo"
                    >
                      <AppIcon name="close" size={14} color="#FFFFFF" weight="bold" />
                      <Text style={styles.stageCancelText}>Hủy</Text>
                    </TouchableOpacity>
                  ) : (
                    <>
                      <StageIconBtn
                        icon={searchOpen || searchQuery ? 'close' : 'search-outline'}
                        active={searchOpen || Boolean(searchQuery)}
                        onPress={() => {
                          if (searchOpen || searchQuery) {
                            setSearchQuery('');
                            setSearchOpen(false);
                          } else {
                            setSearchOpen(true);
                          }
                        }}
                        accessibilityLabel="Tìm kiếm hóa đơn"
                      />
                      <StageIconBtn
                        icon="dots-three"
                        onPress={() => setShowMoreSheet(true)}
                        disabled={exporting || zaloSending}
                        accessibilityLabel="Tùy chọn hóa đơn"
                      />
                      <StagePrimaryBtn
                        label="Tạo"
                        onPress={() => setShowCreateOptions(true)}
                        accessibilityLabel="Tạo hóa đơn mới"
                      />
                    </>
                  )
                }
              >
                <View style={styles.heroCardTop}>
                  <Text style={styles.heroCardCaption} numberOfLines={1}>
                    {scopedRoom
                      ? `Tất cả hóa đơn · ${scopedDisplayLabel}`
                      : periodTotals.carryoverCount > 0
                      ? 'Tổng cần thu (gồm nợ cũ)'
                      : 'Tổng hóa đơn kỳ'}
                  </Text>
                  {scopedRoom ? (
                    <View style={styles.allPeriodsPill}>
                      <Text style={styles.allPeriodsPillText}>
                        Tất cả kỳ ({periodInvoices.length})
                      </Text>
                    </View>
                  ) : (
                    <PeriodStepper
                      variant="hero"
                      month={selectedPeriod.month}
                      year={selectedPeriod.year}
                      onPrev={handlePrevMonth}
                      onNext={handleNextMonth}
                    />
                  )}
                </View>
                <View style={styles.heroMainRow}>
                  <Text
                    style={styles.heroCardMain}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {formatMoney(periodTotals.billed)}
                  </Text>
                  <Text style={styles.heroCardPct}>
                    {periodTotals.billed > 0
                      ? `${Math.min(100, Math.round((periodTotals.paid / periodTotals.billed) * 100))}%`
                      : '0%'}
                  </Text>
                </View>
                <GradientProgressBar
                  percent={
                    periodTotals.billed > 0
                      ? Math.round((periodTotals.paid / periodTotals.billed) * 100)
                      : 0
                  }
                  height={5}
                  darkSurface
                  style={{ marginTop: 12 }}
                />
                <View style={styles.heroCardMetrics}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.heroMetricLabel}>Đã thu</Text>
                    <Text style={styles.heroMetricVal} numberOfLines={1}>
                      {formatMoney(periodTotals.paid)}
                    </Text>
                  </View>
                  <View style={styles.heroMetricSep} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.heroMetricLabel}>Còn thiếu</Text>
                    <Text
                      style={[
                        styles.heroMetricVal,
                        periodTotals.unpaid > 0 && { color: '#FCA5A5' },
                      ]}
                      numberOfLines={1}
                    >
                      {formatMoney(periodTotals.unpaid)}
                    </Text>
                  </View>
                </View>
                {periodTotals.carryoverCount > 0 ? (
                  <Text style={styles.heroCarryNote} numberOfLines={1}>
                    Gồm {periodTotals.carryoverCount} HĐ nợ kỳ trước ({formatMoney(periodTotals.carryoverAmount)}) chuyển sang
                  </Text>
                ) : null}
              </MercuryTopStage>

              {/* ─── Clean Body Controls (Scope Banner + Search + Underline Filter Tabs + Facility Picker) ─── */}
              <View style={styles.floatingBody}>
                {scopedRoom ? (
                  <View
                    style={[
                      styles.roomScopeBanner,
                      {
                        backgroundColor: colors.primarySoft,
                        borderColor: colors.primarySoftBorder,
                      },
                    ]}
                  >
                    <View style={[styles.roomScopeIcon, { backgroundColor: colors.primary }]}>
                      <AppIcon name="receipt-outline" size={15} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={[styles.roomScopeTitle, { color: colors.textPrimary }]}
                        numberOfLines={1}
                      >
                        {scopedDisplayLabel}
                      </Text>
                      <Text
                        style={[styles.roomScopeSub, { color: colors.textSecondary }]}
                        numberOfLines={1}
                      >
                        Hiển thị đầy đủ {periodInvoices.length} hóa đơn mọi kỳ
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={clearRoomScope}
                      activeOpacity={0.76}
                      style={[
                        styles.roomScopeClearBtn,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Xem hóa đơn tất cả phòng"
                    >
                      <Text style={[styles.roomScopeClearText, { color: colors.primary }]}>
                        Tất cả phòng
                      </Text>
                      <AppIcon name="close" size={13} color={colors.primary} weight="bold" />
                    </TouchableOpacity>
                  </View>
                ) : null}

                {searchOpen || searchQuery ? (
                  <View
                    style={[
                      styles.searchBox,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <AppIcon name="search-outline" size={16} color={colors.textMuted} />
                    <TextInput
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                      placeholder="Tìm theo phòng hoặc khách thuê..."
                      placeholderTextColor={colors.textMuted}
                      style={[styles.searchInput, { color: colors.textPrimary }]}
                      autoFocus={searchOpen}
                    />
                    {searchQuery ? (
                      <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
                        <AppIcon name="close-circle" size={17} color={colors.textMuted} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}

                {/* Crisp Architectural Underline Filter Tabs */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={[styles.underlineTabsScroll, { borderBottomColor: colors.border }]}
                  contentContainerStyle={styles.underlineTabsRow}
                >
                  {TABS.filter((t) => t.key !== 'draft' || filterCounts.draft > 0 || activeTab === 'draft').map((tab) => {
                    const active = activeTab === tab.key;
                    const count = filterCounts[tab.key] || 0;
                    const isOverdueTab = tab.key === 'overdue' && count > 0;
                    return (
                      <TouchableOpacity
                        key={tab.key}
                        style={[
                          styles.underlineTabBtn,
                          active && { borderBottomColor: isOverdueTab ? colors.danger : colors.primary },
                        ]}
                        onPress={() => setActiveTab(tab.key)}
                        activeOpacity={0.76}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        {isOverdueTab ? (
                          <View style={[styles.filterPillDot, { backgroundColor: colors.danger }]} />
                        ) : null}
                        <Text
                          style={[
                            styles.underlineTabText,
                            {
                              color: active
                                ? isOverdueTab
                                  ? colors.danger
                                  : colors.primary
                                : colors.textMuted,
                              fontFamily: active
                                ? Typography.fontFamily.bold
                                : Typography.fontFamily.medium,
                            },
                          ]}
                        >
                          {tab.label}
                        </Text>
                        <Text
                          style={[
                            styles.underlineTabCount,
                            { color: active ? colors.textSecondary : colors.textMuted },
                          ]}
                        >
                          {count}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {!scopedRoom && houses.length > 1 ? (
                  <View style={styles.scopeInlineRow}>
                    <DropdownPicker
                      title="Chọn cơ sở"
                      icon="building"
                      value={selectedHouseId}
                      defaultValue="all"
                      onChange={setSelectedHouseId}
                      options={[
                        { value: 'all', label: 'Tất cả cơ sở' },
                        ...houses.map((h) => ({ value: h.id, label: h.name })),
                      ]}
                      style={styles.compactHousePickerInline}
                    />
                  </View>
                ) : null}

                {selectingForZalo ? (
                  <View
                    style={[
                      styles.zaloSelectionBar,
                      { backgroundColor: colors.primarySoft, borderColor: colors.primarySoftBorder },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.zaloSelectionTitle, { color: colors.primaryDark }]}>
                        Chọn hóa đơn gửi Zalo
                      </Text>
                      <Text style={[styles.zaloSelectionCopy, { color: colors.textSecondary }]}>
                        Hóa đơn đã thanh toán sẽ tự bỏ qua.
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.selectAllBtn,
                        { backgroundColor: colors.surface, borderColor: colors.primarySoftBorder },
                      ]}
                      onPress={() =>
                        setSelectedInvoiceIds(
                          selectedInvoiceIds.length === filtered.length
                            ? []
                            : filtered.map((item) => item.id),
                        )
                      }
                    >
                      <Text style={[styles.selectAllText, { color: colors.primaryDark }]}>
                        {selectedInvoiceIds.length === filtered.length ? 'Bỏ chọn' : 'Chọn tất cả'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {pendingCount > 0 ? (
                  <TouchableOpacity
                    style={[
                      styles.alertBanner,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.primarySoftBorder,
                      },
                    ]}
                    onPress={() =>
                      router.push({
                        pathname: '/invoice/bulk',
                        params: { month: selectedPeriod.month, year: selectedPeriod.year },
                      })
                    }
                    activeOpacity={0.78}
                  >
                    <View style={[styles.alertIcon, { backgroundColor: colors.primarySoft }]}>
                      <AppIcon name="copy-outline" size={16} color={colors.primary} weight="duotone" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.alertTitle, { color: colors.textPrimary }]}>
                        {pendingCount} phòng chưa lập hóa đơn T{selectedPeriod.month}
                      </Text>
                      <Text style={[styles.alertSub, { color: colors.textMuted }]}>
                        Nhấn để tạo hàng loạt nhanh
                      </Text>
                    </View>
                    <View style={[styles.alertPillBlue, { backgroundColor: colors.primarySoft }]}>
                      <Text style={[styles.alertPillBlueText, { color: colors.primary }]}>
                        Lập ngay
                      </Text>
                    </View>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon="receipt-outline"
              title="Không có hóa đơn"
              description="Chưa có hóa đơn nào khớp bộ lọc kỳ này."
              actionLabel="Tạo hóa đơn mới"
              onAction={() => router.push('/invoice/new')}
            />
          }
          renderItem={({ item, index }) => {
            const status = getDisplayInvoiceStatus(item, effectiveStatusPeriod);
            const total = Number(item.total_amount || 0);
            const paid = Number(item.paid_amount || 0);
            const remaining = Math.max(0, total - paid);
            const unpaid = isInvoiceUnpaid(item) && remaining > 0;
            const carriedOverOverdue =
              !scopedRoom && isInvoiceBeforePeriod(item, selectedPeriod) && isInvoiceUnpaid(item);
            const periodOverdue =
              !carriedOverOverdue && isInvoiceBeforeCurrentMonth(item) && isInvoiceUnpaid(item);
            const isSelected = selectedInvoiceIds.includes(item.id);
            const amountColor =
              carriedOverOverdue || periodOverdue || status === 'overdue'
                ? colors.danger
                : colors.textPrimary;

            return (
              <StaggerItem index={index} style={styles.cardWrap}>
                <TouchableOpacity
                  style={[
                    styles.invoiceCard,
                    {
                      backgroundColor: isSelected ? colors.primarySoft : colors.surface,
                      borderWidth: isSelected ? 1.5 : isDark ? 1 : 0,
                      borderColor: isSelected ? colors.primary : colors.border,
                    },
                    !isSelected && cardShadow,
                  ]}
                  onPress={() =>
                    selectingForZalo
                      ? toggleInvoiceSelection(item.id)
                      : router.push(`/invoice/${item.id}`)
                  }
                  activeOpacity={0.76}
                >
                  <View style={styles.invoiceTop}>
                    <View
                      style={[
                        styles.roomBadge,
                        { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
                      ]}
                    >
                      <Text
                        style={[styles.roomBadgeText, { color: colors.textPrimary }]}
                        numberOfLines={1}
                      >
                        {item.room_name || 'Phòng'}
                      </Text>
                    </View>
                    <View style={styles.invoiceIdentity}>
                      <Text
                        numberOfLines={1}
                        style={[styles.tenantTitle, { color: colors.textPrimary }]}
                      >
                        {item.tenant_name || 'Khách thuê'}
                      </Text>
                      <Text numberOfLines={1} style={[styles.periodMeta, { color: colors.textMuted }]}>
                        Kỳ T{item.month}/{item.year}
                      </Text>
                    </View>
                    {selectingForZalo ? (
                      <View
                        style={[
                          styles.selectionCheckbox,
                          {
                            borderColor: isSelected ? colors.primary : colors.borderStrong,
                            backgroundColor: isSelected ? colors.primary : colors.surface,
                          },
                        ]}
                      >
                        {isSelected ? <AppIcon name="checkmark" size={14} color="#FFFFFF" /> : null}
                      </View>
                    ) : (
                      <StatusBadge status={status} type="invoice" />
                    )}
                  </View>

                  {unpaid && paid > 0 ? (
                    <View
                      style={[
                        styles.partialNotePill,
                        { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[styles.partialNoteText, { color: colors.textSecondary }]}>
                        Đã đóng {formatMoney(paid)} / {formatMoney(total)}
                      </Text>
                    </View>
                  ) : null}

                  {carriedOverOverdue || periodOverdue ? (
                    <Text
                      style={[
                        styles.overdueNote,
                        { color: colors.danger, backgroundColor: colors.dangerLight },
                      ]}
                    >
                      {carriedOverOverdue
                        ? `Nợ kỳ trước · chuyển sang T${selectedPeriod.month}/${selectedPeriod.year}`
                        : 'Đã quá hạn thanh toán'}
                    </Text>
                  ) : null}

                  <View style={[styles.invoiceBottom, { borderTopColor: colors.border }]}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <Text style={[styles.amountCaption, { color: colors.textMuted }]} numberOfLines={1}>
                        {unpaid ? 'Còn phải thu' : 'Tổng hóa đơn'}
                      </Text>
                      <Text style={[styles.amountVal, { color: amountColor }]}>
                        {formatMoney(unpaid ? remaining : total)}
                      </Text>
                    </View>

                    {!selectingForZalo && unpaid ? (
                      <View style={styles.unpaidCardActions}>
                        <TouchableOpacity
                          style={[
                            styles.quickRemindBtn,
                            {
                              width: 'auto',
                              paddingHorizontal: 11,
                              flexDirection: 'row',
                              gap: 4,
                              backgroundColor: colors.background,
                              borderWidth: 0,
                            },
                            remindingId === String(item.id) && styles.controlDisabled,
                          ]}
                          onPress={(e) => {
                            e.stopPropagation();
                            void handleQuickZaloRemind(item);
                          }}
                          disabled={Boolean(remindingId)}
                          activeOpacity={0.76}
                          accessibilityRole="button"
                          accessibilityLabel={`Nhắc Zalo ${item.room_name || ''}`}
                        >
                          <AppIcon name="message-circle" size={14} color={colors.textSecondary} />
                          <Text style={{ fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary }}>
                            Nhắc
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.quickCollectBtn,
                            {
                              backgroundColor: colors.ctaBg,
                            },
                          ]}
                          onPress={(e) => {
                            e.stopPropagation();
                            router.push(`/payment/new?invoice_id=${item.id}`);
                          }}
                          activeOpacity={0.78}
                          accessibilityRole="button"
                          accessibilityLabel={`Thu tiền ${item.room_name || ''}`}
                        >
                          <AppIcon name="money" size={14} color={colors.ctaText} weight="bold" />
                          <Text style={[styles.quickCollectText, { color: colors.ctaText, fontFamily: Typography.fontFamily.bold }]}>
                            Thu tiền
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View style={styles.viewDetailLink}>
                        <Text style={[styles.viewDetailText, { color: colors.textSecondary }]}>
                          Chi tiết
                        </Text>
                        <AppIcon name="chevron-forward" size={14} color={colors.textMuted} />
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
              </StaggerItem>
            );
          }}
        />
      </TabScreenTransition>

      {selectingForZalo ? (
        <View
          style={[
            styles.zaloActionFooter,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.zaloActionCount, { color: colors.textSecondary }]}>
            Đã chọn {selectedInvoiceIds.length} hóa đơn
          </Text>
          <TouchableOpacity
            style={[
              styles.sendZaloBulkButton,
              { backgroundColor: colors.primary },
              (!selectedInvoiceIds.length || zaloSending) && styles.controlDisabled,
            ]}
            disabled={!selectedInvoiceIds.length || zaloSending}
            onPress={() => sendInvoicesViaZalo(selectedInvoiceIds)}
          >
            <AppIcon name={zaloSending ? 'hourglass-outline' : 'send'} size={15} color="#FFFFFF" />
            <Text style={styles.sendZaloBulkText}>
              {zaloSending ? 'Đang gửi…' : 'Gửi qua Zalo'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <BottomSheetModal
        visible={showMoreSheet}
        title="Thao tác hóa đơn"
        subtitle={`Kỳ tháng ${selectedPeriod.month}/${selectedPeriod.year}`}
        onClose={() => setShowMoreSheet(false)}
      >
        <View style={{ gap: 10 }}>
          <ExportOption
            label="Gửi hóa đơn qua Zalo hàng loạt"
            icon="message-circle"
            onPress={() => {
              setShowMoreSheet(false);
              setSelectingForZalo(true);
            }}
          />
          <ExportOption
            label="Xuất báo cáo Excel (.xlsx)"
            icon="file-xls"
            onPress={() => {
              setShowMoreSheet(false);
              setShowExportOptions(true);
            }}
          />
        </View>
      </BottomSheetModal>

      <BottomSheetModal
        visible={showExportOptions}
        title="Xuất báo cáo Excel"
        subtitle="Chọn khoảng thời gian muốn xuất"
        onClose={() => setShowExportOptions(false)}
      >
        <View style={{ gap: 10 }}>
          <ExportOption
            label={`Tháng hiện tại (T${selectedPeriod.month}/${selectedPeriod.year})`}
            onPress={() => exportPeriod(1)}
          />
          <ExportOption label="3 tháng gần nhất" onPress={() => exportPeriod(3)} />
          <ExportOption label="6 tháng gần nhất" onPress={() => exportPeriod(6)} />
        </View>
      </BottomSheetModal>

      <BottomSheetModal
        visible={showCreateOptions}
        title="Tạo hóa đơn kỳ mới"
        subtitle={`Kỳ tháng ${selectedPeriod.month}/${selectedPeriod.year}`}
        onClose={() => setShowCreateOptions(false)}
      >
        <View style={{ gap: 10 }}>
          <ExportOption
            label={
              pendingCount > 0
                ? `Lập hàng loạt (${pendingCount} phòng chưa lập)`
                : 'Lập hóa đơn hàng loạt nhiều phòng'
            }
            icon="copy-outline"
            onPress={() => {
              setShowCreateOptions(false);
              router.push({
                pathname: '/invoice/bulk',
                params: { month: selectedPeriod.month, year: selectedPeriod.year },
              });
            }}
          />
          <ExportOption
            label="Lập hóa đơn lẻ cho 1 phòng"
            icon="receipt-outline"
            onPress={() => {
              setShowCreateOptions(false);
              router.push('/invoice/new');
            }}
          />
        </View>
      </BottomSheetModal>
    </View>
  );
}

function ExportOption({
  label,
  icon = 'document-text-outline',
  onPress,
}: {
  label: string;
  icon?: AppIconName;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      style={[styles.exportOption, { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }]}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
    >
      <View style={[styles.exportOptionIcon, { backgroundColor: colors.primarySoft }]}>
        <AppIcon name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={[styles.exportOptionText, { color: colors.textPrimary }]}>{label}</Text>
      <AppIcon name="chevron-forward" size={16} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { paddingBottom: 108 },
  controlDisabled: { opacity: 0.5 },

  // ─── Minimalist Apple / Stripe Header ───
  heroBand: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroTitle: {
    fontSize: 21,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.45,
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroOutlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  heroOutlineText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.semibold,
  },
  heroPrimaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  heroPrimaryText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: '#FFFFFF',
  },
  monthBar: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  periodHeroText: {
    fontSize: 14.5,
    fontFamily: Typography.fontFamily.bold,
    fontVariant: ['tabular-nums'],
  },

  cancelZaloPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 18,
  },
  cancelZaloText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.semibold,
  },
  compactControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroCardCaption: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.regular,
    color: 'rgba(255, 255, 255, 0.65)',
  },
  heroCardPct: {
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.medium,
    color: 'rgba(255, 255, 255, 0.88)',
    fontVariant: ['tabular-nums'],
  },
  heroMainRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
  },
  heroCardMain: {
    flex: 1,
    fontSize: 30,
    lineHeight: 36,
    fontFamily: Typography.fontFamily.medium,
    color: '#FFFFFF',
    letterSpacing: -0.9,
    fontVariant: ['tabular-nums'],
  },
  scopeInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  compactHousePickerInline: {
    height: 34,
    borderRadius: 17,
  },
  heroCardMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
  },
  heroMetricLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.regular,
    color: 'rgba(255, 255, 255, 0.56)',
  },
  heroMetricVal: {
    marginTop: 2,
    fontSize: 14.5,
    fontFamily: Typography.fontFamily.medium,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  heroMetricSep: {
    width: StyleSheet.hairlineWidth,
    height: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    marginHorizontal: 14,
  },
  heroCarryNote: {
    marginTop: 10,
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.regular,
    color: 'rgba(255, 255, 255, 0.56)',
  },
  underlineTabsScroll: {
    borderBottomWidth: 1,
    marginHorizontal: -16,
  },
  underlineTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 18,
  },
  underlineTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  underlineTabText: {
    fontSize: 13,
    letterSpacing: -0.1,
  },
  underlineTabCount: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    fontVariant: ['tabular-nums'],
  },
  compactHousePicker: {
    flex: 1,
    height: 34,
    borderRadius: 17,
  },
  filterPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 2,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
  },
  filterPillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  filterPillText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
  },

  stageCancelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  stageCancelText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.medium,
    color: '#FFFFFF',
  },
  floatingBody: {
    paddingHorizontal: 16,
    marginTop: 6,
    gap: 10,
    marginBottom: 12,
  },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 10,
  },
  carryoverCaption: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.medium,
    paddingHorizontal: 4,
    marginTop: -4,
  },
  sumCol: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  sumDiv: { width: StyleSheet.hairlineWidth, height: 28 },
  sumLabel: { fontSize: 11, fontFamily: Typography.fontFamily.medium },
  sumVal: {
    marginTop: 3,
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    fontVariant: ['tabular-nums'],
  },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    padding: 0,
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.medium,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  filterDropdownRow: { flexDirection: 'row', gap: 8 },

  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  alertIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertTitle: { fontSize: 13, fontFamily: Typography.fontFamily.bold },
  alertSub: { marginTop: 1, fontSize: 11.5, fontFamily: Typography.fontFamily.regular },
  alertPillBlue: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  alertPillBlueText: { fontSize: 11.5, fontFamily: Typography.fontFamily.bold },

  cardWrap: { paddingHorizontal: 16, marginBottom: 10 },
  invoiceCard: {
    borderRadius: 16,
    padding: 15,
    gap: 10,
  },
  invoiceTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  roomBadge: {
    minWidth: 48,
    height: 34,
    paddingHorizontal: 9,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomBadgeText: { fontSize: 13, fontFamily: Typography.fontFamily.semibold },
  invoiceIdentity: { flex: 1, minWidth: 0 },
  tenantTitle: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, letterSpacing: -0.15 },
  periodMeta: { marginTop: 2, fontSize: 12, fontFamily: Typography.fontFamily.regular },
  partialNotePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  partialNoteText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
  },
  overdueNote: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  invoiceBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  amountCaption: { fontSize: 11, fontFamily: Typography.fontFamily.medium },
  amountVal: {
    marginTop: 1,
    fontSize: 16,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
  },
  unpaidCardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickRemindBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickCollectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 9,
  },
  quickCollectText: { fontSize: 12.5, fontFamily: Typography.fontFamily.medium },
  viewDetailLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  viewDetailText: { fontSize: 12, fontFamily: Typography.fontFamily.semibold },
  selectionCheckbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },

  zaloSelectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  zaloSelectionTitle: { fontSize: 13, fontFamily: Typography.fontFamily.bold },
  zaloSelectionCopy: { marginTop: 1, fontSize: 11.5, fontFamily: Typography.fontFamily.regular },
  selectAllBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  selectAllText: { fontSize: 11.5, fontFamily: Typography.fontFamily.bold },
  zaloActionFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    paddingBottom: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  zaloActionCount: { flex: 1, fontSize: 13, fontFamily: Typography.fontFamily.semibold },
  sendZaloBulkButton: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    borderRadius: 999,
  },
  sendZaloBulkText: { fontSize: 13, fontFamily: Typography.fontFamily.bold, color: '#FFFFFF' },

  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 20 },
  exportModal: { borderRadius: 22, padding: 18, gap: 10 },
  exportModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  exportModalTitle: { fontSize: 16.5, fontFamily: Typography.fontFamily.bold },
  exportModalSubtitle: { fontSize: 12, fontFamily: Typography.fontFamily.regular, marginTop: 2 },
  modalCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
  },
  exportOptionIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportOptionText: { flex: 1, fontSize: 13.5, fontFamily: Typography.fontFamily.semibold },
  cancelExportButton: {
    marginTop: 4,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelExportText: { fontSize: 13.5, fontFamily: Typography.fontFamily.semibold },
  allPeriodsPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  allPeriodsPillText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  roomScopeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  roomScopeIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomScopeTitle: {
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.bold,
  },
  roomScopeSub: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.regular,
    marginTop: 1,
  },
  roomScopeClearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  roomScopeClearText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
  },
});
