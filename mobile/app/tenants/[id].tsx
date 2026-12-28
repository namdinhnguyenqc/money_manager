/**
 * TrọCare Mobile — Tenant Dossier Screen (/tenants/[id])
 * Shows tenant personal details, call/copy shortcuts, active & past contracts, and invoice history.
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import StatusBadge from '@/components/ui/StatusBadge';
import DataErrorState from '@/components/ui/DataErrorState';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { useAppToast } from '@/components/ui/ToastProvider';
import {
  ContractView,
  formatDateVN,
  formatMoney,
  getDisplayInvoiceStatus,
  Invoice,
  isInvoiceUnpaid,
  loadContracts,
  loadInvoices,
  loadTenants,
} from '@/lib/rentalOps';

export default function TenantDetailScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();

  const [tenant, setTenant] = useState<any | null>(null);
  const [contracts, setContracts] = useState<ContractView[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const fetchData = useCallback(
    async (force = false) => {
      if (!id) return;
      setLoadError('');
      try {
        const opts = force ? { forceRefresh: true } : undefined;
        const [allTenants, allContracts, allInvoices] = await Promise.all([
          loadTenants(),
          loadContracts(opts).catch(() => []),
          loadInvoices(undefined, opts).catch(() => []),
        ]);
        const found = allTenants.find((t: any) => String(t.id) === String(id)) || null;
        setTenant(found);

        if (found) {
          const cleanPhone = String(found.phone || '').replace(/\D/g, '');
          const matchedContracts = allContracts.filter((c) => {
            const cPhone = String(c.tenant_phone || '').replace(/\D/g, '');
            if (cleanPhone && cPhone && cleanPhone === cPhone) return true;
            return (
              String(c.tenant_name || '').trim().toLowerCase() ===
              String(found.name || '').trim().toLowerCase()
            );
          });
          setContracts(matchedContracts);

          const contractIds = new Set(matchedContracts.map((c) => String(c.id)));
          const matchedInvoices = allInvoices
            .filter(
              (inv) =>
                (inv.contract_id && contractIds.has(String(inv.contract_id))) ||
                (cleanPhone &&
                  String(inv.tenant_phone || '').replace(/\D/g, '') === cleanPhone),
            )
            .sort((a, b) => Number(b.year) * 12 + Number(b.month) - (Number(a.year) * 12 + Number(a.month)));
          setInvoices(matchedInvoices);
        }
      } catch (e: any) {
        setLoadError(e?.message || 'Không tải được hồ sơ khách thuê.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      fetchData(false);
    }, [fetchData]),
  );

  const unpaidTotal = useMemo(
    () =>
      invoices
        .filter((inv) => isInvoiceUnpaid(inv))
        .reduce((sum, inv) => sum + Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0)), 0),
    [invoices],
  );

  const handleCall = () => {
    const digits = String(tenant?.phone || '').replace(/\D/g, '');
    if (!digits) return;
    Linking.openURL(`tel:${digits}`).catch(() => {
      showError('Thiết bị không hỗ trợ gọi điện trực tiếp.');
    });
  };

  const handleCopyPhone = async () => {
    if (!tenant?.phone) return;
    await Clipboard.setStringAsync(String(tenant.phone));
    showSuccess('Đã sao chép số điện thoại.');
  };

  if (loading && !tenant) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Hồ sơ khách thuê' }} />
        <View style={styles.skeletonWrap}>
          <CardSkeleton />
          <CardSkeleton />
        </View>
      </View>
    );
  }

  if (!tenant) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Hồ sơ khách thuê' }} />
        <DataErrorState
          title={loadError ? 'Chưa tải được hồ sơ khách thuê' : 'Không tìm thấy khách thuê'}
          message={loadError || 'Khách thuê có thể đã bị xóa khỏi danh sách.'}
          onRetry={() => fetchData(true)}
        />
      </View>
    );
  }

  const initial = (tenant.name || 'K').charAt(0).toUpperCase();

  return (
    <View style={styles.safe}>
      <Stack.Screen options={{ headerShown: true, title: 'Hồ sơ khách thuê' }} />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchData(true);
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Profile Header Card */}
        <Card style={styles.profileCard}>
          <View style={styles.profileTop}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.tenantName}>{tenant.name}</Text>
              <Text style={styles.tenantSub}>{tenant.phone || 'Chưa cập nhật SĐT'}</Text>
            </View>
          </View>

          {tenant.phone ? (
            <View style={styles.quickRow}>
              <TouchableOpacity style={styles.quickBtnPrimary} onPress={handleCall}>
                <AppIcon name="call-outline" size={16} color={colors.textWhite} />
                <Text style={styles.quickBtnPrimaryText}>Gọi điện</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.quickBtnSecondary} onPress={handleCopyPhone}>
                <AppIcon name="copy-outline" size={16} color={colors.textPrimary} />
                <Text style={styles.quickBtnSecondaryText}>Sao chép SĐT</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={styles.kpiRow}>
            <View style={styles.kpiCell}>
              <Text style={styles.kpiLabel}>Hợp đồng</Text>
              <Text style={styles.kpiVal}>{contracts.length}</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiCell}>
              <Text style={styles.kpiLabel}>Hóa đơn</Text>
              <Text style={styles.kpiVal}>{invoices.length}</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiCell}>
              <Text style={styles.kpiLabel}>Còn nợ</Text>
              <Text
                style={[styles.kpiVal, { color: unpaidTotal > 0 ? colors.danger : colors.success }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatMoney(unpaidTotal)}
              </Text>
            </View>
          </View>
        </Card>

        {/* Contact Details */}
        <Card style={styles.card}>
          <Text style={styles.sectionTitle}>Thông tin cá nhân</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Số điện thoại</Text>
            <Text style={styles.infoValue}>{tenant.phone || '—'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>CCCD / CMND</Text>
            <Text style={styles.infoValue}>{tenant.id_card || tenant.idCard || '—'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Email</Text>
            <Text style={styles.infoValue}>{tenant.email || '—'}</Text>
          </View>
          <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.infoLabel}>Hộ khẩu</Text>
            <Text style={[styles.infoValue, { flex: 1, textAlign: 'right' }]}>
              {tenant.address || '—'}
            </Text>
          </View>
        </Card>

        {/* Contracts List */}
        <Card style={styles.card}>
          <Text style={styles.sectionTitle}>Hợp đồng ({contracts.length})</Text>
          {contracts.length === 0 ? (
            <Text style={styles.emptyText}>Chưa có hợp đồng thuê nào liên kết.</Text>
          ) : (
            contracts.map((c) => (
              <TouchableOpacity
                key={c.id}
                style={styles.listRow}
                onPress={() => router.push(`/contract/${c.id}` as any)}
                activeOpacity={0.72}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Phòng {c.room_name || '—'}</Text>
                  <Text style={styles.rowMeta}>
                    {formatMoney(c.rent_amount)}/tháng · {formatDateVN(c.start_date)} → {formatDateVN(c.end_date)}
                  </Text>
                </View>
                <StatusBadge status={c.status} type="contract" />
                <AppIcon name="chevron-forward" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            ))
          )}
        </Card>

        {/* Invoices History */}
        <Card style={styles.card}>
          <Text style={styles.sectionTitle}>Lịch sử hóa đơn ({invoices.length})</Text>
          {invoices.length === 0 ? (
            <Text style={styles.emptyText}>Chưa có hóa đơn nào cho khách thuê này.</Text>
          ) : (
            invoices.map((inv) => {
              const st = getDisplayInvoiceStatus(inv);
              return (
                <TouchableOpacity
                  key={inv.id}
                  style={styles.listRow}
                  onPress={() => router.push(`/invoice/${inv.id}` as any)}
                  activeOpacity={0.72}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>
                      Kỳ T{inv.month}/{inv.year} · Phòng {inv.room_name || '—'}
                    </Text>
                    <Text style={styles.rowMeta}>
                      Tổng: {formatMoney(inv.total_amount)} · Đã thu: {formatMoney(inv.paid_amount)}
                    </Text>
                  </View>
                  <StatusBadge status={st} type="invoice" />
                </TouchableOpacity>
              );
            })
          )}
        </Card>
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.background,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  skeletonWrap: { padding: 16, gap: 14 },
  scroll: { padding: 16, paddingBottom: 40, gap: 14 },
  profileCard: { padding: 16, gap: 14 },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 20, fontFamily: Typography.fontFamily.bold, color: colors.primary },
  tenantName: { fontSize: 18, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  tenantSub: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary, marginTop: 2 },
  quickRow: { flexDirection: 'row', gap: 10 },
  quickBtnPrimary: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  quickBtnPrimaryText: { fontSize: 13, fontFamily: Typography.fontFamily.bold, color: colors.textWhite },
  quickBtnSecondary: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  quickBtnSecondaryText: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  kpiRow: {
    flexDirection: 'row',
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
  },
  kpiCell: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  kpiDivider: { width: 1, backgroundColor: colors.border },
  kpiLabel: { fontSize: 10.5, fontFamily: Typography.fontFamily.semibold, color: colors.textMuted },
  kpiVal: {
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  card: { padding: 16 },
  sectionTitle: {
    fontSize: 14.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    marginBottom: 10,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    gap: 12,
  },
  infoLabel: { fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary },
  infoValue: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  emptyText: { fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textMuted },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  rowTitle: { fontSize: 13.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  rowMeta: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
});
