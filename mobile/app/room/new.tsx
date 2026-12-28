/**
 * TrọCare Mobile — Create Room Screen
 * Form fields:
 * - Room Name (e.g. 101, 102)
 * - Rent Price (₫/month)
 * - Area (m²)
 * - Max People
 * - AC availability (has_ac)
 * Submits to: /owner/boarding-houses/:facility_id/rooms
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import BottomSheetModal from '@/components/ui/BottomSheetModal';
import EmptyState from '@/components/ui/EmptyState';
import { useAppToast } from '@/components/ui/ToastProvider';
import { CardSkeleton } from '@/components/ui/Skeleton';
import {
  BoardingHouse,
  createOwnerRoom,
  FacilityBlock,
  loadBoardingHouse,
  loadBoardingHouses,
  loadFacilityBlocks,
} from '@/lib/rentalOps';
import { useFacilityStore } from '@/store/facilityStore';
import { formatCurrencyInput, parseCurrencyVnd, parseDecimalNumber } from '@/lib/numberInput';

export default function NewRoomScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { showToast, showError, showSuccess } = useAppToast();
  const { facility_id } = useLocalSearchParams<{ facility_id?: string }>();

  // States
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [facilities, setFacilities] = useState<BoardingHouse[]>([]);
  const [selectedFacilityId, setSelectedFacilityId] = useState<string>(facility_id ? String(facility_id) : '');
  const [facilityPickerOpen, setFacilityPickerOpen] = useState(false);
  const [blocks, setBlocks] = useState<FacilityBlock[]>([]);

  // Form Inputs
  const [form, setForm] = useState({
    name: '',
    price: '',
    area: '20',
    maxPeople: '2',
    status: 'AVAILABLE' as 'AVAILABLE' | 'MAINTENANCE',
    hasAC: false,
    blockId: null as string | null,
  });

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        setLoading(true);
        const list = await loadBoardingHouses().catch(() => []);
        let resolvedList = Array.isArray(list) ? list : [];

        // If a specific facility_id was passed but missing from the cached list, fetch it directly.
        if (facility_id && !resolvedList.some((h) => String(h.id) === String(facility_id))) {
          const single = await loadBoardingHouse(String(facility_id)).catch(() => null);
          if (single) {
            resolvedList = [single, ...resolvedList];
          }
        }

        if (!active) return;
        setFacilities(resolvedList);

        const initialId =
          facility_id && resolvedList.some((h) => String(h.id) === String(facility_id))
            ? String(facility_id)
            : resolvedList.length > 0
            ? String(resolvedList[0].id)
            : '';
        setSelectedFacilityId(initialId);
      } catch (e: any) {
        if (active) showToast(e?.message || 'Không tải được danh sách dãy trọ.', 'error');
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [facility_id]);

  // Reload facility blocks whenever the selected boarding house changes
  useEffect(() => {
    let active = true;
    if (!selectedFacilityId) {
      setBlocks([]);
      return;
    }
    setForm((prev) => (prev.blockId ? { ...prev, blockId: null } : prev));
    loadFacilityBlocks(selectedFacilityId)
      .then((blk) => {
        if (active) setBlocks(Array.isArray(blk) ? blk : []);
      })
      .catch(() => {
        if (active) setBlocks([]);
      });
    return () => {
      active = false;
    };
  }, [selectedFacilityId]);

  const selectedFacility = useMemo(
    () => facilities.find((h) => String(h.id) === String(selectedFacilityId)) || null,
    [facilities, selectedFacilityId],
  );

  const handleSubmit = async () => {
    if (!selectedFacilityId) {
      showError('Vui lòng chọn dãy trọ để thêm phòng.', 'Chưa chọn dãy trọ');
      return;
    }

    if (!form.name.trim()) {
      showError('Vui lòng nhập tên phòng, ví dụ: 101.', 'Thiếu thông tin');
      return;
    }

    const parsedPrice = parseCurrencyVnd(form.price);
    if (!parsedPrice || parsedPrice <= 0) {
      showError('Vui lòng nhập đơn giá thuê hàng tháng hợp lệ.', 'Giá trị không hợp lệ');
      return;
    }

    try {
      setSubmitting(true);
      await createOwnerRoom(selectedFacilityId, {
        name: form.name.trim(),
        price: parsedPrice,
        area: parseDecimalNumber(form.area, 0),
        maxPeople: Math.max(1, Math.round(parseDecimalNumber(form.maxPeople, 2))),
        hasAc: form.hasAC,
        blockId: form.blockId,
        status: form.status,
      });

      useFacilityStore.getState().clearCache();
      showSuccess('Phòng mới đã được thêm vào cơ sở.', 'Đã thêm phòng');
      router.back();
    } catch (e: any) {
      showError(e?.message || 'Không thể tạo phòng trọ mới.', 'Thêm phòng chưa thành công');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Thêm phòng mới' }} />
        <View style={styles.loadingContainer} accessibilityLabel="Đang tải thông tin cơ sở">
          <CardSkeleton />
          <CardSkeleton />
        </View>
      </View>
    );
  }

  if (facilities.length === 0) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Thêm phòng mới' }} />
        <EmptyState
          icon="business-outline"
          title="Chưa có dãy trọ nào"
          description="Hãy tạo ít nhất một dãy trọ / cơ sở trước khi thêm phòng mới."
          actionLabel="Tạo dãy trọ mới"
          onAction={() => router.replace('/facility/new' as any)}
        />
      </View>
    );
  }

  return (
    <View style={styles.safe}>
      <Stack.Screen options={{ headerShown: true, title: 'Thêm phòng mới' }} />
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {/* Interactive Boarding House Picker */}
        <TouchableOpacity
          activeOpacity={0.76}
          onPress={() => setFacilityPickerOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Chọn dãy trọ áp dụng"
        >
          <Card style={styles.refCard}>
            <View style={styles.refIconBox}>
              <AppIcon name="business" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.refLabel}>Dãy trọ áp dụng *</Text>
              <Text style={styles.refValue} numberOfLines={1}>
                {selectedFacility?.name || 'Chạm để chọn dãy trọ'}
              </Text>
              {selectedFacility?.address ? (
                <Text style={styles.refAddress} numberOfLines={1}>
                  {selectedFacility.address}
                </Text>
              ) : null}
            </View>
            <View style={styles.refSwitchBadge}>
              <Text style={styles.refSwitchText}>
                {facilities.length > 1 ? 'Đổi dãy' : 'Đã chọn'}
              </Text>
              <AppIcon name="chevron-down" size={14} color={colors.primary} />
            </View>
          </Card>
        </TouchableOpacity>

        {/* Main Form Fields */}
        <Card style={styles.card}>
          <Text style={styles.sectionHeader}>Thông tin phòng trọ</Text>

          <Input
            label="Tên / Số phòng *"
            placeholder="Ví dụ: 101, 202, A1"
            value={form.name}
            onChangeText={(v) => setForm({ ...form, name: v })}
          />
          <View style={{ height: 12 }} />

          <Input
            label="Giá thuê hàng tháng (₫) *"
            placeholder="Ví dụ: 3.000.000"
            keyboardType="numeric"
            value={form.price}
            onChangeText={(v) => setForm({ ...form, price: formatCurrencyInput(v) })}
          />
          <View style={{ height: 12 }} />

          <View style={styles.inputRow}>
            <View style={{ flex: 1 }}>
              <Input
                label="Diện tích (m²)"
                placeholder="Ví dụ: 20"
                keyboardType="decimal-pad"
                value={form.area}
                onChangeText={(v) => setForm({ ...form, area: v })}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Số người tối đa"
                placeholder="Ví dụ: 2"
                keyboardType="numeric"
                value={form.maxPeople}
                onChangeText={(v) => setForm({ ...form, maxPeople: v })}
              />
            </View>
          </View>

          {blocks.length > 0 && (
            <View style={{ marginTop: 12 }}>
              <Text style={styles.label}>Thuộc Dãy / Tầng (tuỳ chọn)</Text>
              <View style={styles.blockWrap}>
                <TouchableOpacity
                  style={[styles.blockChip, !form.blockId && styles.blockChipActive]}
                  onPress={() => setForm({ ...form, blockId: null })}
                >
                  <Text style={[styles.blockChipText, !form.blockId && styles.blockChipTextActive]}>
                    Không phân dãy
                  </Text>
                </TouchableOpacity>
                {blocks.map((b) => {
                  const selected = form.blockId === b.id;
                  return (
                    <TouchableOpacity
                      key={b.id}
                      style={[styles.blockChip, selected && styles.blockChipActive]}
                      onPress={() => setForm({ ...form, blockId: b.id })}
                    >
                      <Text style={[styles.blockChipText, selected && styles.blockChipTextActive]}>
                        {b.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}
        </Card>

        {/* Service Options & Statuses */}
        <Card style={styles.card}>
          <Text style={styles.sectionHeader}>Trạng thái & Tiện ích</Text>

          {/* AC Toggle */}
          <TouchableOpacity
            style={[styles.toggleRow, form.hasAC && styles.toggleRowActive]}
            onPress={() => setForm({ ...form, hasAC: !form.hasAC })}
            activeOpacity={0.7}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>Trang bị điều hòa (AC)</Text>
              <Text style={styles.toggleDesc}>
                Phòng trọ được lắp đặt sẵn điều hòa không khí.
              </Text>
            </View>
            <AppIcon              name={form.hasAC ? 'toggle' : 'toggle-outline'}
              size={32}
              color={form.hasAC ? colors.success : colors.textMuted}
            />
          </TouchableOpacity>

          <View style={styles.divider} />

          {/* Status Selection */}
          <Text style={styles.label}>Trạng thái phòng ban đầu</Text>
          <View style={styles.statusRow}>
            <TouchableOpacity
              style={[
                styles.statusBtn,
                form.status === 'AVAILABLE' && styles.statusBtnActiveAvailable,
              ]}
              onPress={() => setForm({ ...form, status: 'AVAILABLE' })}
            >
              <AppIcon                name="checkmark-circle-outline"
                size={16}
                color={form.status === 'AVAILABLE' ? colors.successDark : colors.textSecondary}
              />
              <Text
                style={[
                  styles.statusText,
                  form.status === 'AVAILABLE' && styles.statusTextActive,
                ]}
              >
                Sẵn sàng cho thuê
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.statusBtn,
                form.status === 'MAINTENANCE' && styles.statusBtnActiveMaintenance,
              ]}
              onPress={() => setForm({ ...form, status: 'MAINTENANCE' })}
            >
              <AppIcon                name="construct-outline"
                size={16}
                color={form.status === 'MAINTENANCE' ? colors.warning : colors.textSecondary}
              />
              <Text
                style={[
                  styles.statusText,
                  form.status === 'MAINTENANCE' && styles.statusTextActive,
                ]}
              >
                Bảo trì sửa chữa
              </Text>
            </TouchableOpacity>
          </View>
        </Card>

        {/* Submit */}
        <Button
          title={submitting ? 'Đang thêm phòng...' : 'Lưu thông tin phòng'}
          variant="primary"
          onPress={handleSubmit}
          disabled={submitting}
          style={styles.submitBtn}
          icon={submitting ? <ActivityIndicator size="small" color="#fff" /> : undefined}
        />
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Facility Selector Bottom Sheet */}
      <BottomSheetModal
        visible={facilityPickerOpen}
        title="Chọn dãy trọ"
        subtitle="Phòng mới sẽ được tạo trong cơ sở bạn chọn"
        onClose={() => setFacilityPickerOpen(false)}
      >
        <View style={{ gap: 8 }}>
          {facilities.map((h) => {
            const active = String(h.id) === String(selectedFacilityId);
            const rawH = h as any;
            const roomCount = Number(rawH.totalRooms ?? rawH.room_count ?? rawH.total_rooms ?? rawH.rooms?.length ?? 0);
            return (
              <TouchableOpacity
                key={h.id}
                style={[
                  styles.facOptionRow,
                  active && styles.facOptionRowActive,
                ]}
                onPress={() => {
                  setSelectedFacilityId(String(h.id));
                  setFacilityPickerOpen(false);
                }}
                activeOpacity={0.76}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <View style={[styles.facOptionIcon, active && styles.facOptionIconActive]}>
                  <AppIcon
                    name="business"
                    size={17}
                    color={active ? '#FFFFFF' : colors.primary}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.facOptionName} numberOfLines={1}>
                    {h.name}
                  </Text>
                  <Text style={styles.facOptionMeta} numberOfLines={1}>
                    {[h.address, roomCount > 0 ? `${roomCount} phòng` : null].filter(Boolean).join(' · ') || 'Cơ sở cho thuê'}
                  </Text>
                </View>
                {active ? (
                  <AppIcon name="checkmark-circle" size={20} color={colors.primary} />
                ) : null}
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity
            style={styles.facAddNewRow}
            onPress={() => {
              setFacilityPickerOpen(false);
              router.push('/facility/new' as any);
            }}
            activeOpacity={0.76}
          >
            <AppIcon name="add-circle-outline" size={18} color={colors.primary} />
            <Text style={styles.facAddNewText}>Tạo dãy trọ mới</Text>
          </TouchableOpacity>
        </View>
      </BottomSheetModal>

    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 40, gap: 14 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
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
    fontSize: 18,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  loadingContainer: { flex: 1, padding: 16, gap: 14, backgroundColor: colors.background },
  refCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderColor: colors.primarySoftBorder, padding: 14 },
  refIconBox: { width: 38, height: 38, borderRadius: 11, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  refLabel: { fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  refValue: { fontSize: 14.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, marginTop: 2 },
  refAddress: { fontSize: 11.5, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, marginTop: 2 },
  refSwitchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
  },
  refSwitchText: { fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.primary },
  facOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  facOptionRowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  facOptionIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facOptionIconActive: {
    backgroundColor: colors.primary,
  },
  facOptionName: { fontSize: 14.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  facOptionMeta: { fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, marginTop: 2 },
  facAddNewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    marginTop: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primarySoftBorder,
    backgroundColor: colors.background,
  },
  facAddNewText: { fontSize: 13.5, fontFamily: Typography.fontFamily.semibold, color: colors.primary },
  card: { padding: 16, backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  blockWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  blockChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  blockChipActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  blockChipText: { fontSize: 12.5, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  blockChipTextActive: { color: colors.primary },
  sectionHeader: { fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, marginBottom: 14, letterSpacing: -0.3 },
  inputRow: { flexDirection: 'row', gap: 12 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  toggleRowActive: {},
  toggleTitle: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  toggleDesc: { fontSize: 11, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.borderLight, marginVertical: 14 },
  label: { fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary, marginBottom: 8 },
  statusRow: { flexDirection: 'row', gap: 8 },
  statusBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statusBtnActiveAvailable: {
    borderColor: colors.successDark,
    backgroundColor: colors.successLight,
  },
  statusBtnActiveMaintenance: {
    borderColor: colors.warning,
    backgroundColor: colors.warningLight,
  },
  statusText: { fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  statusTextActive: { color: colors.textPrimary },
  submitBtn: { marginVertical: 10, paddingVertical: 14 },
});
