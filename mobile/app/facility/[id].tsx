/**
 * TrọCare Mobile — Boarding House Detail Screen
 * Scoped financial summary, room search/status/block filters, facility edit & Dãy/Tầng blocks manager.
 */

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  Linking,
  TextInput,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack, useFocusEffect } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import StatusBadge from '@/components/ui/StatusBadge';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import EmptyState from '@/components/ui/EmptyState';
import DataErrorState from '@/components/ui/DataErrorState';
import DropdownPicker from '@/components/ui/DropdownPicker';
import { HeaderIconAction } from '@/components/ui/HeaderActions';
import { DetailScreenSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { ScreenReveal, runAfterTransition } from '@/components/ui/Motion';
import { apiDelete } from '@/lib/api';
import { useAppResume } from '@/lib/appLifecycle';
import { useFacilityStore } from '@/store/facilityStore';
import { useAppToast } from '@/components/ui/ToastProvider';
import {
  createFacilityBlock,
  deleteFacilityBlock,
  FacilityBlock,
  formatMoney,
  isInvoiceUnpaid,
  loadFacilityBlocks,
  loadInvoices,
  updateBoardingHouse,
  updateFacilityBlock,
} from '@/lib/rentalOps';

type RoomStatusFilter = 'all' | 'vacant' | 'occupied' | 'reserved' | 'maintenance';

function normalizeRoomStatus(room: any): Exclude<RoomStatusFilter, 'all'> {
  const stat = String(room.status || '').toLowerCase();
  if (stat === 'occupied' || stat === 'occupied_soon') return 'occupied';
  if (stat === 'maintenance') return 'maintenance';
  if (stat === 'reserved') return 'reserved';
  return 'vacant';
}

export default function FacilityDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();

  const { facilityDetails, fetchFacilityDetail } = useFacilityStore();
  const cachedDetail = id ? facilityDetails[id] : null;

  const [loading, setLoading] = useState(!cachedDetail);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [invoices, setInvoices] = useState<any[]>([]);
  const [blocks, setBlocks] = useState<FacilityBlock[]>([]);

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RoomStatusFilter>('all');
  const [selectedBlockId, setSelectedBlockId] = useState<string>('all');

  // Edit Facility & Blocks Modal state
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [savingFacility, setSavingFacility] = useState(false);
  const [newBlockName, setNewBlockName] = useState('');
  const [addingBlock, setAddingBlock] = useState(false);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editingBlockName, setEditingBlockName] = useState('');
  const [savingBlock, setSavingBlock] = useState(false);

  const facility = cachedDetail;
  const rooms = useMemo(
    () =>
      (cachedDetail?.rooms ?? []).filter((room: any) => {
        const roomFacilityId =
          room.boarding_house_id ?? room.boardingHouseId ?? room.building_id ?? room.facility_id;
        return !id || String(roomFacilityId) === String(id);
      }),
    [cachedDetail?.rooms, id],
  );

  const fetchData = useCallback(
    async (force = false) => {
      if (!id) return;
      setLoadError('');
      if (cachedDetail) setRevalidating(true);
      try {
        const [, invList, blockList] = await Promise.all([
          fetchFacilityDetail(id, force),
          loadInvoices(id, force ? { forceRefresh: true } : undefined),
          loadFacilityBlocks(id).catch(() => []),
        ]);
        setInvoices(invList);
        setBlocks(blockList);
      } catch (e: any) {
        setLoadError(e?.message || 'Không tải được thông tin cơ sở.');
      } finally {
        setLoading(false);
        setRevalidating(false);
        setRefreshing(false);
      }
    },
    [id, fetchFacilityDetail, cachedDetail],
  );

  useFocusEffect(
    useCallback(() => {
      return runAfterTransition(() => {
        void fetchData(false);
      });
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

  const openEditModal = () => {
    setEditName(facility?.name || '');
    setEditAddress(facility?.address || '');
    setEditDesc(facility?.description || '');
    setNewBlockName('');
    setEditingBlockId(null);
    setEditingBlockName('');
    setEditModalVisible(true);
  };

  const handleSaveFacility = async () => {
    if (!id) return;
    if (!editName.trim()) {
      showError('Tên cơ sở không được để trống.', 'Thiếu thông tin');
      return;
    }
    try {
      setSavingFacility(true);
      await updateBoardingHouse(id, {
        name: editName.trim(),
        address: editAddress.trim(),
        description: editDesc.trim(),
      } as any);
      useFacilityStore.getState().clearCache();
      await fetchData(true);
      showSuccess('Đã cập nhật thông tin cơ sở.');
      setEditModalVisible(false);
    } catch (e: any) {
      showError(e?.message || 'Không thể cập nhật cơ sở.');
    } finally {
      setSavingFacility(false);
    }
  };

  const handleAddBlock = async () => {
    if (!id || !newBlockName.trim()) return;
    try {
      setAddingBlock(true);
      await createFacilityBlock(id, newBlockName.trim());
      setNewBlockName('');
      const updated = await loadFacilityBlocks(id);
      setBlocks(updated);
      showSuccess('Đã thêm dãy / tầng mới.');
    } catch (e: any) {
      showError(e?.message || 'Không thể thêm dãy / tầng.');
    } finally {
      setAddingBlock(false);
    }
  };

  const handleSaveBlockName = async (blockId: string) => {
    if (!id || !editingBlockName.trim()) return;
    try {
      setSavingBlock(true);
      await updateFacilityBlock(id, blockId, editingBlockName.trim());
      const updated = await loadFacilityBlocks(id);
      setBlocks(updated);
      setEditingBlockId(null);
      setEditingBlockName('');
      showSuccess('Đã đổi tên dãy / tầng.');
    } catch (e: any) {
      showError(e?.message || 'Không thể đổi tên dãy / tầng.');
    } finally {
      setSavingBlock(false);
    }
  };

  const handleDeleteBlock = (block: FacilityBlock) => {
    if (!id) return;
    Alert.alert('Xóa dãy / tầng', `Xóa "${block.name}"? Các phòng trong dãy sẽ được giữ nguyên.`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteFacilityBlock(id, block.id);
            const updated = await loadFacilityBlocks(id);
            setBlocks(updated);
            if (selectedBlockId === block.id) setSelectedBlockId('all');
            showSuccess(`Đã xóa "${block.name}".`);
          } catch (e: any) {
            showError(e?.message || 'Không thể xóa dãy / tầng.');
          }
        },
      },
    ]);
  };

  const handleDelete = () => {
    Alert.alert('Xóa dãy trọ', 'Bạn có chắc chắn muốn xóa dãy trọ này?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiDelete(`/owner/boarding-houses/${id}`);
            useFacilityStore.getState().clearCache();
            showSuccess('Cơ sở đã được xóa.');
            router.back();
          } catch (e: any) {
            showError(e?.message || 'Không thể xóa cơ sở.');
          }
        },
      },
    ]);
  };

  // Monthly Financial Summary (Scoped to this facility & current month)
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const roomIds = useMemo(() => new Set(rooms.map((rm: any) => String(rm.id))), [rooms]);

  const bhInvoices = useMemo(
    () =>
      invoices.filter(
        (i: any) =>
          roomIds.has(String(i.room_id)) &&
          Number(i.month) === currentMonth &&
          Number(i.year) === currentYear,
      ),
    [invoices, roomIds, currentMonth, currentYear],
  );

  const projectedRevenue = bhInvoices.reduce((sum, i) => sum + Number(i.total_amount || 0), 0);
  const collectedRevenue = bhInvoices.reduce((sum, i) => sum + Number(i.paid_amount || 0), 0);
  const currentMonthRemaining = Math.max(0, projectedRevenue - collectedRevenue);

  // Authoritative unpaid debt per room (excludes paid, merged_paid & carried_forward bills)
  const roomDebtMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of invoices) {
      if (!isInvoiceUnpaid(inv)) continue;
      if (!roomIds.has(String(inv.room_id))) continue;
      const key = String(inv.room_id);
      const rem = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
      map.set(key, (map.get(key) || 0) + rem);
    }
    return map;
  }, [invoices, roomIds]);

  const totalRemainingDebt = useMemo(() => {
    let sum = 0;
    roomDebtMap.forEach((v) => {
      sum += v;
    });
    return sum;
  }, [roomDebtMap]);
  const priorDebt = Math.max(0, totalRemainingDebt - currentMonthRemaining);

  const statusCounts = useMemo(() => {
    const counts = { all: rooms.length, vacant: 0, occupied: 0, reserved: 0, maintenance: 0 };
    for (const r of rooms) {
      const s = normalizeRoomStatus(r);
      counts[s] += 1;
    }
    return counts;
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((room: any) => {
      const st = normalizeRoomStatus(room);
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (selectedBlockId !== 'all') {
        const roomBlock = room.block_id ?? room.blockId ?? null;
        if (String(roomBlock || '') !== String(selectedBlockId)) return false;
      }
      if (q) {
        const hay = `${room.name || ''} ${room.tenant_name || ''} ${room.tenant_phone || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rooms, statusFilter, selectedBlockId, searchQuery]);

  if (loading && !facility) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Chi tiết cơ sở' }} />
        <View style={styles.skeletonPad}>
          <DetailScreenSkeleton />
        </View>
      </View>
    );
  }

  if (!facility && loadError) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Chi tiết cơ sở' }} />
        <DataErrorState
          title="Chưa tải được thông tin cơ sở"
          message={loadError}
          onRetry={() => {
            setLoading(true);
            fetchData(true);
          }}
        />
      </View>
    );
  }

  const blockNameById = new Map(blocks.map((b) => [String(b.id), b.name]));

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: facility?.name || 'Chi tiết cơ sở',
          headerRight: () => (
            <HeaderIconAction
              icon="create-outline"
              tone="soft"
              onPress={openEditModal}
              accessibilityLabel="Sửa cơ sở và dãy tầng"
            />
          ),
        }}
      />
      <TopLoadingBar visible={revalidating && !refreshing} />

      <ScreenReveal style={styles.container}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {/* Boarding House Info & Financial Summary */}
        <Card style={styles.infoCard}>
          <View style={styles.infoTitleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.facilityName}>{facility?.name}</Text>
              {facility?.address ? (
                <Text style={styles.address}>{facility.address}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.financialSummary}>
            <View style={styles.financialCol}>
              <Text style={styles.financialLabel}>Dự thu T{currentMonth}</Text>
              <Text style={styles.financialValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                {formatMoney(projectedRevenue)}
              </Text>
            </View>
            <View style={styles.financialDivider} />
            <View style={styles.financialCol}>
              <Text style={styles.financialLabel}>Đã thu</Text>
              <Text
                style={styles.financialValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatMoney(collectedRevenue)}
              </Text>
            </View>
            <View style={styles.financialDivider} />
            <View style={styles.financialCol}>
              <Text style={styles.financialLabel}>Tổng còn nợ</Text>
              <Text
                style={[
                  styles.financialValue,
                  { color: totalRemainingDebt > 0 ? colors.danger : colors.textPrimary },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatMoney(totalRemainingDebt)}
              </Text>
              {priorDebt > 0 ? (
                <Text
                  style={{
                    fontSize: 10,
                    lineHeight: 13.5,
                    color: colors.danger,
                    marginTop: 2,
                    textAlign: 'center',
                    fontFamily: Typography.fontFamily.medium,
                  }}
                  numberOfLines={2}
                >
                  gồm {formatMoney(priorDebt)} nợ cũ
                </Text>
              ) : null}
            </View>
          </View>
        </Card>

        {/* Room List Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Danh sách phòng ({filteredRooms.length}/{rooms.length})</Text>
          <TouchableOpacity
            style={styles.addRoomBtn}
            onPress={() => router.push(`/room/new?facility_id=${id}`)}
          >
            <AppIcon name="add" size={16} color={colors.ctaText} />
            <Text style={styles.addRoomBtnText}>Thêm phòng</Text>
          </TouchableOpacity>
        </View>

        {/* Search & Compact Dropdown Filters (zero stacked clipped chips!) */}
        {rooms.length > 0 && (
          <View style={styles.filterGroup}>
            <View style={styles.searchBar}>
              <AppIcon name="search-outline" size={16} color={colors.textMuted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Tìm số phòng, tên hoặc SĐT khách..."
                placeholderTextColor={colors.textMuted}
                style={styles.searchInput}
              />
              {searchQuery ? (
                <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
                  <AppIcon name="close-circle" size={17} color={colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.dropdownRow}>
              <DropdownPicker
                title="Trạng thái phòng"
                icon="funnel-outline"
                value={statusFilter}
                defaultValue="all"
                onChange={(v) => setStatusFilter(v as RoomStatusFilter)}
                options={[
                  { value: 'all', label: 'Tất cả', count: statusCounts.all },
                  { value: 'occupied', label: 'Đang thuê', count: statusCounts.occupied },
                  { value: 'vacant', label: 'Trống', count: statusCounts.vacant },
                  { value: 'reserved', label: 'Đã cọc', count: statusCounts.reserved },
                  { value: 'maintenance', label: 'Bảo trì', count: statusCounts.maintenance },
                ]}
                style={{ flex: 1 }}
              />

              {blocks.length > 0 ? (
                <DropdownPicker
                  title="Chọn dãy / tầng"
                  icon="layers-outline"
                  value={selectedBlockId}
                  defaultValue="all"
                  onChange={setSelectedBlockId}
                  options={[
                    { value: 'all', label: 'Mọi dãy / tầng' },
                    ...blocks.map((b) => ({ value: b.id, label: b.name })),
                  ]}
                  style={{ flex: 1 }}
                />
              ) : null}
            </View>
          </View>
        )}

        {rooms.length === 0 ? (
          <EmptyState
            icon="bed-outline"
            title="Chưa có phòng trọ"
            description="Hãy thêm các phòng trực thuộc cơ sở này để bắt đầu thiết lập hợp đồng."
          />
        ) : filteredRooms.length === 0 ? (
          <EmptyState
            icon="search-outline"
            title="Không có phòng phù hợp"
            description="Thử đổi từ khóa hoặc chọn lại bộ lọc trạng thái."
          />
        ) : (
          <View style={styles.roomListContainer}>
            {filteredRooms.map((room: any) => {
              const status = normalizeRoomStatus(room);
              const roomDebt = roomDebtMap.get(String(room.id)) || 0;
              const blkName = room.block_id ? blockNameById.get(String(room.block_id)) : null;

              return (
                <TouchableOpacity
                  key={room.id}
                  style={styles.roomListCard}
                  onPress={() => router.push(`/room/${room.id}`)}
                  activeOpacity={0.72}
                >
                  <View style={styles.roomMainRow}>
                    <View style={styles.roomLeft}>
                      <View style={styles.roomNameRow}>
                        <Text style={styles.roomCardName}>Phòng {room.name}</Text>
                        {blkName ? (
                          <View style={styles.blockTag}>
                            <Text style={styles.blockTagText}>{blkName}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.roomCardPrice}>{formatMoney(room.price)} / tháng</Text>
                    </View>
                    <StatusBadge status={status} type="room" />
                  </View>

                  <View style={styles.roomDetailsRow}>
                    <View style={styles.tenantInfoCol}>
                      {room.tenant_name ? (
                        <View style={styles.tenantRow}>
                          <AppIcon name="person-outline" size={13} color={colors.textSecondary} />
                          <Text style={styles.tenantNameText} numberOfLines={1}>
                            {room.tenant_name}
                          </Text>
                          {room.tenant_phone ? (
                            <TouchableOpacity
                              style={styles.phoneIconCircle}
                              onPress={(e) => {
                                e.stopPropagation();
                                const digits = String(room.tenant_phone || '').replace(/\D/g, '');
                                if (digits) {
                                  Linking.openURL(`tel:${digits}`).catch(() => {
                                    Alert.alert('Khách thuê', `SĐT: ${room.tenant_phone}`);
                                  });
                                }
                              }}
                              accessibilityLabel={`Gọi ${room.tenant_name}`}
                            >
                              <AppIcon name="call-outline" size={13} color={colors.textPrimary} />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      ) : status === 'reserved' && room.reservation_tenant_name ? (
                        <View style={styles.tenantRow}>
                          <AppIcon name="qr-code-outline" size={13} color={colors.primary} />
                          <Text style={styles.tenantNameText} numberOfLines={1}>
                            Cọc: {room.reservation_tenant_name}
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.tenantRow}>
                          <AppIcon name="bed-outline" size={13} color={colors.textMuted} />
                          <Text style={styles.emptyTenantText}>Phòng đang trống</Text>
                        </View>
                      )}
                    </View>

                    {roomDebt > 0 ? (
                      <View style={styles.roomDebtContainer}>
                        <Text style={styles.roomDebtLabel}>Còn nợ:</Text>
                        <Text style={styles.roomDebtValue}>{formatMoney(roomDebt)}</Text>
                      </View>
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
      </ScreenReveal>

      {/* Edit Facility & Manage Blocks Modal */}
      <Modal
        visible={editModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setEditModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setEditModalVisible(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Sửa cơ sở & Dãy / Tầng</Text>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setEditModalVisible(false)}
                accessibilityLabel="Đóng"
              >
                <AppIcon name="close" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Input
                label="Tên cơ sở / dãy trọ"
                required
                value={editName}
                onChangeText={setEditName}
                placeholder="VD: Nhà trọ Phú Quý"
              />
              <Input
                label="Địa chỉ"
                value={editAddress}
                onChangeText={setEditAddress}
                placeholder="Số nhà, đường, quận/huyện"
              />
              <Input
                label="Mô tả"
                value={editDesc}
                onChangeText={setEditDesc}
                multiline
                numberOfLines={2}
                placeholder="Ghi chú nội quy, khu vực..."
              />
              <Button
                title={savingFacility ? 'Đang lưu...' : 'Lưu thông tin cơ sở'}
                variant="primary"
                onPress={handleSaveFacility}
                loading={savingFacility}
                fullWidth
              />

              <View style={styles.modalDivider} />

              <Text style={styles.blocksHeading}>Phân khu Dãy / Tầng ({blocks.length})</Text>
              <Text style={styles.blocksHint}>
                Tạo dãy hoặc tầng (VD: Dãy A, Tầng 2) để lọc nhanh phòng và sắp xếp sơ đồ.
              </Text>

              <View style={styles.blockInputRow}>
                <TextInput
                  value={newBlockName}
                  onChangeText={setNewBlockName}
                  placeholder="Tên dãy / tầng mới (VD: Tầng 1)"
                  placeholderTextColor={colors.textMuted}
                  style={styles.blockTextInput}
                />
                <TouchableOpacity
                  style={[styles.blockAddBtn, (!newBlockName.trim() || addingBlock) && { opacity: 0.5 }]}
                  disabled={!newBlockName.trim() || addingBlock}
                  onPress={handleAddBlock}
                >
                  <AppIcon name="add" size={18} color={colors.textWhite} />
                  <Text style={styles.blockAddText}>Thêm</Text>
                </TouchableOpacity>
              </View>

              {blocks.length > 0 && (
                <View style={styles.blockList}>
                  {blocks.map((blk) => {
                    const isEditing = editingBlockId === blk.id;
                    return (
                      <View key={blk.id} style={styles.blockItem}>
                        <AppIcon name="layers-outline" size={16} color={colors.primary} />
                        {isEditing ? (
                          <>
                            <TextInput
                              value={editingBlockName}
                              onChangeText={setEditingBlockName}
                              placeholder="Tên dãy / tầng"
                              placeholderTextColor={colors.textMuted}
                              style={[styles.blockTextInput, { height: 36, paddingVertical: 6 }]}
                              autoFocus
                            />
                            <TouchableOpacity
                              style={styles.blockDelBtn}
                              disabled={savingBlock || !editingBlockName.trim()}
                              onPress={() => handleSaveBlockName(blk.id)}
                              accessibilityLabel={`Lưu tên ${blk.name}`}
                            >
                              <AppIcon name="checkmark" size={18} color={colors.successDark} />
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.blockDelBtn}
                              onPress={() => {
                                setEditingBlockId(null);
                                setEditingBlockName('');
                              }}
                              accessibilityLabel="Hủy sửa tên"
                            >
                              <AppIcon name="close" size={18} color={colors.textMuted} />
                            </TouchableOpacity>
                          </>
                        ) : (
                          <>
                            <Text style={styles.blockItemName}>{blk.name}</Text>
                            <TouchableOpacity
                              style={styles.blockDelBtn}
                              onPress={() => {
                                setEditingBlockId(blk.id);
                                setEditingBlockName(blk.name);
                              }}
                              accessibilityLabel={`Sửa ${blk.name}`}
                            >
                              <AppIcon name="create-outline" size={16} color={colors.primary} />
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.blockDelBtn}
                              onPress={() => handleDeleteBlock(blk)}
                              accessibilityLabel={`Xóa ${blk.name}`}
                            >
                              <AppIcon name="trash-outline" size={16} color={colors.danger} />
                            </TouchableOpacity>
                          </>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}

              <View style={styles.modalDivider} />
              <Button
                title="Xóa cơ sở này"
                variant="danger-outline"
                size="sm"
                onPress={() => {
                  setEditModalVisible(false);
                  setTimeout(handleDelete, 150);
                }}
                icon={<AppIcon name="trash-outline" size={16} color={colors.dangerDark} />}
                fullWidth
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, backgroundColor: colors.background },
  skeletonPad: { padding: 16, gap: 14 },
  scroll: { padding: 16, paddingBottom: 40, gap: 14 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.25,
  },
  infoCard: { padding: 16 },
  infoTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  facilityName: {
    fontSize: 18,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.35,
  },
  address: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    marginTop: 4,
  },
  deleteCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  financialSummary: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 6,
    marginTop: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  financialCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 6,
  },
  financialLabel: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  financialValue: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  financialDivider: {
    width: 1,
    height: '80%',
    backgroundColor: colors.border,
    alignSelf: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  addRoomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.ctaBg,
    paddingHorizontal: 13,
    height: 36,
    borderRadius: 10,
  },
  addRoomBtnText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.ctaText,
  },
  filterGroup: { gap: 10 },
  dropdownRow: { flexDirection: 'row', gap: 8 },
  searchBar: {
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
  searchInput: {
    flex: 1,
    padding: 0,
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
  },
  roomListContainer: { gap: 10 },
  roomListCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  roomMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  roomLeft: { flex: 1, gap: 3 },
  roomNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  roomCardName: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  blockTag: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: colors.surfaceMuted,
  },
  blockTagText: {
    fontSize: 10.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  roomCardPrice: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  roomDetailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: 10,
    gap: 8,
  },
  tenantInfoCol: { flex: 1 },
  tenantRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tenantNameText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  phoneIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTenantText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  roomDebtContainer: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  roomDebtLabel: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
  },
  roomDebtValue: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.danger,
    fontVariant: ['tabular-nums'],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '86%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: {
    fontSize: 16.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  modalCloseBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 18, paddingBottom: 36, gap: 12 },
  modalDivider: { height: 1, backgroundColor: colors.border, marginVertical: 8 },
  blocksHeading: {
    fontSize: 14.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  blocksHint: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    lineHeight: 17,
  },
  blockInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  blockTextInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
  },
  blockAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  blockAddText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textWhite,
  },
  blockList: { gap: 8, marginTop: 4 },
  blockItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  blockItemName: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  blockDelBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
