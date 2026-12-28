import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '@/components/ui/AppIcon';
import MercuryTopStage, { StagePrimaryBtn } from '@/components/ui/MercuryTopStage';
import { GradientProgressBar } from '@/components/ui/MercuryHeroCard';
import StatusBadge from '@/components/ui/StatusBadge';
import EmptyState from '@/components/ui/EmptyState';
import DataErrorState from '@/components/ui/DataErrorState';
import { ListItemSkeleton } from '@/components/ui/Skeleton';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';
import { apiGet, peekApiCache } from '@/lib/api';
import {
  formatDateVN,
  formatMoney,
  getDisplayInvoiceStatus,
  isInvoiceUnpaid,
  loadInvoicesByContract,
} from '@/lib/rentalOps';

type StatusFilter = 'all' | 'unpaid' | 'overdue' | 'paid';

export default function RoomInvoicesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const params = useLocalSearchParams<{
    roomId?: string;
    contractId?: string;
    roomName?: string;
    tenantName?: string;
  }>();

  const roomId = String(params.roomId || '').trim();
  const contractId = String(params.contractId || '').trim();
  const paramRoomName = String(params.roomName || '').trim();
  const paramTenantName = String(params.tenantName || '').trim();

  const cachePath = roomId ? `/invoices?roomId=${encodeURIComponent(roomId)}` : '';
  const initialInvoices = useMemo(() => {
    if (!cachePath) return [];
    const cached = peekApiCache<any>(cachePath);
    const list = Array.isArray(cached?.data) ? cached.data : [];
    return [...list].sort(
      (a, b) =>
        Number(b.year || 0) * 12 +
        Number(b.month || 0) -
        (Number(a.year || 0) * 12 + Number(a.month || 0)),
    );
  }, [cachePath]);

  const [allInvoices, setAllInvoices] = useState<any[]>(initialInvoices);
  const [loading, setLoading] = useState(initialInvoices.length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [scopeMode, setScopeMode] = useState<'contract' | 'room'>('room');

  const fetchInvoices = useCallback(
    async (forceRefresh = false) => {
      if (!roomId && !contractId) {
        setError('Thiếu thông tin phòng để tải danh sách hóa đơn.');
        setLoading(false);
        setRefreshing(false);
        return;
      }
      try {
        setError('');
        let rawList: any[] = [];
        if (roomId) {
          const res = await apiGet<any>(`/invoices?roomId=${encodeURIComponent(roomId)}`, {
            forceRefresh,
            cacheTtlMs: 30 * 1000,
          });
          rawList = Array.isArray(res?.data) ? res.data : [];
        }
        if (rawList.length === 0 && contractId) {
          rawList = await loadInvoicesByContract(contractId, { forceRefresh }).catch(() => []);
        }
        const sorted = [...rawList].sort(
          (a, b) =>
            Number(b.year || 0) * 12 +
            Number(b.month || 0) -
            (Number(a.year || 0) * 12 + Number(a.month || 0)),
        );
        setAllInvoices(sorted);
      } catch (e: any) {
        setError(e?.message || 'Không thể tải danh sách hóa đơn của phòng.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [roomId, contractId],
  );

  useFocusEffect(
    useCallback(() => {
      void fetchInvoices(true);
    }, [fetchInvoices]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    void fetchInvoices(true);
  };

  const hasOtherContracts = useMemo(() => {
    if (!contractId || allInvoices.length === 0) return false;
    const matched = allInvoices.filter(
      (inv) => String(inv.contract_id || inv.contractId || '') === contractId,
    );
    return matched.length > 0 && matched.length < allInvoices.length;
  }, [allInvoices, contractId]);

  const scopedInvoices = useMemo(() => {
    if (scopeMode === 'contract' && contractId && hasOtherContracts) {
      return allInvoices.filter(
        (inv) => String(inv.contract_id || inv.contractId || '') === contractId,
      );
    }
    return allInvoices;
  }, [allInvoices, scopeMode, contractId, hasOtherContracts]);

  const counts = useMemo(() => {
    let unpaid = 0;
    let overdue = 0;
    let paid = 0;
    for (const inv of scopedInvoices) {
      const st = getDisplayInvoiceStatus(inv);
      if (st === 'paid' || st === 'merged_paid') paid += 1;
      if (isInvoiceUnpaid(inv)) unpaid += 1;
      if (st === 'overdue') overdue += 1;
    }
    return { all: scopedInvoices.length, unpaid, overdue, paid };
  }, [scopedInvoices]);

  const filteredInvoices = useMemo(() => {
    return scopedInvoices.filter((inv) => {
      if (statusFilter === 'all') return true;
      const st = getDisplayInvoiceStatus(inv);
      if (statusFilter === 'paid') return st === 'paid' || st === 'merged_paid';
      if (statusFilter === 'unpaid') return isInvoiceUnpaid(inv);
      if (statusFilter === 'overdue') return st === 'overdue';
      return true;
    });
  }, [scopedInvoices, statusFilter]);

  const totals = useMemo(() => {
    let billed = 0;
    let paid = 0;
    let remaining = 0;
    for (const inv of scopedInvoices) {
      const total = Number(inv.total_amount ?? inv.totalAmount ?? 0);
      const p = Math.min(total, Number(inv.paid_amount ?? inv.paidAmount ?? 0));
      billed += total;
      paid += p;
      if (isInvoiceUnpaid(inv)) {
        remaining += Math.max(0, total - p);
      }
    }
    const pct = billed > 0 ? Math.min(100, Math.round((paid / billed) * 100)) : 0;
    return { billed, paid, remaining, pct };
  }, [scopedInvoices]);

  const firstInv = allInvoices[0];
  const displayRoomName =
    paramRoomName || firstInv?.room_name || firstInv?.roomName || 'Phòng đang chọn';
  const displayTenantName =
    paramTenantName || firstInv?.tenant_name || firstInv?.tenantName || '';

  const openCreateInvoice = () => {
    const q = [
      roomId ? `roomId=${encodeURIComponent(roomId)}` : '',
      contractId ? `contractId=${encodeURIComponent(contractId)}` : '',
    ]
      .filter(Boolean)
      .join('&');
    router.push((q ? `/invoice/new?${q}` : '/invoice/new') as any);
  };

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />

      <FlatList
        data={loading ? [] : filteredInvoices}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 28, 40) }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <>
            <MercuryTopStage
              bottomRadius={20}
              paddingBottom={18}
              left={
                <View style={styles.stageHeaderLeft}>
                  <TouchableOpacity
                    onPress={() => router.back()}
                    activeOpacity={0.74}
                    style={styles.backBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Quay lại"
                  >
                    <AppIcon name="chevron-back" size={20} color="#FFFFFF" weight="bold" />
                  </TouchableOpacity>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.stageTitle} numberOfLines={1}>
                      Hóa đơn · {displayRoomName}
                    </Text>
                    <Text style={styles.stageSub} numberOfLines={1}>
                      {displayTenantName
                        ? `${displayTenantName} · ${scopedInvoices.length} kỳ hóa đơn`
                        : `Toàn bộ ${scopedInvoices.length} kỳ hóa đơn`}
                    </Text>
                  </View>
                </View>
              }
              right={
                <StagePrimaryBtn
                  label="Tạo HĐ"
                  onPress={openCreateInvoice}
                  accessibilityLabel="Tạo hóa đơn mới cho phòng này"
                />
              }
            >
              <View style={styles.heroCard}>
                <View style={styles.heroTopRow}>
                  <Text style={styles.heroLabel}>TỔNG HÓA ĐƠN MỌI KỲ</Text>
                  <View style={styles.heroPctBadge}>
                    <Text style={styles.heroPctText}>{totals.pct}% đã thu</Text>
                  </View>
                </View>

                <Text
                  style={styles.heroMainAmount}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {formatMoney(totals.billed)}
                </Text>

                <GradientProgressBar
                  percent={totals.pct}
                  height={5}
                  darkSurface
                  style={{ marginTop: 10 }}
                />

                <View style={styles.heroMetricsRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.heroMetricLabel}>Đã thu</Text>
                    <Text style={[styles.heroMetricVal, { color: '#5EEAD4' }]} numberOfLines={1}>
                      {formatMoney(totals.paid)}
                    </Text>
                  </View>
                  <View style={styles.heroMetricSep} />
                  <View style={{ flex: 1, alignItems: 'flex-end' }}>
                    <Text style={styles.heroMetricLabel}>Còn thiếu</Text>
                    <Text
                      style={[
                        styles.heroMetricVal,
                        totals.remaining > 0 ? { color: '#FDA4AF' } : { color: '#FFFFFF' },
                      ]}
                      numberOfLines={1}
                    >
                      {formatMoney(totals.remaining)}
                    </Text>
                  </View>
                </View>
              </View>
            </MercuryTopStage>

            <View style={styles.controlsWrap}>
              {hasOtherContracts ? (
                <View style={styles.scopeToggleRow}>
                  <TouchableOpacity
                    onPress={() => setScopeMode('room')}
                    activeOpacity={0.76}
                    style={[
                      styles.scopeToggleBtn,
                      scopeMode === 'room' && styles.scopeToggleBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.scopeToggleText,
                        scopeMode === 'room' && styles.scopeToggleTextActive,
                      ]}
                    >
                      Toàn bộ phòng ({allInvoices.length})
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setScopeMode('contract')}
                    activeOpacity={0.76}
                    style={[
                      styles.scopeToggleBtn,
                      scopeMode === 'contract' && styles.scopeToggleBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.scopeToggleText,
                        scopeMode === 'contract' && styles.scopeToggleTextActive,
                      ]}
                    >
                      Hợp đồng hiện tại
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <View style={styles.filterRow}>
                {(
                  [
                    { key: 'all', label: 'Tất cả', count: counts.all },
                    { key: 'unpaid', label: 'Chưa thu', count: counts.unpaid },
                    { key: 'overdue', label: 'Quá hạn', count: counts.overdue },
                    { key: 'paid', label: 'Đã thu', count: counts.paid },
                  ] as const
                ).map((opt) => {
                  const active = statusFilter === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      onPress={() => setStatusFilter(opt.key)}
                      activeOpacity={0.76}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                    >
                      <Text style={[styles.filterText, active && styles.filterTextActive]}>
                        {opt.label}
                      </Text>
                      <Text style={[styles.filterCount, active && styles.filterCountActive]}>
                        {opt.count}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </>
        }
        renderItem={({ item }) => {
          const status = getDisplayInvoiceStatus(item);
          const unpaid = isInvoiceUnpaid(item);
          const total = Number(item.total_amount ?? item.totalAmount ?? 0);
          const paid = Number(item.paid_amount ?? item.paidAmount ?? 0);
          const remaining = Math.max(0, total - paid);
          const tenant = item.tenant_name || item.tenantName || displayTenantName;
          const dueDate = item.due_date || item.dueDate;

          return (
            <TouchableOpacity
              style={styles.invoiceCard}
              activeOpacity={0.76}
              onPress={() => router.push(`/invoice/${item.id}` as any)}
            >
              <View style={styles.invoiceTopRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.invoicePeriod}>
                    Hóa đơn T{item.month}/{item.year}
                  </Text>
                  <Text style={styles.invoiceSub} numberOfLines={1}>
                    {tenant ? `${tenant}` : displayRoomName}
                    {dueDate ? ` · Hạn ${formatDateVN(dueDate)}` : ''}
                  </Text>
                </View>
                <StatusBadge status={status} type="invoice" />
              </View>

              <View style={styles.invoiceDivider} />

              <View style={styles.invoiceBottomRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.invoiceAmount}>{formatMoney(total)}</Text>
                  <Text
                    style={[
                      styles.invoicePaidMeta,
                      unpaid ? { color: colors.danger } : { color: colors.successDark },
                    ]}
                    numberOfLines={1}
                  >
                    {unpaid
                      ? paid > 0
                        ? `Đã thu ${formatMoney(paid)} · Còn thiếu ${formatMoney(remaining)}`
                        : `Còn thiếu ${formatMoney(remaining)}`
                      : 'Đã thanh toán đủ'}
                  </Text>
                </View>

                {unpaid ? (
                  <TouchableOpacity
                    style={styles.collectBtn}
                    activeOpacity={0.78}
                    onPress={(e) => {
                      e.stopPropagation();
                      router.push(`/payment/new?invoice_id=${item.id}` as any);
                    }}
                  >
                    <Text style={styles.collectBtnText}>Thu tiền</Text>
                  </TouchableOpacity>
                ) : (
                  <AppIcon name="chevron-forward" size={16} color={colors.textMuted} />
                )}
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <View style={{ paddingHorizontal: 16, gap: 10, paddingTop: 4 }}>
              <ListItemSkeleton />
              <ListItemSkeleton />
              <ListItemSkeleton />
            </View>
          ) : error ? (
            <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
              <DataErrorState message={error} onRetry={() => fetchInvoices(true)} />
            </View>
          ) : (
            <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
              <EmptyState
                icon="receipt-outline"
                title={
                  statusFilter === 'all'
                    ? 'Phòng chưa có hóa đơn nào'
                    : 'Không có hóa đơn phù hợp bộ lọc'
                }
                description={
                  statusFilter === 'all'
                    ? `Tạo hóa đơn đầu tiên cho ${displayRoomName} để theo dõi tiền phòng và điện nước.`
                    : 'Chạm "Tất cả" để xem đầy đủ lịch sử hóa đơn của phòng này.'
                }
                actionLabel={statusFilter === 'all' ? 'Tạo hóa đơn mới' : 'Xem tất cả'}
                onAction={() =>
                  statusFilter === 'all' ? openCreateInvoice() : setStatusFilter('all')
                }
              />
            </View>
          )
        }
      />
    </View>
  );
}

const createStyles = (colors: ThemePalette, isDark: boolean) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    stageHeaderLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minWidth: 0,
    },
    backBtn: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: 'rgba(255, 255, 255, 0.16)',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    stageTitle: {
      fontSize: 17,
      lineHeight: 22,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      letterSpacing: -0.3,
    },
    stageSub: {
      marginTop: 1,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: Typography.fontFamily.medium,
      color: '#CCFBF1',
    },
    heroCard: {
      borderRadius: 16,
      backgroundColor: 'rgba(7, 24, 66, 0.78)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.16)',
      padding: 14,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    heroLabel: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.bold,
      color: '#5EEAD4',
      letterSpacing: 0.45,
    },
    heroPctBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: 'rgba(0, 200, 184, 0.22)',
    },
    heroPctText: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      fontVariant: ['tabular-nums'],
    },
    heroMainAmount: {
      marginTop: 6,
      fontSize: 26,
      lineHeight: 32,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      letterSpacing: -0.7,
      fontVariant: ['tabular-nums'],
    },
    heroMetricsRow: {
      marginTop: 11,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: 'rgba(255, 255, 255, 0.14)',
      flexDirection: 'row',
      alignItems: 'center',
    },
    heroMetricSep: {
      width: StyleSheet.hairlineWidth,
      height: 24,
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      marginHorizontal: 12,
    },
    heroMetricLabel: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(186, 230, 253, 0.72)',
    },
    heroMetricVal: {
      marginTop: 2,
      fontSize: 14,
      fontFamily: Typography.fontFamily.bold,
      fontVariant: ['tabular-nums'],
    },
    controlsWrap: {
      paddingHorizontal: 16,
      paddingTop: 14,
      paddingBottom: 10,
      gap: 10,
    },
    scopeToggleRow: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceMuted,
      borderRadius: 12,
      padding: 3,
      gap: 4,
    },
    scopeToggleBtn: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 10,
      alignItems: 'center',
    },
    scopeToggleBtnActive: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    scopeToggleText: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textSecondary,
    },
    scopeToggleTextActive: {
      color: colors.primary,
    },
    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    filterChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    filterChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    filterText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textSecondary,
    },
    filterTextActive: {
      fontFamily: Typography.fontFamily.semibold,
      color: colors.primary,
    },
    filterCount: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    filterCountActive: {
      color: colors.primary,
    },
    invoiceCard: {
      marginHorizontal: 16,
      marginBottom: 10,
      borderRadius: 15,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 14,
      ...(isDark ? {} : {}),
    },
    invoiceTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    invoicePeriod: {
      fontSize: 15,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.2,
    },
    invoiceSub: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    invoiceDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginVertical: 10,
    },
    invoiceBottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    invoiceAmount: {
      fontSize: 16,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    invoicePaidMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      fontVariant: ['tabular-nums'],
    },
    collectBtn: {
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: colors.ctaBg,
    },
    collectBtnText: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.ctaText,
    },
  });
