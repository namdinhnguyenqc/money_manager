import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useFocusEffect, useRouter } from 'expo-router';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import { MotionTokens, getSurfaceShadow } from '@/constants/DesignSystem';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';
import { apiGet, getPersistentApiCache, peekApiCache } from '@/lib/api';
import { useAppResume } from '@/lib/appLifecycle';
import { useAuthStore } from '@/store/authStore';
import { logPerfEvent, markFirstScreenReady } from '@/lib/telemetry/appPerformance';
import Skeleton, { TopLoadingBar } from '@/components/ui/Skeleton';
import { PressableScale, TabScreenTransition } from '@/components/ui/Motion';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { GradientProgressBar } from '@/components/ui/MercuryHeroCard';
import MercuryTopStage, { StageBareBellBtn } from '@/components/ui/MercuryTopStage';
import BottomSheetModal from '@/components/ui/BottomSheetModal';
import { useBadgeStore } from '@/store/badgeStore';
import {
  CashflowAreaChart,
  DonutChart,
  type CashflowPoint,
} from '@/components/ui/DashboardCharts';
import {
  DashboardSummary,
  depositPaidAmount,
  formatMoney,
  getDisplayInvoiceStatus,
  isDepositTransactionRow,
  isInvoiceUnpaid,
  loadBoardingHouses,
  loadCashflowSummary,
  loadDashboardSummary,
  loadRentalRooms,
  loadSettingsMap,
} from '@/lib/rentalOps';
import {
  MonthlyCostStatus,
  evaluateMonthlyCostStatus,
  parseMonthlyCostConfig,
} from '@/lib/monthlyCosts';

type DashboardData = {
  boardingHouses: any[];
  rooms: any[];
  invoices: any[];
  wallets: any[];
  transactions: any[];
  deposits: any[];
};

type LedgerTab = 'invoices' | 'transactions';
type AnalyticsTab = 'trend' | 'collection' | 'expense';
type ChartRange = '3' | '6' | '12';

const EXPENSE_CHART_COLORS = ['#071633', '#0057FF', '#00C8B8', '#38BDF8', '#94A3B8'];

function toPercent(value?: number | null): number {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n <= 1 ? n * 100 : n);
}

const EMPTY_DATA: DashboardData = {
  boardingHouses: [],
  rooms: [],
  invoices: [],
  wallets: [],
  transactions: [],
  deposits: [],
};

const DASHBOARD_PATH = '/owner/dashboard-init';
const DASHBOARD_DISK_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const normalizeDashboard = (result: any): DashboardData => ({
  boardingHouses: result?.boardingHouses ?? [],
  rooms: result?.rooms ?? [],
  invoices: result?.invoices ?? [],
  wallets: result?.wallets ?? [],
  transactions: result?.transactions ?? [],
  deposits: result?.deposits ?? [],
});

function mergeRichRoomsAndHouses(
  base: DashboardData,
  rentalRooms?: any[] | null,
  boardingHouses?: any[] | null,
): DashboardData {
  let mergedHouses = base.boardingHouses;
  if (Array.isArray(boardingHouses) && boardingHouses.length > 0) {
    const byId = new Map(base.boardingHouses.map((h: any) => [String(h.id), h]));
    mergedHouses = boardingHouses.map((h: any) => ({
      ...(byId.get(String(h.id)) || {}),
      ...h,
    }));
  }

  let mergedRooms = base.rooms;
  if (Array.isArray(rentalRooms) && rentalRooms.length > 0) {
    const byId = new Map(base.rooms.map((r: any) => [String(r.id), r]));
    mergedRooms = rentalRooms.map((r: any) => ({
      ...(byId.get(String(r.id)) || {}),
      ...r,
      status: String(r.status || byId.get(String(r.id))?.status || '')
        .trim()
        .toLowerCase(),
    }));
  }

  return {
    ...base,
    boardingHouses: mergedHouses,
    rooms: mergedRooms,
  };
}

function shortPersonName(fullName?: string | null): string {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length <= 2) return parts.join(' ');
  return parts.slice(-2).join(' ');
}

const money = (value?: number | null) => formatMoney(value);
const moneyDigits = (value?: number | null) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Math.round(Number(value || 0)));

const compactMoney = (value?: number | null) => {
  const amount = Number(value || 0);
  if (Math.abs(amount) >= 1_000_000_000) {
    return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(amount / 1_000_000_000)}\u00A0tỷ`;
  }
  if (Math.abs(amount) >= 1_000_000) {
    return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(amount / 1_000_000)}\u00A0tr`;
  }
  return money(amount);
};

const compactShortMoney = (value?: number | null) => {
  const amount = Math.abs(Number(value || 0));
  if (amount >= 1_000_000_000) {
    return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(amount / 1_000_000_000)}\u00A0tỷ`;
  }
  if (amount >= 1_000_000) {
    return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(amount / 1_000_000)}\u00A0tr`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}k`;
  }
  return money(amount);
};

const isInCurrentMonth = (date?: string | null) => {
  if (!date) return false;
  const value = new Date(date);
  const now = new Date();
  return value.getMonth() === now.getMonth() && value.getFullYear() === now.getFullYear();
};

const getCardShadow = getSurfaceShadow;

export default function DashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const user = useAuthStore((state) => state.user) as any;
  const isDemo = useAuthStore((state) => state.isDemo);
  const initialDashboard = useMemo(() => {
    const cached = peekApiCache<any>(DASHBOARD_PATH);
    if (!cached) return null;
    const cachedRooms = peekApiCache<any>('/rental/rooms')?.data ?? null;
    const cachedHouses = peekApiCache<any>('/owner/boarding-houses')?.data ?? null;
    return mergeRichRoomsAndHouses(normalizeDashboard(cached), cachedRooms, cachedHouses);
  }, []);
  const [data, setData] = useState<DashboardData>(initialDashboard ?? EMPTY_DATA);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [cashflowMonths, setCashflowMonths] = useState<CashflowPoint[]>([]);
  const [selectedPeriod, setSelectedPeriod] = useState(() => {
    const now = new Date();
    return { month: now.getMonth() + 1, year: now.getFullYear() };
  });
  const [selectedFacilityId, setSelectedFacilityId] = useState<string>('all');
  const [facilitySheetOpen, setFacilitySheetOpen] = useState(false);
  const [chartRange, setChartRange] = useState<ChartRange>('6');
  const [selectedBarIdx, setSelectedBarIdx] = useState<number>(5);
  const [analyticsTab, setAnalyticsTab] = useState<AnalyticsTab>('trend');
  const [unreadCount, setUnreadCount] = useState(0);
  const setOverdueInvoiceCount = useBadgeStore((s) => s.setOverdueInvoiceCount);
  const [loading, setLoading] = useState(!initialDashboard);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hideBalance, setHideBalance] = useState(false);
  const [ledgerTab, setLedgerTab] = useState<LedgerTab>('invoices');
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [matrixFilter, setMatrixFilter] = useState<'all' | 'need_action' | 'paid' | 'rented' | 'vacant'>('all');
  const deckScrollRef = useRef<ScrollView>(null);
  const { width: winWidth } = useWindowDimensions();
  const frameWidth = Platform.OS === 'web' && winWidth > 520 ? 420 : winWidth;
  const deckCardWidth = Math.max(288, frameWidth - 52);
  const hasLoadedRef = useRef(Boolean(initialDashboard));

  const nowRef = useMemo(() => {
    const d = new Date();
    return { month: d.getMonth() + 1, year: d.getFullYear() };
  }, []);
  const isCurrentPeriod =
    selectedPeriod.month === nowRef.month && selectedPeriod.year === nowRef.year;

  const shiftPeriod = (delta: number) => {
    setSelectedPeriod((prev) => {
      const d = new Date(prev.year, prev.month - 1 + delta, 1);
      return { month: d.getMonth() + 1, year: d.getFullYear() };
    });
  };

  const fetchData = useCallback(async (forceRefresh = false) => {
    let renderedCachedData = hasLoadedRef.current;
    try {
      setError(null);
      if (hasLoadedRef.current && !forceRefresh) {
        setRevalidating(true);
      }
      logPerfEvent('HOME_DATA_START', { forceRefresh });

      if (!forceRefresh && !renderedCachedData) {
        const cached = await getPersistentApiCache<DashboardData>(
          DASHBOARD_PATH,
          DASHBOARD_DISK_MAX_AGE_MS,
        );
        if (cached) {
          renderedCachedData = true;
          hasLoadedRef.current = true;
          setData(normalizeDashboard(cached));
          setLoading(false);
          setRevalidating(true);
          logPerfEvent('HOME_DATA_READY', { success: true, source: 'persistent-cache' });
        }
      }

      const facParam = selectedFacilityId !== 'all' ? selectedFacilityId : null;
      const rangeMonths = Number(chartRange) || 6;
      const [result, summaryRes, cashflowRes, notifRes, rentalRoomsRes, boardingHousesRes] =
        await Promise.all([
          apiGet<any>(DASHBOARD_PATH, {
            forceRefresh,
            cacheTtlMs: 60 * 1000,
            persistCache: true,
          }),
          loadDashboardSummary(selectedPeriod.month, selectedPeriod.year, facParam, {
            forceRefresh,
            cacheTtlMs: 30 * 1000,
            silentError: true,
          }).catch(() => null),
          loadCashflowSummary(rangeMonths, selectedPeriod.month, selectedPeriod.year, {
            forceRefresh,
            cacheTtlMs: 30 * 1000,
            silentError: true,
          }).catch(() => null),
          apiGet<any>('/owner/notifications', { silentError: true }).catch(() => null),
          loadRentalRooms(undefined, {
            forceRefresh,
            cacheTtlMs: 60 * 1000,
            silentError: true,
          }).catch(() => null),
          loadBoardingHouses({
            forceRefresh,
            cacheTtlMs: 60 * 1000,
            silentError: true,
          }).catch(() => null),
        ]);
      setData(
        mergeRichRoomsAndHouses(
          normalizeDashboard(result),
          rentalRoomsRes,
          boardingHousesRes,
        ),
      );
      if (summaryRes) setSummary(summaryRes);
      const rawSeries = cashflowRes?.months ?? cashflowRes?.series ?? [];
      if (Array.isArray(rawSeries) && rawSeries.length > 0) {
        setCashflowMonths(
          rawSeries.map((b: any) => ({
            month: Number(b.month || 1),
            year: Number(b.year || selectedPeriod.year),
            income: Number(b.income || 0),
            expense: Number(b.expense || 0),
            profit: Number(b.profit ?? b.net ?? Number(b.income || 0) - Number(b.expense || 0)),
          })),
        );
        setSelectedBarIdx(rawSeries.length - 1);
      }
      if (notifRes) setUnreadCount(Number(notifRes?.unreadCount || 0));
      logPerfEvent('HOME_DATA_READY', { success: true, source: 'network' });
    } catch (requestError: any) {
      if (!renderedCachedData) {
        setError('Không thể cập nhật tổng quan. Kiểm tra kết nối và thử lại.');
      }
      logPerfEvent('HOME_DATA_READY', {
        success: renderedCachedData,
        source: renderedCachedData ? 'persistent-cache-offline' : 'network-error',
        message: String(requestError?.message || requestError),
      });
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
      setRevalidating(false);
      setRefreshing(false);
    }
  }, [chartRange, selectedFacilityId, selectedPeriod.month, selectedPeriod.year]);

  useFocusEffect(
    useCallback(() => {
      void fetchData(false);
    }, [fetchData]),
  );

  useAppResume(
    () => {
      setRevalidating(true);
      void fetchData(true);
    },
    { minAwayMs: 5000 },
  );

  useEffect(() => {
    markFirstScreenReady({ screen: 'dashboard', hasSummary: !loading && !error });
  }, [error, loading]);

  const stats = useMemo(() => {
    const now = new Date();
    const month = selectedPeriod.month;
    const year = selectedPeriod.year;
    const period = { month, year };

    const scopedRooms =
      selectedFacilityId === 'all'
        ? data.rooms
        : data.rooms.filter(
            (r: any) => String(r.boarding_house_id || r.facility_id || '') === selectedFacilityId,
          );
    const scopedRoomIds = new Set(scopedRooms.map((r: any) => String(r.id)));
    const scopedInvoices =
      selectedFacilityId === 'all'
        ? data.invoices
        : data.invoices.filter((i: any) => scopedRoomIds.has(String(i.room_id)));

    const monthTransactions = data.transactions.filter((item) => {
      if (isDepositTransactionRow(item)) return false;
      if (!item.date) return false;
      const d = new Date(item.date);
      return d.getMonth() + 1 === month && d.getFullYear() === year;
    });
    const fallbackIncome = monthTransactions
      .filter((item) => item.type === 'income')
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const fallbackExpense = monthTransactions
      .filter((item) => item.type === 'expense')
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    const monthInvoices = scopedInvoices.filter(
      (item) => Number(item.month) === month && Number(item.year) === year,
    );
    const fallbackBilled = monthInvoices.reduce((sum, item) => sum + Number(item.total_amount || 0), 0);
    const fallbackInvoicePaid = monthInvoices.reduce(
      (sum, item) => sum + Math.min(Number(item.total_amount || 0), Number(item.paid_amount || 0)),
      0,
    );

    const income = summary ? Number(summary.totals.collected || 0) : fallbackIncome;
    const expense = summary ? Number(summary.totals.expense || 0) : fallbackExpense;
    const expected = summary ? Number(summary.totals.billed || 0) : fallbackBilled;
    const collected = summary
      ? Number(summary.totals.invoicePaid ?? fallbackInvoicePaid)
      : fallbackInvoicePaid;
    const outstanding = summary
      ? Number(summary.totals.receivable || 0)
      : Math.max(0, expected - collected);
    const profit = summary ? Number(summary.totals.profit || 0) : income - expense;
    const marginPct = summary
      ? toPercent(summary.totals.margin)
      : income > 0
      ? Math.round((profit / income) * 100)
      : 0;

    const currentMonthOverdueInvoices = monthInvoices.filter(
      (item) => getDisplayInvoiceStatus(item, period) === 'overdue' && isInvoiceUnpaid(item),
    );
    const currentMonthOverdue = currentMonthOverdueInvoices.reduce(
      (sum, item) => sum + Math.max(0, Number(item.total_amount || 0) - Number(item.paid_amount || 0)),
      0,
    );
    const currentMonthNotDue = Math.max(0, outstanding - Math.min(outstanding, currentMonthOverdue));

    const overdue = scopedInvoices.filter(
      (item) => getDisplayInvoiceStatus(item, period) === 'overdue' && isInvoiceUnpaid(item),
    );
    const priorUnpaidInvoices = scopedInvoices.filter(
      (item) =>
        isInvoiceUnpaid(item) &&
        Number(item.year) * 12 + Number(item.month) < year * 12 + month,
    );
    const priorOverdueAmount = priorUnpaidInvoices.reduce(
      (sum, item) => sum + Math.max(0, Number(item.total_amount || 0) - Number(item.paid_amount || 0)),
      0,
    );
    const fallbackOverdueAmount = overdue.reduce(
      (sum, item) => sum + Math.max(0, Number(item.total_amount || 0) - Number(item.paid_amount || 0)),
      0,
    );
    const overdueAmount =
      summary && summary.totals.overdue > 0 ? Number(summary.totals.overdue) : fallbackOverdueAmount;
    const overdueCount =
      summary && summary.totals.overdueCount > 0 ? summary.totals.overdueCount : overdue.length;
    const totalReceivable = outstanding + priorOverdueAmount;

    const roomStatus = (room: any) => String(room.status || '').trim().toLowerCase();
    const roomNameById = new Map(data.rooms.map((r: any) => [String(r.id), r.name || '']));
    const occupiedRooms = scopedRooms.filter((room) =>
      ['occupied', 'occupied_soon'].includes(roomStatus(room)),
    );
    const occupied = summary ? summary.occupancy.occupied : occupiedRooms.length;
    const vacant = summary
      ? summary.occupancy.vacant
      : scopedRooms.filter((room) => ['vacant', 'available'].includes(roomStatus(room))).length;
    const reserved =
      summary && summary.occupancy.reserved != null
        ? summary.occupancy.reserved
        : scopedRooms.filter((room) => roomStatus(room) === 'reserved').length;
    const maintenance = summary
      ? summary.occupancy.maintenance
      : scopedRooms.filter((room) => roomStatus(room) === 'maintenance').length;
    const totalRooms = summary ? summary.occupancy.total : scopedRooms.length;
    const balance = data.wallets.reduce((sum, wallet) => sum + Number(wallet.balance || 0), 0);

    // Reconcile total deposits held = active contract deposits + un-transferred reservation deposits
    const contractDeposits = occupiedRooms.reduce((sum, r) => sum + Number(r.deposit || 0), 0);
    const contractDepositCount = occupiedRooms.filter((r) => Number(r.deposit || 0) > 0).length;
    const holdingReservations = data.deposits.filter(
      (deposit) =>
        ['active', 'holding', 'held'].includes(String(deposit.status || '').toLowerCase()) &&
        !deposit.contract_id &&
        (selectedFacilityId === 'all' || scopedRoomIds.has(String(deposit.room_id || ''))),
    );
    const reservationDeposits = holdingReservations.reduce(
      (sum, deposit) => sum + depositPaidAmount(deposit),
      0,
    );
    const apiDeposits =
      summary && summary.totals.depositsHeld != null ? Number(summary.totals.depositsHeld) : 0;
    const deposits = Math.max(apiDeposits, contractDeposits + reservationDeposits);

    const expenseComposition = (summary?.expenseComposition ?? [])
      .filter((item) => Number(item.amount || 0) > 0)
      .sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0));

    const facilitiesPerformance = summary?.facilitiesPerformance ?? [];

    // Expiring contracts within next 30 days
    const nowDayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const expiringContracts = occupiedRooms
      .map((room) => {
        if (!room.end_date) return null;
        const end = new Date(room.end_date);
        if (Number.isNaN(end.getTime())) return null;
        const daysLeft = Math.ceil((end.getTime() - nowDayMs) / (1000 * 60 * 60 * 24));
        if (daysLeft < -7 || daysLeft > 30) return null;
        return {
          roomName: room.name || 'Phòng',
          contractId: room.contract_id,
          daysLeft,
        };
      })
      .filter((item): item is { roomName: string; contractId: any; daysLeft: number } => Boolean(item))
      .sort((a, b) => a.daysLeft - b.daysLeft);

    const paidInvoices = monthInvoices
      .filter((item) => {
        const st = getDisplayInvoiceStatus(item, period);
        return st === 'paid' || st === 'merged_paid';
      })
      .map((item) => ({
        ...item,
        room_name:
          item.room_name ||
          (roomNameById.get(String(item.room_id))
            ? `Phòng ${roomNameById.get(String(item.room_id))}`
            : 'Hóa đơn tiền phòng'),
      }));

    return {
      month,
      year,
      income,
      expense,
      profit,
      marginPct,
      expected,
      collected,
      outstanding,
      currentMonthOverdue,
      currentMonthNotDue,
      totalReceivable,
      collectionRate: expected > 0 ? Math.min(100, Math.round((collected / expected) * 100)) : 0,
      overdue,
      overdueCount,
      overdueAmount,
      priorOverdueAmount,
      priorOverdueCount: priorUnpaidInvoices.length,
      occupied,
      vacant,
      reserved,
      maintenance,
      totalRooms,
      occupancyRate: totalRooms ? Math.round((occupied / totalRooms) * 100) : 0,
      balance,
      deposits,
      contractDepositCount,
      reservationDepositCount: holdingReservations.length,
      expenseComposition,
      facilitiesPerformance,
      expiringContracts,
      monthTransactions,
      paidInvoices,
    };
  }, [data, summary, selectedFacilityId, selectedPeriod.month, selectedPeriod.year]);

  useEffect(() => {
    setOverdueInvoiceCount(stats.overdueCount);
  }, [stats.overdueCount, setOverdueInvoiceCount]);

  const activeFacilityName = useMemo(() => {
    if (selectedFacilityId === 'all') return 'Tất cả cơ sở';
    return (
      data.boardingHouses.find((h: any) => String(h.id) === selectedFacilityId)?.name ||
      'Cơ sở đã chọn'
    );
  }, [data.boardingHouses, selectedFacilityId]);

  const [monthlyCostStatus, setMonthlyCostStatus] = useState<MonthlyCostStatus | null>(null);
  const [createInvoiceSheetOpen, setCreateInvoiceSheetOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadSettingsMap({ silentError: true })
        .then((map) => setMonthlyCostStatus(evaluateMonthlyCostStatus(parseMonthlyCostConfig(map))))
        .catch(() => {});
    }, []),
  );

  const displayName = user?.fullName || user?.name || user?.full_name || 'Chủ trọ';
  const firstName = String(displayName).trim().split(/\s+/).pop() || 'bạn';
  const topPad = isDemo ? 14 : Math.max(insets.top + 10, 18);

  // Visual Room Matrix data (computed directly from real rooms & invoices)
  type RoomTileStatus = 'paid' | 'rented' | 'overdue' | 'partial' | 'unpaid' | 'deposit' | 'maint' | 'vacant';
  const visualRooms = useMemo(() => {
    const period = { month: stats.month, year: stats.year };
    const facNameById = new Map(data.boardingHouses.map((h: any) => [String(h.id), h.name || 'Cơ sở']));
    const scopedRooms =
      selectedFacilityId === 'all'
        ? data.rooms
        : data.rooms.filter(
            (r: any) => String(r.boarding_house_id || r.facility_id || '') === selectedFacilityId,
          );

    const invByRoom = new Map<string, any[]>();
    for (const inv of data.invoices) {
      const k = String(inv.room_id || '');
      if (!k) continue;
      const arr = invByRoom.get(k) || [];
      arr.push(inv);
      invByRoom.set(k, arr);
    }

    return [...scopedRooms]
      .sort((a: any, b: any) =>
        String(a.name || a.room_name || '').localeCompare(String(b.name || b.room_name || ''), 'vi', {
          numeric: true,
        }),
      )
      .map((room: any) => {
        const rawStatus = String(room.status || '').trim().toLowerCase();
        const rInvoices = invByRoom.get(String(room.id)) || [];
        const unpaidList = rInvoices.filter((inv: any) => isInvoiceUnpaid(inv));
        const overdueInv = unpaidList.find((inv: any) => getDisplayInvoiceStatus(inv, period) === 'overdue');
        const partialInv = unpaidList.find((inv: any) => Number(inv.paid_amount || 0) > 0);
        const invoiceDebt = unpaidList.reduce(
          (sum: number, inv: any) => sum + Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0)),
          0,
        );
        const totalRoomDebt = Math.max(invoiceDebt, Number(room.outstanding_amount || 0));
        const periodPaidInv = rInvoices.find(
          (inv: any) =>
            Number(inv.month) === stats.month &&
            Number(inv.year) === stats.year &&
            !isInvoiceUnpaid(inv) &&
            Number(inv.total_amount || 0) > 0,
        );
        const price = Number(room.price || room.rent_amount || room.base_rent || 0);

        let tileStatus: RoomTileStatus = 'vacant';
        let shortLabel = 'Trống';
        let note = price > 0 ? `Giá ${money(price)}/tháng` : 'Sẵn sàng đón khách';

        if (rawStatus === 'maintenance') {
          tileStatus = 'maint';
          shortLabel = 'Bảo trì';
          note = 'Đang bảo trì kỹ thuật';
        } else if (rawStatus === 'reserved') {
          tileStatus = 'deposit';
          shortLabel = 'Đã cọc';
          note = room.reservation_tenant_name
            ? `Cọc giữ chỗ · ${room.reservation_tenant_name}`
            : 'Đã đặt cọc giữ chỗ';
        } else if (['occupied', 'occupied_soon'].includes(rawStatus)) {
          if (overdueInv) {
            tileStatus = 'overdue';
            shortLabel = 'Quá hạn';
            note = `Quá hạn ${money(totalRoomDebt)}`;
          } else if (partialInv) {
            tileStatus = 'partial';
            shortLabel = '1 phần';
            note = `Còn thiếu ${money(totalRoomDebt)}`;
          } else if (totalRoomDebt > 0) {
            tileStatus = 'unpaid';
            shortLabel = 'Chưa thu';
            note = `Hóa đơn ${money(totalRoomDebt)}`;
          } else if (periodPaidInv) {
            tileStatus = 'paid';
            shortLabel = 'Đã thu';
            note = `Đã đóng đủ kỳ T${stats.month}`;
          } else {
            tileStatus = 'rented';
            shortLabel = 'Đang thuê';
            note = `Chưa lập HĐ kỳ T${stats.month}`;
          }
        }

        const facName =
          room.facility_name ||
          facNameById.get(String(room.boarding_house_id || room.facility_id || '')) ||
          'Nhà trọ';
        const rawCode = String(room.name || room.room_name || room.code || '').trim();
        const fullTenant = String(room.tenant_name || '').trim();
        const tileSub =
          tileStatus === 'vacant'
            ? price > 0
              ? compactShortMoney(price)
              : 'Sẵn sàng'
            : tileStatus === 'deposit'
            ? shortPersonName(room.reservation_tenant_name) || 'Giữ chỗ'
            : tileStatus === 'maint'
            ? 'Sửa chữa'
            : shortPersonName(fullTenant) || 'Có khách';

        return {
          id: String(room.id),
          code: rawCode || 'Phòng',
          tenant: fullTenant || (tileStatus === 'vacant' ? 'Phòng trống' : shortLabel),
          tileSub,
          facName,
          price,
          tileStatus,
          shortLabel,
          note,
          debt: totalRoomDebt,
        };
      });
  }, [data.boardingHouses, data.invoices, data.rooms, selectedFacilityId, stats.month, stats.year]);

  const matrixCounts = useMemo(() => {
    let needAction = 0;
    let paid = 0;
    let rented = 0;
    let vacant = 0;
    for (const r of visualRooms) {
      if (r.tileStatus === 'overdue' || r.tileStatus === 'partial' || r.tileStatus === 'unpaid') {
        needAction += 1;
      } else if (r.tileStatus === 'paid') {
        paid += 1;
      } else if (r.tileStatus === 'rented') {
        rented += 1;
      } else if (r.tileStatus === 'vacant') {
        vacant += 1;
      }
    }
    return { all: visualRooms.length, need_action: needAction, paid, rented, vacant };
  }, [visualRooms]);

  const filteredVisualRooms = useMemo(() => {
    if (matrixFilter === 'all') return visualRooms;
    if (matrixFilter === 'need_action') {
      return visualRooms.filter(
        (r) => r.tileStatus === 'overdue' || r.tileStatus === 'partial' || r.tileStatus === 'unpaid',
      );
    }
    return visualRooms.filter((r) => r.tileStatus === matrixFilter);
  }, [visualRooms, matrixFilter]);

  const activeVisualRoom = useMemo(() => {
    const pool = filteredVisualRooms.length > 0 ? filteredVisualRooms : visualRooms;
    if (!pool.length) return null;
    if (selectedRoomId) {
      const found = pool.find((r) => r.id === selectedRoomId);
      if (found) return found;
    }
    return (
      pool.find((r) => r.tileStatus === 'overdue') ||
      pool.find((r) => r.tileStatus === 'unpaid' || r.tileStatus === 'partial') ||
      pool[0]
    );
  }, [filteredVisualRooms, visualRooms, selectedRoomId]);

  const primaryOverdue = stats.overdue[0] ?? null;
  const primaryOverdueRoom = useMemo(() => {
    if (!primaryOverdue) return null;
    const found = data.rooms.find((r: any) => String(r.id) === String(primaryOverdue.room_id));
    return {
      code: found?.name || primaryOverdue.room_name || `${stats.overdueCount} HĐ`,
      tenant: primaryOverdue.tenant_name || found?.tenant_name || `${stats.overdueCount} hóa đơn quá hạn`,
    };
  }, [data.rooms, primaryOverdue, stats.overdueCount]);

  const scrollToDeckCard = (idx: number) => {
    const clamped = Math.max(0, Math.min(2, idx));
    setActiveCardIdx(clamped);
    deckScrollRef.current?.scrollTo({ x: clamped * (deckCardWidth + 12), animated: true });
  };

  const getRoomTilePalette = (status: RoomTileStatus) => {
    if (isDark) {
      const m: Record<RoomTileStatus, { softBg: string; pillBg: string; fg: string; dot: string; ring: string }> = {
        paid: { softBg: 'rgba(16, 185, 129, 0.14)', pillBg: 'rgba(16, 185, 129, 0.18)', fg: '#6EE7B7', dot: '#10B981', ring: '#10B981' },
        rented: { softBg: 'rgba(56, 189, 248, 0.13)', pillBg: 'rgba(56, 189, 248, 0.16)', fg: '#7DD3FC', dot: '#38BDF8', ring: '#38BDF8' },
        overdue: { softBg: 'rgba(244, 63, 94, 0.16)', pillBg: 'rgba(244, 63, 94, 0.22)', fg: '#FDA4AF', dot: '#FB7185', ring: '#FB7185' },
        partial: { softBg: 'rgba(245, 158, 11, 0.16)', pillBg: 'rgba(245, 158, 11, 0.20)', fg: '#FCD34D', dot: '#FBBF24', ring: '#FBBF24' },
        unpaid: { softBg: 'rgba(59, 130, 246, 0.16)', pillBg: 'rgba(59, 130, 246, 0.22)', fg: '#93C5FD', dot: '#3B82F6', ring: '#3B82F6' },
        deposit: { softBg: 'rgba(6, 182, 212, 0.15)', pillBg: 'rgba(6, 182, 212, 0.20)', fg: '#67E8F9', dot: '#06B6D4', ring: '#06B6D4' },
        maint: { softBg: 'rgba(249, 115, 22, 0.15)', pillBg: 'rgba(249, 115, 22, 0.20)', fg: '#FDBA74', dot: '#FB923C', ring: '#FB923C' },
        vacant: { softBg: 'rgba(148, 163, 184, 0.12)', pillBg: 'rgba(148, 163, 184, 0.14)', fg: '#CBD5E1', dot: '#64748B', ring: '#64748B' },
      };
      return m[status];
    }
    const m: Record<RoomTileStatus, { softBg: string; pillBg: string; fg: string; dot: string; ring: string }> = {
      paid: { softBg: '#ECFDF5', pillBg: '#D1FAE5', fg: '#047857', dot: '#10B981', ring: '#059669' },
      rented: { softBg: '#F0F9FF', pillBg: '#E0F2FE', fg: '#0369A1', dot: '#0EA5E9', ring: '#0284C7' },
      overdue: { softBg: '#FFF1F2', pillBg: '#FFE4E6', fg: '#BE123C', dot: '#E11D48', ring: '#E11D48' },
      partial: { softBg: '#FFFBEB', pillBg: '#FEF3C7', fg: '#B45309', dot: '#D97706', ring: '#D97706' },
      unpaid: { softBg: '#EFF6FF', pillBg: '#DBEAFE', fg: '#1D4ED8', dot: '#2563EB', ring: '#2563EB' },
      deposit: { softBg: '#ECFEFF', pillBg: '#CFFAFE', fg: '#0E7490', dot: '#06B6D4', ring: '#0891B2' },
      maint: { softBg: '#FFF7ED', pillBg: '#FFEDD5', fg: '#C2410C', dot: '#F97316', ring: '#EA580C' },
      vacant: { softBg: '#F8FAFC', pillBg: '#EEF2F6', fg: '#64748B', dot: '#94A3B8', ring: '#94A3B8' },
    };
    return m[status];
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchData(true);
  };

  if (loading) {
    return <HomeSkeleton topPad={topPad} styles={styles} />;
  }

  const facilityScopeSubtitle =
    selectedFacilityId === 'all'
      ? `Tất cả ${data.boardingHouses.length} cơ sở · ${stats.totalRooms} phòng`
      : `${activeFacilityName} · ${stats.totalRooms} phòng`;

  return (
    <View style={styles.screen}>
      <TopLoadingBar visible={revalidating && !refreshing} />
      <TabScreenTransition style={styles.screen}>
        <ScrollView
          style={styles.screen}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          }
        >
          {/* ─── #01 Private Navy Stage + H3 Personal Banking Greeting Header ─── */}
          <MercuryTopStage
            bottomRadius={0}
            paddingBottom={48}
            contentFullBleed
            left={
              <View style={styles.h3HeaderLeft}>
                <Text style={styles.h3Greeting} numberOfLines={1}>
                  Xin chào, {firstName}
                </Text>
                <TouchableOpacity
                  style={styles.h3ScopeTrigger}
                  onPress={() => setFacilitySheetOpen(true)}
                  activeOpacity={0.72}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Chọn cơ sở xem tổng quan"
                >
                  <Text style={styles.h3ScopeText} numberOfLines={1}>
                    {facilityScopeSubtitle}
                  </Text>
                  <AppIcon name="chevron-down" size={12} color="#CCFBF1" weight="bold" />
                </TouchableOpacity>
              </View>
            }
            right={
              <StageBareBellBtn
                hasDot={unreadCount > 0 || stats.overdueCount > 0}
                onPress={() => router.push('/notifications' as any)}
                accessibilityLabel="Thông báo"
              />
            }
          >
            {/* Interactive 3-Card Swipeable Metallic Deck */}
            <ScrollView
              ref={deckScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={deckCardWidth + 12}
              decelerationRate="fast"
              contentContainerStyle={styles.deckScrollContent}
              onMomentumScrollEnd={(e) => {
                const idx = Math.round(e.nativeEvent.contentOffset.x / (deckCardWidth + 12));
                setActiveCardIdx(Math.max(0, Math.min(2, idx)));
              }}
            >
              {/* Card 1: Thực thu tháng */}
              <View style={[styles.metallicCard, { width: deckCardWidth }]}>
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                  <Svg width="100%" height="100%" viewBox="0 0 360 190" preserveAspectRatio="none">
                    <Defs>
                      <LinearGradient id="deckGrad1" x1="0" y1="0" x2="1" y2="1">
                        <Stop offset="0" stopColor="#071B4B" stopOpacity="0.62" />
                        <Stop offset="0.58" stopColor="#061740" stopOpacity="0.54" />
                        <Stop offset="1" stopColor="#072D52" stopOpacity="0.52" />
                      </LinearGradient>
                    </Defs>
                    <Rect x="0" y="0" width="360" height="190" fill="url(#deckGrad1)" />
                    <Circle cx="324" cy="34" r="64" stroke="#99F6E4" strokeOpacity="0.18" strokeWidth="1" fill="none" />
                    <Circle cx="324" cy="34" r="44" stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="1" fill="none" />
                    <Circle cx="324" cy="34" r="24" stroke="#5EEAD4" strokeOpacity="0.20" strokeWidth="1" fill="none" />
                  </Svg>
                </View>

                <View style={styles.deckTopRow}>
                  <View style={styles.deckPeriodInline}>
                    <Text style={styles.deckEyebrow}>THỰC THU</Text>
                    <View style={styles.cardPeriodPill}>
                      <TouchableOpacity
                        onPress={() => shiftPeriod(-1)}
                        hitSlop={8}
                        style={styles.cardPeriodArrow}
                        accessibilityLabel="Tháng trước"
                      >
                        <AppIcon name="chevron-back" size={11} color="#99F6E4" weight="bold" />
                      </TouchableOpacity>
                      <Text style={styles.cardPeriodText}>
                        T{stats.month}/{String(stats.year).slice(-2)}
                      </Text>
                      <TouchableOpacity
                        onPress={() => shiftPeriod(1)}
                        disabled={isCurrentPeriod}
                        hitSlop={8}
                        style={[styles.cardPeriodArrow, isCurrentPeriod && { opacity: 0.35 }]}
                        accessibilityLabel="Tháng sau"
                      >
                        <AppIcon name="chevron-forward" size={11} color="#99F6E4" weight="bold" />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.deckTopRight}>
                    <View style={styles.deckPctPill}>
                      <Text style={styles.deckPctPillText}>{stats.collectionRate}%</Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => setHideBalance((v) => !v)}
                      hitSlop={10}
                      activeOpacity={0.7}
                      accessibilityLabel={hideBalance ? 'Hiện số tiền' : 'Ẩn số tiền'}
                    >
                      <AppIcon
                        name={hideBalance ? 'eye-off-outline' : 'eye-outline'}
                        size={16}
                        color="rgba(255,255,255,0.82)"
                      />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.deckAmountRow}>
                  <Text
                    style={styles.deckBigDigits}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                  >
                    {hideBalance ? '••••••••' : moneyDigits(stats.collected)}
                  </Text>
                  {!hideBalance ? <Text style={styles.deckCurrency}>₫</Text> : null}
                </View>
                <Text style={styles.deckSubMeta} numberOfLines={1}>
                  {stats.expected > 0
                    ? `Mục tiêu tháng ${hideBalance ? '••••' : money(stats.expected)}`
                    : 'Chưa phát sinh hóa đơn kỳ này'}
                </Text>

                <GradientProgressBar
                  percent={stats.collectionRate}
                  height={6}
                  darkSurface
                  style={{ marginTop: 12 }}
                />

                <View style={styles.deckFootRow}>
                  <TouchableOpacity
                    style={styles.deckFootCol}
                    onPress={() => router.push('/(tabs)/invoices?filter=unpaid' as any)}
                    activeOpacity={0.72}
                  >
                    <Text style={styles.deckFootLabel}>Còn thiếu</Text>
                    <Text
                      style={[
                        styles.deckFootVal,
                        { color: stats.totalReceivable > 0 ? '#FDA4AF' : '#FFFFFF' },
                      ]}
                      numberOfLines={1}
                    >
                      {hideBalance ? '••••' : compactMoney(stats.totalReceivable)}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.deckFootCol, { alignItems: 'flex-end' }]}
                    onPress={() => router.push('/(tabs)/reports')}
                    activeOpacity={0.72}
                  >
                    <Text style={styles.deckFootLabel}>Lãi ròng</Text>
                    <Text
                      style={[
                        styles.deckFootVal,
                        { color: stats.profit >= 0 ? '#5EEAD4' : '#FDA4AF' },
                      ]}
                      numberOfLines={1}
                    >
                      {hideBalance
                        ? '••••'
                        : `${stats.profit >= 0 ? '+' : ''}${compactMoney(stats.profit)}`}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Card 2: Số dư ví quỹ */}
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => router.push('/wallets' as any)}
                style={[styles.metallicCard, styles.metallicCardBlue, { width: deckCardWidth }]}
              >
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                  <Svg width="100%" height="100%" viewBox="0 0 360 190" preserveAspectRatio="none">
                    <Defs>
                      <LinearGradient id="deckGrad2" x1="0" y1="0" x2="1" y2="1">
                        <Stop offset="0" stopColor="#071945" stopOpacity="0.64" />
                        <Stop offset="0.56" stopColor="#082159" stopOpacity="0.56" />
                        <Stop offset="1" stopColor="#093066" stopOpacity="0.54" />
                      </LinearGradient>
                    </Defs>
                    <Rect x="0" y="0" width="360" height="190" fill="url(#deckGrad2)" />
                    <Circle cx="324" cy="34" r="60" stroke="#BAE6FD" strokeOpacity="0.20" strokeWidth="1" fill="none" />
                    <Circle cx="324" cy="34" r="38" stroke="#5EEAD4" strokeOpacity="0.18" strokeWidth="1" fill="none" />
                  </Svg>
                </View>

                <View style={styles.deckTopRow}>
                  <Text style={styles.deckEyebrow}>SỐ DƯ VÍ QUỸ</Text>
                  <View style={styles.deckTopRight}>
                    <View style={styles.deckPctPill}>
                      <Text style={styles.deckPctPillText}>{data.wallets.length} ví</Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => setHideBalance((v) => !v)}
                      hitSlop={10}
                      activeOpacity={0.7}
                    >
                      <AppIcon
                        name={hideBalance ? 'eye-off-outline' : 'eye-outline'}
                        size={16}
                        color="rgba(255,255,255,0.82)"
                      />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.deckAmountRow}>
                  <Text
                    style={styles.deckBigDigits}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                  >
                    {hideBalance ? '••••••••' : moneyDigits(stats.balance)}
                  </Text>
                  {!hideBalance ? <Text style={styles.deckCurrency}>₫</Text> : null}
                </View>
                <Text style={styles.deckSubMeta} numberOfLines={1}>
                  Tách biệt tiền cọc đang giữ ({hideBalance ? '••••' : compactMoney(stats.deposits)})
                </Text>

                <GradientProgressBar
                  percent={stats.income > 0 ? Math.min(100, Math.max(20, stats.marginPct)) : 65}
                  height={6}
                  darkSurface
                  style={{ marginTop: 12 }}
                />

                <View style={styles.deckFootRow}>
                  <View style={styles.deckFootCol}>
                    <Text style={styles.deckFootLabel}>Thu kỳ T{stats.month}</Text>
                    <Text style={[styles.deckFootVal, { color: '#5EEAD4' }]} numberOfLines={1}>
                      {hideBalance ? '••••' : `+${compactMoney(stats.income)}`}
                    </Text>
                  </View>
                  <View style={[styles.deckFootCol, { alignItems: 'flex-end' }]}>
                    <Text style={styles.deckFootLabel}>Chi phí T{stats.month}</Text>
                    <Text style={[styles.deckFootVal, { color: '#FCD34D' }]} numberOfLines={1}>
                      {hideBalance ? '••••' : `-${compactMoney(stats.expense)}`}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>

              {/* Card 3: Tài sản phòng trọ */}
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => router.push('/(tabs)/facilities')}
                style={[styles.metallicCard, styles.metallicCardTeal, { width: deckCardWidth }]}
              >
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                  <Svg width="100%" height="100%" viewBox="0 0 360 190" preserveAspectRatio="none">
                    <Defs>
                      <LinearGradient id="deckGrad3" x1="0" y1="0" x2="1" y2="1">
                        <Stop offset="0" stopColor="#072742" stopOpacity="0.62" />
                        <Stop offset="0.6" stopColor="#071C45" stopOpacity="0.56" />
                        <Stop offset="1" stopColor="#093556" stopOpacity="0.54" />
                      </LinearGradient>
                    </Defs>
                    <Rect x="0" y="0" width="360" height="190" fill="url(#deckGrad3)" />
                    <Circle cx="324" cy="34" r="58" stroke="#5EEAD4" strokeOpacity="0.22" strokeWidth="1" fill="none" />
                    <Circle cx="324" cy="34" r="34" stroke="#BAE6FD" strokeOpacity="0.20" strokeWidth="1" fill="none" />
                  </Svg>
                </View>

                <View style={styles.deckTopRow}>
                  <Text style={styles.deckEyebrow}>TÀI SẢN PHÒNG</Text>
                  <View style={styles.deckPctPill}>
                    <Text style={styles.deckPctPillText}>{data.boardingHouses.length} cơ sở</Text>
                  </View>
                </View>

                <View style={styles.deckAmountRow}>
                  <Text style={styles.deckBigDigits} numberOfLines={1}>
                    {stats.occupancyRate}%
                  </Text>
                  <Text style={styles.deckCurrency}>lấp đầy</Text>
                </View>
                <Text style={styles.deckSubMeta} numberOfLines={1}>
                  {stats.occupied} đang thuê · {stats.reserved} đã cọc · {stats.vacant} trống
                </Text>

                <GradientProgressBar
                  percent={stats.occupancyRate}
                  height={6}
                  darkSurface
                  style={{ marginTop: 12 }}
                />

                <View style={styles.deckFootRow}>
                  <View style={styles.deckFootCol}>
                    <Text style={styles.deckFootLabel}>Đang vận hành</Text>
                    <Text style={[styles.deckFootVal, { color: '#FFFFFF' }]} numberOfLines={1}>
                      {stats.occupied}/{stats.totalRooms} phòng
                    </Text>
                  </View>
                  <View style={[styles.deckFootCol, { alignItems: 'flex-end' }]}>
                    <Text style={styles.deckFootLabel}>Cần xử lý</Text>
                    <Text style={[styles.deckFootVal, { color: '#BAE6FD' }]} numberOfLines={1}>
                      {stats.vacant} trống · {stats.maintenance} bảo trì
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            </ScrollView>

            {/* Clickable Deck Pagination Indicators */}
            <View style={styles.deckDotsRow}>
              {[0, 1, 2].map((i) => (
                <TouchableOpacity
                  key={i}
                  onPress={() => scrollToDeckCard(i)}
                  hitSlop={8}
                  style={[
                    styles.deckDot,
                    activeCardIdx === i ? styles.deckDotActive : styles.deckDotIdle,
                  ]}
                  accessibilityLabel={`Thẻ tổng quan ${i + 1}`}
                />
              ))}
            </View>
          </MercuryTopStage>

          {/* ─── Main Body: Overlapping Floating Quick Actions → Alerts → Live 12-Room Map → Analytics ─── */}
          <View style={styles.body}>
            {/* 1. Overlapping Sculpted 4-Icon Quick Action Card (Zero Clipping!) */}
            <View style={styles.floatingQuickCard}>
              <QuickActionTile
                icon="flash"
                label="Chốt Đ/N"
                iconColor={isDark ? '#60A5FA' : '#0057FF'}
                tileBg={isDark ? 'rgba(0, 87, 255, 0.18)' : '#EBF2FF'}
                onPress={() => router.push('/utilities' as any)}
                styles={styles}
              />
              <QuickActionTile
                icon="file-plus"
                label="Hóa đơn"
                iconColor={isDark ? '#93C5FD' : '#071633'}
                tileBg={isDark ? 'rgba(147, 197, 253, 0.14)' : '#EEF2F7'}
                onPress={() => setCreateInvoiceSheetOpen(true)}
                styles={styles}
              />
              <QuickActionTile
                icon="money"
                label="Thu tiền"
                iconColor={isDark ? '#16E0CC' : '#009E90'}
                tileBg={isDark ? 'rgba(22, 224, 204, 0.15)' : '#E6FAF8'}
                onPress={() => router.push('/payment/new')}
                styles={styles}
              />
              <QuickActionTile
                icon="qr-code"
                label="Cọc QR"
                iconColor={isDark ? '#38BDF8' : '#0057FF'}
                tileBg={isDark ? 'rgba(56, 189, 248, 0.16)' : '#EBF2FF'}
                onPress={() => router.push('/deposit' as any)}
                styles={styles}
              />
            </View>

            {error ? (
              <View style={styles.errorBanner}>
                <AppIcon name="cloud-offline-outline" size={18} color={colors.danger} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.errorTitle}>Chưa tải được dữ liệu</Text>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
                <TouchableOpacity
                  style={styles.retryPill}
                  onPress={() => fetchData(true)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.retryText}>Thử lại</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* 2. Urgent Action Card (Borderless Soft-Shadow White Card w/ Brand Navy CTA) */}
            {monthlyCostStatus?.isDue || stats.overdueCount > 0 || stats.expiringContracts.length > 0 ? (
              <View style={styles.sectionBlock}>
                <View style={styles.surfaceCardNoPad}>
                  {stats.overdueCount > 0 ? (
                    <TouchableOpacity
                      style={[
                        styles.alertRow,
                        (monthlyCostStatus?.isDue || stats.expiringContracts.length > 0) &&
                          styles.alertRowDivider,
                      ]}
                      onPress={() => router.push('/(tabs)/invoices?filter=overdue' as any)}
                      activeOpacity={0.74}
                    >
                      <View style={styles.urgentRoomBadge}>
                        <Text style={styles.urgentRoomBadgeText} numberOfLines={1}>
                          {stats.overdueCount === 1 && primaryOverdueRoom
                            ? primaryOverdueRoom.code
                            : `${stats.overdueCount} HĐ`}
                        </Text>
                      </View>
                      <View style={styles.alertCopy}>
                        <Text style={styles.alertTitle} numberOfLines={1}>
                          {stats.overdueCount === 1 && primaryOverdueRoom
                            ? primaryOverdueRoom.tenant
                            : `${stats.overdueCount} hóa đơn quá hạn`}
                        </Text>
                        <Text style={styles.alertSub} numberOfLines={1}>
                          Quá hạn · <Text style={styles.alertAmountDanger}>{money(stats.overdueAmount)}</Text>
                        </Text>
                      </View>
                      <View style={styles.urgentNavyCta}>
                        <Text style={styles.urgentNavyCtaText}>Thu ngay</Text>
                      </View>
                    </TouchableOpacity>
                  ) : null}

                  {monthlyCostStatus?.isDue ? (
                    <TouchableOpacity
                      style={[
                        styles.alertRow,
                        stats.expiringContracts.length > 0 && styles.alertRowDivider,
                      ]}
                      onPress={() => router.push('/monthly-costs' as any)}
                      activeOpacity={0.74}
                    >
                      <View style={[styles.urgentRoomBadge, { backgroundColor: colors.warningLight }]}>
                        <AppIcon name="flash" size={16} color={colors.warning} weight="duotone" />
                      </View>
                      <View style={styles.alertCopy}>
                        <Text style={styles.alertTitle} numberOfLines={1}>
                          Chưa chốt chi phí T{monthlyCostStatus.periodLabel}
                        </Text>
                        <Text style={styles.alertSub} numberOfLines={1}>
                          Nhập điện nước, wifi, rác & chi phí định kỳ
                        </Text>
                      </View>
                      <View style={styles.alertOutlineCta}>
                        <Text style={styles.alertOutlineCtaText}>Chốt</Text>
                      </View>
                    </TouchableOpacity>
                  ) : null}

                  {stats.expiringContracts.length > 0 ? (
                    <TouchableOpacity
                      style={styles.alertRow}
                      onPress={() =>
                        stats.expiringContracts.length === 1 && stats.expiringContracts[0].contractId
                          ? router.push(`/contract/${stats.expiringContracts[0].contractId}` as any)
                          : router.push('/(tabs)/contracts' as any)
                      }
                      activeOpacity={0.74}
                    >
                      <View style={[styles.urgentRoomBadge, { backgroundColor: colors.primarySoft }]}>
                        <AppIcon name="file-pen" size={16} color={colors.primary} weight="duotone" />
                      </View>
                      <View style={styles.alertCopy}>
                        <Text style={styles.alertTitle} numberOfLines={1}>
                          {stats.expiringContracts.length} hợp đồng sắp hết hạn
                        </Text>
                        <Text style={styles.alertSub} numberOfLines={1}>
                          {stats.expiringContracts
                            .slice(0, 2)
                            .map((c) => `${c.roomName} (${c.daysLeft <= 0 ? 'đã đến hạn' : `còn ${c.daysLeft} ngày`})`)
                            .join(' · ')}
                        </Text>
                      </View>
                      <AppIcon name="chevron-forward" size={15} color={colors.textMuted} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            ) : null}

            {/* 3. Architectural Visual Room Map ("Sơ đồ phòng") */}
            <View style={styles.surfaceCard}>
              <View style={styles.matrixHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.matrixTitle}>Sơ đồ phòng</Text>
                  <Text style={styles.matrixSub}>
                    {stats.occupied}/{stats.totalRooms} đang thuê · Kỳ T{stats.month}/{stats.year}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => router.push('/(tabs)/facilities')}
                  hitSlop={8}
                  activeOpacity={0.72}
                >
                  <Text style={styles.matrixAction}>Tất cả ({stats.totalRooms}) →</Text>
                </TouchableOpacity>
              </View>

              {visualRooms.length > 0 ? (
                <>
                  {/* Compact status filter pills */}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.matrixFilterRow}
                  >
                    {(
                      [
                        { key: 'all', label: 'Tất cả', count: matrixCounts.all, dot: colors.primary },
                        ...(matrixCounts.need_action > 0
                          ? [{ key: 'need_action' as const, label: 'Cần thu', count: matrixCounts.need_action, dot: colors.danger }]
                          : []),
                        ...(matrixCounts.paid > 0
                          ? [{ key: 'paid' as const, label: 'Đã thu', count: matrixCounts.paid, dot: '#10B981' }]
                          : []),
                        ...(matrixCounts.rented > 0
                          ? [{ key: 'rented' as const, label: 'Đang thuê', count: matrixCounts.rented, dot: '#0EA5E9' }]
                          : []),
                        ...(matrixCounts.vacant > 0
                          ? [{ key: 'vacant' as const, label: 'Trống', count: matrixCounts.vacant, dot: '#94A3B8' }]
                          : []),
                      ] as const
                    ).map((opt) => {
                      const active = matrixFilter === opt.key;
                      return (
                        <TouchableOpacity
                          key={opt.key}
                          onPress={() => setMatrixFilter(opt.key)}
                          activeOpacity={0.76}
                          style={[
                            styles.matrixFilterChip,
                            active && styles.matrixFilterChipActive,
                          ]}
                        >
                          <View style={[styles.matrixFilterDot, { backgroundColor: opt.dot }]} />
                          <Text
                            style={[
                              styles.matrixFilterText,
                              active && styles.matrixFilterTextActive,
                            ]}
                          >
                            {opt.label}
                          </Text>
                          <Text
                            style={[
                              styles.matrixFilterCount,
                              active && styles.matrixFilterCountActive,
                            ]}
                          >
                            {opt.count}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.matrixGrid}>
                    {filteredVisualRooms.slice(0, 9).map((room) => {
                      const pal = getRoomTilePalette(room.tileStatus);
                      const isSelected = activeVisualRoom?.id === room.id;
                      return (
                        <TouchableOpacity
                          key={room.id}
                          style={[
                            styles.matrixTile,
                            {
                              backgroundColor: isSelected ? pal.softBg : colors.background,
                              borderColor: isSelected ? pal.ring : colors.border,
                              borderWidth: isSelected ? 1.5 : 1,
                            },
                          ]}
                          onPress={() => setSelectedRoomId(room.id)}
                          activeOpacity={0.76}
                          accessibilityRole="button"
                          accessibilityLabel={`Phòng ${room.code} ${room.shortLabel}`}
                        >
                          <View style={styles.matrixTileTop}>
                            <Text style={styles.matrixTileCode} numberOfLines={1}>
                              {room.code}
                            </Text>
                            <View style={[styles.matrixTileDot, { backgroundColor: pal.dot }]} />
                          </View>
                          <Text style={styles.matrixTileTenant} numberOfLines={1}>
                            {room.tileSub}
                          </Text>
                          <View style={[styles.matrixTileBadge, { backgroundColor: pal.pillBg }]}>
                            <Text style={[styles.matrixTileStatus, { color: pal.fg }]} numberOfLines={1}>
                              {room.shortLabel}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {filteredVisualRooms.length > 9 ? (
                    <TouchableOpacity
                      style={styles.matrixMoreLink}
                      onPress={() => router.push('/(tabs)/facilities')}
                      activeOpacity={0.72}
                    >
                      <Text style={styles.matrixMoreText}>
                        Xem thêm {filteredVisualRooms.length - 9} phòng khác →
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  {activeVisualRoom ? (() => {
                    const activePal = getRoomTilePalette(activeVisualRoom.tileStatus);
                    return (
                      <TouchableOpacity
                        style={[
                          styles.matrixInspector,
                          { borderLeftColor: activePal.dot },
                        ]}
                        onPress={() => router.push(`/room/${activeVisualRoom.id}` as any)}
                        activeOpacity={0.78}
                      >
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.inspectorTitle} numberOfLines={1}>
                            {activeVisualRoom.code} · {activeVisualRoom.tenant}
                          </Text>
                          <Text style={styles.inspectorSub} numberOfLines={1}>
                            {activeVisualRoom.facName} · {activeVisualRoom.note}
                          </Text>
                        </View>
                        <View style={styles.inspectorPricePill}>
                          <Text
                            style={[
                              styles.inspectorPriceText,
                              activeVisualRoom.debt > 0 && { color: colors.danger },
                            ]}
                          >
                            {activeVisualRoom.debt > 0
                              ? compactMoney(activeVisualRoom.debt)
                              : activeVisualRoom.price > 0
                              ? compactMoney(activeVisualRoom.price)
                              : 'Chi tiết'}
                          </Text>
                          <AppIcon name="chevron-forward" size={13} color={colors.textMuted} />
                        </View>
                      </TouchableOpacity>
                    );
                  })() : null}
                </>
              ) : (
                <Text style={styles.roomInlineBreakdown}>
                  Chưa có phòng nào. Chạm &quot;Tất cả&quot; để tạo cơ sở và phòng mới.
                </Text>
              )}

              {selectedFacilityId === 'all' && stats.facilitiesPerformance.length > 1 ? (
                <View style={styles.facPerfList}>
                  {stats.facilitiesPerformance.slice(0, 4).map((fac) => {
                    const occPct = toPercent(fac.occupancyRate);
                    const colPct = toPercent(fac.collectedRate);
                    return (
                      <TouchableOpacity
                        key={fac.id}
                        style={styles.facPerfRow}
                        activeOpacity={0.76}
                        onPress={() => setSelectedFacilityId(String(fac.id))}
                      >
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.facPerfName} numberOfLines={1}>
                            {fac.name}
                          </Text>
                          <Text style={styles.facPerfMeta}>
                            {fac.occupied}/{fac.roomCount} phòng · {occPct}%
                          </Text>
                        </View>
                        <View style={styles.facPerfRight}>
                          <Text style={styles.facPerfCollected}>Thu {colPct}%</Text>
                          {fac.receivable > 0 ? (
                            <Text style={styles.facPerfDebt}>Thiếu {compactMoney(fac.receivable)}</Text>
                          ) : (
                            <Text style={styles.facPerfOk}>Đã thu đủ</Text>
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}
            </View>

            {/* 5. Phân tích & Xu hướng (Crisp White Card · 3-Option SegmentedControl · Exact T12 Math) */}
            <SectionHeader
              title="Phân tích & Xu hướng"
              action={
                analyticsTab === 'trend'
                  ? 'Báo cáo →'
                  : analyticsTab === 'collection'
                  ? 'Hóa đơn →'
                  : 'Sổ quỹ →'
              }
              onPress={() =>
                router.push(
                  analyticsTab === 'trend'
                    ? '/(tabs)/reports'
                    : analyticsTab === 'collection'
                    ? '/(tabs)/invoices'
                    : '/(tabs)/transactions',
                )
              }
              styles={styles}
            />
            <View style={styles.surfaceCard}>
              <SegmentedControl
                size="sm"
                value={analyticsTab}
                onChange={setAnalyticsTab}
                style={{ marginBottom: 14 }}
                options={[
                  { key: 'trend', label: 'Xu hướng' },
                  { key: 'collection', label: 'Thu tiền' },
                  { key: 'expense', label: 'Chi phí' },
                ]}
              />

              {analyticsTab === 'trend' ? (
                cashflowMonths.length > 0 ? (
                  <CashflowAreaChart
                    months={cashflowMonths}
                    selectedIndex={selectedBarIdx}
                    onSelectIndex={setSelectedBarIdx}
                    range={chartRange}
                    onRangeChange={setChartRange}
                  />
                ) : (
                  <View style={styles.chartEmpty}>
                    <Text style={styles.chartEmptyText}>
                      Chưa đủ dữ liệu dòng tiền để vẽ biểu đồ xu hướng
                    </Text>
                  </View>
                )
              ) : analyticsTab === 'collection' ? (
                <View>
                  <View style={styles.donutSplitRow}>
                    <DonutChart
                      size={104}
                      strokeWidth={10}
                      centerValue={`${stats.collectionRate}%`}
                      centerLabel={`Kỳ T${stats.month}`}
                      segments={[
                        { value: stats.collected, color: colors.primary },
                        { value: stats.currentMonthNotDue, color: colors.borderStrong },
                        ...(stats.currentMonthOverdue > 0
                          ? [{ value: stats.currentMonthOverdue, color: colors.danger }]
                          : []),
                      ]}
                    />
                    <View style={styles.donutLegendCol}>
                      <View style={styles.donutLegendItem}>
                        <View style={styles.donutLegendLeft}>
                          <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
                          <Text style={styles.donutLegendLabel}>Đã thu T{stats.month}</Text>
                        </View>
                        <Text style={styles.donutLegendVal}>
                          {money(stats.collected)}
                        </Text>
                      </View>
                      <View style={styles.donutLegendItem}>
                        <View style={styles.donutLegendLeft}>
                          <View style={[styles.legendDot, { backgroundColor: colors.borderStrong }]} />
                          <Text style={styles.donutLegendLabel}>
                            {stats.currentMonthOverdue > 0 ? `Chưa hạn T${stats.month}` : `Chưa thu T${stats.month}`}
                          </Text>
                        </View>
                        <Text style={styles.donutLegendVal}>{money(stats.currentMonthNotDue)}</Text>
                      </View>
                      {stats.currentMonthOverdue > 0 ? (
                        <View style={styles.donutLegendItem}>
                          <View style={styles.donutLegendLeft}>
                            <View style={[styles.legendDot, { backgroundColor: colors.danger }]} />
                            <Text style={styles.donutLegendLabel}>Quá hạn T{stats.month}</Text>
                          </View>
                          <Text style={[styles.donutLegendVal, { color: colors.danger }]}>
                            {money(stats.currentMonthOverdue)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.metricRows}>
                    <MetricRow
                      label={`Tổng hóa đơn kỳ T${stats.month}`}
                      value={money(stats.expected)}
                      styles={styles}
                    />
                    {stats.priorOverdueAmount > 0 ? (
                      <>
                        <MetricRow
                          label={`Nợ kỳ trước chuyển sang (${stats.priorOverdueCount} HĐ)`}
                          value={`+${money(stats.priorOverdueAmount)}`}
                          valueColor={colors.danger}
                          styles={styles}
                        />
                        <TouchableOpacity
                          activeOpacity={0.74}
                          onPress={() => router.push('/(tabs)/invoices?filter=unpaid' as any)}
                          style={styles.priorDebtRow}
                        >
                          <Text style={styles.priorDebtLabel}>
                            Tổng còn phải thu (T{stats.month} + nợ cũ)
                          </Text>
                          <Text style={styles.priorDebtVal}>
                            {money(stats.totalReceivable)}
                          </Text>
                        </TouchableOpacity>
                      </>
                    ) : null}
                    <MetricRow
                      label={
                        stats.contractDepositCount > 0 || stats.reservationDepositCount > 0
                          ? `Tiền cọc đang giữ (${stats.contractDepositCount} HĐ${stats.reservationDepositCount > 0 ? ` · ${stats.reservationDepositCount} giữ chỗ` : ''})`
                          : 'Tiền cọc đang giữ'
                      }
                      value={money(stats.deposits)}
                      last
                      styles={styles}
                    />
                  </View>
                </View>
              ) : (
                <View>
                  {stats.expenseComposition.length > 0 && stats.expense > 0 ? (
                    <View style={styles.donutSplitRow}>
                      <DonutChart
                        size={104}
                        strokeWidth={10}
                        compactCenter
                        centerValue={compactMoney(stats.expense)}
                        centerLabel="Tổng chi"
                        segments={stats.expenseComposition.map((item, idx) => ({
                          value: Number(item.amount || 0),
                          color: EXPENSE_CHART_COLORS[idx % EXPENSE_CHART_COLORS.length],
                        }))}
                      />
                      <View style={styles.donutLegendCol}>
                        {stats.expenseComposition.slice(0, 4).map((item, idx) => {
                          const share =
                            stats.expense > 0 ? Math.round((Number(item.amount || 0) / stats.expense) * 100) : 0;
                          return (
                            <View key={item.name} style={styles.donutLegendItem}>
                              <View style={styles.donutLegendLeft}>
                                <View
                                  style={[
                                    styles.legendDot,
                                    { backgroundColor: EXPENSE_CHART_COLORS[idx % EXPENSE_CHART_COLORS.length] },
                                  ]}
                                />
                                <Text style={styles.donutLegendLabel} numberOfLines={1}>
                                  {item.name}
                                </Text>
                              </View>
                              <Text style={styles.donutLegendVal} numberOfLines={1}>
                                {compactShortMoney(item.amount)} · {share}%
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  ) : (
                    <View style={styles.chartEmpty}>
                      <Text style={styles.chartEmptyText}>
                        Chưa ghi nhận chi phí vận hành trong T{stats.month}/{stats.year}
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* 6. Hoạt động gần đây (Strict Monochrome Ink Banking Ledger) */}
            <View style={styles.ledgerHeader}>
              <SegmentedControl
                size="sm"
                value={ledgerTab}
                onChange={setLedgerTab}
                style={{ flex: 1, maxWidth: 232 }}
                options={[
                  { key: 'invoices', label: 'Hóa đơn đã thu' },
                  { key: 'transactions', label: 'Sổ quỹ' },
                ]}
              />
              <TouchableOpacity
                onPress={() =>
                  router.push(ledgerTab === 'invoices' ? '/(tabs)/invoices' : '/(tabs)/transactions')
                }
                hitSlop={8}
              >
                <Text style={styles.sectionAction}>Tất cả →</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.surfaceCardNoPad}>
              {ledgerTab === 'invoices' ? (
                stats.paidInvoices.length ? (
                  stats.paidInvoices.slice(0, 4).map((invoice, idx, arr) => (
                    <TouchableOpacity
                      key={invoice.id}
                      style={[styles.listRow, idx === arr.length - 1 && styles.listRowLast]}
                      onPress={() => router.push(`/invoice/${invoice.id}`)}
                      activeOpacity={0.72}
                    >
                      <View style={styles.listIcon}>
                        <AppIcon name="checkmark" size={16} color={colors.textPrimary} weight="bold" />
                      </View>
                      <View style={styles.listCopy}>
                        <Text style={styles.listTitle} numberOfLines={1}>
                          {invoice.room_name || 'Hóa đơn tiền phòng'}
                        </Text>
                        <Text style={styles.listMeta}>
                          Kỳ T{invoice.month}/{invoice.year}
                          {invoice.tenant_name ? ` · ${invoice.tenant_name}` : ''}
                        </Text>
                      </View>
                      <Text style={styles.listAmount}>
                        +{money(invoice.total_amount)}
                      </Text>
                    </TouchableOpacity>
                  ))
                ) : (
                  <EmptyLedger
                    icon="receipt-outline"
                    title="Chưa có hóa đơn đã thu"
                    description="Hóa đơn hoàn tất trong tháng sẽ xuất hiện tại đây."
                    action="Tạo hóa đơn"
                    onPress={() => router.push('/invoice/new')}
                    colors={colors}
                    styles={styles}
                  />
                )
              ) : stats.monthTransactions.length ? (
                stats.monthTransactions.slice(0, 4).map((transaction, idx, arr) => {
                  const income = transaction.type === 'income';
                  return (
                    <TouchableOpacity
                      key={transaction.id}
                      style={[styles.listRow, idx === arr.length - 1 && styles.listRowLast]}
                      onPress={() => router.push('/(tabs)/transactions')}
                      activeOpacity={0.72}
                    >
                      <View style={styles.listIcon}>
                        <AppIcon
                          name={income ? 'arrow-down-left' : 'arrow-up-right'}
                          size={16}
                          color={income ? colors.textPrimary : colors.textSecondary}
                          weight="bold"
                        />
                      </View>
                      <View style={styles.listCopy}>
                        <Text style={styles.listTitle} numberOfLines={2}>
                          {transaction.description || 'Giao dịch'}
                        </Text>
                        <Text style={styles.listMeta}>
                          {transaction.date
                            ? new Date(transaction.date).toLocaleDateString('vi-VN')
                            : 'Tháng này'}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.listAmount,
                          !income && { color: colors.textSecondary },
                        ]}
                      >
                        {income ? '+' : '-'}
                        {money(transaction.amount)}
                      </Text>
                    </TouchableOpacity>
                  );
                })
              ) : (
                <EmptyLedger
                  icon="arrows-left-right"
                  title="Chưa có giao dịch tháng này"
                  description="Ghi khoản thu hoặc chi để theo dõi dòng tiền chính xác."
                  action="Ghi thu chi"
                  onPress={() => router.push('/transactions/new')}
                  colors={colors}
                  styles={styles}
                />
              )}
            </View>
          </View>
        </ScrollView>
      </TabScreenTransition>

      <BottomSheetModal
        visible={createInvoiceSheetOpen}
        onClose={() => setCreateInvoiceSheetOpen(false)}
        title="Tạo hóa đơn tiền phòng"
        subtitle="Chọn cách lập hóa đơn phù hợp"
      >
        <View style={{ padding: 16, gap: 10 }}>
          <TouchableOpacity
            onPress={() => {
              setCreateInvoiceSheetOpen(false);
              router.push('/invoice/bulk' as any);
            }}
            activeOpacity={0.78}
            accessibilityRole="button"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 14,
              borderRadius: 14,
              backgroundColor: colors.primarySoft,
              borderWidth: 1,
              borderColor: colors.primarySoftBorder,
            }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
              <AppIcon name="layers-outline" size={20} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary }}>
                Lập hóa đơn hàng loạt nhiều phòng
              </Text>
              <Text style={{ fontSize: 12.5, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary, marginTop: 2 }}>
                Chốt số điện nước và tạo hóa đơn cho cả dãy trong 1 lần
              </Text>
            </View>
            <AppIcon name="chevron-forward" size={18} color={colors.primaryDark} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              setCreateInvoiceSheetOpen(false);
              router.push('/invoice/new' as any);
            }}
            activeOpacity={0.78}
            accessibilityRole="button"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 14,
              borderRadius: 14,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
              <AppIcon name="receipt-outline" size={20} color={colors.textPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary }}>
                Lập hóa đơn lẻ cho 1 phòng
              </Text>
              <Text style={{ fontSize: 12.5, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary, marginTop: 2 }}>
                Dùng cho phòng mới dọn vào hoặc lập bổ sung riêng lẻ
              </Text>
            </View>
            <AppIcon name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      </BottomSheetModal>

      <BottomSheetModal
        visible={facilitySheetOpen}
        onClose={() => setFacilitySheetOpen(false)}
        title="Phạm vi xem tổng quan"
        subtitle="Lọc doanh thu, công nợ và tỷ lệ lấp đầy theo cơ sở"
      >
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>
          {[
            { id: 'all', name: 'Tất cả cơ sở', meta: `${data.boardingHouses.length} cơ sở · ${data.rooms.length} phòng` },
            ...data.boardingHouses.map((h: any) => ({
              id: String(h.id),
              name: h.name,
              meta: h.address || 'Nhà trọ đang vận hành',
            })),
          ].map((opt) => {
            const active = selectedFacilityId === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                style={[
                  styles.facilityOptRow,
                  active && styles.facilityOptRowActive,
                ]}
                onPress={() => {
                  setSelectedFacilityId(opt.id);
                  setFacilitySheetOpen(false);
                }}
                activeOpacity={0.78}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.facilityOptTitle, active && { color: colors.primaryDark }]}>
                    {opt.name}
                  </Text>
                  <Text style={styles.facilityOptMeta} numberOfLines={1}>
                    {opt.meta}
                  </Text>
                </View>
                {active ? <AppIcon name="checkmark-circle" size={20} color={colors.primary} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomSheetModal>
    </View>
  );
}

function HomeSkeleton({ topPad, styles }: { topPad: number; styles: ReturnType<typeof createStyles> }) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: 100 }}
      showsVerticalScrollIndicator={false}
      accessibilityLabel="Đang tải tổng quan"
    >
      <View style={[styles.heroBand, { paddingTop: topPad, paddingBottom: 20 }]}>
        <View style={styles.topNavRow}>
          <Skeleton width={150} height={28} borderRadius={14} />
          <Skeleton width={32} height={32} borderRadius={16} />
        </View>
        <View style={{ marginTop: 22, gap: 10 }}>
          <Skeleton width={130} height={12} borderRadius={4} />
          <Skeleton width={220} height={36} borderRadius={8} />
          <Skeleton width="100%" height={100} borderRadius={12} />
        </View>
      </View>
      <View style={[styles.body, { gap: 16 }]}>
        <View style={[styles.quickDock, { paddingVertical: 14 }]}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ alignItems: 'center', gap: 8 }}>
              <Skeleton width={48} height={48} borderRadius={24} />
              <Skeleton width={52} height={10} borderRadius={4} />
            </View>
          ))}
        </View>
        <View style={[styles.silkPanel, { gap: 12 }]}>
          <Skeleton width={140} height={14} borderRadius={4} />
          <Skeleton width={180} height={24} borderRadius={6} />
          <Skeleton width="100%" height={7} borderRadius={4} />
        </View>
      </View>
    </ScrollView>
  );
}

function QuickActionTile({
  icon,
  label,
  iconColor,
  tileBg,
  onPress,
  styles,
}: {
  icon: AppIconName;
  label: string;
  iconColor: string;
  tileBg: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <PressableScale
      style={styles.quickItem}
      onPress={onPress}
      scaleTo={MotionTokens.pressScale.tile}
      accessibilityRole="button"
    >
      <View style={[styles.quickIconSquircle, { backgroundColor: tileBg }]}>
        <AppIcon name={icon} size={21} color={iconColor} weight="duotone" />
      </View>
      <Text style={styles.quickLabel} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

function SectionHeader({
  title,
  action,
  onPress,
  styles,
}: {
  title: string;
  action: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <TouchableOpacity onPress={onPress} hitSlop={8} activeOpacity={0.72}>
        <Text style={styles.sectionAction}>{action}</Text>
      </TouchableOpacity>
    </View>
  );
}

function MetricRow({
  label,
  value,
  valueColor,
  last,
  styles,
}: {
  label: string;
  value: string;
  valueColor?: string;
  last?: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={[styles.metricRow, last && styles.metricRowLast]}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
  );
}

function LegendItem({
  color,
  label,
  count,
  styles,
}: {
  color: string;
  label: string;
  count: number;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
      <Text style={styles.legendCount}>{count}</Text>
    </View>
  );
}

function SegmentBtn({
  active,
  label,
  onPress,
  styles,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <TouchableOpacity
      style={[styles.segmentBtn, active && styles.segmentBtnActive]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function EmptyLedger({
  icon,
  title,
  description,
  action,
  onPress,
  colors,
  styles,
}: {
  icon: AppIconName;
  title: string;
  description: string;
  action: string;
  onPress: () => void;
  colors: ThemePalette;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}>
        <AppIcon name={icon} size={22} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDescription}>{description}</Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={onPress} activeOpacity={0.75}>
        <Text style={styles.emptyBtnText}>{action}</Text>
        <AppIcon name="arrow-forward-outline" size={15} color={colors.primary} />
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemePalette, isDark: boolean) => {
  const cardShadow = getCardShadow(isDark);
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    scrollContent: { paddingBottom: 108 },

    // ─── Real Mercury iOS Open Header (1 Clean Row · Pure Gallery White) ───
    heroBand: {
      backgroundColor: colors.background,
      paddingHorizontal: 18,
      paddingBottom: 8,
    },
    topNavRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      minHeight: 36,
    },
    topScopeGroup: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minWidth: 0,
    },
    scopeHeaderTrigger: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingVertical: 4,
    },
    brandMark: {
      width: 28,
      height: 28,
      borderRadius: 8,
      backgroundColor: colors.ctaBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    brandMarkText: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.ctaText,
      letterSpacing: -0.3,
    },
    scopeHeaderTitle: {
      flexShrink: 1,
      fontSize: 16.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
      letterSpacing: -0.3,
    },

    // ─── Sculpted Obsidian-Indigo Gradient Hero Card (Sole Focal Point) ───
    heroCardWrap: {
      marginTop: 14,
    },
    heroLabelLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    heroCaption: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(255, 255, 255, 0.68)',
    },
    heroMarginInline: {
      marginLeft: 'auto',
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      color: 'rgba(255, 255, 255, 0.65)',
      fontVariant: ['tabular-nums'],
    },
    heroAmountLine: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 10,
    },
    heroNumberRow: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'baseline',
      flexWrap: 'nowrap',
      gap: 4,
    },
    heroDigits: {
      fontSize: 34,
      lineHeight: 40,
      fontFamily: Typography.fontFamily.medium,
      color: '#FFFFFF',
      letterSpacing: -1.1,
      fontVariant: ['tabular-nums'],
    },
    heroCurrency: {
      fontSize: 18,
      lineHeight: 24,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(255, 255, 255, 0.56)',
    },
    heroExpectedMeta: {
      marginLeft: 2,
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(255, 255, 255, 0.54)',
      fontVariant: ['tabular-nums'],
    },
    heroPctText: {
      fontSize: 15,
      fontFamily: Typography.fontFamily.medium,
      color: 'rgba(255, 255, 255, 0.92)',
      fontVariant: ['tabular-nums'],
    },
    heroEmptyTitle: {
      marginTop: 10,
      fontSize: 16,
      lineHeight: 22,
      fontFamily: Typography.fontFamily.medium,
      color: 'rgba(255, 255, 255, 0.8)',
    },
    heroAmountNegative: { color: '#FCA5A5' },
    inlineKpiRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 16,
      paddingTop: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255, 255, 255, 0.14)',
    },
    inlineKpiItem: {
      flex: 1,
      gap: 3,
    },
    inlineKpiSep: {
      width: StyleSheet.hairlineWidth,
      height: 24,
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      marginHorizontal: 10,
    },
    inlineKpiLabel: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(255, 255, 255, 0.56)',
    },
    inlineKpiVal: {
      fontSize: 14.5,
      fontFamily: Typography.fontFamily.medium,
      color: '#FFFFFF',
      letterSpacing: -0.2,
      fontVariant: ['tabular-nums'],
    },

    // ─── H3 Personal Banking Greeting Header + #01 Metallic Card Deck ───
    h3HeaderLeft: {
      flex: 1,
      minWidth: 0,
    },
    h3Greeting: {
      fontSize: 19,
      lineHeight: 24,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      letterSpacing: -0.35,
    },
    h3ScopeTrigger: {
      marginTop: 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      alignSelf: 'flex-start',
    },
    h3ScopeText: {
      fontSize: 12.5,
      lineHeight: 16,
      fontFamily: Typography.fontFamily.semibold,
      color: '#CCFBF1',
    },
    deckScrollContent: {
      paddingHorizontal: 18,
      gap: 12,
    },
    metallicCard: {
      borderRadius: 18,
      padding: 16,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.22)',
      position: 'relative',
    },
    metallicCardBlue: {
      borderColor: 'rgba(255, 255, 255, 0.22)',
    },
    metallicCardTeal: {
      borderColor: 'rgba(153, 246, 228, 0.28)',
    },
    deckTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    deckPeriodInline: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flexShrink: 1,
    },
    deckEyebrow: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.bold,
      color: '#5EEAD4',
      letterSpacing: 0.45,
    },
    cardPeriodPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 6,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: 'rgba(255, 255, 255, 0.09)',
    },
    cardPeriodArrow: {
      width: 18,
      height: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardPeriodText: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.semibold,
      color: '#E0F2FE',
      fontVariant: ['tabular-nums'],
    },
    deckTopRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    deckPctPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: 'rgba(0, 200, 184, 0.22)',
    },
    deckPctPillText: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      fontVariant: ['tabular-nums'],
    },
    deckAmountRow: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 5,
    },
    deckBigDigits: {
      fontSize: 29,
      lineHeight: 34,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      letterSpacing: -0.9,
      fontVariant: ['tabular-nums'],
    },
    deckCurrency: {
      fontSize: 16,
      fontFamily: Typography.fontFamily.semibold,
      color: '#5EEAD4',
    },
    deckSubMeta: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(224, 242, 254, 0.72)',
      fontVariant: ['tabular-nums'],
    },
    deckFootRow: {
      marginTop: 13,
      paddingTop: 11,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: 'rgba(255, 255, 255, 0.12)',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    deckFootCol: {
      gap: 2,
    },
    deckFootLabel: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(186, 230, 253, 0.65)',
    },
    deckFootVal: {
      fontSize: 14,
      fontFamily: Typography.fontFamily.bold,
      fontVariant: ['tabular-nums'],
    },
    deckDotsRow: {
      marginTop: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    deckDot: {
      height: 5,
      borderRadius: 3,
    },
    deckDotActive: {
      width: 20,
      backgroundColor: '#FFFFFF',
    },
    deckDotIdle: {
      width: 6,
      backgroundColor: 'rgba(255, 255, 255, 0.38)',
    },

    // ─── Body & Overlapping Floating 4-Icon Quick Card ───
    body: {
      paddingHorizontal: 16,
    },
    floatingQuickCard: {
      marginTop: -30,
      marginBottom: 14,
      borderRadius: 18,
      backgroundColor: colors.surface,
      paddingVertical: 12,
      paddingHorizontal: 8,
      flexDirection: 'row',
      justifyContent: 'space-between',
      ...(isDark
        ? { borderWidth: 1, borderColor: colors.border }
        : Platform.select({
            web: { boxShadow: '0 8px 22px -6px rgba(7, 22, 51, 0.12)' } as any,
            ios: {
              shadowColor: '#071633',
              shadowOffset: { width: 0, height: 6 },
              shadowOpacity: 0.11,
              shadowRadius: 16,
            },
            android: { elevation: 5 },
          })),
    },
    quickDock: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingTop: 14,
      paddingBottom: 14,
    },
    quickItem: {
      flex: 1,
      alignItems: 'center',
      paddingHorizontal: 2,
    },
    quickIconSquircle: {
      width: 46,
      height: 46,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickLabel: {
      marginTop: 7,
      fontSize: 11.5,
      lineHeight: 15,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
      textAlign: 'center',
    },
    urgentRoomBadge: {
      width: 42,
      height: 42,
      borderRadius: 13,
      backgroundColor: colors.dangerLight,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    urgentRoomBadgeText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.bold,
      color: colors.dangerDark,
      fontVariant: ['tabular-nums'],
    },
    urgentNavyCta: {
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 12,
      backgroundColor: colors.ctaBg,
    },
    urgentNavyCtaText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.bold,
      color: colors.ctaText,
    },

    // ─── Visual 12-Room Matrix Card ───
    matrixHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
      gap: 8,
    },
    matrixTitle: {
      fontSize: 15,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.2,
    },
    matrixSub: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    matrixAction: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.primary,
    },
    matrixFilterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingBottom: 11,
    },
    matrixFilterChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    matrixFilterChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    matrixFilterDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    matrixFilterText: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textSecondary,
    },
    matrixFilterTextActive: {
      fontFamily: Typography.fontFamily.semibold,
      color: colors.primary,
    },
    matrixFilterCount: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    matrixFilterCountActive: {
      color: colors.primary,
    },
    matrixGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginHorizontal: -4,
      marginBottom: 4,
    },
    matrixTile: {
      width: '31.33%',
      marginHorizontal: '1%',
      marginBottom: 8,
      borderRadius: 13,
      paddingVertical: 9,
      paddingHorizontal: 9,
      justifyContent: 'space-between',
    },
    matrixTileTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 4,
    },
    matrixTileDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      flexShrink: 0,
    },
    matrixTileCode: {
      flex: 1,
      fontSize: 13,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      letterSpacing: -0.2,
    },
    matrixTileTenant: {
      marginTop: 3,
      fontSize: 11,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    matrixTileBadge: {
      marginTop: 6,
      alignSelf: 'flex-start',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
    },
    matrixTileStatus: {
      fontSize: 10,
      fontFamily: Typography.fontFamily.semibold,
    },
    matrixMoreLink: {
      alignItems: 'center',
      paddingVertical: 6,
      marginBottom: 4,
    },
    matrixMoreText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.primary,
    },
    matrixInspector: {
      marginTop: 4,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderLeftWidth: 3.5,
      backgroundColor: colors.background,
      paddingHorizontal: 12,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    inspectorTitle: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
    },
    inspectorSub: {
      marginTop: 2,
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    inspectorPricePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    inspectorPriceText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },

    // ─── Borderless Hairline Alert Section ───
    sectionBlock: {
      marginBottom: 18,
    },
    hairlineList: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 13,
      marginBottom: 14,
      borderRadius: 14,
      backgroundColor: colors.surfaceMuted,
    },
    errorTitle: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
    errorText: { marginTop: 2, fontSize: 11.5, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary },
    retryPill: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.surface,
    },
    retryText: { fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.primary },

    alertRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingVertical: 13,
      paddingHorizontal: 14,
    },
    alertRowDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    alertDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    alertCopy: { flex: 1, minWidth: 0 },
    alertTitle: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
    },
    alertSub: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    alertAmountDanger: {
      fontFamily: Typography.fontFamily.medium,
      color: colors.danger,
      fontVariant: ['tabular-nums'],
    },
    alertOutlineCta: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      backgroundColor: colors.surface,
    },
    alertOutlineCtaText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
    },
    priorDebtRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 9,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: colors.surface,
      marginVertical: 6,
      gap: 8,
    },
    priorDebtLabel: {
      flex: 1,
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    priorDebtVal: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.danger,
      fontVariant: ['tabular-nums'],
    },

    // ─── Section Headers & Crisp White Architectural Cards ───
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 4,
      marginBottom: 9,
    },
    sectionTitle: {
      fontSize: 14.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
      letterSpacing: -0.2,
    },
    sectionAction: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textSecondary,
    },
    surfaceCard: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 16,
      marginBottom: 18,
      ...(isDark
        ? { borderWidth: 1, borderColor: colors.border }
        : Platform.select({
            web: { boxShadow: '0 2px 12px rgba(7, 22, 51, 0.055)' } as any,
            ios: {
              shadowColor: '#071633',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.055,
              shadowRadius: 10,
            },
            android: { elevation: 2 },
          })),
    },
    surfaceCardNoPad: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      overflow: 'hidden',
      marginBottom: 4,
      ...(isDark
        ? { borderWidth: 1, borderColor: colors.border }
        : Platform.select({
            web: { boxShadow: '0 2px 12px rgba(7, 22, 51, 0.055)' } as any,
            ios: {
              shadowColor: '#071633',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.055,
              shadowRadius: 10,
            },
            android: { elevation: 2 },
          })),
    },
    silkPanel: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      marginBottom: 20,
    },
    card: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: 20,
      padding: 16,
      marginBottom: 20,
    },
    collectionTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    cardEyebrow: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textMuted,
    },
    collectionAmount: {
      marginTop: 3,
      fontSize: 22,
      lineHeight: 28,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.4,
      fontVariant: ['tabular-nums'],
    },
    ratePill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.primarySoft,
    },
    ratePillText: {
      fontSize: 14,
      fontFamily: Typography.fontFamily.bold,
      color: colors.primary,
      fontVariant: ['tabular-nums'],
    },
    progressTrack: {
      height: 7,
      marginTop: 14,
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: colors.surfaceMuted,
    },
    progressFill: {
      height: '100%',
      borderRadius: 999,
      backgroundColor: colors.primary,
    },
    metricRows: { marginTop: 12 },
    metricRow: {
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    metricRowLast: { borderBottomWidth: 0, minHeight: 34, paddingTop: 4 },
    metricLabel: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    metricValue: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },

    // ─── Dashboard Charts & Breakdown ───
    chartCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: 12,
    },
    chartCardTitle: {
      fontSize: 14,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
    },
    chartCardSub: {
      marginTop: 1,
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    chartEmpty: {
      paddingVertical: 26,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chartEmptyText: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textMuted,
      textAlign: 'center',
    },
    donutSplitRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      paddingVertical: 4,
    },
    donutLegendCol: {
      flex: 1,
      minWidth: 0,
      gap: 10,
    },
    donutLegendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    donutLegendLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      flexShrink: 1,
      minWidth: 0,
    },
    donutLegendLabel: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textSecondary,
    },
    donutLegendVal: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    roomsTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    facPerfList: {
      marginTop: 14,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      gap: 10,
    },
    facPerfRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    facPerfName: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
    },
    facPerfMeta: {
      marginTop: 2,
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    facPerfRight: {
      alignItems: 'flex-end',
    },
    facPerfCollected: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    facPerfDebt: {
      marginTop: 1,
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.danger,
      fontVariant: ['tabular-nums'],
    },
    facPerfOk: {
      marginTop: 1,
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    facilityOptRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 12,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    facilityOptRowActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primarySoftBorder,
    },
    facilityOptTitle: {
      fontSize: 14,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
    },
    facilityOptMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },

    // ─── Rooms Card ───
    roomsCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 16,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: colors.border,
      ...cardShadow,
    },
    occupancyCircle: {
      width: 78,
      height: 78,
      borderRadius: 22,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    occupancyPct: {
      fontSize: 23,
      lineHeight: 28,
      fontFamily: Typography.fontFamily.bold,
      color: colors.primary,
      letterSpacing: -0.5,
      fontVariant: ['tabular-nums'],
    },
    occupancySub: {
      marginTop: 1,
      fontSize: 10.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.primaryDark,
    },
    roomDetails: { flex: 1, minWidth: 0 },
    roomSummaryTop: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 10,
    },
    roomHeadlineGroup: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
    },
    roomPctBig: {
      fontSize: 22,
      lineHeight: 26,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
      letterSpacing: -0.5,
      fontVariant: ['tabular-nums'],
    },
    roomPctCaption: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    roomCountMeta: {
      flexShrink: 1,
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    roomInlineBreakdown: {
      marginTop: 11,
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    roomInlineStrong: {
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
    },
    roomBar: {
      height: 8,
      flexDirection: 'row',
      gap: 3,
      marginTop: 11,
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: isDark ? colors.border : '#E3E6F2',
    },
    roomBarSegment: { height: '100%', borderRadius: 4 },
    roomLegend: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: 12,
      rowGap: 6,
      marginTop: 10,
    },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    legendDot: { width: 7, height: 7, borderRadius: 4 },
    legendLabel: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textSecondary,
    },
    legendCount: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },

    // ─── Recent Activity Ledger ───
    ledgerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 4,
      marginBottom: 10,
    },
    segmentWrap: {
      flexDirection: 'row',
      gap: 4,
      padding: 3,
      borderRadius: 12,
      backgroundColor: colors.surfaceMuted,
    },
    segmentBtn: {
      height: 32,
      justifyContent: 'center',
      paddingHorizontal: 12,
      borderRadius: 9,
    },
    segmentBtnActive: {
      backgroundColor: colors.surface,
      ...(Platform.OS === 'web'
        ? ({ boxShadow: isDark ? '0 1px 4px rgba(0,0,0,0.3)' : '0 1px 4px rgba(30, 64, 175, 0.08)' } as any)
        : {
            shadowColor: isDark ? '#000' : '#1E40AF',
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: isDark ? 0.25 : 0.08,
            shadowRadius: 3,
            elevation: 1,
          }),
    },
    segmentText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textSecondary,
    },
    segmentTextActive: {
      fontFamily: Typography.fontFamily.bold,
      color: colors.primaryDark,
    },
    ledgerCard: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    listRow: {
      minHeight: 60,
      paddingVertical: 11,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    listRowLast: { borderBottomWidth: 0 },
    listIcon: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    listCopy: { flex: 1, marginHorizontal: 12, minWidth: 0 },
    listTitle: {
      fontSize: 13.5,
      lineHeight: 18,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
    },
    listMeta: {
      marginTop: 2,
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    listAmount: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    emptyState: {
      alignItems: 'center',
      paddingVertical: 26,
      paddingHorizontal: 16,
    },
    emptyIcon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 10,
    },
    emptyTitle: {
      fontSize: 14.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
    },
    emptyDescription: {
      marginTop: 4,
      fontSize: 12.5,
      lineHeight: 18,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
      textAlign: 'center',
    },
    emptyBtn: {
      marginTop: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: colors.primarySoft,
    },
    emptyBtnText: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.primary,
    },
  });
};
