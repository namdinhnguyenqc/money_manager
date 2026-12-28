/**
 * TrọCare Mobile — Facilities & Rooms Hub (Cohesive Royal Blue Hero + Light/Dark Mode)
 * Matches Home, Invoices, Cashflow, and Hub with one unified Hero + Floating Card grammar.
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import BottomSheetModal from '@/components/ui/BottomSheetModal';
import DropdownPicker from '@/components/ui/DropdownPicker';
import { StaggerItem, TabScreenTransition } from '@/components/ui/Motion';
import { GradientProgressBar } from '@/components/ui/MercuryHeroCard';
import MercuryTopStage, { StageIconBtn, StagePrimaryBtn } from '@/components/ui/MercuryTopStage';
import { CardSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import DataErrorState from '@/components/ui/DataErrorState';
import { useAppResume } from '@/lib/appLifecycle';
import { useAuthStore } from '@/store/authStore';
import { useFacilityStore } from '@/store/facilityStore';
import { logPerfEvent } from '@/lib/telemetry/appPerformance';
import {
  formatMoney,
  isInvoiceUnpaid,
  loadInvoices,
  loadRentalRooms,
  type Invoice,
  type RentalRoom,
} from '@/lib/rentalOps';
import StatusBadge from '@/components/ui/StatusBadge';
import { peekApiCache } from '@/lib/api';

type RoomStatusFilter = 'all' | 'occupied' | 'vacant' | 'reserved' | 'maintenance';
type ViewMode = 'rooms' | 'facilities';

export default function FacilitiesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const isDemo = useAuthStore((s) => s.isDemo);
  const { facilities, fetchFacilities } = useFacilityStore();
  const [loading, setLoading] = useState(facilities.length === 0);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('rooms');
  const [statusFilter, setStatusFilter] = useState<RoomStatusFilter>('all');
  const [selectedFacilityId, setSelectedFacilityId] = useState<string>('all');
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [allRooms, setAllRooms] = useState<RentalRoom[]>(() => peekApiCache<any>('/rental/rooms')?.data ?? []);
  const [allInvoices, setAllInvoices] = useState<Invoice[]>(() => peekApiCache<any>('/invoices')?.data ?? []);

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

  const fetchData = useCallback(
    async (force = false) => {
      const tab = 'facilities';
      logPerfEvent('SECONDARY_DATA_START', { tab, forceRefresh: force });
      try {
        setLoadError('');
        if (useFacilityStore.getState().facilities.length > 0 && force) {
          setRevalidating(true);
        }
        await Promise.all([
          fetchFacilities(force),
          loadRentalRooms(undefined, force ? { forceRefresh: true } : undefined)
            .then((list) => setAllRooms(list))
            .catch(() => {}),
          loadInvoices(undefined, force ? { forceRefresh: true } : undefined)
            .then((list) => setAllInvoices(list))
            .catch(() => {}),
        ]);
        logPerfEvent('TAB_DATA_READY_FACILITIES', {
          success: true,
          itemCount: useFacilityStore.getState().facilities.length,
        });
        logPerfEvent('SECONDARY_DATA_READY', { tab, success: true });
      } catch (error: any) {
        setLoadError(error?.message || 'Không thể tải danh sách cơ sở.');
        logPerfEvent('TAB_DATA_READY_FACILITIES', {
          success: false,
          message: String(error?.message || error),
        });
        logPerfEvent('SECONDARY_DATA_READY', { tab, success: false });
      } finally {
        setLoading(false);
        setRevalidating(false);
        setRefreshing(false);
      }
    },
    [fetchFacilities],
  );

  useFocusEffect(
    useCallback(() => {
      fetchData(false);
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

  const totals = useMemo(() => {
    return facilities.reduce(
      (acc, item) => {
        acc.facilities += 1;
        acc.rooms += Number(item.room_count ?? item.roomCount ?? 0);
        acc.vacant += Number(item.vacant_count ?? item.vacantCount ?? 0);
        acc.occupied += Number(item.occupied_count ?? item.occupiedCount ?? 0);
        acc.reserved += Number(item.reserved_count ?? item.reservedCount ?? 0);
        acc.maintenance += Number(item.maintenance_count ?? item.maintenanceCount ?? 0);
        return acc;
      },
      { facilities: 0, rooms: 0, vacant: 0, occupied: 0, reserved: 0, maintenance: 0 },
    );
  }, [facilities]);

  const overallOccupancy =
    totals.rooms > 0 ? Math.round((totals.occupied / totals.rooms) * 100) : 0;

  const normalizeRoomStatus = (raw?: string | null): 'occupied' | 'vacant' | 'reserved' | 'maintenance' => {
    const s = String(raw || '').trim().toLowerCase();
    if (s === 'occupied' || s === 'occupied_soon') return 'occupied';
    if (s === 'reserved') return 'reserved';
    if (s === 'maintenance') return 'maintenance';
    return 'vacant';
  };

  const facilityNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of facilities) map.set(String(f.id), f.name);
    return map;
  }, [facilities]);

  const roomDebtById = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of allInvoices) {
      if (!isInvoiceUnpaid(inv)) continue;
      const key = String(inv.room_id);
      const rem = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
      map.set(key, (map.get(key) || 0) + rem);
    }
    return map;
  }, [allInvoices]);

  const facilityDebtInfo = useMemo(() => {
    const map = new Map<string, { debtTotal: number; debtRoomCount: number }>();
    for (const r of allRooms) {
      const debt = roomDebtById.get(String(r.id)) || 0;
      if (debt <= 0) continue;
      const bhKey = String(r.boarding_house_id || '');
      const cur = map.get(bhKey) || { debtTotal: 0, debtRoomCount: 0 };
      cur.debtTotal += debt;
      cur.debtRoomCount += 1;
      map.set(bhKey, cur);
    }
    return map;
  }, [allRooms, roomDebtById]);

  const matchedRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allRooms
      .filter((r) => {
        const hay = `${r.name || ''} ${r.tenant_name || ''} ${r.tenant_phone || ''} ${facilityNameById.get(String(r.boarding_house_id || '')) || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (roomDebtById.get(String(b.id)) || 0) - (roomDebtById.get(String(a.id)) || 0));
  }, [allRooms, searchQuery, facilityNameById, roomDebtById]);

  const formatCompactDebt = (val: number) => {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}tr`;
    if (val >= 1_000) return `${Math.round(val / 1_000)}k`;
    return `${val}đ`;
  };

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRooms
      .filter((r) => {
        if (
          selectedFacilityId !== 'all' &&
          String(r.boarding_house_id || '') !== String(selectedFacilityId)
        ) {
          return false;
        }
        if (statusFilter !== 'all' && normalizeRoomStatus(r.status) !== statusFilter) {
          return false;
        }
        if (!q) return true;
        const hay = `${r.name || ''} ${r.tenant_name || ''} ${r.tenant_phone || ''} ${facilityNameById.get(String(r.boarding_house_id || '')) || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        const debtDiff = (roomDebtById.get(String(b.id)) || 0) - (roomDebtById.get(String(a.id)) || 0);
        if (debtDiff !== 0) return debtDiff;
        return String(a.name || '').localeCompare(String(b.name || ''), 'vi', { numeric: true });
      });
  }, [allRooms, searchQuery, selectedFacilityId, statusFilter, facilityNameById, roomDebtById]);

  const groupedRoomSections = useMemo(() => {
    const byFac = new Map<string, RentalRoom[]>();
    for (const r of filteredRooms) {
      const fid = String(r.boarding_house_id || 'other');
      const list = byFac.get(fid) || [];
      list.push(r);
      byFac.set(fid, list);
    }
    const orderedIds = [
      ...facilities.map((f) => String(f.id)).filter((id) => byFac.has(id)),
      ...Array.from(byFac.keys()).filter((id) => !facilities.some((f) => String(f.id) === id)),
    ];
    return orderedIds.map((fid) => ({
      id: fid,
      name: facilityNameById.get(fid) || 'Phòng cho thuê',
      rooms: byFac.get(fid) || [],
    }));
  }, [filteredRooms, facilities, facilityNameById]);

  const filteredFacilities = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return facilities.filter((item) => {
      const hasMatchingRoom =
        Boolean(query) &&
        matchedRooms.some((r) => String(r.boarding_house_id) === String(item.id));
      const matchesSearch =
        !query ||
        item.name.toLowerCase().includes(query) ||
        (item.address || '').toLowerCase().includes(query) ||
        hasMatchingRoom;
      if (!matchesSearch) return false;
      if (statusFilter === 'vacant') return Number(item.vacant_count ?? item.vacantCount ?? 0) > 0;
      if (statusFilter === 'occupied') return Number(item.occupied_count ?? item.occupiedCount ?? 0) > 0;
      if (statusFilter === 'reserved') return Number(item.reserved_count ?? item.reservedCount ?? 0) > 0;
      if (statusFilter === 'maintenance') return Number(item.maintenance_count ?? item.maintenanceCount ?? 0) > 0;
      return true;
    });
  }, [facilities, searchQuery, statusFilter, matchedRooms]);

  const topPad = isDemo ? 14 : Math.max(insets.top + 10, 18);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <MercuryTopStage title="Phòng" />
        <View style={styles.skeletonList}>
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </View>
      </View>
    );
  }

  if (loadError && facilities.length === 0) {
    return (
      <DataErrorState
        message={loadError}
        onRetry={() => {
          setLoading(true);
          fetchData(true);
        }}
      />
    );
  }

  const statusPills: Array<{
    key: RoomStatusFilter;
    label: string;
    count: number;
    dot?: string;
  }> = [
    { key: 'all', label: 'Tất cả', count: totals.rooms },
    { key: 'occupied', label: 'Thuê', count: totals.occupied, dot: colors.primary },
    { key: 'vacant', label: 'Trống', count: totals.vacant, dot: colors.borderStrong },
    { key: 'reserved', label: 'Đã cọc', count: totals.reserved, dot: colors.warning },
    ...(totals.maintenance > 0
      ? [{ key: 'maintenance' as RoomStatusFilter, label: 'Bảo trì', count: totals.maintenance, dot: colors.neutralAccent }]
      : []),
  ];

  const renderHeader = () => (
    <View>
      {/* ─── Seamless Full-Bleed Obsidian-Indigo Top Stage ─── */}
      <MercuryTopStage
        title="Phòng"
        paddingBottom={18}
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
              accessibilityLabel="Tìm phòng hoặc khách thuê"
            />
            <StagePrimaryBtn
              label="Thêm"
              onPress={() => setShowAddSheet(true)}
              accessibilityLabel="Thêm phòng hoặc cơ sở mới"
            />
          </>
        }
      >
        <View style={styles.summaryTopLine}>
          <View style={styles.summaryPctGroup}>
            <Text style={styles.heroSummaryPct}>{overallOccupancy}%</Text>
            <Text style={styles.heroSummaryPctLabel}>lấp đầy</Text>
          </View>
          <Text style={styles.heroSummaryMeta}>
            {totals.occupied}/{totals.rooms} phòng · {totals.facilities} cơ sở
          </Text>
        </View>
        <GradientProgressBar
          percent={overallOccupancy}
          height={6}
          darkSurface
          style={{ marginTop: 11 }}
        />
        <Text style={styles.heroSummaryBreakdown}>
          Thuê {totals.occupied}  ·  Trống {totals.vacant}  ·  Cọc {totals.reserved}
          {totals.maintenance > 0 ? `  ·  Bảo trì ${totals.maintenance}` : ''}
        </Text>

        {/* Integrated Translucent Glass Switcher */}
        <View style={styles.stageSegment}>
          <TouchableOpacity
            style={[styles.stageSegBtn, viewMode === 'rooms' && styles.stageSegBtnActive]}
            onPress={() => setViewMode('rooms')}
            activeOpacity={0.78}
            accessibilityRole="tab"
            accessibilityState={{ selected: viewMode === 'rooms' }}
          >
            <Text
              style={[
                styles.stageSegText,
                viewMode === 'rooms' && styles.stageSegTextActive,
              ]}
            >
              Sơ đồ phòng ({totals.rooms})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.stageSegBtn, viewMode === 'facilities' && styles.stageSegBtnActive]}
            onPress={() => setViewMode('facilities')}
            activeOpacity={0.78}
            accessibilityRole="tab"
            accessibilityState={{ selected: viewMode === 'facilities' }}
          >
            <Text
              style={[
                styles.stageSegText,
                viewMode === 'facilities' && styles.stageSegTextActive,
              ]}
            >
              Cơ sở ({facilities.length})
            </Text>
          </TouchableOpacity>
        </View>
      </MercuryTopStage>

      <View style={styles.headerBody}>
        {searchOpen || searchQuery ? (
          <View style={[styles.searchBoxFlat, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }]}>
            <AppIcon name="search-outline" size={16} color={colors.textMuted} />
            <TextInput
              placeholder="Tìm phòng (P102), tên khách, cơ sở..."
              value={searchQuery}
              onChangeText={setSearchQuery}
              style={[styles.searchInput, { color: colors.textPrimary }]}
              placeholderTextColor={colors.textMuted}
              autoFocus={searchOpen}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
                <AppIcon name="close-circle" size={17} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* Crisp Underline Status Filter Tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.underlineTabsScroll, { borderBottomColor: colors.border }]}
          contentContainerStyle={styles.underlineTabsRow}
        >
          {statusPills.map((pill) => {
            const active = statusFilter === pill.key;
            return (
              <TouchableOpacity
                key={pill.key}
                style={[
                  styles.underlineTabBtn,
                  active && { borderBottomColor: colors.primary },
                ]}
                onPress={() => setStatusFilter(active && pill.key !== 'all' ? 'all' : pill.key)}
                activeOpacity={0.76}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    styles.underlineTabText,
                    {
                      color: active ? colors.primary : colors.textMuted,
                      fontFamily: active ? Typography.fontFamily.bold : Typography.fontFamily.medium,
                    },
                  ]}
                >
                  {pill.label}
                </Text>
                <Text
                  style={[
                    styles.underlineTabCount,
                    { color: active ? colors.textSecondary : colors.textMuted },
                  ]}
                >
                  {pill.count}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Single Clean Facility Dropdown in Sơ đồ phòng mode (Zero Double-Row Pill Clutter) */}
        {viewMode === 'rooms' && facilities.length > 1 ? (
          <View style={styles.scopeBarRow}>
            <DropdownPicker
              title="Lọc theo cơ sở"
              icon="building"
              value={selectedFacilityId}
              defaultValue="all"
              onChange={setSelectedFacilityId}
              options={[
                { value: 'all', label: 'Tất cả cơ sở' },
                ...facilities.map((f) => ({ value: String(f.id), label: f.name })),
              ]}
              style={styles.facilityPickerCompact}
            />
          </View>
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <TopLoadingBar visible={revalidating && !refreshing} />
      <TabScreenTransition style={styles.container}>
        {viewMode === 'rooms' ? (
          <FlatList
            data={groupedRoomSections}
            keyExtractor={(section) => section.id}
            ListHeaderComponent={renderHeader}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
              />
            }
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <View style={styles.emptyPanel}>
                <View style={[styles.emptyIconBox, { backgroundColor: colors.primarySoft }]}>
                  <AppIcon name="bed-outline" size={28} color={colors.primary} weight="duotone" />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                  {searchQuery || statusFilter !== 'all'
                    ? 'Không tìm thấy phòng phù hợp'
                    : 'Chưa có phòng nào'}
                </Text>
                <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
                  {searchQuery || statusFilter !== 'all'
                    ? 'Thử đổi từ khóa hoặc chọn trạng thái khác.'
                    : 'Thêm phòng mới để quản lý khách thuê và hóa đơn.'}
                </Text>
                {!searchQuery && statusFilter === 'all' ? (
                  <Button
                    title="Thêm phòng"
                    size="sm"
                    onPress={() =>
                      router.push(
                        selectedFacilityId !== 'all'
                          ? (`/room/new?facility_id=${selectedFacilityId}` as any)
                          : ('/room/new' as any),
                      )
                    }
                    style={{ marginTop: 14 }}
                  />
                ) : null}
              </View>
            }
            renderItem={({ item: section }) => (
              <View style={styles.roomGroupBlock}>
                <View style={styles.roomGroupHeader}>
                  <Text style={[styles.roomGroupTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                    {section.name}
                  </Text>
                  <TouchableOpacity
                    onPress={() => router.push(`/facility/${section.id}` as any)}
                    hitSlop={8}
                    activeOpacity={0.72}
                  >
                    <Text style={[styles.roomGroupLink, { color: colors.textSecondary }]}>
                      {section.rooms.length} phòng →
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.roomGrid}>
                  {section.rooms.map((r) => {
                    const debt = roomDebtById.get(String(r.id)) || 0;
                    const normStatus = normalizeRoomStatus(r.status);
                    return (
                      <TouchableOpacity
                        key={r.id}
                        style={[
                          styles.roomTile,
                          {
                            backgroundColor: colors.surface,
                            borderWidth: isDark ? 1 : 0,
                            borderColor: colors.border,
                          },
                          cardShadow,
                        ]}
                        onPress={() => router.push(`/room/${r.id}` as any)}
                        activeOpacity={0.76}
                        accessibilityRole="button"
                        accessibilityLabel={`Phòng ${r.name}`}
                      >
                        <View style={styles.roomTileTop}>
                          <Text style={[styles.roomTileName, { color: colors.textPrimary }]} numberOfLines={1}>
                            {r.name}
                          </Text>
                          <StatusBadge status={r.status || normStatus} type="room" />
                        </View>
                        <Text
                          style={[
                            styles.roomTileTenant,
                            { color: r.tenant_name ? colors.textPrimary : colors.textMuted },
                          ]}
                          numberOfLines={1}
                        >
                          {r.tenant_name || (normStatus === 'reserved' ? 'Đã giữ chỗ' : normStatus === 'maintenance' ? 'Đang bảo trì' : 'Phòng trống')}
                        </Text>
                        <View style={styles.roomTileFooter}>
                          <Text style={[styles.roomTilePrice, { color: colors.textSecondary }]} numberOfLines={1}>
                            {formatMoney(r.price)}
                          </Text>
                          {debt > 0 ? (
                            <Text style={[styles.roomDebtInline, { color: colors.danger }]}>
                              Nợ {formatCompactDebt(debt)}
                            </Text>
                          ) : null}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          />
        ) : (
        <FlatList
          data={filteredFacilities}
          keyExtractor={(item) => item.id}
          initialNumToRender={8}
          windowSize={7}
          maxToRenderPerBatch={8}
          updateCellsBatchingPeriod={50}
          ListHeaderComponent={renderHeader}
          onContentSizeChange={() =>
            logPerfEvent('LIST_RENDER_DONE', {
              screen: 'facilities',
              itemCount: filteredFacilities.length,
            })
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          }
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyPanel}>
              <View style={[styles.emptyIconBox, { backgroundColor: colors.primarySoft }]}>
                <AppIcon name="business-outline" size={30} color={colors.primary} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                {searchQuery || statusFilter !== 'all'
                  ? 'Không tìm thấy cơ sở'
                  : 'Bắt đầu bằng một cơ sở'}
              </Text>
              <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
                {searchQuery || statusFilter !== 'all'
                  ? 'Thử đổi từ khóa hoặc chọn lại bộ lọc.'
                  : 'Tạo cơ sở trước, sau đó thêm phòng để bắt đầu quản lý khách thuê.'}
              </Text>
              {!searchQuery && statusFilter === 'all' ? (
                <Button
                  title="Tạo cơ sở"
                  size="sm"
                  onPress={() => router.push('/facility/new' as any)}
                  style={{ marginTop: 14 }}
                />
              ) : null}
            </View>
          }
          renderItem={({ item, index }) => {
            const totalCount = Number(item.room_count ?? item.roomCount ?? 0);
            const vacantCount = Number(item.vacant_count ?? item.vacantCount ?? 0);
            const occupiedCount = Number(item.occupied_count ?? item.occupiedCount ?? 0);
            const reservedCount = Number(item.reserved_count ?? item.reservedCount ?? 0);
            const maintCount = Number(item.maintenance_count ?? item.maintenanceCount ?? 0);
            const occPct =
              totalCount > 0 ? Math.min(100, Math.round((occupiedCount / totalCount) * 100)) : 0;
            const debtInfo = facilityDebtInfo.get(String(item.id));

            return (
              <StaggerItem index={index} style={styles.cardWrap}>
                <TouchableOpacity
                  style={[
                    styles.facilityCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                  onPress={() => router.push(`/facility/${item.id}` as any)}
                  activeOpacity={0.78}
                >
                  <View style={styles.cardHeader}>
                    <View
                      style={[
                        styles.facilityIcon,
                        { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
                      ]}
                    >
                      <AppIcon name="building" size={19} color={colors.textPrimary} weight="regular" />
                    </View>
                    <View style={styles.facilityInfo}>
                      <Text
                        style={[styles.facilityName, { color: colors.textPrimary }]}
                        numberOfLines={1}
                      >
                        {item.name}
                      </Text>
                      <View style={styles.addrRow}>
                        <AppIcon name="location-outline" size={12} color={colors.textMuted} />
                        <Text
                          style={[styles.facilityAddress, { color: colors.textMuted }]}
                          numberOfLines={1}
                        >
                          {item.address || 'Chưa cập nhật địa chỉ'}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.occInlinePct, { color: colors.textPrimary }]}>
                      {occPct}%
                    </Text>
                  </View>

                  {totalCount > 0 ? (
                    <GradientProgressBar percent={occPct} height={6} darkSurface={false} />
                  ) : null}

                  <View style={styles.facInlineMetaRow}>
                    <Text style={[styles.facInlineStats, { color: colors.textSecondary }]} numberOfLines={1}>
                      {occupiedCount} thuê · {vacantCount} trống
                      {reservedCount > 0 ? ` · ${reservedCount} cọc` : ''}
                      {maintCount > 0 ? ` · ${maintCount} bảo trì` : ''}
                    </Text>
                    {debtInfo && debtInfo.debtRoomCount > 0 ? (
                      <Text style={[styles.facInlineDebt, { color: colors.danger }]}>
                        {debtInfo.debtRoomCount} nợ · {formatCompactDebt(debtInfo.debtTotal)}
                      </Text>
                    ) : null}
                  </View>

                  <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
                    <Text style={[styles.footerTotal, { color: colors.textSecondary }]}>
                      Tổng <Text style={{ color: colors.textPrimary, fontFamily: Typography.fontFamily.semibold }}>{totalCount}</Text> phòng
                    </Text>
                    <View style={styles.footerActions}>
                      <TouchableOpacity
                        style={[
                          styles.addRoomMini,
                          { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong },
                        ]}
                        onPress={(e) => {
                          e.stopPropagation();
                          router.push(`/room/new?facility_id=${item.id}` as any);
                        }}
                        activeOpacity={0.76}
                        accessibilityRole="button"
                        accessibilityLabel={`Thêm phòng vào ${item.name}`}
                      >
                        <AppIcon name="add" size={13} color={colors.textPrimary} weight="bold" />
                        <Text style={[styles.addRoomMiniText, { color: colors.textPrimary }]}>
                          Thêm phòng
                        </Text>
                      </TouchableOpacity>
                      <View style={styles.openArrowRow}>
                        <Text style={[styles.openArrowText, { color: colors.textSecondary }]}>Chi tiết</Text>
                        <AppIcon name="chevron-forward" size={14} color={colors.textMuted} />
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              </StaggerItem>
            );
          }}
        />
        )}
      </TabScreenTransition>

      <BottomSheetModal
        visible={showAddSheet}
        title="Thêm mới"
        subtitle="Chọn tạo phòng hoặc thêm cơ sở nhà trọ"
        onClose={() => setShowAddSheet(false)}
      >
        <View style={{ gap: 10 }}>
          <TouchableOpacity
            style={[
              styles.addSheetOption,
              { backgroundColor: colors.primarySoft, borderColor: colors.primarySoftBorder },
            ]}
            onPress={() => {
              setShowAddSheet(false);
              router.push(
                selectedFacilityId !== 'all'
                  ? (`/room/new?facility_id=${selectedFacilityId}` as any)
                  : ('/room/new' as any),
              );
            }}
            activeOpacity={0.78}
          >
            <View style={[styles.addSheetIcon, { backgroundColor: colors.primary }]}>
              <AppIcon name="bed-outline" size={20} color="#FFFFFF" weight="duotone" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.addSheetTitle, { color: colors.textPrimary }]}>Thêm phòng mới</Text>
              <Text style={[styles.addSheetSub, { color: colors.textSecondary }]}>
                Tạo phòng cho thuê và thiết lập giá, dịch vụ
              </Text>
            </View>
            <AppIcon name="chevron-forward" size={16} color={colors.primary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.addSheetOption,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            onPress={() => {
              setShowAddSheet(false);
              router.push('/facility/new' as any);
            }}
            activeOpacity={0.78}
          >
            <View style={[styles.addSheetIcon, { backgroundColor: colors.surfaceMuted }]}>
              <AppIcon name="building" size={20} color={colors.textPrimary} weight="duotone" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.addSheetTitle, { color: colors.textPrimary }]}>Thêm cơ sở mới</Text>
              <Text style={[styles.addSheetSub, { color: colors.textSecondary }]}>
                Tạo dãy trọ, căn hộ hoặc tòa nhà cho thuê mới
              </Text>
            </View>
            <AppIcon name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      </BottomSheetModal>
    </View>
  );
}

function HeroMiniStat({
  label,
  value,
  active,
  onPress,
  colors,
}: {
  label: string;
  value: number;
  active?: boolean;
  onPress?: () => void;
  colors: ReturnType<typeof useThemeColors>;
}) {
  return (
    <TouchableOpacity
      style={[
        styles.heroMiniCol,
        {
          backgroundColor: active ? colors.primarySoft : colors.surface,
          borderColor: active ? colors.primarySoftBorder : 'transparent',
        },
      ]}
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
    >
      <Text style={[styles.heroMiniVal, { color: active ? colors.primary : colors.textPrimary }]}>
        {value}
      </Text>
      <Text
        style={[
          styles.heroMiniLabel,
          { color: active ? colors.primary : colors.textSecondary },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function StatusCountPill({
  dot,
  bg,
  textColor,
  label,
}: {
  dot: string;
  bg: string;
  textColor: string;
  label: string;
}) {
  return (
    <View style={[styles.statusPill, { backgroundColor: bg }]}>
      <View style={[styles.statusPillDot, { backgroundColor: dot }]} />
      <Text style={[styles.statusPillText, { color: textColor }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  skeletonList: { padding: 18, gap: 12 },
  list: { paddingBottom: 108 },

  // ─── Minimalist Apple / Stripe Header ───
  heroBand: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroTitle: {
    fontSize: 21,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.45,
  },
  heroSubtitle: {
    marginTop: 2,
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.medium,
  },
  heroPrimaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  heroPrimaryPillText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: '#FFFFFF',
  },
  summaryCard: {
    marginTop: 12,
    borderRadius: 20,
    padding: 15,
  },
  heroOccRow: {},
  heroEyebrow: {
    fontSize: 10.5,
    fontFamily: Typography.fontFamily.semibold,
    letterSpacing: 0.55,
  },
  heroPctLine: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroPct: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
  heroDeltaChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  heroDeltaText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.medium,
  },
  heroMetricStrip: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 7,
    marginTop: 12,
  },
  heroMiniCol: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 11,
    borderWidth: 1,
  },
  heroMiniVal: {
    fontSize: 16.5,
    fontFamily: Typography.fontFamily.bold,
    fontVariant: ['tabular-nums'],
  },
  heroMiniLabel: {
    marginTop: 2,
    fontSize: 10.5,
    fontFamily: Typography.fontFamily.medium,
  },

  // ─── Search & Filter Dock ───
  floatingDockWrap: {
    paddingHorizontal: 16,
    marginTop: 2,
  },
  floatingToolbarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  searchBox: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    padding: 0,
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.medium,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  filterDropdown: {
    height: 40,
    maxWidth: 138,
  },

  listSectionHeader: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 10,
  },
  listSectionTitle: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.25,
  },

  // ─── Modern Facility Card ───
  cardWrap: {
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  facilityCard: {
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  facilityIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facilityInfo: { flex: 1, minWidth: 0 },
  facilityName: {
    fontSize: 15.5,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.2,
  },
  addrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 3,
  },
  facilityAddress: {
    flex: 1,
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
  },
  occBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  occBadgeText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.bold,
    fontVariant: ['tabular-nums'],
  },

  segBar: {
    height: 7,
    flexDirection: 'row',
    gap: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
  segFill: { height: '100%', borderRadius: 4 },

  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusPillDot: { width: 6, height: 6, borderRadius: 3 },
  statusPillText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
  },

  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerTotal: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.medium,
  },
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  addRoomMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 999,
  },
  addRoomMiniText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
  },
  openArrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  openArrowText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.bold,
  },

  headerFlushTabs: {
    flexDirection: 'row',
    gap: 22,
  },
  headerFlushTab: {
    paddingVertical: 9,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  headerFlushTabText: {
    fontSize: 13.5,
    letterSpacing: -0.15,
  },
  stageSegment: {
    marginTop: 15,
    flexDirection: 'row',
    padding: 3,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  stageSegBtn: {
    flex: 1,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageSegBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  stageSegText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.medium,
    color: 'rgba(255, 255, 255, 0.72)',
  },
  stageSegTextActive: {
    color: '#111420',
    fontFamily: Typography.fontFamily.semibold,
  },
  headerBody: {
    paddingHorizontal: 16,
    marginTop: 6,
    gap: 10,
    marginBottom: 14,
  },
  heroSummaryPct: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: Typography.fontFamily.medium,
    color: '#FFFFFF',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  heroSummaryPctLabel: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: 'rgba(255, 255, 255, 0.65)',
  },
  heroSummaryMeta: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: 'rgba(255, 255, 255, 0.62)',
    fontVariant: ['tabular-nums'],
  },
  heroSummaryBreakdown: {
    marginTop: 11,
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: 'rgba(255, 255, 255, 0.72)',
    fontVariant: ['tabular-nums'],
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
  scopeBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  facilityPickerCompact: {
    height: 34,
    borderRadius: 17,
  },
  roomDebtInline: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.medium,
    fontVariant: ['tabular-nums'],
  },
  occInlinePct: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
  },
  facInlineMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  facInlineStats: {
    flex: 1,
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    fontVariant: ['tabular-nums'],
  },
  facInlineDebt: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    fontVariant: ['tabular-nums'],
  },
  searchBoxFlat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  summaryCardCompact: {
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  summaryTopLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 10,
  },
  summaryPctGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  summaryPct: {
    fontSize: 24,
    lineHeight: 28,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  summaryPctLabel: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
  },
  summaryMetaRight: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    fontVariant: ['tabular-nums'],
  },
  filterChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  statusFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
  },
  statusFilterPillText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
  },
  facChip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
  },
  facChipText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.semibold,
  },

  // ─── Sơ đồ phòng 2-Column Visual Grid ───
  roomGroupBlock: {
    paddingHorizontal: 16,
    marginBottom: 18,
  },
  roomGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 10,
  },
  roomGroupTitle: {
    flex: 1,
    fontSize: 15,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.2,
  },
  roomGroupLink: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
  },
  roomGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  roomTile: {
    width: '48.4%',
    borderRadius: 16,
    padding: 13,
    gap: 6,
  },
  roomTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  roomTileName: {
    fontSize: 14.5,
    fontFamily: Typography.fontFamily.semibold,
    letterSpacing: -0.2,
  },
  roomTileTenant: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.regular,
  },
  roomTileFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    marginTop: 2,
  },
  roomTilePrice: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    fontVariant: ['tabular-nums'],
  },
  roomDebtTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  roomDebtTagText: {
    fontSize: 10.5,
    fontFamily: Typography.fontFamily.bold,
    fontVariant: ['tabular-nums'],
  },
  addSheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  addSheetIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addSheetTitle: {
    fontSize: 14.5,
    fontFamily: Typography.fontFamily.bold,
  },
  addSheetSub: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
  },

  emptyPanel: { alignItems: 'center', paddingVertical: 46, paddingHorizontal: 28 },
  emptyIconBox: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 14,
    fontSize: 16.5,
    fontFamily: Typography.fontFamily.bold,
  },
  emptyDesc: {
    marginTop: 5,
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    textAlign: 'center',
    lineHeight: 19,
  },
});
