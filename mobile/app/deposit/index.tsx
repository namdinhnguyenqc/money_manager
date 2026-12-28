/**
 * TrọCare Mobile — Deposits List Screen (Full VietQR + Partial/Full Lifecycle)
 * - 3-column financial summary strip (tabular-nums)
 * - FilterChips with live counts (Tất cả, Chờ QR, Đang giữ, Đã chuyển HĐ, Mất / Hủy)
 * - Tap any card to open /deposit/[id] VietQR voucher & auto-reconcile screen
 * - Quick actions: Xem QR / Thu, Lập HĐ, Mất cọc, Hủy phiếu
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import StatusBadge from '@/components/ui/StatusBadge';
import DropdownPicker from '@/components/ui/DropdownPicker';
import EmptyState from '@/components/ui/EmptyState';
import DataErrorState from '@/components/ui/DataErrorState';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { useAppToast } from '@/components/ui/ToastProvider';
import { HeaderPillAction } from '@/components/ui/HeaderActions';
import {
  Deposit,
  cancelDeposit,
  depositPaidAmount,
  depositTargetAmount,
  forfeitReservationDeposit,
  formatDateVN,
  formatMoney,
  loadDeposits,
} from '@/lib/rentalOps';

type FilterKey = 'all' | 'pending' | 'holding' | 'transferred' | 'closed';

export default function DepositsListScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();

  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [confirmAction, setConfirmAction] = useState<{
    deposit: Deposit;
    kind: 'forfeit' | 'cancel';
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadData = useCallback(async (forceRefresh = false) => {
    setLoadError('');
    try {
      const list = await loadDeposits({ forceRefresh });
      setDeposits(list);
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải danh sách tiền cọc.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData(true);
    }, [loadData]),
  );

  const summary = useMemo(() => {
    let holdingPaid = 0;
    let holdingCount = 0;
    let pendingCount = 0;
    let transferredCount = 0;
    let closedCount = 0;

    for (const d of deposits) {
      const st = String(d.status || '').toLowerCase();
      if (st === 'pending') {
        pendingCount += 1;
      } else if (st === 'holding' || st === 'held') {
        holdingCount += 1;
        holdingPaid += depositPaidAmount(d);
      } else if (st === 'transferred') {
        transferredCount += 1;
      } else {
        closedCount += 1;
      }
    }

    return { holdingPaid, holdingCount, pendingCount, transferredCount, closedCount };
  }, [deposits]);

  const filterOptions = useMemo(
    () => [
      { value: 'all' as FilterKey, label: 'Tất cả trạng thái', count: deposits.length },
      { value: 'pending' as FilterKey, label: 'Chờ QR', count: summary.pendingCount },
      { value: 'holding' as FilterKey, label: 'Đang giữ cọc', count: summary.holdingCount },
      { value: 'transferred' as FilterKey, label: 'Đã chuyển HĐ', count: summary.transferredCount },
      { value: 'closed' as FilterKey, label: 'Mất / Hủy', count: summary.closedCount },
    ],
    [deposits.length, summary],
  );

  const filtered = useMemo(() => {
    return deposits.filter((d) => {
      const st = String(d.status || '').toLowerCase();
      if (filter === 'all') return true;
      if (filter === 'pending') return st === 'pending';
      if (filter === 'holding') return st === 'holding' || st === 'held';
      if (filter === 'transferred') return st === 'transferred';
      return ['forfeited', 'refunded', 'cancelled'].includes(st);
    });
  }, [deposits, filter]);

  const handleConfirm = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    try {
      if (confirmAction.kind === 'forfeit') {
        await forfeitReservationDeposit(confirmAction.deposit.id);
        showSuccess('Đã chốt mất cọc và mở trống phòng.');
      } else {
        await cancelDeposit(confirmAction.deposit.id);
        showSuccess('Đã hủy phiếu cọc và trả phòng về trống.');
      }
      setConfirmAction(null);
      await loadData(true);
    } catch (err: any) {
      showError(err?.message || 'Không thể cập nhật trạng thái phiếu cọc.');
    } finally {
      setActionLoading(false);
    }
  };

  const openConvertContract = (item: Deposit) => {
    const qs = [
      `room_id=${encodeURIComponent(item.room_id)}`,
      `deposit_id=${encodeURIComponent(item.id)}`,
      `tenant_name=${encodeURIComponent(item.tenant_name || '')}`,
      item.tenant_phone ? `tenant_phone=${encodeURIComponent(item.tenant_phone)}` : '',
    ]
      .filter(Boolean)
      .join('&');
    router.push(`/contract/new?${qs}` as any);
  };

  const renderItem = ({ item }: { item: Deposit }) => {
    const paid = depositPaidAmount(item);
    const target = depositTargetAmount(item);
    const remaining = Math.max(0, target - paid);
    const pct = target > 0 ? Math.min(100, Math.round((paid / target) * 100)) : 0;
    const st = String(item.status || '').toLowerCase();
    const isHolding = st === 'holding' || st === 'held';
    const isPending = st === 'pending';

    return (
      <Card style={styles.card}>
        <TouchableOpacity
          activeOpacity={0.78}
          onPress={() => router.push(`/deposit/${item.id}` as any)}
          accessibilityRole="button"
          accessibilityLabel={`Phiếu cọc phòng ${item.room_name || ''}`}
        >
        <View style={styles.cardTop}>
          <View style={styles.cardTitleWrap}>
            <Text style={styles.roomName} numberOfLines={1}>
              Phòng {item.room_name || '—'}
            </Text>
            {item.facility_name ? (
              <View style={styles.facilityRow}>
                <AppIcon name="business-outline" size={13} color={colors.textMuted} />
                <Text style={styles.facilityName} numberOfLines={1}>
                  {item.facility_name}
                </Text>
              </View>
            ) : null}
          </View>
          <StatusBadge status={item.status} type="deposit" />
        </View>

        <View style={styles.tenantRow}>
          <AppIcon name="person-outline" size={14} color={colors.textSecondary} />
          <Text style={styles.tenantName} numberOfLines={1}>
            {item.tenant_name}
          </Text>
          {item.tenant_phone ? (
            <Text style={styles.tenantPhone}>· {item.tenant_phone}</Text>
          ) : null}
        </View>

        {/* Paid vs Target */}
        <View style={styles.amountBox}>
          <View style={styles.amountRow}>
            <Text style={styles.amountLabel}>
              {isPending ? 'Chờ thanh toán QR' : 'Đã giữ cọc'}
            </Text>
            <Text style={styles.amountValue}>
              {isPending ? formatMoney(item.qr_payable_amount ?? item.amount) : formatMoney(paid)}
            </Text>
          </View>
          {target > paid && (isHolding || isPending) ? (
            <>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%` }]} />
              </View>
              <View style={styles.progressMetaRow}>
                <Text style={styles.progressMeta}>
                  Mục tiêu: {formatMoney(target)}
                </Text>
                <Text style={styles.progressRemaining}>
                  Thiếu {formatMoney(remaining)}
                </Text>
              </View>
            </>
          ) : null}
        </View>

        {/* Meta strip: payment code + hold date */}
        <View style={styles.metaRow}>
          {item.payment_code ? (
            <View style={styles.codePill}>
              <AppIcon name="qr-code-outline" size={12} color={colors.primaryDark} />
              <Text style={styles.codePillText}>{item.payment_code}</Text>
            </View>
          ) : null}
          {item.hold_until ? (
            <Text style={styles.holdText}>Giữ đến {formatDateVN(item.hold_until)}</Text>
          ) : (
            <Text style={styles.holdText}>Ngày tạo {formatDateVN(item.deposit_date)}</Text>
          )}
        </View>
        </TouchableOpacity>

        {/* Action bar — keep max 2 clear positive actions on list cards (destructive actions live in Detail) */}
        {isPending || isHolding ? (
          <View style={styles.actionsRow}>
            <Button
              title={isPending ? 'Mở QR / Thu' : 'Phiếu QR'}
              variant="soft-primary"
              size="xs"
              onPress={() => router.push(`/deposit/${item.id}` as any)}
              style={styles.flex}
              icon={<AppIcon name="qr-code-outline" size={14} color={colors.primaryDark} />}
            />
            {isHolding ? (
              <Button
                title="Lập HĐ"
                variant="primary"
                size="xs"
                onPress={() => openConvertContract(item)}
                style={styles.flex}
                icon={<AppIcon name="document-text-outline" size={14} color={colors.textWhite} />}
              />
            ) : null}
          </View>
        ) : null}
      </Card>
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Tiền cọc QR',
          headerRight: () => (
            <HeaderPillAction
              label="Tạo cọc"
              icon="add"
              onPress={() => router.push('/deposit/new' as any)}
              accessibilityLabel="Tạo phiếu cọc mới"
            />
          ),
        }}
      />

      <View style={styles.container}>
        {loading ? (
          <View style={styles.loadingWrap}>
            <CardSkeleton />
            <CardSkeleton />
          </View>
        ) : loadError ? (
          <DataErrorState
            title="Chưa tải được danh sách cọc"
            message={loadError}
            onRetry={() => loadData(true)}
          />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void loadData(true);
                }}
                tintColor={colors.primary}
              />
            }
            ListHeaderComponent={
              <View style={styles.headerBlock}>
                {/* 3-column financial strip (per mobile/DESIGN.md:30) */}
                <View style={styles.metricStrip}>
                  <View style={styles.metricCol}>
                    <Text style={styles.metricLabel}>Đang giữ cọc</Text>
                    <Text style={[styles.metricValue, { color: colors.primaryDark }]} numberOfLines={1}>
                      {formatMoney(summary.holdingPaid)}
                    </Text>
                  </View>
                  <View style={styles.metricDivider} />
                  <View style={styles.metricColCompact}>
                    <Text style={styles.metricLabel}>Chờ QR</Text>
                    <Text style={[styles.metricValue, { color: colors.warningDark }]}>
                      {summary.pendingCount}
                    </Text>
                  </View>
                  <View style={styles.metricDivider} />
                  <View style={styles.metricColCompact}>
                    <Text style={styles.metricLabel}>Vào HĐ</Text>
                    <Text style={[styles.metricValue, { color: colors.successDark }]}>
                      {summary.transferredCount}
                    </Text>
                  </View>
                </View>

                <DropdownPicker
                  title="Lọc phiếu cọc"
                  icon="funnel-outline"
                  options={filterOptions}
                  value={filter}
                  defaultValue="all"
                  onChange={setFilter}
                />
              </View>
            }
            ListEmptyComponent={
              <EmptyState
                icon="qr-code-outline"
                title={filter === 'all' ? 'Chưa có phiếu cọc nào' : 'Không có phiếu cọc ở mục này'}
                description="Tạo phiếu cọc VietQR giữ chỗ 1 phần hoặc cọc đầy đủ để gửi khách quét mã tự đối soát."
                actionLabel="Tạo phiếu cọc QR"
                onAction={() => router.push('/deposit/new' as any)}
              />
            }
          />
        )}
      </View>

      <ConfirmDialog
        visible={confirmAction !== null}
        title={confirmAction?.kind === 'forfeit' ? 'Chốt khách bỏ cọc?' : 'Hủy phiếu cọc?'}
        message={
          confirmAction?.kind === 'forfeit'
            ? `Phòng ${confirmAction.deposit.room_name || ''} sẽ mở trống lại. Tiền cọc đã thu vẫn được giữ trong sổ quỹ.`
            : `Phiếu cọc chưa thu của ${confirmAction?.deposit.tenant_name || ''} sẽ bị hủy và phòng quay về trống.`
        }
        confirmLabel={confirmAction?.kind === 'forfeit' ? 'Chốt mất cọc' : 'Hủy phiếu'}
        variant="danger"
        loading={actionLoading}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleConfirm}
      />
    </>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: colors.background },
  loadingWrap: { padding: 16, gap: 12 },
  listContent: { padding: 16, paddingBottom: 40, gap: 12 },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: colors.primary,
  },
  headerAddText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: '#FFFFFF',
  },
  headerBlock: { gap: 12, marginBottom: 4 },
  metricStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  metricCol: { flex: 1.5, minWidth: 0 },
  metricColCompact: { flex: 0.75, alignItems: 'center' },
  metricDivider: {
    width: 1,
    height: 30,
    backgroundColor: colors.border,
    marginHorizontal: 10,
  },
  metricLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
  },
  metricValue: {
    marginTop: 4,
    fontSize: 16,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  card: { gap: 10 },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  cardTitleWrap: { flex: 1, minWidth: 0 },
  roomName: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  facilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  facilityName: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  tenantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tenantName: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
  },
  tenantPhone: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  amountBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  amountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amountLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  amountValue: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 6,
    borderRadius: 9999,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 9999,
    backgroundColor: colors.primary,
  },
  progressMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressMeta: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  progressRemaining: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.warningDark,
    fontVariant: ['tabular-nums'],
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  codePillText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.primaryDark,
  },
  holdText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
