/**
 * TrọCare Mobile — High-Fidelity Landlord Reports Screen
 * An exquisite, analytical dashboard featuring:
 * - Dynamic Boarding House Chip Filter Horizontal Selector
 * - Two Master Operational Tabs: Finance & Utilities / Occupancy & Debts
 * - 6-Month Cash Flow Trend 3D cylinder bar graphs
 * - Complete breakdown of Billed Utilities (Electricity, Water, Service Fees)
 * - Rented/Vacant occupancy ratio progress bars
 * - Outstanding Debts Ledger & Paid Rooms ledger with direct call capabilities
 */

import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Alert,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import DropdownPicker from '@/components/ui/DropdownPicker';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { ScreenReveal } from '@/components/ui/Motion';
import DataErrorState from '@/components/ui/DataErrorState';
import { CardSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { apiGet, peekApiCache } from '@/lib/api';
import { useAppResume } from '@/lib/appLifecycle';
import { formatMoney, isDepositTransactionRow } from '@/lib/rentalOps';
import { logPerfEvent } from '@/lib/telemetry/appPerformance';

type TimePeriod = 'month' | 'quarter' | 'year' | 'multi_year';
type MonthlyTrend = {
  label: string;
  month: number;
  year: number;
  income: number;
  expense: number;
};

type UtilityComparison = {
  key: string;
  label: string;
  electricityIncome: number;
  electricityExpense: number;
  waterIncome: number;
  waterExpense: number;
};

type UtilityCostMonth = {
  key: string;
  label: string;
  electricity: number | null;
  water: number | null;
  wifi: number | null;
  total: number | null;
};

const getMonthKeyFromTransaction = (tx: any) => {
  const period = String(tx.metadata?.period || tx.period || '');
  if (/^\d{4}-\d{2}$/.test(period)) return period;

  const date = new Date(tx.date);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

const getUtilityCostType = (tx: any): 'electricity' | 'water' | 'wifi' | null => {
  const metaType = String(tx?.metadata?.utility || tx?.metadata?.utility_type || '').toLowerCase();
  if (metaType === 'electricity' || metaType === 'electric') return 'electricity';
  if (metaType === 'water') return 'water';
  if (metaType === 'wifi' || metaType === 'internet') return 'wifi';

  const cat = String(tx?.category_name || '').trim().toLowerCase();
  if (cat) {
    // Never misclassify repair/maintenance/general expenses (e.g. "Sửa vòi nước") into utilities
    if (/sửa|bảo trì|vật tư|mua sắm|lương|cọc|tiền phòng|quản lý|rác|vệ sinh|công an|khác/.test(cat)) {
      return null;
    }
    if (cat.includes('wifi') || cat.includes('internet') || cat.includes('mạng')) return 'wifi';
    if (cat.includes('điện') || cat.includes('dien') || cat.includes('electric')) return 'electricity';
    if (cat.includes('nước') || cat.includes('nuoc') || cat.includes('water')) return 'water';
    return null;
  }

  // Fallback to description ONLY when transaction has no category, rejecting repair hardware phrases
  const desc = String(tx?.description || '').toLowerCase();
  if (/sửa|thay|vòi|ống|bơm|bóng đèn|khóa|vệ sinh/.test(desc)) return null;
  if (desc.includes('wifi') || desc.includes('fpt') || desc.includes('vnpt') || desc.includes('internet')) return 'wifi';
  if (desc.includes('evn') || desc.includes('tiền điện') || desc.includes('hóa đơn điện')) return 'electricity';
  if (desc.includes('sawaco') || desc.includes('tiền nước') || desc.includes('hóa đơn nước')) return 'water';
  return null;
};

const formatCompactChartVal = (amount: number): string => {
  if (!amount || amount <= 0) return '';
  if (amount >= 1_000_000) {
    const tr = amount / 1_000_000;
    return `${tr >= 10 ? Math.round(tr) : tr.toFixed(1).replace('.', ',')}tr`;
  }
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return String(Math.round(amount));
};

const loadReportTransactions = async (forceRefresh: boolean) => {
  const now = new Date();
  const dateFrom = `${now.getFullYear() - 2}-01-01`;
  const dateTo = now.toISOString().slice(0, 10);
  const pageSize = 500;
  const first = await apiGet<any>(`/transactions?limit=${pageSize}&offset=0&dateFrom=${dateFrom}&dateTo=${dateTo}`, { forceRefresh });
  const total = Number(first?.count || 0);
  const maxRows = 2000;
  const pageCount = Math.min(Math.ceil(total / pageSize), maxRows / pageSize);
  const remaining = await Promise.all(
    Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) =>
      apiGet<any>(`/transactions?limit=${pageSize}&offset=${(index + 1) * pageSize}&dateFrom=${dateFrom}&dateTo=${dateTo}`, { forceRefresh })
    )
  );
  return {
    data: [first, ...remaining].flatMap((response) => response?.data || []),
    truncated: total > maxRows,
    total,
  };
};

function normalizeRoomStatus(room: any): string {
  const stat = String(room.status || '').toLowerCase();
  if (stat === 'occupied' || stat === 'occupied_soon') return 'occupied';
  if (stat === 'maintenance') return 'maintenance';
  if (stat === 'reserved') return 'reserved';
  return 'vacant';
}

export default function RedesignedReportsTab() {
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Navigation & Filter States
  const [activeTab, setActiveTab] = useState<'finance' | 'occupancy'>('finance');
  const [selectedBhId, setSelectedBhId] = useState<string>('all');
  const [period, setPeriod] = useState<TimePeriod>('month');
  const [selectedTrendIdx, setSelectedTrendIdx] = useState<number>(5);
  const [utilityCompareKind, setUtilityCompareKind] = useState<'electricity' | 'water'>('electricity');

  // Database Data States
  const hasWarmCache = Boolean(peekApiCache('/owner/boarding-houses') && peekApiCache('/rental/rooms'));
  const [loading, setLoading] = useState(!hasWarmCache);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [coverageNotice, setCoverageNotice] = useState('');
  const [showAllDebtRooms, setShowAllDebtRooms] = useState(false);
  const [showAllPaidRooms, setShowAllPaidRooms] = useState(false);
  const [facilities, setFacilities] = useState<any[]>(() => (peekApiCache<any>('/owner/boarding-houses')?.data ?? []));
  const [rooms, setRooms] = useState<any[]>(() => (peekApiCache<any>('/rental/rooms')?.data ?? []));
  const [invoices, setInvoices] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [contracts, setContracts] = useState<any[]>(() => (peekApiCache<any>('/rental/contracts')?.data ?? []));
  const hasLoadedRef = React.useRef(false);

  // Fetch Database Information
  const fetchReportData = useCallback(async (forceRefresh = false) => {
    const tab = "reports";
    logPerfEvent("SECONDARY_DATA_START", { tab, forceRefresh });
    try {
      setLoadError('');
      if (hasLoadedRef.current) setRevalidating(true);
      const [facRes, roomRes, invRes, txRes, conRes] = await Promise.all([
        apiGet<any>('/owner/boarding-houses', { forceRefresh }),
        apiGet<any>('/rental/rooms', { forceRefresh }),
        apiGet<any>(`/invoices?includeItems=true&yearFrom=${new Date().getFullYear() - 2}`, { forceRefresh }),
        loadReportTransactions(forceRefresh),
        apiGet<any>('/rental/contracts', { forceRefresh }).catch(() => ({ data: [] })),
      ]);

      setFacilities(facRes?.data ?? []);
      setRooms(roomRes?.data ?? []);
      setInvoices(invRes?.data ?? []);
      setTransactions(txRes?.data ?? []);
      setCoverageNotice(txRes?.truncated ? `Báo cáo đang hiển thị 2.000/${txRes.total} giao dịch gần nhất trong 3 năm.` : '');
      setContracts(conRes?.data ?? []);
      logPerfEvent("TAB_DATA_READY_REPORTS", {
        success: true,
        facilities: (facRes?.data ?? []).length,
        rooms: (roomRes?.data ?? []).length,
        invoices: (invRes?.data ?? []).length,
        transactions: (txRes?.data ?? []).length,
      });
      logPerfEvent("SECONDARY_DATA_READY", { tab, success: true });
    } catch (e: any) {
      console.error('Failed to load analytical reports data:', e);
      setLoadError(e?.message || 'Không thể tải báo cáo. Dữ liệu cũ không bị thay đổi.');
      logPerfEvent("TAB_DATA_READY_REPORTS", { success: false, message: String(e?.message || e) });
      logPerfEvent("SECONDARY_DATA_READY", { tab, success: false });
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
      setRevalidating(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchReportData();
    }, [fetchReportData])
  );

  useAppResume(
    () => {
      setRevalidating(true);
      void fetchReportData(true);
    },
    { minAwayMs: 10000 },
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchReportData(true);
  };

  // 1. Filter Rooms by Selected Boarding House
  const filteredRooms = useMemo(() => {
    if (!selectedBhId || selectedBhId === 'all') return rooms;
    return rooms.filter((r: any) => {
      const bhId = r.boarding_house_id ?? r.boardingHouseId ?? r.building_id ?? r.facility_id;
      return String(bhId) === String(selectedBhId);
    });
  }, [rooms, selectedBhId]);

  // 2. Filter Invoices based on filtered rooms
  const filteredInvoices = useMemo(() => {
    const roomIds = new Set(filteredRooms.map((r: any) => String(r.id)));
    return invoices.filter((i: any) => roomIds.has(String(i.room_id)));
  }, [invoices, filteredRooms]);

  // 3. Filter Transactions based on filtered rooms (via invoices, contracts, or metadata)
  // AND exclude security deposit transactions identically to web & backend /owner/dashboard-summary.
  const filteredTxs = useMemo(() => {
    let result = transactions.filter((tx) => !isDepositTransactionRow(tx));
    if (selectedBhId && selectedBhId !== 'all') {
      const bhRooms = filteredRooms;
      const roomIds = new Set(bhRooms.map((r: any) => String(r.id)));
      const invoicesById = new Map(invoices.map((i: any) => [String(i.id), i]));
      const contractsById = new Map(contracts.map((c: any) => [String(c.id), c]));
      result = result.filter((tx) => {
        const txBhId = tx.metadata?.facilityId
          ?? tx.metadata?.boarding_house_id
          ?? tx.metadata?.boardingHouseId
          ?? tx.boarding_house_id
          ?? tx.boardingHouseId
          ?? tx.facility_id
          ?? tx.facilityId;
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
    return result;
  }, [transactions, selectedBhId, filteredRooms, invoices, contracts]);

  // 4. Period Filtering on filtered transactions
  const periodTxs = useMemo(() => {
    const now = new Date();
    return filteredTxs.filter((t: any) => {
      if (!t.date) return false;
      const td = new Date(t.date);
      if (Number.isNaN(td.getTime()) || td.getTime() > now.getTime()) return false;
      const diffDays = Math.floor((now.getTime() - td.getTime()) / (1000 * 60 * 60 * 24));

      if (period === 'month') {
        return td.getMonth() === now.getMonth() && td.getFullYear() === now.getFullYear();
      }
      if (period === 'quarter') return diffDays <= 90;
      if (period === 'year') return td.getFullYear() === now.getFullYear();
      return true; // shows all
    });
  }, [filteredTxs, period]);

  // Financial calculations
  const totalIncome = useMemo(() =>
    periodTxs.filter((t: any) => t.type === 'income').reduce((sum, t) => sum + Number(t.amount || 0), 0),
    [periodTxs]
  );

  const totalExpense = useMemo(() =>
    periodTxs.filter((t: any) => t.type === 'expense').reduce((sum, t) => sum + Number(t.amount || 0), 0),
    [periodTxs]
  );

  const netCashFlow = totalIncome - totalExpense;
  const oer = totalIncome > 0 ? (totalExpense / totalIncome) * 100 : 0;

  // Occupancy rate & ratios
  const totalRoomsCount = filteredRooms.length;
  const occupiedCount = filteredRooms.filter((r) => normalizeRoomStatus(r) === 'occupied').length;
  const vacantCount = filteredRooms.filter((r) => normalizeRoomStatus(r) === 'vacant').length;
  const otherCount = filteredRooms.filter((r) => {
    const stat = normalizeRoomStatus(r);
    return stat === 'maintenance' || stat === 'reserved';
  }).length;

  const occupancyRate = totalRoomsCount > 0 ? (occupiedCount / totalRoomsCount) * 100 : 0;

  // Revenue breakdown matching backend /owner/cashflow-summary:
  // Proportionally allocates invoice payments across room_fee + invoice_items instead of
  // classifying 100% of "Thu tiền phòng..." payments as room rent.
  const revenueBreakdown = useMemo(() => {
    let roomRent = 0;
    let electricity = 0;
    let water = 0;
    let services = 0;
    const invoicesById = new Map(invoices.map((i: any) => [String(i.id), i]));

    periodTxs.filter((t: any) => t.type === 'income').forEach((t: any) => {
      const amount = Number(t.amount || 0);
      if (amount <= 0) return;

      const linkedInv = t.invoice_id ? invoicesById.get(String(t.invoice_id)) : null;
      if (linkedInv) {
        const invRoom = Math.max(0, Number(linkedInv.room_fee || 0));
        let invElec = 0;
        let invWater = 0;
        let invSvc = 0;
        for (const item of linkedInv.items || []) {
          const itemAmt = Math.max(0, Number(item.amount || 0));
          const itemName = String(item.name || '').toLowerCase();
          if (itemName.includes('điện') || itemName.includes('dien') || itemName.includes('electric')) {
            invElec += itemAmt;
          } else if (itemName.includes('nước') || itemName.includes('nuoc') || itemName.includes('water')) {
            invWater += itemAmt;
          } else {
            invSvc += itemAmt;
          }
        }
        const sumParts = invRoom + invElec + invWater + invSvc;
        if (sumParts > 0) {
          const ratio = amount / sumParts;
          roomRent += invRoom * ratio;
          electricity += invElec * ratio;
          water += invWater * ratio;
          services += invSvc * ratio;
          return;
        }
      }

      const desc = String(t.description || '').toLowerCase();
      const catName = String(t.category_name || '').toLowerCase();
      if (desc.includes('tiền phòng') || desc.includes('tien phong') || catName.includes('phòng') || catName.includes('rent')) {
        roomRent += amount;
      } else if (desc.includes('điện') || desc.includes('dien') || catName.includes('điện') || catName.includes('electricity')) {
        electricity += amount;
      } else if (desc.includes('nước') || desc.includes('nuoc') || catName.includes('nước') || catName.includes('water')) {
        water += amount;
      } else {
        services += amount;
      }
    });

    const total = roomRent + electricity + water + services;
    if (total === 0) return [];
    return [
      { name: 'Tiền phòng', value: Math.round(roomRent), percentage: (roomRent / total) * 100, color: '#2563EB' },
      { name: 'Tiền điện', value: Math.round(electricity), percentage: (electricity / total) * 100, color: '#D97706' },
      { name: 'Tiền nước', value: Math.round(water), percentage: (water / total) * 100, color: '#0EA5E9' },
      { name: 'Dịch vụ khác', value: Math.round(services), percentage: (services / total) * 100, color: '#059669' },
    ].filter(item => item.value > 0);
  }, [periodTxs, invoices]);

  const expenseBreakdown = useMemo(() => {
    let repairs = 0;
    let utilities = 0;
    let serviceCosts = 0;
    let taxes = 0;
    let others = 0;

    periodTxs.filter((t: any) => t.type === 'expense').forEach((t: any) => {
      const desc = String(t.description || '').toLowerCase();
      const catName = String(t.category_name || '').toLowerCase();
      const amount = Number(t.amount || 0);

      if (desc.includes('sửa') || desc.includes('sua') || desc.includes('hỏng') || catName.includes('sửa') || catName.includes('repair')) {
        repairs += amount;
      } else if (desc.includes('thuế') || desc.includes('thue') || catName.includes('thuế') || catName.includes('tax')) {
        taxes += amount;
      } else if (desc.includes('điện') || desc.includes('nước') || desc.includes('dien') || desc.includes('nuoc')) {
        utilities += amount;
      } else if (desc.includes('mạng') || desc.includes('wifi') || desc.includes('rác') || desc.includes('vệ sinh')) {
        serviceCosts += amount;
      } else {
        others += amount;
      }
    });

    const total = repairs + utilities + serviceCosts + taxes + others;
    if (total === 0) return [];
    return [
      { name: 'Bảo trì & Sửa chữa', value: repairs, percentage: (repairs / total) * 100, color: '#F59E0B' },
      { name: 'Điện nước đầu vào', value: utilities, percentage: (utilities / total) * 100, color: '#0EA5E9' },
      { name: 'Wifi & Vệ sinh', value: serviceCosts, percentage: (serviceCosts / total) * 100, color: '#8B5CF6' },
      { name: 'Thuế & Lệ phí', value: taxes, percentage: (taxes / total) * 100, color: '#6366F1' },
      { name: 'Chi phí khác', value: others, percentage: (others / total) * 100, color: '#6B7280' }
    ].filter(item => item.value > 0);
  }, [periodTxs]);

  const utilityComparison = useMemo(() => {
    const now = new Date();
    const rows: UtilityComparison[] = Array.from({ length: 8 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 7 + index, 1);
      return {
        key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
        label: `${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`,
        electricityIncome: 0,
        electricityExpense: 0,
        waterIncome: 0,
        waterExpense: 0,
      };
    });
    const byKey = new Map(rows.map((row) => [row.key, row]));

    filteredInvoices.forEach((invoice: any) => {
      const row = byKey.get(`${invoice.year}-${String(invoice.month).padStart(2, '0')}`);
      if (!row) return;
      const total = Number(invoice.total_amount || 0);
      const paidRatio = total > 0 ? Math.min(1, Number(invoice.paid_amount || 0) / total) : 0;
      (invoice.items || []).forEach((item: any) => {
        const name = String(item.name || '').toLowerCase();
        const received = Number(item.amount || 0) * paidRatio;
        if (name.includes('điện') || name.includes('dien')) row.electricityIncome += received;
        if (name.includes('nước') || name.includes('nuoc')) row.waterIncome += received;
      });
    });

    filteredTxs.filter((tx: any) => tx.type === 'expense').forEach((tx: any) => {
      const monthKey = getMonthKeyFromTransaction(tx);
      if (!monthKey) return;
      const row = byKey.get(monthKey);
      if (!row) return;
      const utilType = getUtilityCostType(tx);
      if (utilType === 'electricity') row.electricityExpense += Number(tx.amount || 0);
      if (utilType === 'water') row.waterExpense += Number(tx.amount || 0);
    });

    return rows;
  }, [filteredInvoices, filteredTxs]);

  const utilityCostStats = useMemo(() => {
    const now = new Date();
    const rows: UtilityCostMonth[] = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
      return {
        key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
        label: `${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`,
        electricity: null,
        water: null,
        wifi: null,
        total: null,
      };
    });
    const byKey = new Map(rows.map((row) => [row.key, row]));

    filteredTxs.filter((tx: any) => tx.type === 'expense').forEach((tx: any) => {
      const monthKey = getMonthKeyFromTransaction(tx);
      if (!monthKey) return;
      const row = byKey.get(monthKey);
      if (!row) return;

      const type = getUtilityCostType(tx);
      if (!type) return;
      const amount = Number(tx.amount || 0);

      if (type === 'electricity') {
        row.electricity = (row.electricity || 0) + amount;
      } else if (type === 'water') {
        row.water = (row.water || 0) + amount;
      } else {
        row.wifi = (row.wifi || 0) + amount;
      }
    });

    rows.forEach((row) => {
      const values = [row.electricity, row.water, row.wifi].filter((value): value is number => value !== null);
      row.total = values.length > 0 ? values.reduce((sum, value) => sum + value, 0) : null;
    });

    const current = rows[rows.length - 1];
    const previous = rows[rows.length - 2];
    const delta = current?.total !== null && previous?.total !== null
      ? Number(current.total || 0) - Number(previous.total || 0)
      : null;
    const validRows = rows.filter((row) => row.total !== null);
    const highest = validRows.reduce<UtilityCostMonth | null>(
      (best, row) => (!best || Number(row.total || 0) > Number(best.total || 0) ? row : best),
      null
    );
    const lowest = validRows.reduce<UtilityCostMonth | null>(
      (best, row) => (!best || Number(row.total || 0) < Number(best.total || 0) ? row : best),
      null
    );
    const average = validRows.length
      ? validRows.reduce((sum, row) => sum + Number(row.total || 0), 0) / validRows.length
      : null;
    const electricityIncreasePct = current?.electricity !== null && previous?.electricity
      ? ((Number(current.electricity || 0) - previous.electricity) / previous.electricity) * 100
      : null;
    const maxTotal = Math.max(...rows.map((row) => Number(row.total || 0)), 1);

    return {
      rows,
      current,
      previous,
      delta,
      highest,
      lowest,
      average,
      electricityIncreasePct: electricityIncreasePct !== null && electricityIncreasePct > 30 ? electricityIncreasePct : null,
      maxTotal,
    };
  }, [filteredTxs]);

  // Compute Debts & Paid rooms list based on all active/historical invoices
  const roomDebtList = useMemo(() => {
    const now = new Date();
    return filteredRooms.map((room: any) => {
      const roomInvoices = filteredInvoices.filter((i: any) =>
        String(i.room_id) === String(room.id)
        && Number(i.month) === now.getMonth() + 1
        && Number(i.year) === now.getFullYear()
      );
      const totalAmount = roomInvoices.reduce((sum, i) => sum + Number(i.total_amount || 0), 0);
      const paidAmount = roomInvoices.reduce((sum, i) => sum + Number(i.paid_amount || 0), 0);
      const debt = Math.max(0, totalAmount - paidAmount);
      return {
        ...room,
        totalAmount,
        paidAmount,
        debt,
        hasInvoice: roomInvoices.some((invoice: any) => Number(invoice.total_amount || 0) > 0),
      };
    });
  }, [filteredRooms, filteredInvoices]);

  const debtRooms = useMemo(() => {
    return roomDebtList.filter((r: any) => r.debt > 0 && r.tenant_name);
  }, [roomDebtList]);

  const paidRooms = useMemo(() => {
    return roomDebtList.filter((r: any) => r.hasInvoice && r.totalAmount > 0 && r.paidAmount >= r.totalAmount && r.tenant_name);
  }, [roomDebtList]);

  const totalOutstandingDebt = useMemo(() => {
    return debtRooms.reduce((sum, r) => sum + r.debt, 0);
  }, [debtRooms]);

  // Monthly trends calculations (last 6 months)
  const computeMonthlyTrends = useCallback(() => {
    const months: MonthlyTrend[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        label: `T${d.getMonth() + 1}`,
        month: d.getMonth(),
        year: d.getFullYear(),
        income: 0,
        expense: 0,
      });
    }

    filteredTxs.forEach((t: any) => {
      if (!t.date) return;
      const td = new Date(t.date);
      const match = months.find(m => m.month === td.getMonth() && m.year === td.getFullYear());
      if (match) {
        if (t.type === 'income') match.income += Number(t.amount || 0);
        else if (t.type === 'expense') match.expense += Number(t.amount || 0);
      }
    });

    const maxVal = Math.max(...months.map(m => Math.max(m.income, m.expense)), 1000000);
    return { months, maxVal };
  }, [filteredTxs]);

  const { months: trendData, maxVal: trendMax } = useMemo(() => computeMonthlyTrends(), [computeMonthlyTrends]);

  // Year-over-Year comparison data
  const yearlyAnalytics = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years = Array.from(new Set([
      currentYear,
      ...filteredTxs.map((t) => t.date ? new Date(t.date).getFullYear() : NaN),
      ...filteredInvoices.map((i) => Number(i.year)),
    ].filter(Number.isFinite))).sort((a, b) => a - b).slice(-3);
    return years.map(y => {
      const yearTxs = filteredTxs.filter(t => t.date && new Date(t.date).getFullYear() === y);
      const inc = yearTxs.filter(t => t.type === 'income').reduce((sum, t) => sum + Number(t.amount || 0), 0);
      const exp = yearTxs.filter(t => t.type === 'expense').reduce((sum, t) => sum + Number(t.amount || 0), 0);
      const net = inc - exp;

      const yearInvoices = filteredInvoices.filter(i => i.year === y);
      const expBilling = yearInvoices.reduce((sum, i) => sum + Number(i.total_amount || 0), 0);
      const colBilling = yearInvoices.reduce((sum, i) => sum + Number(i.paid_amount || 0), 0);
      const collRate = expBilling > 0 ? (colBilling / expBilling) * 100 : 0;

      return {
        year: y,
        income: inc,
        expense: exp,
        netFlow: net,
        collectionRate: collRate,
      };
    });
  }, [filteredTxs, filteredInvoices]);

  // Make direct phone calls to tenants
  const handlePhoneCall = (phone: string, tenantName: string) => {
    if (!phone) return;
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    Alert.alert(
      'Liên hệ người thuê',
      `Bạn có muốn gọi cho khách thuê ${tenantName} (${phone})?`,
      [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Gọi điện', onPress: () => Linking.openURL(`tel:${cleanPhone}`).catch(() => {
          Alert.alert('Lỗi', 'Không thể khởi động ứng dụng gọi điện.');
        })}
      ]
    );
  };

  return (
    <View style={styles.safe}>
      {/* Compact Top Control Bar: Facility & Period Dropdowns + 2-Tab Switcher (zero clipped chip rows!) */}
      <View style={styles.topControlsBar}>
        <View style={styles.dropdownRow}>
          <DropdownPicker
            title="Chọn cơ sở"
            icon="business-outline"
            value={selectedBhId}
            defaultValue="all"
            onChange={setSelectedBhId}
            options={[
              { value: 'all', label: 'Tất cả cơ sở' },
              ...facilities.map((fac) => ({ value: fac.id, label: fac.name })),
            ]}
            style={{ flex: 1.25 }}
          />
          {activeTab === 'finance' ? (
            <DropdownPicker
              title="Khoảng thời gian"
              icon="calendar-outline"
              value={period}
              defaultValue="month"
              onChange={(val) => setPeriod(val as TimePeriod)}
              options={[
                { value: 'month', label: 'Tháng này' },
                { value: 'quarter', label: '90 ngày' },
                { value: 'year', label: 'Năm nay' },
                { value: 'multi_year', label: 'Nhiều năm' },
              ]}
              style={{ flex: 0.9 }}
            />
          ) : null}
        </View>

        <SegmentedControl
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { key: 'finance', label: 'Tài chính & Điện nước', icon: 'trending-up' },
            { key: 'occupancy', label: 'Trạng thái & Công nợ', icon: 'people' },
          ]}
        />
      </View>
      <TopLoadingBar visible={revalidating && !refreshing} />

      {loading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </View>
      ) : loadError ? (
        <DataErrorState
          title="Chưa tải được báo cáo"
          message={loadError}
          onRetry={() => fetchReportData(true)}
        />
      ) : (
        <ScrollView
          style={styles.scrollContainer}
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          showsVerticalScrollIndicator={false}
        >
          {coverageNotice ? (
            <View style={styles.coverageNotice} accessibilityRole="alert">
              <AppIcon name="information-circle-outline" size={18} color={colors.warning} />
              <Text style={styles.coverageNoticeText}>{coverageNotice}</Text>
            </View>
          ) : null}
          {activeTab === 'finance' ? (
            /* FINANCE & UTILITIES TAB */
            <View style={styles.tabView}>
              {period === 'multi_year' ? (
                /* Multi-Year Dashboard View */
                <View style={styles.subContainer}>
                  <Card style={styles.porcelainCard}>
                    <View style={styles.cardHeader}>
                      <View style={[styles.iconBadge, { backgroundColor: colors.primarySoft }]}>
                        <AppIcon name="calendar" size={18} color={colors.primary} />
                      </View>
                      <Text style={styles.cardTitle}>So sánh lũy kế nhiều năm</Text>
                    </View>
                    
                    <View style={styles.yearlyComparisonList}>
                      {yearlyAnalytics.map((item, idx) => (
                        <View key={idx} style={styles.yearlyComparisonRow}>
                          <View style={styles.yearlyLabelCol}>
                            <Text style={styles.yearlyValueYear}>Năm {item.year}</Text>
                            <Text style={styles.yearlyValueSub}>Tỷ lệ thu nợ: {item.collectionRate.toFixed(0)}%</Text>
                          </View>
                          
                          <View style={styles.yearlyDataCol}>
                            <View style={styles.moneyFlowRow}>
                              <Text style={styles.moneyLabel}>Đã thu:</Text>
                              <Text style={[styles.moneyVal, { color: colors.success }]}>+{formatMoney(item.income)}</Text>
                            </View>
                            <View style={styles.moneyFlowRow}>
                              <Text style={styles.moneyLabel}>Đã chi:</Text>
                              <Text style={[styles.moneyVal, { color: colors.warning }]}>-{formatMoney(item.expense)}</Text>
                            </View>
                            <View style={styles.dividerDot} />
                            <View style={styles.moneyFlowRow}>
                              <Text style={styles.moneyLabelBold}>Dòng tiền thuần:</Text>
                              <Text style={[styles.moneyValBold, { color: item.netFlow >= 0 ? colors.success : colors.warning }]}>
                                {formatMoney(item.netFlow)}
                              </Text>
                            </View>
                          </View>
                        </View>
                      ))}
                    </View>
                  </Card>

                  {/* Lũy kế dòng tiền */}
                  <Card style={styles.porcelainCard}>
                    <View style={styles.cardHeader}>
                      <View style={[styles.iconBadge, { backgroundColor: colors.successLight }]}>
                        <AppIcon name="pie-chart" size={18} color={colors.success} />
                      </View>
                      <Text style={styles.cardTitle}>Tổng quan tích lũy</Text>
                    </View>
                    <View style={styles.statsAccumulated}>
                      <View style={styles.accuItem}>
                        <Text style={styles.accuLabel}>Lũy kế thực thu</Text>
                        <Text style={[styles.accuVal, { color: colors.success }]}>
                          {formatMoney(yearlyAnalytics.reduce((sum, y) => sum + y.income, 0))}
                        </Text>
                      </View>
                      <View style={styles.accuItem}>
                        <Text style={styles.accuLabel}>Lũy kế thực chi</Text>
                        <Text style={[styles.accuVal, { color: colors.warning }]}>
                          {formatMoney(yearlyAnalytics.reduce((sum, y) => sum + y.expense, 0))}
                        </Text>
                      </View>
                    </View>
                  </Card>
                </View>
              ) : (
                /* Standard Bento Grid & Trend charts */
                <View style={styles.subContainer}>
                  {/* Financial KPI Cards Grid */}
                  <View style={styles.bentoGrid}>
                    <Card style={[styles.porcelainCard, styles.bentoItemHero]}>
                      <View style={styles.heroRow}>
                        <View style={{ flex: 1, paddingRight: 10 }}>
                          <Text style={styles.bentoLabel}>
                            {period === 'month' ? 'Lợi nhuận ròng tháng này' : 'Lợi nhuận ròng kỳ này'}
                          </Text>
                          <Text style={[styles.bentoValueHero, { color: netCashFlow >= 0 ? colors.success : colors.warning }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                            {formatMoney(netCashFlow)}
                          </Text>
                        </View>
                        <View style={[styles.iconBadgeLarge, { backgroundColor: netCashFlow >= 0 ? colors.successLight : colors.warningLight }]}>
                          <AppIcon                            name={netCashFlow >= 0 ? 'cash' : 'trending-down'}
                            size={22}
                            color={netCashFlow >= 0 ? colors.success : colors.warning}
                          />
                        </View>
                      </View>
                      <Text style={styles.bentoSubtext}>Lợi nhuận ròng thực tế (Tổng thu − Tổng chi, tách tiền cọc).</Text>
                    </Card>

                    <View style={styles.bentoRow}>
                      <Card style={[styles.porcelainCard, styles.bentoItem]}>
                        <View style={[styles.iconBadge, { backgroundColor: colors.successLight }]}>
                          <AppIcon name="arrow-up" size={16} color={colors.success} />
                        </View>
                        <Text style={styles.bentoLabelSmall}>Tổng doanh thu</Text>
                        <Text style={[styles.bentoValue, { color: colors.success }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.68}>{formatMoney(totalIncome)}</Text>
                      </Card>

                      <Card style={[styles.porcelainCard, styles.bentoItem]}>
                        <View style={[styles.iconBadge, { backgroundColor: colors.warningLight }]}>
                          <AppIcon name="arrow-down" size={16} color={colors.warning} />
                        </View>
                        <Text style={styles.bentoLabelSmall}>Tổng chi phí</Text>
                        <Text style={[styles.bentoValue, { color: colors.warning }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.68}>{formatMoney(totalExpense)}</Text>
                      </Card>
                    </View>
                  </View>

                  {/* 3D Cash Flow Trend cylinder chart */}
                  {periodTxs.length === 0 ? (
                    <Card style={[styles.porcelainCard, styles.emptyCard]}>
                      <AppIcon name="bar-chart-outline" size={40} color={colors.textMuted} />
                      <Text style={styles.emptyTitle}>Chưa có giao dịch thu chi</Text>
                      <Text style={styles.emptyDesc}>Hãy thêm các giao dịch vào sổ quỹ thu chi để kích hoạt mô hình đồ thị tài chính.</Text>
                    </Card>
                  ) : (
                    <>
                      <Card style={styles.porcelainCard}>
                        <View style={styles.chartHeader}>
                          <View style={[styles.iconBadge, { backgroundColor: colors.primarySoft }]}>
                            <AppIcon name="bar-chart" size={16} color={colors.primary} />
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.cardTitle}>Xu hướng tài chính 6 tháng</Text>
                            <Text style={styles.cardSubtitle}>So sánh thực thu và chi phí vận hành theo tháng</Text>
                          </View>
                        </View>

                        {/* Clean Flat Rounded Bar Chart with compact Thu value labels & tap-to-inspect */}
                        <View style={styles.barChartContainer3D}>
                          {trendData.map((item, idx) => {
                            const incHeight = (item.income / trendMax) * 100;
                            const expHeight = (item.expense / trendMax) * 100;
                            const isSelected = selectedTrendIdx === idx;
                            const topLabel = formatCompactChartVal(item.income);

                            return (
                              <TouchableOpacity
                                key={idx}
                                activeOpacity={0.75}
                                onPress={() => setSelectedTrendIdx(idx)}
                                accessibilityRole="button"
                                style={[
                                  styles.bar3DGroup,
                                  isSelected && {
                                    backgroundColor: colors.primarySoft,
                                    borderRadius: 10,
                                    paddingVertical: 4,
                                    paddingHorizontal: 3,
                                  },
                                ]}
                              >
                                <Text
                                  style={{
                                    fontSize: 10,
                                    fontFamily: Typography.fontFamily.semibold,
                                    color: isSelected ? colors.primaryDark : colors.textSecondary,
                                    fontVariant: ['tabular-nums'],
                                    marginBottom: 4,
                                    minHeight: 13,
                                  }}
                                  numberOfLines={1}
                                >
                                  {topLabel}
                                </Text>
                                <View style={styles.bar3DTrack}>
                                  <View
                                    style={{
                                      width: 12,
                                      height: Math.max(incHeight, 6),
                                      backgroundColor: colors.primary,
                                      borderTopLeftRadius: 5,
                                      borderTopRightRadius: 5,
                                    }}
                                  />
                                  <View
                                    style={{
                                      width: 12,
                                      height: Math.max(expHeight, 6),
                                      backgroundColor: colors.warning,
                                      borderTopLeftRadius: 5,
                                      borderTopRightRadius: 5,
                                    }}
                                  />
                                </View>
                                <Text
                                  style={[
                                    styles.bar3DLabel,
                                    isSelected && { color: colors.primaryDark, fontFamily: Typography.fontFamily.bold },
                                  ]}
                                >
                                  {item.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>

                        {trendData[selectedTrendIdx] ? (
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              backgroundColor: colors.surfaceMuted,
                              borderRadius: 10,
                              paddingHorizontal: 10,
                              paddingVertical: 8,
                              marginTop: 10,
                              gap: 6,
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary }}>
                              {trendData[selectedTrendIdx].label}
                            </Text>
                            <Text
                              style={{
                                flex: 1,
                                textAlign: 'right',
                                fontSize: 11.5,
                                fontFamily: Typography.fontFamily.semibold,
                                color: colors.textSecondary,
                                fontVariant: ['tabular-nums'],
                              }}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                            >
                              Thu {formatCompactChartVal(trendData[selectedTrendIdx].income) || '0'} · Chi {formatCompactChartVal(trendData[selectedTrendIdx].expense) || '0'} · Lãi {formatMoney(trendData[selectedTrendIdx].income - trendData[selectedTrendIdx].expense)}
                            </Text>
                          </View>
                        ) : null}

                        <View style={styles.chartLegendsRow}>
                          <View style={styles.legendItem}>
                            <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
                            <Text style={styles.legendLabel}>Thực thu</Text>
                          </View>
                          <View style={styles.legendItem}>
                            <View style={[styles.legendDot, { backgroundColor: colors.warning }]} />
                            <Text style={styles.legendLabel}>Thực chi</Text>
                          </View>
                        </View>
                      </Card>

                      {/* Utilities & Billed items report */}
                      <Card style={styles.porcelainCard}>
                        <View style={styles.chartHeader}>
                          <View style={[styles.iconBadge, { backgroundColor: colors.successLight }]}>
                            <AppIcon name="flash" size={16} color={colors.success} />
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.cardTitle}>Báo cáo tiền điện, nước & dịch vụ</Text>
                            <Text style={styles.cardSubtitle}>Cơ cấu doanh thu dịch vụ thực nhận của dãy trọ</Text>
                          </View>
                        </View>

                        {revenueBreakdown.length === 0 ? (
                          <Text style={styles.noDataText}>Chưa có ghi nhận phí dịch vụ trong kỳ này.</Text>
                        ) : (
                          <>
                            {/* Stacked Porcelain segment tube */}
                            <View style={styles.segmentedBar3D}>
                              {revenueBreakdown.map((item, idx) => (
                                <View
                                  key={idx}
                                  style={{
                                    flex: item.percentage,
                                    backgroundColor: item.color,
                                    height: '100%',
                                    position: 'relative',
                                  }}
                                >
                                  <View style={styles.glossOverlay} />
                                </View>
                              ))}
                            </View>

                            <View style={styles.breakdownList}>
                              {revenueBreakdown.map((item, idx) => (
                                <View key={idx} style={styles.breakdownRow}>
                                  <View style={styles.breakdownLeft}>
                                    <View style={[styles.breakdownDot3D, { backgroundColor: item.color }]} />
                                    <Text style={styles.breakdownName}>{item.name}</Text>
                                  </View>
                                  <View style={styles.breakdownRight}>
                                    <Text style={styles.breakdownVal}>{formatMoney(item.value)}</Text>
                                    <Text style={styles.breakdownPct}>{item.percentage.toFixed(1)}%</Text>
                                  </View>
                                </View>
                              ))}
                            </View>
                          </>
                        )}
                      </Card>

                      <Card style={styles.porcelainCard}>
                        <View style={styles.chartHeader}>
                          <View style={[styles.iconBadge, { backgroundColor: colors.primaryLight }]}>
                            <AppIcon name="flash" size={16} color={colors.primary} />
                          </View>
                          <View style={styles.chartHeaderText}>
                            <Text style={styles.cardTitle}>Thống kê tiện ích</Text>
                            <Text style={styles.cardSubtitle}>Chi phí điện, nước, Wifi theo hóa đơn đã trả 6 tháng gần nhất</Text>
                          </View>
                        </View>

                        {utilityCostStats.current?.total === null ? (
                          <View style={styles.utilitySafeEmpty}>
                            <AppIcon name="document-text-outline" size={28} color={colors.textMuted} />
                            <Text style={styles.emptyTitle}>Chưa có dữ liệu tiện ích cho khoảng thời gian này.</Text>
                            <Text style={styles.emptyDesc}>Hãy thêm bill hoặc kiểm tra lại bộ lọc dãy trọ.</Text>
                          </View>
                        ) : (
                          <>
                            <View style={styles.utilitySafeHero}>
                              <View>
                                <Text style={styles.utilitySafeHeroLabel}>Tổng tháng này</Text>
                                <Text style={styles.utilitySafeHeroValue}>{formatMoney(utilityCostStats.current?.total)}</Text>
                              </View>
                              <View style={styles.utilitySafeDelta}>
                                <Text style={[
                                  styles.utilitySafeDeltaText,
                                  Number(utilityCostStats.delta || 0) >= 0 ? styles.utilitySafeDeltaUp : styles.utilitySafeDeltaDown
                                ]}>
                                  {utilityCostStats.delta === null
                                    ? 'Chưa so sánh'
                                    : `${utilityCostStats.delta >= 0 ? '+' : ''}${formatMoney(utilityCostStats.delta)}`}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.utilitySafeKpiRow}>
                              <View style={styles.utilitySafeKpi}>
                                <Text style={styles.utilitySafeKpiLabel}>Điện</Text>
                                <Text style={styles.utilitySafeKpiValue}>
                                  {utilityCostStats.current?.electricity === null ? 'Chưa có dữ liệu' : formatMoney(utilityCostStats.current?.electricity)}
                                </Text>
                              </View>
                              <View style={styles.utilitySafeKpi}>
                                <Text style={styles.utilitySafeKpiLabel}>Nước</Text>
                                <Text style={styles.utilitySafeKpiValue}>
                                  {utilityCostStats.current?.water === null ? 'Chưa có dữ liệu' : formatMoney(utilityCostStats.current?.water)}
                                </Text>
                              </View>
                              <View style={styles.utilitySafeKpi}>
                                <Text style={styles.utilitySafeKpiLabel}>Wifi</Text>
                                <Text style={styles.utilitySafeKpiValue}>
                                  {utilityCostStats.current?.wifi === null ? 'Chưa có dữ liệu' : formatMoney(utilityCostStats.current?.wifi)}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.utilitySafeInsight}>
                              <Text style={styles.utilitySafeInsightText}>Cao nhất: {utilityCostStats.highest?.label || 'Chưa có dữ liệu'}</Text>
                              <Text style={styles.utilitySafeInsightText}>Thấp nhất: {utilityCostStats.lowest?.label || 'Chưa có dữ liệu'}</Text>
                              <Text style={styles.utilitySafeInsightText}>TB/tháng: {utilityCostStats.average === null ? 'Chưa có dữ liệu' : formatMoney(utilityCostStats.average)}</Text>
                              {utilityCostStats.electricityIncreasePct !== null && utilityCostStats.electricityIncreasePct > 0 && (
                                <Text style={styles.utilitySafeAlert}>Cảnh báo: Điện tăng {utilityCostStats.electricityIncreasePct.toFixed(0)}% so với tháng trước</Text>
                              )}
                            </View>

                            <View style={styles.utilitySafeMonthList}>
                              {utilityCostStats.rows.map((row) => (
                                <View key={row.key} style={styles.utilitySafeMonthRow}>
                                  <View style={styles.utilitySafeMonthTop}>
                                    <Text style={styles.utilitySafeMonthLabel}>{row.label}</Text>
                                    <Text style={styles.utilitySafeMonthValue}>
                                      {row.total === null ? 'Chưa có dữ liệu' : formatMoney(row.total)}
                                    </Text>
                                  </View>
                                  <View style={styles.utilitySafeMonthTrack}>
                                    <View
                                      style={[
                                        styles.utilitySafeMonthFill,
                                        { width: `${Math.max(4, (Number(row.total || 0) / utilityCostStats.maxTotal) * 100)}%` }
                                      ]}
                                    />
                                  </View>
                                </View>
                              ))}
                            </View>
                          </>
                        )}
                      </Card>

                      <Card style={styles.porcelainCard}>
                        <View style={styles.chartHeader}>
                          <View style={[styles.iconBadge, { backgroundColor: colors.primarySoft }]}>
                            <AppIcon name="swap-horizontal" size={16} color={colors.primary} />
                          </View>
                          <View style={styles.chartHeaderText}>
                            <Text style={styles.cardTitle}>Thực nhận và thực chi điện nước</Text>
                            <Text style={styles.cardSubtitle}>So sánh phần đã thu của khách và tiền trả nhà cung cấp</Text>
                          </View>
                        </View>

                        {/* Animated 2-option Segmented Switch -> 3 spacious non-clipping columns on 390px */}
                        <SegmentedControl
                          size="sm"
                          value={utilityCompareKind}
                          onChange={setUtilityCompareKind}
                          style={{ marginBottom: 12 }}
                          options={[
                            { key: 'electricity', label: 'Tiền điện', icon: 'flash' },
                            { key: 'water', label: 'Tiền nước', icon: 'water' },
                          ]}
                        />

                        <View style={{ borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              backgroundColor: colors.surfaceMuted,
                              paddingHorizontal: 12,
                              paddingVertical: 9,
                            }}
                          >
                            <Text style={{ width: 68, fontSize: 11.5, fontFamily: Typography.fontFamily.bold, color: colors.textSecondary }}>
                              Tháng
                            </Text>
                            <Text style={{ flex: 1, textAlign: 'right', fontSize: 11.5, fontFamily: Typography.fontFamily.bold, color: colors.textSecondary }}>
                              Thu khách
                            </Text>
                            <Text style={{ flex: 1, textAlign: 'right', fontSize: 11.5, fontFamily: Typography.fontFamily.bold, color: colors.textSecondary }}>
                              {utilityCompareKind === 'electricity' ? 'Trả EVN' : 'Trả nước'}
                            </Text>
                          </View>
                          {utilityComparison.map((item, idx) => {
                            const inc = utilityCompareKind === 'electricity' ? item.electricityIncome : item.waterIncome;
                            const exp = utilityCompareKind === 'electricity' ? item.electricityExpense : item.waterExpense;
                            return (
                              <View
                                key={item.key}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  paddingHorizontal: 12,
                                  paddingVertical: 9,
                                  borderTopWidth: idx === 0 ? StyleSheet.hairlineWidth : StyleSheet.hairlineWidth,
                                  borderTopColor: colors.border,
                                }}
                              >
                                <Text style={{ width: 68, fontSize: 12.5, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary, fontVariant: ['tabular-nums'] }}>
                                  {item.label}
                                </Text>
                                <Text style={{ flex: 1, textAlign: 'right', fontSize: 12.5, fontFamily: Typography.fontFamily.semibold, color: colors.successDark, fontVariant: ['tabular-nums'] }}>
                                  {formatMoney(inc)}
                                </Text>
                                <Text style={{ flex: 1, textAlign: 'right', fontSize: 12.5, fontFamily: Typography.fontFamily.semibold, color: colors.warningDark, fontVariant: ['tabular-nums'] }}>
                                  {formatMoney(exp)}
                                </Text>
                              </View>
                            );
                          })}
                          {(() => {
                            const totalInc = utilityComparison.reduce(
                              (s, it) => s + (utilityCompareKind === 'electricity' ? it.electricityIncome : it.waterIncome),
                              0,
                            );
                            const totalExp = utilityComparison.reduce(
                              (s, it) => s + (utilityCompareKind === 'electricity' ? it.electricityExpense : it.waterExpense),
                              0,
                            );
                            const diff = totalInc - totalExp;
                            return (
                              <View
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  paddingHorizontal: 12,
                                  paddingVertical: 10,
                                  backgroundColor: colors.surfaceMuted,
                                  borderTopWidth: 1,
                                  borderTopColor: colors.border,
                                }}
                              >
                                <Text style={{ fontSize: 12, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary }}>
                                  Chênh lệch {utilityComparison.length} tháng ({utilityCompareKind === 'electricity' ? 'Điện' : 'Nước'})
                                </Text>
                                <Text
                                  style={{
                                    fontSize: 13,
                                    fontFamily: Typography.fontFamily.bold,
                                    color: diff >= 0 ? colors.successDark : colors.dangerDark,
                                    fontVariant: ['tabular-nums'],
                                  }}
                                >
                                  {diff >= 0 ? '+' : ''}{formatMoney(diff)}
                                </Text>
                              </View>
                            );
                          })()}
                        </View>
                      </Card>

                      {/* Báo cáo Chi phí Vận hành */}
                      <Card style={styles.porcelainCard}>
                        <View style={styles.chartHeader}>
                          <View style={[styles.iconBadge, { backgroundColor: colors.warningLight }]}>
                            <AppIcon name="calculator" size={16} color={colors.warning} />
                          </View>
                          <View>
                            <Text style={styles.cardTitle}>Phân bổ hao phí vận hành</Text>
                            <Text style={styles.cardSubtitle}>Các khoản chi vận hành bảo trì cơ sở hạ tầng</Text>
                          </View>
                        </View>

                        {expenseBreakdown.length === 0 ? (
                          <Text style={styles.noDataText}>Không có chi phí vận hành nào phát sinh.</Text>
                        ) : (
                          <>
                            <View style={styles.segmentedBar3D}>
                              {expenseBreakdown.map((item, idx) => (
                                <View
                                  key={idx}
                                  style={{
                                    flex: item.percentage,
                                    backgroundColor: item.color,
                                    height: '100%',
                                    position: 'relative',
                                  }}
                                >
                                  <View style={styles.glossOverlay} />
                                </View>
                              ))}
                            </View>

                            <View style={styles.breakdownList}>
                              {expenseBreakdown.map((item, idx) => (
                                <View key={idx} style={styles.breakdownRow}>
                                  <View style={styles.breakdownLeft}>
                                    <View style={[styles.breakdownDot3D, { backgroundColor: item.color }]} />
                                    <Text style={styles.breakdownName}>{item.name}</Text>
                                  </View>
                                  <View style={styles.breakdownRight}>
                                    <Text style={styles.breakdownVal}>{formatMoney(item.value)}</Text>
                                    <Text style={styles.breakdownPct}>{item.percentage.toFixed(1)}%</Text>
                                  </View>
                                </View>
                              ))}
                            </View>
                          </>
                        )}
                      </Card>
                    </>
                  )}
                </View>
              )}
            </View>
          ) : (
            /* OCCUPANCY & DEBTS TAB */
            <View style={styles.tabView}>
              {/* Debt & Occupancy KPI summary */}
              <View style={styles.bentoRow}>
                <Card style={[styles.porcelainCard, styles.bentoItem]}>
                  <View style={[styles.iconBadge, { backgroundColor: colors.warningLight }]}>
                    <AppIcon name="warning" size={16} color={colors.warning} />
                  </View>
                  <Text style={styles.bentoLabelSmall}>Tổng công nợ</Text>
                  <Text style={[styles.bentoValue, { color: colors.warning }]}>{formatMoney(totalOutstandingDebt)}</Text>
                  <Text style={styles.bentoSubtext}>Số tiền chưa thu</Text>
                </Card>

                <Card style={[styles.porcelainCard, styles.bentoItem]}>
                  <View style={[styles.iconBadge, { backgroundColor: colors.primarySoft }]}>
                    <AppIcon name="home" size={16} color={colors.primary} />
                  </View>
                  <Text style={styles.bentoLabelSmall}>Tỷ lệ lấp đầy</Text>
                  <Text style={[styles.bentoValue, { color: colors.primary }]}>{occupancyRate.toFixed(0)}%</Text>
                  <Text style={styles.bentoSubtext}>{occupiedCount}/{totalRoomsCount} phòng thuê</Text>
                </Card>
              </View>

              {/* Rented vs Vacant room ratios & Sleek iOS progress bar */}
              <Card style={styles.porcelainCard}>
                <View style={styles.statusHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <AppIcon name="bed-outline" size={16} color={colors.primary} />
                    <Text style={styles.cardTitle}>Tỷ lệ phòng đang thuê / trống</Text>
                  </View>
                  <Text style={styles.statusPercentageText}>{occupancyRate.toFixed(0)}%</Text>
                </View>

                <View style={styles.progressBarBg}>
                  <View style={[styles.progressBarFill, { width: `${occupancyRate}%` }]} />
                </View>

                <View style={styles.statusCountersRow}>
                  <View style={styles.counterItem}>
                    <View style={[styles.counterIndicator, { backgroundColor: colors.primary }]} />
                    <Text style={styles.counterLabel}>Đang thuê: {occupiedCount}</Text>
                  </View>
                  <View style={styles.counterItem}>
                    <View style={[styles.counterIndicator, { backgroundColor: colors.success }]} />
                    <Text style={styles.counterLabel}>Phòng trống: {vacantCount}</Text>
                  </View>
                  {otherCount > 0 && (
                    <View style={styles.counterItem}>
                      <View style={[styles.counterIndicator, { backgroundColor: colors.warning }]} />
                      <Text style={styles.counterLabel}>Bảo trì/Cọc: {otherCount}</Text>
                    </View>
                  )}
                </View>
              </Card>

              {/* List of outstanding debt rooms */}
              <View style={styles.listSection}>
                <View style={styles.sectionHeaderRow}>
                  <AppIcon name="alert-circle" size={18} color="#D97706" />
                  <Text style={styles.sectionTitleText}>Phòng còn nợ tiền ({debtRooms.length})</Text>
                </View>

                {debtRooms.length === 0 ? (
                  <Card style={[styles.porcelainCard, styles.emptyCard]}>
                    <AppIcon name="checkmark-circle-outline" size={36} color="#10B981" />
                    <Text style={styles.emptyTitle}>Tuyệt vời! Không có nợ đọng</Text>
                    <Text style={styles.emptyDesc}>Tất cả các phòng đã được thanh toán đầy đủ các hóa đơn.</Text>
                  </Card>
                ) : (
                  <View style={styles.ledgerList}>
                    {(showAllDebtRooms ? debtRooms : debtRooms.slice(0, 10)).map((room) => (
                      <Card key={room.id} style={styles.ledgerCard}>
                        <View style={styles.ledgerCardHeader}>
                          <View>
                            <Text style={styles.ledgerRoomName}>{room.name}</Text>
                            <View style={styles.tenantMetaRow}>
                              <AppIcon name="person-outline" size={11} color="#6B7280" />
                              <Text style={styles.ledgerTenantName}>{room.tenant_name}</Text>
                            </View>
                          </View>

                          <View style={styles.ledgerDebtInfo}>
                            <Text style={styles.ledgerDebtLabel}>Còn nợ:</Text>
                            <Text style={styles.ledgerDebtValue}>{formatMoney(room.debt)}</Text>
                          </View>
                        </View>

                        {room.tenant_phone ? (
                          <View style={styles.ledgerActions}>
                            <TouchableOpacity
                              style={styles.actionBtnCall}
                              onPress={() => handlePhoneCall(room.tenant_phone, room.tenant_name)}
                              activeOpacity={0.7}
                            >
                              <AppIcon name="call" size={12} color="#FFFFFF" />
                              <Text style={styles.actionBtnCallText}>Gọi nhắc nợ</Text>
                            </TouchableOpacity>
                            
                            <TouchableOpacity
                              style={styles.actionBtnDetail}
                              onPress={() => router.push(`/room/${room.id}`)}
                              activeOpacity={0.7}
                            >
                              <Text style={styles.actionBtnDetailText}>Xem chi tiết phòng</Text>
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <View style={styles.ledgerActions}>
                            <TouchableOpacity
                              style={styles.actionBtnDetailFull}
                              onPress={() => router.push(`/room/${room.id}`)}
                              activeOpacity={0.7}
                            >
                              <Text style={styles.actionBtnDetailText}>Xem chi tiết phòng</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </Card>
                    ))}
                    {debtRooms.length > 10 ? (
                      <TouchableOpacity style={styles.showMoreButton} onPress={() => setShowAllDebtRooms((value) => !value)}>
                        <Text style={styles.showMoreText}>{showAllDebtRooms ? 'Thu gọn' : `Xem thêm ${debtRooms.length - 10} phòng`}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                )}
              </View>

              {/* List of fully paid rooms */}
              <View style={styles.listSection}>
                <View style={styles.sectionHeaderRow}>
                  <AppIcon name="checkmark-circle" size={18} color="#10B981" />
                  <Text style={styles.sectionTitleText}>Phòng đã thanh toán ({paidRooms.length})</Text>
                </View>

                {paidRooms.length === 0 ? (
                  <Card style={[styles.porcelainCard, styles.emptyCard]}>
                    <AppIcon name="people-outline" size={32} color="#94A3B8" />
                    <Text style={styles.emptyTitle}>Chưa có phòng thanh toán</Text>
                    <Text style={styles.emptyDesc}>Chưa ghi nhận hóa đơn nào được thanh toán đầy đủ trong kỳ này.</Text>
                  </Card>
                ) : (
                  <View style={styles.ledgerList}>
                    {(showAllPaidRooms ? paidRooms : paidRooms.slice(0, 10)).map((room) => (
                      <Card key={room.id} style={styles.ledgerCard}>
                        <View style={styles.ledgerCardHeader}>
                          <View>
                            <Text style={styles.ledgerRoomName}>{room.name}</Text>
                            <View style={styles.tenantMetaRow}>
                              <AppIcon name="person-outline" size={11} color="#6B7280" />
                              <Text style={styles.ledgerTenantName}>{room.tenant_name}</Text>
                            </View>
                          </View>

                          <View style={styles.ledgerPaidBadge}>
                            <AppIcon name="checkmark-sharp" size={12} color="#10B981" />
                            <Text style={styles.ledgerPaidText}>Đã thu đủ</Text>
                          </View>
                        </View>

                        <View style={styles.paidMetadata}>
                          <Text style={styles.paidLabel}>Tổng đã thu tháng này:</Text>
                          <Text style={styles.paidValue}>{formatMoney(room.paidAmount)}</Text>
                        </View>
                      </Card>
                    ))}
                    {paidRooms.length > 10 ? (
                      <TouchableOpacity style={styles.showMoreButton} onPress={() => setShowAllPaidRooms((value) => !value)}>
                        <Text style={styles.showMoreText}>{showAllPaidRooms ? 'Thu gọn' : `Xem thêm ${paidRooms.length - 10} phòng`}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                )}
              </View>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  coverageNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginHorizontal: 20, marginBottom: 12, padding: 12, borderRadius: 12, backgroundColor: colors.warningLight },
  coverageNoticeText: { flex: 1, fontSize: 12, lineHeight: 17, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  showMoreButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  showMoreText: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.primary },
  /* Boarding House Filter selector horizontal */
  bhSelectorWrapper: {
    backgroundColor: colors.surface,
    paddingTop: 8,
    paddingBottom: 6,
  },
  bhSelectorScroll: {
    paddingHorizontal: 16,
    gap: 6,
  },
  bhChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 5,
  },
  bhChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  bhChipText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  bhChipTextActive: {
    color: colors.textWhite,
    fontFamily: Typography.fontFamily.bold,
  },

  topControlsBar: {
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  dropdownRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    padding: 3,
    borderRadius: 12,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 9,
    gap: 6,
  },
  tabButtonActive: {
    backgroundColor: colors.surface,
  },
  tabButtonText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  tabButtonTextActive: {
    color: colors.primaryDark,
    fontFamily: Typography.fontFamily.bold,
  },

  /* Loading State Styles */
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
  },

  /* Scroll layouts */
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 104,
  },
  tabView: {
    gap: 16,
  },
  subContainer: {
    gap: 16,
  },

  /* Period Selector */
  periodContainer: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    padding: 4,
    borderRadius: 12,
  },
  periodBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  periodBtnActive: {
    backgroundColor: colors.surface,
  },
  periodText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  periodTextActive: {
    color: colors.primary,
    fontFamily: Typography.fontFamily.bold,
  },

  /* Bento Grid system for KPIs */
  bentoGrid: {
    gap: 12,
  },
  bentoItemHero: {
    padding: 16,
  },
  heroRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  iconBadgeLarge: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoLabel: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  bentoLabelSmall: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 4,
  },
  bentoValueHero: {
    fontSize: 22,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  bentoSubtext: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    lineHeight: 15,
    marginTop: 6,
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 0,
    overflow: 'hidden',
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bentoItem: {
    flex: 1,
    padding: 15,
    minHeight: 96,
    justifyContent: 'space-between',
    borderWidth: 0,
    borderRadius: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
  },
  bentoValue: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.3,
    marginVertical: 2,
    fontVariant: ['tabular-nums'],
  },

  porcelainCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  iconBadge: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  cardSubtitle: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    marginTop: 1,
  },

  /* 3D cylinder Bar charts */
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  chartHeaderText: {
    flex: 1,
  },
  utilitySafeEmpty: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 18,
  },
  utilitySafeHero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryAlpha20,
  },
  utilitySafeHeroLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    color: colors.primary,
    textTransform: 'uppercase',
  },
  utilitySafeHeroValue: {
    marginTop: 4,
    fontSize: 24,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  utilitySafeDelta: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  utilitySafeDeltaText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
  },
  utilitySafeDeltaUp: {
    color: colors.danger,
  },
  utilitySafeDeltaDown: {
    color: colors.successDark,
  },
  utilitySafeKpiRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  utilitySafeKpi: {
    flex: 1,
    padding: 10,
    borderRadius: 14,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  utilitySafeKpiLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textMuted,
  },
  utilitySafeKpiValue: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  utilitySafeInsight: {
    gap: 5,
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.background,
  },
  utilitySafeInsightText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  utilitySafeAlert: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    color: colors.danger,
  },
  utilitySafeMonthList: {
    gap: 8,
    marginTop: 12,
  },
  utilitySafeMonthRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  utilitySafeMonthTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  utilitySafeMonthLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  utilitySafeMonthValue: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textSecondary,
  },
  utilitySafeMonthTrack: {
    height: 7,
    marginTop: 7,
    borderRadius: 999,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  utilitySafeMonthFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: colors.primary,
  },
  utilityTable: {
    minWidth: 820,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  utilityRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  utilityHeaderRow: {
    backgroundColor: colors.surfaceMuted,
  },
  utilityHeaderText: {
    width: 130,
    paddingHorizontal: 8,
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textSecondary,
    textAlign: 'right',
  },
  utilityMonthCell: {
    width: 90,
    textAlign: 'left',
  },
  utilityMonth: {
    paddingHorizontal: 8,
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  utilityValue: {
    width: 130,
    paddingHorizontal: 8,
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.success,
    textAlign: 'right',
  },
  utilityExpense: {
    width: 130,
    paddingHorizontal: 8,
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.warning,
    textAlign: 'right',
  },
  utilityMargin: {
    width: 130,
    paddingHorizontal: 8,
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    color: colors.success,
    textAlign: 'right',
  },
  utilityMarginNegative: {
    color: colors.danger,
  },
  barChartContainer3D: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    minHeight: 184,
    paddingTop: 14,
    marginTop: 6,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  bar3DGroup: {
    alignItems: 'center',
    gap: 4,
  },
  bar3DTrack: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    height: 120,
  },
  cylinderContainer: {
    position: 'relative',
    alignItems: 'center',
    width: 14,
  },
  cylinderShadow: {
    position: 'absolute',
    bottom: -3,
    width: 16,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(0, 0, 0, 0.08)',
    zIndex: 1,
  },
  cylinderBody: {
    width: 13,
    position: 'relative',
    borderRadius: 5,
    overflow: 'visible',
    zIndex: 2,
  },
  cylinderLeftPart: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: 6.5,
    borderTopLeftRadius: 5,
    borderBottomLeftRadius: 5,
  },
  cylinderRightPart: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: 6.5,
    borderTopRightRadius: 5,
    borderBottomRightRadius: 5,
  },
  cylinderTopCap: {
    position: 'absolute',
    top: -2,
    left: 0,
    right: 0,
    height: 4,
    borderRadius: 3,
    zIndex: 3,
    borderWidth: 0.5,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  bar3DLabel: {
    fontSize: 9,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textMuted,
    marginTop: 4,
  },
  chartLegendsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginTop: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },

  /* Stacked Segment Tube */
  segmentedBar3D: {
    height: 16,
    borderRadius: 8,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 12,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  glossOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
  },
  breakdownList: {
    gap: 4,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  breakdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  breakdownDot3D: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  breakdownName: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  breakdownRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  breakdownVal: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  breakdownPct: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textMuted,
    width: 38,
    textAlign: 'right',
  },
  noDataText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 14,
  },

  /* Multi-year lists */
  yearlyComparisonList: {
    gap: 12,
  },
  yearlyComparisonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  yearlyLabelCol: {
    gap: 2,
  },
  yearlyValueYear: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  yearlyValueSub: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  yearlyDataCol: {
    flex: 1,
    marginLeft: 20,
    gap: 3,
  },
  moneyFlowRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  moneyLabel: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
  },
  moneyVal: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
  },
  dividerDot: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 2,
  },
  moneyLabelBold: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  moneyValBold: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
  },
  statsAccumulated: {
    flexDirection: 'row',
    gap: 10,
  },
  accuItem: {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
    padding: 10,
    borderRadius: 12,
    gap: 3,
  },
  accuLabel: {
    fontSize: 9,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  accuVal: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
  },

  /* Empty state indicators */
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    marginTop: 4,
  },
  emptyDesc: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 16,
  },

  /* Tab 2: Occupancy & Debts layout */
  statusHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  statusPercentageText: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.bold,
    color: colors.primary,
  },
  progressBarBg: {
    height: 8,
    backgroundColor: colors.surfaceMuted,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 4,
  },
  statusCountersRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  counterItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  counterIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  counterLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },

  /* Ledger section */
  listSection: {
    gap: 10,
    marginTop: 6,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  sectionTitleText: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  ledgerList: {
    gap: 10,
  },
  ledgerCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  ledgerCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  ledgerRoomName: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  tenantMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  ledgerTenantName: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
  },
  ledgerDebtInfo: {
    alignItems: 'flex-end',
  },
  ledgerDebtLabel: {
    fontSize: 9,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  ledgerDebtValue: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    color: colors.warning,
  },
  ledgerPaidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.successLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 3,
  },
  ledgerPaidText: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.bold,
    color: colors.success,
  },
  paidMetadata: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    padding: 8,
    borderRadius: 8,
  },
  paidLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
  },
  paidValue: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  ledgerActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  actionBtnCall: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.primary,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnCallText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    color: '#FFFFFF',
  },
  actionBtnDetail: {
    flex: 1.2,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnDetailFull: {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnDetailText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textSecondary,
  },
});
