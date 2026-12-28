/**
 * TrọCare Mobile — Contracts List Screen (Blue & White Redesign)
 * - Clean Search + Compact DropdownPickers (Status + Facility — zero stacked clipped chips!)
 * - Crisp elevated pure-white cards with semantic rent & expiration highlights
 * - Consistent royal-blue "+ Tạo" header CTA
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Tabs, useFocusEffect, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';
import StatusBadge from '@/components/ui/StatusBadge';
import DropdownPicker from '@/components/ui/DropdownPicker';
import EmptyState from '@/components/ui/EmptyState';
import DataErrorState from '@/components/ui/DataErrorState';
import { ListItemSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { ScreenReveal } from '@/components/ui/Motion';
import { apiGet, getPersistentApiCache, peekApiCache } from '@/lib/api';
import { useAppResume } from '@/lib/appLifecycle';
import { BoardingHouse, formatMoney, loadBoardingHouses } from '@/lib/rentalOps';
import { logPerfEvent } from '@/lib/telemetry/appPerformance';

type FilterKey = 'all' | 'active' | 'expiring' | 'ended';

function getCardShadow(isDark: boolean) {
  return Platform.select({
    web: {
      boxShadow: isDark
        ? '0 3px 12px rgba(0, 0, 0, 0.3)'
        : '0 3px 12px rgba(30, 64, 175, 0.05)',
    } as any,
    ios: {
      shadowColor: isDark ? '#000000' : '#1E40AF',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0.28 : 0.05,
      shadowRadius: 10,
    },
    android: { elevation: 1 },
  });
}

function getContractStatus(contract: any): string {
  const st = String(contract.status || '').toLowerCase();
  if (st === 'cancelled') return 'cancelled';
  if (st === 'terminated' || st === 'ended') return 'ended';
  if (contract.is_expired) return 'expired';
  if (contract.end_date) {
    const end = new Date(contract.end_date).getTime();
    const now = Date.now();
    if (end >= now && end - now <= 30 * 24 * 60 * 60 * 1000) return 'expiring_soon';
  }
  return 'active';
}

function matchesFilter(contract: any, filter: FilterKey): boolean {
  if (filter === 'all') return true;
  const status = getContractStatus(contract);
  if (filter === 'active') return status === 'active' || status === 'expiring_soon';
  if (filter === 'expiring') return status === 'expiring_soon';
  if (filter === 'ended') return status === 'ended' || status === 'expired' || status === 'cancelled';
  return false;
}

export default function ContractsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const initialContracts = useMemo(() => peekApiCache<any>('/rental/contracts')?.data ?? null, []);
  const [contracts, setContracts] = useState<any[]>(initialContracts ?? []);
  const [houses, setHouses] = useState<BoardingHouse[]>([]);
  const [selectedHouseId, setSelectedHouseId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(!initialContracts);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterKey>('all');
  const [loadError, setLoadError] = useState('');
  const hasContractsRef = React.useRef((initialContracts ?? []).length > 0);
  const housesRef = React.useRef<BoardingHouse[]>([]);

  const fetchData = useCallback(async (forceRefresh = false) => {
    const tab = 'contracts';
    logPerfEvent('SECONDARY_DATA_START', { tab, forceRefresh });
    try {
      setLoadError('');
      if (hasContractsRef.current) setRevalidating(true);
      if (!forceRefresh && !hasContractsRef.current) {
        const cached = await getPersistentApiCache<any>('/rental/contracts', 24 * 60 * 60 * 1000);
        if (cached?.data) {
          hasContractsRef.current = cached.data.length > 0;
          setContracts(cached.data);
          setLoading(false);
          setRevalidating(true);
        }
      }
      const [res, houseList] = await Promise.all([
        apiGet<any>('/rental/contracts', { forceRefresh, persistCache: true }),
        housesRef.current.length === 0
          ? loadBoardingHouses({ silentError: true }).catch(() => [])
          : Promise.resolve(housesRef.current),
      ]);
      const items = res?.data ?? [];
      hasContractsRef.current = items.length > 0;
      setContracts(items);
      if (houseList.length > 0 && housesRef.current.length === 0) {
        housesRef.current = houseList;
        setHouses(houseList);
      }
      logPerfEvent('TAB_DATA_READY_CONTRACTS', { success: true, itemCount: items.length });
    } catch (error: any) {
      setLoadError(error?.message || 'Không thể tải hợp đồng.');
    } finally {
      setLoading(false);
      setRevalidating(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void fetchData(false);
    }, [fetchData]),
  );

  useAppResume(
    () => {
      void fetchData(true);
    },
    { minAwayMs: 5000 },
  );

  const scoped = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contracts.filter((c) => {
      if (selectedHouseId !== 'all') {
        const fid = String(c.facility_id ?? c.boarding_house_id ?? '');
        if (fid && fid !== selectedHouseId) return false;
      }
      if (q) {
        const hay = `${c.tenant_name || ''} ${c.room_name || ''} ${c.tenant_phone || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contracts, selectedHouseId, search]);

  const filterOptions = useMemo(
    () => [
      { value: 'all' as FilterKey, label: 'Tất cả', count: scoped.length },
      { value: 'active' as FilterKey, label: 'Đang thuê', count: scoped.filter((c) => matchesFilter(c, 'active')).length },
      { value: 'expiring' as FilterKey, label: 'Sắp hết HĐ', count: scoped.filter((c) => matchesFilter(c, 'expiring')).length },
      { value: 'ended' as FilterKey, label: 'Đã kết thúc', count: scoped.filter((c) => matchesFilter(c, 'ended')).length },
    ],
    [scoped],
  );

  const filtered = useMemo(
    () => scoped.filter((c) => matchesFilter(c, activeTab)),
    [scoped, activeTab],
  );

  if (loading && contracts.length === 0) {
    return (
      <View style={styles.container}>
        <Tabs.Screen options={{ headerShown: true, title: 'Hợp đồng' }} />
        <View style={{ padding: 16, gap: 10 }}>
          {[1, 2, 3, 4].map((i) => (
            <ListItemSkeleton key={i} />
          ))}
        </View>
      </View>
    );
  }

  if (loadError && contracts.length === 0) {
    return (
      <View style={styles.container}>
        <Tabs.Screen options={{ headerShown: true, title: 'Hợp đồng' }} />
        <DataErrorState
          message={loadError}
          onRetry={() => {
            setLoading(true);
            void fetchData(true);
          }}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Tabs.Screen
        options={{
          headerShown: true,
          title: 'Hợp đồng',
          headerTitle: 'Hợp đồng thuê',
          headerRight: () => (
            <TouchableOpacity
              onPress={() => router.push('/contract/new')}
              accessibilityRole="button"
              accessibilityLabel="Tạo hợp đồng mới"
              style={styles.headerAddBtn}
              activeOpacity={0.78}
            >
              <AppIcon name="add" size={16} color="#FFFFFF" />
              <Text style={styles.headerAddText}>Tạo</Text>
            </TouchableOpacity>
          ),
        }}
      />
      <TopLoadingBar visible={revalidating && !refreshing} />
      <ScreenReveal style={styles.container}>
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void fetchData(true);
              }}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={styles.headerControls}>
              <View style={styles.searchBox}>
                <AppIcon name="search-outline" size={16} color={colors.textMuted} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Tìm theo tên khách, phòng, SĐT..."
                  placeholderTextColor={colors.textMuted}
                  style={styles.searchInput}
                />
                {search.length > 0 ? (
                  <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                    <AppIcon name="close-circle" size={17} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.dropdownRow}>
                <DropdownPicker
                  title="Trạng thái hợp đồng"
                  icon="funnel-outline"
                  options={filterOptions}
                  value={activeTab}
                  defaultValue="all"
                  onChange={setActiveTab}
                  style={{ flex: 1 }}
                />
                {houses.length > 1 ? (
                  <DropdownPicker
                    title="Chọn cơ sở"
                    icon="business-outline"
                    value={selectedHouseId}
                    defaultValue="all"
                    onChange={setSelectedHouseId}
                    options={[
                      { value: 'all', label: 'Mọi cơ sở' },
                      ...houses.map((h) => ({ value: h.id, label: h.name })),
                    ]}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon="document-text-outline"
              title="Không có hợp đồng"
              description="Chưa có hợp đồng nào khớp bộ lọc hiện tại."
              actionLabel="Tạo hợp đồng mới"
              onAction={() => router.push('/contract/new')}
            />
          }
          renderItem={({ item }) => {
            const status = getContractStatus(item);
            return (
              <TouchableOpacity
                style={styles.row}
                onPress={() => router.push(`/contract/${item.id}`)}
                activeOpacity={0.76}
                accessibilityRole="button"
              >
                <View style={styles.roomBadge}>
                  <Text style={styles.roomBadgeText} numberOfLines={1}>
                    {item.room_name || '—'}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.tenantName} numberOfLines={1}>
                    {item.tenant_name || 'Khách thuê'}
                  </Text>
                  <Text style={styles.rentLine} numberOfLines={1}>
                    {formatMoney(item.rent_amount)} / tháng
                  </Text>
                  {item.end_date ? (
                    <Text style={styles.meta}>
                      Hết hạn: {new Date(item.end_date).toLocaleDateString('vi-VN')}
                    </Text>
                  ) : null}
                </View>
                <StatusBadge status={status} type="contract" />
              </TouchableOpacity>
            );
          }}
        />
      </ScreenReveal>
    </View>
  );
}

const createStyles = (colors: ThemePalette, isDark: boolean) => {
  const cardShadow = getCardShadow(isDark);
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    headerAddBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      height: 34,
      marginRight: 14,
      paddingHorizontal: 12,
      borderRadius: 999,
      backgroundColor: colors.primary,
    },
    headerAddText: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.semibold,
      color: '#FFFFFF',
    },
    headerControls: { gap: 10, marginBottom: 4 },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      height: 40,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    searchInput: {
      flex: 1,
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
      padding: 0,
    },
    dropdownRow: { flexDirection: 'row', gap: 8 },
    list: { paddingHorizontal: 18, paddingTop: 14, gap: 10, paddingBottom: 108 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      padding: 14,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 12,
      ...cardShadow,
    },
    roomBadge: {
      minWidth: 50,
      height: 42,
      paddingHorizontal: 10,
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    roomBadgeText: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.primaryDark,
    },
    tenantName: {
      fontSize: 15,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.2,
    },
    rentLine: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.primary,
      marginTop: 2,
      fontVariant: ['tabular-nums'],
    },
    meta: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
      marginTop: 2,
      fontVariant: ['tabular-nums'],
    },
  });
};
