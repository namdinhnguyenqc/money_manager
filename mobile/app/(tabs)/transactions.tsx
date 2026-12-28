/**
 * TrọCare Mobile — Cashflow Ledger Screen (Blue & White Redesign)
 * - Seamless Luminous Royal Blue Balance Header (ZERO dark navy!)
 * - 1-tap "Báo cáo" & "+ Ghi" right inside the top header
 * - Compact 1-row Search + Filter trigger with active count badge
 * - 2-line readable descriptions (never cuts off room/utility notes mid-word!)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Modal,
  TextInput,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import DataErrorState from '@/components/ui/DataErrorState';
import BottomSheetModal from '@/components/ui/BottomSheetModal';
import PeriodStepper from '@/components/ui/PeriodStepper';
import MercuryTopStage, { StageGlassSelector, StageIconBtn, StagePrimaryBtn } from '@/components/ui/MercuryTopStage';
import { TabScreenTransition } from '@/components/ui/Motion';
import { ListItemSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { useAppToast } from '@/components/ui/ToastProvider';
import { useAuthStore } from '@/store/authStore';
import { useAppResume } from '@/lib/appLifecycle';
import {
  deleteTransaction,
  formatMoney,
  isDepositTransactionRow,
  loadTransactions,
  loadWallets,
  loadBoardingHouses,
} from '@/lib/rentalOps';
import { apiGet } from '@/lib/api';
import { logPerfEvent } from '@/lib/telemetry/appPerformance';

type TxTypeFilter = 'all' | 'income' | 'expense';
type DateFilter = 'all' | 'today' | '7d' | 'month' | 'custom';
type SortBy = 'newest' | 'oldest' | 'amount_asc' | 'amount_desc';

function getCardShadow(isDark: boolean) {
  if (isDark) return {};
  return Platform.select({
    web: { boxShadow: '0 2px 10px rgba(7, 22, 51, 0.055)' } as any,
    ios: {
      shadowColor: '#071633',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.055,
      shadowRadius: 8,
    },
    android: { elevation: 2 },
  });
}

const dateFilters: Array<{ value: DateFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'today', label: 'Hôm nay' },
  { value: '7d', label: '7 ngày' },
  { value: 'month', label: 'Tháng này' },
  { value: 'custom', label: 'Tùy chọn' },
];

const typeFilters: Array<{ value: TxTypeFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'income', label: 'Khoản thu' },
  { value: 'expense', label: 'Khoản chi' },
];

const sortFilters: Array<{ value: SortBy; label: string }> = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'oldest', label: 'Cũ nhất' },
  { value: 'amount_asc', label: 'Số tiền tăng' },
  { value: 'amount_desc', label: 'Số tiền giảm' },
];

function parseTxDate(value?: string | null) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseIsoDate(str: string): Date | null {
  if (!str) return null;
  const parts = str.split('-');
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  const date = new Date(y, m, d);
  if (Number.isNaN(date.getTime())) return null;
  return date.getFullYear() === y && date.getMonth() === m && date.getDate() === d ? date : null;
}

function localDateKey(value?: string | null) {
  const date = parseTxDate(value);
  if (!date) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  next.setHours(0, 0, 0, 0);
  return next;
}

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function formatGroupDate(dateKey: string) {
  const todayKey = localDateKey(new Date().toISOString());
  const yesterdayKey = localDateKey(addDays(new Date(), -1).toISOString());
  if (dateKey === todayKey) return 'Hôm nay';
  if (dateKey === yesterdayKey) return 'Hôm qua';
  const [year, month, day] = dateKey.split('-');
  return `${day}/${month}/${year}`;
}

function formatDetailDate(value?: string | null) {
  const date = parseTxDate(value);
  if (!date) return 'Không có dữ liệu';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(value?.includes('T') ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date);
}

function transactionSourceLabel(source?: string | null) {
  if (source === 'sepay') return 'SePay tự động';
  if (source === 'bank_transfer') return 'Chuyển khoản';
  if (source === 'cash') return 'Tiền mặt';
  return 'Ghi nhận thủ công';
}

export default function TransactionsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const isDemo = useAuthStore((s) => s.isDemo);
  const { showSuccess, showError } = useAppToast();
  const { walletId, walletName } = useLocalSearchParams<{ walletId?: string; walletName?: string }>();

  const [transactions, setTransactions] = useState<any[]>([]);
  const [wallets, setWallets] = useState<any[]>([]);
  const [boardingHouses, setBoardingHouses] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [contracts, setContracts] = useState<any[]>([]);

  const [activeWalletId, setActiveWalletId] = useState<string | null>(walletId || null);
  const [typeFilter, setTypeFilter] = useState<TxTypeFilter>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('month');
  const [selectedPeriod, setSelectedPeriod] = useState(() => {
    const now = new Date();
    return { month: now.getMonth() + 1, year: now.getFullYear() };
  });
  const [customDate, setCustomDate] = useState({ start: '', end: '' });
  const [selectedBhId, setSelectedBhId] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortBy>('newest');

  const [showFilterModal, setShowFilterModal] = useState(false);
  const [walletSheetOpen, setWalletSheetOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const nowRef = useMemo(() => {
    const d = new Date();
    return { month: d.getMonth() + 1, year: d.getFullYear() };
  }, []);
  const isCurrentPeriod =
    selectedPeriod.month === nowRef.month && selectedPeriod.year === nowRef.year;

  const shiftPeriod = (delta: number) => {
    setDateFilter('month');
    setSelectedPeriod((prev) => {
      const d = new Date(prev.year, prev.month - 1 + delta, 1);
      return { month: d.getMonth() + 1, year: d.getFullYear() };
    });
  };
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingTx, setDeletingTx] = useState<any | null>(null);
  const [selectedTx, setSelectedTx] = useState<any | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const hasLoadedRef = useRef(false);

  const fetchData = useCallback(
    async (isRef = false) => {
      const tab = 'transactions';
      logPerfEvent('SECONDARY_DATA_START', {
        tab,
        forceRefresh: isRef,
        walletId: activeWalletId || null,
      });
      try {
        setLoadError('');
        if (isRef) setRefreshing(true);
        else if (!hasLoadedRef.current) setLoading(true);
        else setRevalidating(true);

        const supplementalDataPromise = Promise.all([
          loadBoardingHouses({ forceRefresh: isRef }).catch(() => null),
          apiGet<any>('/rental/rooms', { forceRefresh: isRef }).catch(() => null),
          apiGet<any>('/invoices', { forceRefresh: isRef }).catch(() => null),
          apiGet<any>('/rental/contracts', { forceRefresh: isRef }).catch(() => null),
        ]);

        const [txList, walletList] = await Promise.all([
          loadTransactions(activeWalletId || undefined, { forceRefresh: isRef }),
          loadWallets({ forceRefresh: isRef }),
        ]);

        setTransactions(txList);
        setWallets(walletList);
        setLoading(false);
        setRefreshing(false);
        logPerfEvent('TAB_DATA_READY_TRANSACTIONS', {
          success: true,
          itemCount: txList.length,
          wallets: walletList.length,
        });
        logPerfEvent('SECONDARY_DATA_READY', { tab, success: true });

        const [bhList, roomsRes, invRes, conRes] = await supplementalDataPromise;
        setBoardingHouses(bhList ?? []);
        setRooms(roomsRes?.data ?? []);
        setInvoices(invRes?.data ?? []);
        setContracts(conRes?.data ?? []);
      } catch (e: any) {
        const msg = e?.message || 'Không tải được sổ quỹ.';
        setLoadError(msg);
        showError(msg);
        logPerfEvent('TAB_DATA_READY_TRANSACTIONS', {
          success: false,
          message: String(e?.message || e),
        });
      } finally {
        hasLoadedRef.current = true;
        setLoading(false);
        setRevalidating(false);
        setRefreshing(false);
      }
    },
    [activeWalletId, showError],
  );

  useAppResume(
    () => {
      setRevalidating(true);
      void fetchData(true);
    },
    { minAwayMs: 5000 },
  );

  useEffect(() => {
    setActiveWalletId(walletId || null);
  }, [walletId]);

  useFocusEffect(
    useCallback(() => {
      fetchData(false);
    }, [fetchData]),
  );

  const filtered = useMemo(() => {
    let result = [...transactions];
    if (typeFilter !== 'all') result = result.filter((tx) => tx.type === typeFilter);

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter((tx) => {
        const hay = `${tx.description || ''} ${tx.wallet_name || ''} ${tx.category_name || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }

    if (dateFilter === 'today') {
      const todayStr = localDateKey(new Date().toISOString());
      result = result.filter((tx) => localDateKey(tx.date) === todayStr);
    } else if (dateFilter === '7d') {
      const today = startOfToday();
      const sevenDaysAgo = addDays(today, -6);
      result = result.filter((tx) => {
        const d = parseTxDate(tx.date);
        return d ? d >= sevenDaysAgo && d <= today : false;
      });
    } else if (dateFilter === 'month') {
      result = result.filter((tx) => {
        const d = parseTxDate(tx.date);
        return d
          ? d.getMonth() + 1 === selectedPeriod.month && d.getFullYear() === selectedPeriod.year
          : false;
      });
    } else if (dateFilter === 'custom' && customDate.start && customDate.end) {
      const start = parseIsoDate(customDate.start);
      const end = parseIsoDate(customDate.end);
      if (start && end) {
        result = result.filter((tx) => {
          const d = parseTxDate(tx.date);
          return d ? d >= start && d <= end : false;
        });
      }
    }

    if (selectedBhId && selectedBhId !== 'all') {
      const bhRooms = rooms.filter(
        (r: any) => String(r.boarding_house_id || r.boardingHouseId) === String(selectedBhId),
      );
      const roomIds = new Set(bhRooms.map((r: any) => String(r.id)));
      const invoicesById = new Map(invoices.map((i: any) => [String(i.id), i]));
      const contractsById = new Map(contracts.map((c: any) => [String(c.id), c]));
      result = result.filter((tx) => {
        const txBhId =
          tx.metadata?.facilityId ??
          tx.metadata?.boarding_house_id ??
          tx.metadata?.boardingHouseId ??
          tx.boarding_house_id ??
          tx.boardingHouseId ??
          tx.facility_id ??
          tx.facilityId;
        if (txBhId && String(txBhId) === String(selectedBhId)) return true;
        if (tx.invoice_id) {
          const inv = invoicesById.get(String(tx.invoice_id));
          if (inv && roomIds.has(String(inv.room_id))) return true;
        }
        if (tx.contract_id) {
          const con = contractsById.get(String(tx.contract_id));
          if (con && roomIds.has(String(con.room_id))) return true;
        }
        return false;
      });
    }

    result.sort((a, b) => {
      const dateA = parseTxDate(a.date) || new Date(0);
      const dateB = parseTxDate(b.date) || new Date(0);
      const amountA = Number(a.amount || 0);
      const amountB = Number(b.amount || 0);
      if (sortBy === 'newest') return dateB.getTime() - dateA.getTime();
      if (sortBy === 'oldest') return dateA.getTime() - dateB.getTime();
      if (sortBy === 'amount_asc') return amountA - amountB;
      return amountB - amountA;
    });

    return result;
  }, [
    transactions,
    typeFilter,
    searchQuery,
    dateFilter,
    selectedPeriod.month,
    selectedPeriod.year,
    customDate,
    selectedBhId,
    sortBy,
    rooms,
    invoices,
    contracts,
  ]);

  const metrics = useMemo(() => {
    return filtered.reduce(
      (acc, tx) => {
        if (isDepositTransactionRow(tx)) return acc;
        const amount = Math.round(Number(tx.amount || 0));
        if (tx.type === 'income') acc.income += amount;
        if (tx.type === 'expense') acc.expense += amount;
        return acc;
      },
      { income: 0, expense: 0 },
    );
  }, [filtered]);

  const totalBalance = useMemo(
    () => wallets.reduce((sum, wallet) => sum + Number(wallet.balance || 0), 0),
    [wallets],
  );
  const netFlow = metrics.income - metrics.expense;
  const activeWallet = wallets.find((wallet) => wallet.id === activeWalletId);
  const displayedBalance = activeWallet ? Number(activeWallet.balance || 0) : totalBalance;
  const activeWalletLabel = activeWallet?.name || (activeWalletId ? walletName : 'Tất cả ví');

  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) +
    (dateFilter !== 'month' ? 1 : 0) +
    (selectedBhId !== 'all' ? 1 : 0) +
    (sortBy !== 'newest' ? 1 : 0);

  const groupedTransactions = useMemo(() => {
    const groups: Record<
      string,
      { key: string; title: string; items: any[]; income: number; expense: number }
    > = {};

    filtered.forEach((tx) => {
      const key = localDateKey(tx.date);
      if (!key) return;
      if (!groups[key]) {
        groups[key] = { key, title: formatGroupDate(key), items: [], income: 0, expense: 0 };
      }
      groups[key].items.push(tx);
      if (!isDepositTransactionRow(tx)) {
        const amount = Math.round(Number(tx.amount || 0));
        if (tx.type === 'income') groups[key].income += amount;
        if (tx.type === 'expense') groups[key].expense += amount;
      }
    });

    return Object.keys(groups)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => groups[key]);
  }, [filtered]);

  const confirmDelete = async () => {
    if (!deletingTx) return;
    try {
      setActionLoading(true);
      await deleteTransaction(deletingTx.id);
      setDeletingTx(null);
      showSuccess('Đã xóa giao dịch.');
      fetchData(true);
    } catch (e: any) {
      showError(e?.message || 'Không thể xóa giao dịch.');
    } finally {
      setActionLoading(false);
    }
  };

  const topPad = isDemo ? 12 : Math.max(insets.top + 8, 16);

  return (
    <TabScreenTransition style={styles.safe}>
      <TopLoadingBar visible={revalidating && !refreshing} />

      {/* ─── Seamless Full-Bleed Obsidian-Indigo Top Stage ─── */}
      <MercuryTopStage
        title="Thu chi"
        right={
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
              accessibilityLabel="Tìm kiếm giao dịch"
            />
            <StageIconBtn
              icon="sliders"
              active={activeFilterCount > 0}
              badgeCount={activeFilterCount}
              onPress={() => setShowFilterModal(true)}
              accessibilityLabel="Mở bộ lọc giao dịch"
            />
            <StageIconBtn
              icon="bar-chart"
              onPress={() => router.push('/(tabs)/reports')}
              accessibilityLabel="Mở báo cáo tài chính"
            />
            <StagePrimaryBtn
              label="Ghi"
              onPress={() => router.push('/transactions/new')}
              accessibilityLabel="Ghi thu chi mới"
            />
          </>
        }
      >
        <View style={styles.heroControlsRow}>
          <StageGlassSelector
            icon="wallet"
            label={String(activeWalletLabel)}
            onPress={() => setWalletSheetOpen(true)}
            accessibilityLabel="Chọn ví quỹ"
          />
          <PeriodStepper
            variant="hero"
            month={selectedPeriod.month}
            year={selectedPeriod.year}
            onPrev={() => shiftPeriod(-1)}
            onNext={() => shiftPeriod(1)}
            disableNext={isCurrentPeriod}
          />
        </View>

        <View style={styles.balanceRow}>
          <View style={{ flex: 1 }}>
            <Text
              style={styles.balanceValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {formatMoney(displayedBalance)}
            </Text>
          </View>
          <View style={styles.netInline}>
            <Text style={styles.netPillLabel}>
              {dateFilter === 'month' ? `Ròng T${selectedPeriod.month}` : 'Thu chi ròng'}
            </Text>
            <Text
              style={[
                styles.netPillValue,
                netFlow < 0 && { color: '#FCA5A5' },
              ]}
              numberOfLines={1}
            >
              {`${netFlow >= 0 ? '+' : ''}${formatMoney(netFlow)}`}
            </Text>
          </View>
        </View>

        <View style={styles.balanceDivider} />

        <View style={styles.metricStrip}>
          <MetricCell
            label="Tổng thu"
            value={`+${formatMoney(metrics.income)}`}
            styles={styles}
          />
          <View style={styles.metricSep} />
          <MetricCell
            label="Tổng chi"
            value={`-${formatMoney(metrics.expense)}`}
            muted
            styles={styles}
          />
        </View>
      </MercuryTopStage>

      {searchOpen || searchQuery ? (
        <View style={styles.balanceShell}>
          <View style={styles.searchWrapFlat}>
            <AppIcon name="search-outline" size={16} color={colors.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Tìm nội dung, ví, hạng mục..."
              placeholderTextColor={colors.textMuted}
              style={styles.searchInput}
              autoFocus={searchOpen}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
                <AppIcon name="close-circle" size={17} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Removable Active Chips (Only shown when non-default filter is applied) */}
      {activeFilterCount > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsScroll}
          contentContainerStyle={styles.chipsContent}
        >
          {dateFilter !== 'month' ? (
            <ActiveFilterChip
              label={
                dateFilter === 'all'
                  ? 'Tất cả thời gian'
                  : dateFilter === 'today'
                  ? 'Hôm nay'
                  : dateFilter === '7d'
                  ? '7 ngày'
                  : 'Tùy chọn'
              }
              onClear={() => setDateFilter('month')}
              colors={colors}
              styles={styles}
            />
          ) : null}
          {typeFilter !== 'all' ? (
            <ActiveFilterChip
              label={typeFilter === 'income' ? 'Khoản thu' : 'Khoản chi'}
              onClear={() => setTypeFilter('all')}
              colors={colors}
              styles={styles}
            />
          ) : null}
          {selectedBhId !== 'all' ? (
            <ActiveFilterChip
              label={boardingHouses.find((h) => h.id === selectedBhId)?.name || 'Cơ sở'}
              onClear={() => setSelectedBhId('all')}
              colors={colors}
              styles={styles}
            />
          ) : null}
          {sortBy !== 'newest' ? (
            <ActiveFilterChip
              label={
                sortBy === 'oldest'
                  ? 'Cũ nhất'
                  : sortBy === 'amount_asc'
                  ? 'Tiền tăng'
                  : 'Tiền giảm'
              }
              onClear={() => setSortBy('newest')}
              colors={colors}
              styles={styles}
            />
          ) : null}
        </ScrollView>
      ) : null}

      {loading ? (
        <View style={styles.skeletonWrap}>
          <ListItemSkeleton />
          <ListItemSkeleton />
          <ListItemSkeleton />
          <ListItemSkeleton />
        </View>
      ) : loadError && transactions.length === 0 ? (
        <DataErrorState
          title="Chưa tải được sổ quỹ"
          message={loadError}
          onRetry={() => fetchData(true)}
        />
      ) : (
        <FlatList
          data={groupedTransactions}
          keyExtractor={(item) => item.key}
          initialNumToRender={8}
          windowSize={7}
          maxToRenderPerBatch={8}
          updateCellsBatchingPeriod={50}
          onContentSizeChange={() =>
            logPerfEvent('LIST_RENDER_DONE', {
              screen: 'transactions',
              groupCount: groupedTransactions.length,
              itemCount: filtered.length,
            })
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchData(true)}
              tintColor={colors.primary}
            />
          }
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={styles.emptyIconBox}>
                <AppIcon name="wallet-outline" size={28} color={colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>Chưa có giao dịch nào</Text>
              <Text style={styles.emptyDesc}>
                Thử đổi bộ lọc thời gian hoặc ghi một phiếu thu/chi mới.
              </Text>
              <Button
                title="Ghi thu chi"
                size="sm"
                onPress={() => router.push('/transactions/new')}
                style={{ marginTop: 14 }}
              />
            </View>
          }
          renderItem={({ item: group }) => (
            <View style={styles.group}>
              <View style={styles.groupHeader}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                <View style={styles.groupTotals}>
                  {group.income > 0 ? (
                    <Text style={[styles.groupTotalText, { color: colors.textPrimary }]}>
                      +{formatMoney(group.income)}
                    </Text>
                  ) : null}
                  {group.expense > 0 ? (
                    <Text style={[styles.groupTotalText, { color: colors.textSecondary }]}>
                      -{formatMoney(group.expense)}
                    </Text>
                  ) : null}
                </View>
              </View>

              <View style={styles.txPanel}>
                {group.items.map((item, index) => {
                  const isIncome = item.type === 'income';
                  const isDeposit = isDepositTransactionRow(item);
                  const amountColor = isIncome ? colors.success : colors.textPrimary;
                  return (
                    <View key={item.id}>
                      <TouchableOpacity
                        style={styles.txRow}
                        activeOpacity={0.74}
                        onPress={() => setSelectedTx(item)}
                        onLongPress={() => setDeletingTx(item)}
                      >
                        <View
                          style={[
                            styles.txIcon,
                            {
                              backgroundColor: isDeposit
                                ? colors.primarySoft
                                : isIncome
                                ? colors.successLight
                                : colors.surfaceMuted,
                            },
                          ]}
                        >
                          <AppIcon
                            name={isDeposit ? 'shield-check' : isIncome ? 'arrow-down-left' : 'arrow-up-right'}
                            size={16}
                            color={
                              isDeposit
                                ? colors.primary
                                : isIncome
                                ? colors.success
                                : colors.textSecondary
                            }
                            weight="bold"
                          />
                        </View>
                        <View style={styles.txContent}>
                          <View style={styles.txTitleLine}>
                            <Text style={styles.txDesc} numberOfLines={2}>
                              {item.description || (isIncome ? 'Khoản thu' : 'Khoản chi')}
                            </Text>
                          </View>
                          <View style={styles.txMetaLine}>
                            {isDeposit ? (
                              <Text style={[styles.depositInlineNote, { color: colors.textSecondary }]}>
                                Tiền cọc · tách doanh thu  ·
                              </Text>
                            ) : null}
                            <Text style={styles.txMeta} numberOfLines={1}>
                              {item.wallet_name || 'Ví quỹ'}
                              {item.category_name ? ` · ${item.category_name}` : ''}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.txRight}>
                          <Text style={[styles.txAmount, { color: amountColor }]} numberOfLines={1}>
                            {isIncome ? '+' : '-'}
                            {formatMoney(item.amount)}
                          </Text>
                        </View>
                      </TouchableOpacity>
                      {index < group.items.length - 1 ? <View style={styles.separator} /> : null}
                    </View>
                  );
                })}
              </View>
            </View>
          )}
        />
      )}

      {/* FILTER & SORT MODAL */}
      <Modal
        visible={showFilterModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowFilterModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Bộ lọc & Sắp xếp</Text>
              <TouchableOpacity
                style={styles.modalCloseCircle}
                onPress={() => setShowFilterModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Đóng"
              >
                <AppIcon name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalForm} contentContainerStyle={{ paddingBottom: 24 }}>
              <Text style={styles.modalSectionLabel}>Loại giao dịch</Text>
              <View style={styles.modalOptionsRow}>
                {typeFilters.map((t) => (
                  <TouchableOpacity
                    key={t.value}
                    style={[styles.modalOptionBtn, typeFilter === t.value && styles.modalOptionBtnActive]}
                    onPress={() => setTypeFilter(t.value)}
                  >
                    <Text
                      style={[
                        styles.modalOptionText,
                        typeFilter === t.value && styles.modalOptionTextActive,
                      ]}
                    >
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.modalSectionLabel}>Thời gian</Text>
              <View style={styles.modalOptionsRow}>
                {dateFilters.map((d) => (
                  <TouchableOpacity
                    key={d.value}
                    style={[styles.modalOptionBtn, dateFilter === d.value && styles.modalOptionBtnActive]}
                    onPress={() => setDateFilter(d.value)}
                  >
                    <Text
                      style={[
                        styles.modalOptionText,
                        dateFilter === d.value && styles.modalOptionTextActive,
                      ]}
                    >
                      {d.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {dateFilter === 'custom' && (
                <View style={styles.customDateContainer}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.dateInputLabel}>Từ ngày</Text>
                    <TextInput
                      style={styles.dateInput}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor={colors.textMuted}
                      value={customDate.start}
                      onChangeText={(txt) => setCustomDate({ ...customDate, start: txt })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.dateInputLabel}>Đến ngày</Text>
                    <TextInput
                      style={styles.dateInput}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor={colors.textMuted}
                      value={customDate.end}
                      onChangeText={(txt) => setCustomDate({ ...customDate, end: txt })}
                    />
                  </View>
                  {(customDate.start && !parseIsoDate(customDate.start)) ||
                  (customDate.end && !parseIsoDate(customDate.end)) ? (
                    <Text style={styles.dateError}>
                      Định dạng YYYY-MM-DD, ví dụ 2026-12-16.
                    </Text>
                  ) : null}
                </View>
              )}

              {boardingHouses.length > 0 && (
                <>
                  <Text style={styles.modalSectionLabel}>Theo cơ sở</Text>
                  <View style={styles.modalOptionsRow}>
                    <TouchableOpacity
                      style={[styles.modalOptionBtn, selectedBhId === 'all' && styles.modalOptionBtnActive]}
                      onPress={() => setSelectedBhId('all')}
                    >
                      <Text
                        style={[
                          styles.modalOptionText,
                          selectedBhId === 'all' && styles.modalOptionTextActive,
                        ]}
                      >
                        Tất cả cơ sở
                      </Text>
                    </TouchableOpacity>
                    {boardingHouses.map((bh) => (
                      <TouchableOpacity
                        key={bh.id}
                        style={[styles.modalOptionBtn, selectedBhId === bh.id && styles.modalOptionBtnActive]}
                        onPress={() => setSelectedBhId(bh.id)}
                      >
                        <Text
                          style={[
                            styles.modalOptionText,
                            selectedBhId === bh.id && styles.modalOptionTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {bh.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              {wallets.length > 0 && (
                <>
                  <Text style={styles.modalSectionLabel}>Theo ví quỹ</Text>
                  <View style={styles.modalOptionsRow}>
                    <TouchableOpacity
                      style={[styles.modalOptionBtn, !activeWalletId && styles.modalOptionBtnActive]}
                      onPress={() => setActiveWalletId(null)}
                    >
                      <Text
                        style={[
                          styles.modalOptionText,
                          !activeWalletId && styles.modalOptionTextActive,
                        ]}
                      >
                        Tất cả ví
                      </Text>
                    </TouchableOpacity>
                    {wallets.map((w) => (
                      <TouchableOpacity
                        key={w.id}
                        style={[styles.modalOptionBtn, activeWalletId === w.id && styles.modalOptionBtnActive]}
                        onPress={() => setActiveWalletId(w.id)}
                      >
                        <Text
                          style={[
                            styles.modalOptionText,
                            activeWalletId === w.id && styles.modalOptionTextActive,
                          ]}
                        >
                          {w.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              <Text style={styles.modalSectionLabel}>Sắp xếp</Text>
              <View style={styles.modalOptionsRow}>
                {sortFilters.map((s) => (
                  <TouchableOpacity
                    key={s.value}
                    style={[styles.modalOptionBtn, sortBy === s.value && styles.modalOptionBtnActive]}
                    onPress={() => setSortBy(s.value)}
                  >
                    <Text
                      style={[
                        styles.modalOptionText,
                        sortBy === s.value && styles.modalOptionTextActive,
                      ]}
                    >
                      {s.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.modalResetBtn}
                onPress={() => {
                  setTypeFilter('all');
                  setDateFilter('month');
                  setCustomDate({ start: '', end: '' });
                  setSelectedBhId('all');
                  setActiveWalletId(null);
                  setSortBy('newest');
                }}
              >
                <Text style={styles.modalResetBtnText}>Đặt lại</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalApplyBtn}
                onPress={() => setShowFilterModal(false)}
              >
                <Text style={styles.modalApplyBtnText}>Áp dụng</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <BottomSheetModal
        visible={walletSheetOpen}
        title="Chọn ví quỹ"
        subtitle="Xem số dư và dòng tiền theo từng tài khoản"
        onClose={() => setWalletSheetOpen(false)}
      >
        <View style={{ gap: 6 }}>
          {[
            { id: null as string | null, name: 'Tất cả ví', balance: totalBalance },
            ...wallets.map((w) => ({
              id: String(w.id),
              name: w.name,
              balance: Number(w.balance || 0),
            })),
          ].map((opt) => {
            const active = activeWalletId === opt.id;
            return (
              <TouchableOpacity
                key={opt.id ?? 'all'}
                style={[
                  styles.walletOptRow,
                  {
                    backgroundColor: active ? colors.surfaceMuted : colors.surface,
                    borderColor: colors.border,
                  },
                ]}
                onPress={() => {
                  setActiveWalletId(opt.id);
                  setWalletSheetOpen(false);
                }}
                activeOpacity={0.74}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 14,
                      fontFamily: active ? Typography.fontFamily.semibold : Typography.fontFamily.medium,
                      color: colors.textPrimary,
                    }}
                  >
                    {opt.name}
                  </Text>
                  <Text
                    style={{
                      marginTop: 2,
                      fontSize: 12,
                      fontFamily: Typography.fontFamily.regular,
                      color: colors.textMuted,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    Số dư: {formatMoney(opt.balance)}
                  </Text>
                </View>
                {active ? <AppIcon name="checkmark-circle" size={19} color={colors.textPrimary} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomSheetModal>

      <ConfirmDialog
        visible={!!deletingTx}
        title="Xóa giao dịch"
        message={`Xóa giao dịch "${deletingTx?.description || ''}" trị giá ${formatMoney(
          deletingTx?.amount,
        )}? Số dư ví sẽ được hoàn lại tương ứng.`}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingTx(null)}
        loading={actionLoading}
      />

      {/* TRANSACTION DETAILS MODAL */}
      <Modal
        visible={!!selectedTx}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedTx(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.detailModalContent}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chi tiết giao dịch</Text>
              <TouchableOpacity
                style={styles.modalCloseCircle}
                onPress={() => setSelectedTx(null)}
                accessibilityRole="button"
                accessibilityLabel="Đóng"
              >
                <AppIcon name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={styles.detailBody}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.detailAmountWrapper}>
                <View
                  style={[
                    styles.detailIconCircle,
                    {
                      backgroundColor:
                        selectedTx?.type === 'income' ? colors.successLight : colors.dangerLight,
                    },
                  ]}
                >
                  <AppIcon
                    name={selectedTx?.type === 'income' ? 'arrow-down-left' : 'arrow-up-right'}
                    size={26}
                    color={selectedTx?.type === 'income' ? colors.success : colors.danger}
                    weight="bold"
                  />
                </View>
                <Text
                  style={[
                    styles.detailAmountText,
                    { color: selectedTx?.type === 'income' ? colors.success : colors.danger },
                  ]}
                >
                  {selectedTx?.type === 'income' ? '+' : '-'}
                  {formatMoney(selectedTx?.amount)}
                </Text>
                <Text style={styles.detailStatusLabel}>
                  {selectedTx?.type === 'income' ? 'Khoản thu thực tế' : 'Khoản chi thực tế'}
                </Text>
              </View>

              <View style={styles.detailsList}>
                <DetailRow
                  label="Nội dung"
                  value={selectedTx?.description || (selectedTx?.type === 'income' ? 'Khoản thu' : 'Khoản chi')}
                  styles={styles}
                />
                <DetailRow label="Thời gian" value={formatDetailDate(selectedTx?.date)} styles={styles} />
                <DetailRow label="Ví quỹ" value={selectedTx?.wallet_name || 'Ví quỹ'} styles={styles} />
                {selectedTx?.category_name ? (
                  <DetailRow label="Danh mục" value={selectedTx.category_name} styles={styles} />
                ) : null}
                <DetailRow label="Nguồn" value={transactionSourceLabel(selectedTx?.source)} styles={styles} />
                <DetailRow
                  label="Mã giao dịch"
                  value={selectedTx?.external_ref || selectedTx?.id || '—'}
                  last={!selectedTx?.created_at}
                  styles={styles}
                />
                {selectedTx?.created_at ? (
                  <DetailRow label="Thời điểm tạo" value={formatDetailDate(selectedTx.created_at)} last styles={styles} />
                ) : null}
              </View>
            </ScrollView>

            <View style={styles.detailFooter}>
              <Button
                title="Xóa giao dịch"
                variant="danger-outline"
                size="md"
                onPress={() => {
                  const tx = selectedTx;
                  setSelectedTx(null);
                  setDeletingTx(tx);
                }}
                icon={<AppIcon name="trash-outline" size={16} color={colors.dangerDark} />}
                style={{ flex: 1 }}
              />
              <Button
                title="Đóng"
                variant="primary"
                size="md"
                onPress={() => setSelectedTx(null)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </TabScreenTransition>
  );
}

function MetricCell({
  label,
  value,
  valueColor,
  muted,
  styles,
}: {
  label: string;
  value: string;
  valueColor?: string;
  muted?: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.metricCell}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text
        style={[
          styles.metricValue,
          muted && styles.metricValueMuted,
          valueColor ? { color: valueColor } : null,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {value}
      </Text>
    </View>
  );
}

function ActiveFilterChip({
  label,
  onClear,
  colors,
  styles,
}: {
  label: string;
  onClear: () => void;
  colors: ThemePalette;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <TouchableOpacity style={styles.activeChip} onPress={onClear} activeOpacity={0.75}>
      <Text style={styles.activeChipText} numberOfLines={1}>
        {label}
      </Text>
      <AppIcon name="close-circle" size={14} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

function DetailRow({
  label,
  value,
  last,
  styles,
}: {
  label: string;
  value: string;
  last?: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={[styles.detailRowItem, !last && styles.detailRowBorder]}>
      <Text style={styles.detailItemLabel}>{label}</Text>
      <Text style={styles.detailItemValue} numberOfLines={3}>
        {value}
      </Text>
    </View>
  );
}

const createStyles = (colors: ThemePalette, isDark: boolean) => {
  const cardShadow = getCardShadow(isDark);
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },

    // ─── Minimalist Apple / Stripe Header ───
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: 12,
    },
    heroTitle: {
      fontSize: 21,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.45,
    },
    heroActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    heroOutlinePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      height: 36,
      paddingHorizontal: 11,
      borderRadius: 10,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    heroOutlinePillText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
    },
    heroPrimaryPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      height: 36,
      paddingHorizontal: 14,
      borderRadius: 999,
      backgroundColor: colors.ctaBg,
    },
    heroPrimaryPillText: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.ctaText,
    },
    compactControlRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    compactWalletPicker: {
      flex: 1,
      height: 34,
      borderRadius: 17,
    },
    balanceShell: {
      paddingHorizontal: 16,
      marginTop: 14,
      gap: 10,
      marginBottom: 8,
    },
    searchWrapFlat: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      height: 40,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
    },
    balanceCard: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: 16,
      padding: 16,
    },
    heroControlsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 8,
    },
    heroWalletBtn: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 28,
      paddingHorizontal: 9,
      borderRadius: 8,
      backgroundColor: 'rgba(255, 255, 255, 0.10)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255, 255, 255, 0.16)',
    },
    heroWalletText: {
      flexShrink: 1,
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      color: 'rgba(255, 255, 255, 0.92)',
    },
    walletOptRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 12,
      borderWidth: 1,
    },
    balanceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    eyebrow: {
      fontSize: 10.5,
      fontFamily: Typography.fontFamily.medium,
      color: 'rgba(255, 255, 255, 0.56)',
      letterSpacing: 0.5,
    },
    balanceValue: {
      fontSize: 30,
      lineHeight: 36,
      fontFamily: Typography.fontFamily.medium,
      color: '#FFFFFF',
      marginTop: 6,
      letterSpacing: -0.9,
      fontVariant: ['tabular-nums'],
    },
    netInline: {
      alignItems: 'flex-end',
    },
    netPillLabel: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(255, 255, 255, 0.56)',
    },
    netPillValue: {
      marginTop: 2,
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.medium,
      color: '#FFFFFF',
      fontVariant: ['tabular-nums'],
    },
    balanceDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      marginTop: 14,
      marginBottom: 12,
    },
    metricStrip: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    metricSep: {
      width: StyleSheet.hairlineWidth,
      height: 26,
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      marginHorizontal: 12,
    },
    metricCell: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    metricLabel: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(255, 255, 255, 0.56)',
    },
    metricValue: {
      fontSize: 15,
      fontFamily: Typography.fontFamily.medium,
      color: '#FFFFFF',
      letterSpacing: -0.2,
      fontVariant: ['tabular-nums'],
    },
    metricValueMuted: {
      color: 'rgba(255, 255, 255, 0.78)',
    },

    // ─── Search + Filter Dock ───
    floatingDockWrap: {
      paddingHorizontal: 16,
      marginTop: 2,
      marginBottom: 6,
    },
    floatingToolbarCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 10,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      ...cardShadow,
    },
    searchWrap: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      height: 40,
      borderRadius: 12,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      padding: 0,
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
    },
    filterBtn: {
      height: 40,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: colors.surfaceMuted,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    filterBtnActive: {
      backgroundColor: colors.ctaBg,
    },
    filterBtnText: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
    },
    filterBtnTextActive: {
      color: colors.ctaText,
    },

    chipsScroll: { flexGrow: 0, maxHeight: 38 },
    chipsContent: {
      paddingHorizontal: 16,
      paddingVertical: 4,
      gap: 7,
      alignItems: 'center',
    },
    activeChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    activeChipText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
    },

    skeletonWrap: { paddingHorizontal: 16, paddingTop: 10, gap: 10 },
    list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 108, gap: 14 },

    emptyState: { alignItems: 'center', paddingHorizontal: 28, paddingVertical: 48, gap: 6 },
    emptyIconBox: {
      width: 56,
      height: 56,
      borderRadius: 18,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    emptyTitle: { fontSize: 15.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
    emptyDesc: { fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, textAlign: 'center', lineHeight: 19 },

    group: { gap: 8 },
    groupHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 4,
    },
    groupTitle: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textSecondary,
    },
    groupTotals: {
      flexDirection: 'row',
      gap: 10,
    },
    groupTotalText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.bold,
      fontVariant: ['tabular-nums'],
    },
    txPanel: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    txRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 11,
    },
    txIcon: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    txContent: { flex: 1, minWidth: 0, gap: 3 },
    txTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    txMetaLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
    depositInlineNote: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.medium,
    },
    txDesc: {
      fontSize: 13.5,
      lineHeight: 18.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
    },
    txMeta: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    txRight: { alignItems: 'flex-end', flexShrink: 0 },
    txAmount: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.semibold,
      fontVariant: ['tabular-nums'],
    },
    separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 60 },
    dateError: { width: '100%', fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.danger },

    // ─── Modals ───
    modalOverlay: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: 'flex-end',
    },
    modalHandle: {
      alignSelf: 'center',
      width: 38,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.borderStrong,
      marginTop: 10,
      marginBottom: 4,
    },
    modalContent: {
      height: '76%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 18,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    modalTitle: {
      fontSize: 16.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
    },
    modalCloseCircle: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalForm: { flex: 1, paddingHorizontal: 18 },
    modalSectionLabel: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      marginTop: 14,
      marginBottom: 8,
    },
    modalOptionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 4,
    },
    modalOptionBtn: {
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    modalOptionBtnActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    modalOptionText: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textSecondary,
    },
    modalOptionTextActive: { color: '#FFFFFF' },
    customDateContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
      marginTop: 8,
      backgroundColor: colors.background,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 12,
    },
    dateInputLabel: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textSecondary,
      marginBottom: 4,
    },
    dateInput: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 7,
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
    },
    modalFooter: {
      flexDirection: 'row',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      padding: 16,
      gap: 10,
      backgroundColor: colors.surface,
    },
    modalResetBtn: {
      flex: 1,
      height: 46,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalResetBtnText: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textSecondary,
    },
    modalApplyBtn: {
      flex: 1.6,
      height: 46,
      borderRadius: 13,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalApplyBtnText: {
      fontSize: 14,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
    },

    detailModalContent: {
      height: '76%',
      minHeight: 480,
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
    },
    detailBody: {
      flexGrow: 1,
      padding: 20,
      alignItems: 'center',
    },
    detailAmountWrapper: { alignItems: 'center', marginBottom: 18 },
    detailIconCircle: {
      width: 54,
      height: 54,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 10,
    },
    detailAmountText: {
      fontSize: 26,
      fontFamily: Typography.fontFamily.bold,
      letterSpacing: -0.5,
      fontVariant: ['tabular-nums'],
    },
    detailStatusLabel: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textMuted,
      marginTop: 4,
    },
    detailsList: {
      width: '100%',
      backgroundColor: colors.background,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 14,
    },
    detailRowItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      paddingVertical: 11,
      gap: 14,
    },
    detailRowBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    detailItemLabel: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textMuted,
    },
    detailItemValue: {
      flex: 1,
      textAlign: 'right',
      fontSize: 13,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
    },
    detailFooter: {
      flexDirection: 'row',
      padding: 16,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      gap: 10,
      backgroundColor: colors.surface,
    },
  });
};
