/**
 * TrọCare Mobile — Room Management Modal (3-tab bottom sheet)
 * Parity with web-admin room editing, room-specific services, and monthly adjustments.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { useAppToast } from '@/components/ui/ToastProvider';
import { formatCurrencyInput, parseCurrencyVnd, parseDecimalNumber } from '@/lib/numberInput';
import {
  addRoomAdjustment,
  addRoomService,
  deleteRoomAdjustment,
  FacilityBlock,
  formatMoney,
  loadFacilityBlocks,
  loadRoomAdjustments,
  loadRoomServices,
  loadServiceConfigs,
  RoomAdjustmentItem,
  RoomServiceItem,
  ServiceConfig,
  updateRoom,
  updateRoomService,
} from '@/lib/rentalOps';

type TabKey = 'edit' | 'services' | 'adjustments';

interface Props {
  visible: boolean;
  room: any;
  onClose: () => void;
  onSaved: () => void;
}

export default function RoomManageModal({ visible, room, onClose, onSaved }: Props) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();
  const [activeTab, setActiveTab] = useState<TabKey>('edit');

  // Edit tab state
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [area, setArea] = useState('');
  const [maxPeople, setMaxPeople] = useState('2');
  const [hasAc, setHasAc] = useState(false);
  const [blockId, setBlockId] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<FacilityBlock[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  // Services tab state
  const [loadingAux, setLoadingAux] = useState(false);
  const [roomServices, setRoomServices] = useState<RoomServiceItem[]>([]);
  const [catalogServices, setCatalogServices] = useState<ServiceConfig[]>([]);
  const [newServiceId, setNewServiceId] = useState('');
  const [newServicePrice, setNewServicePrice] = useState('');
  const [newServiceQty, setNewServiceQty] = useState('1');
  const [savingService, setSavingService] = useState(false);

  // Adjustments tab state
  const [adjustments, setAdjustments] = useState<RoomAdjustmentItem[]>([]);
  const now = new Date();
  const [adjLabel, setAdjLabel] = useState('');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjType, setAdjType] = useState<'add' | 'discount'>('add');
  const [adjMonth, setAdjMonth] = useState(String(now.getMonth() + 1));
  const [adjYear, setAdjYear] = useState(String(now.getFullYear()));
  const [adjNote, setAdjNote] = useState('');
  const [savingAdj, setSavingAdj] = useState(false);

  useEffect(() => {
    if (!visible || !room) return;
    setActiveTab('edit');
    setName(String(room.name || ''));
    setPrice(room.price ? formatCurrencyInput(room.price) : '');
    setArea(room.area != null && Number(room.area) > 0 ? String(room.area) : '');
    setMaxPeople(String(room.max_people ?? room.maxPeople ?? 2));
    setHasAc(Boolean(room.has_ac ?? room.hasAc));
    setBlockId(room.block_id ?? room.blockId ?? null);

    let cancelled = false;
    setLoadingAux(true);
    Promise.all([
      room.boarding_house_id ? loadFacilityBlocks(room.boarding_house_id).catch(() => []) : Promise.resolve([]),
      loadRoomServices(room.id).catch(() => []),
      loadServiceConfigs(true).catch(() => []),
      loadRoomAdjustments(room.id).catch(() => []),
    ])
      .then(([blk, rs, cat, adj]) => {
        if (cancelled) return;
        setBlocks(blk);
        setRoomServices(rs);
        setCatalogServices(cat);
        setAdjustments(adj);
      })
      .finally(() => {
        if (!cancelled) setLoadingAux(false);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, room]);

  const reloadServicesAndAdj = async () => {
    if (!room?.id) return;
    const [rs, adj] = await Promise.all([
      loadRoomServices(room.id).catch(() => []),
      loadRoomAdjustments(room.id).catch(() => []),
    ]);
    setRoomServices(rs);
    setAdjustments(adj);
  };

  const handleSaveEdit = async () => {
    if (!room?.id) return;
    if (!name.trim()) {
      showError('Vui lòng nhập tên / số phòng.', 'Thiếu thông tin');
      return;
    }
    const parsedPrice = parseCurrencyVnd(price);
    if (!parsedPrice || parsedPrice <= 0) {
      showError('Giá thuê phòng phải lớn hơn 0.', 'Giá trị không hợp lệ');
      return;
    }

    try {
      setSavingEdit(true);
      await updateRoom(room.id, {
        name: name.trim(),
        price: parsedPrice,
        area: parseDecimalNumber(area, 0),
        maxPeople: Math.max(1, Math.round(parseDecimalNumber(maxPeople, 2))),
        hasAc,
        ...(blocks.length > 0 || room.block_id ? { blockId } : {}),
      });
      showSuccess('Đã cập nhật thông tin phòng.', 'Lưu thành công');
      onSaved();
      onClose();
    } catch (e: any) {
      showError(e?.message || 'Không thể cập nhật thông tin phòng.', 'Lưu chưa thành công');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddRoomService = async () => {
    if (!room?.id || !newServiceId) {
      showError('Vui lòng chọn dịch vụ cần gán cho phòng.', 'Thiếu thông tin');
      return;
    }
    try {
      setSavingService(true);
      const customPrice = newServicePrice.trim() ? parseCurrencyVnd(newServicePrice) : undefined;
      await addRoomService(room.id, {
        serviceId: newServiceId,
        quantity: Math.max(1, parseDecimalNumber(newServiceQty, 1)),
        ...(customPrice !== undefined && customPrice >= 0 ? { customUnitPrice: customPrice } : {}),
      });
      setNewServiceId('');
      setNewServicePrice('');
      setNewServiceQty('1');
      await reloadServicesAndAdj();
      showSuccess('Đã thêm dịch vụ riêng cho phòng.', 'Thành công');
      onSaved();
    } catch (e: any) {
      showError(e?.message || 'Không thể gán dịch vụ riêng.', 'Thao tác thất bại');
    } finally {
      setSavingService(false);
    }
  };

  const handleToggleRoomService = async (item: RoomServiceItem) => {
    const nextStatus = item.status === 'active' ? 'inactive' : 'active';
    try {
      await updateRoomService(item.id, { status: nextStatus });
      await reloadServicesAndAdj();
      showSuccess(nextStatus === 'active' ? 'Đã bật lại dịch vụ phòng.' : 'Đã tạm ngưng dịch vụ phòng.');
      onSaved();
    } catch (e: any) {
      showError(e?.message || 'Không thể cập nhật trạng thái dịch vụ.');
    }
  };

  const handleAddAdjustment = async () => {
    if (!room?.id) return;
    if (!adjLabel.trim()) {
      showError('Vui lòng nhập tên khoản phụ thu hoặc giảm trừ.', 'Thiếu thông tin');
      return;
    }
    const rawAmount = parseCurrencyVnd(adjAmount);
    if (!rawAmount || rawAmount <= 0) {
      showError('Số tiền điều chỉnh phải lớn hơn 0.', 'Giá trị không hợp lệ');
      return;
    }
    const signedAmount = adjType === 'discount' ? -Math.abs(rawAmount) : Math.abs(rawAmount);
    const m = Math.min(12, Math.max(1, parseInt(adjMonth, 10) || now.getMonth() + 1));
    const y = Math.max(2020, parseInt(adjYear, 10) || now.getFullYear());

    try {
      setSavingAdj(true);
      await addRoomAdjustment(room.id, {
        label: adjLabel.trim(),
        amount: signedAmount,
        periodMonth: m,
        periodYear: y,
        note: adjNote.trim() || undefined,
      });
      setAdjLabel('');
      setAdjAmount('');
      setAdjNote('');
      await reloadServicesAndAdj();
      showSuccess('Khoản điều chỉnh sẽ tự động cộng/trừ vào hóa đơn kỳ tương ứng.', 'Đã thêm điều chỉnh');
      onSaved();
    } catch (e: any) {
      showError(e?.message || 'Không thể thêm khoản điều chỉnh.');
    } finally {
      setSavingAdj(false);
    }
  };

  const handleDeleteAdjustment = (item: RoomAdjustmentItem) => {
    Alert.alert('Xóa khoản điều chỉnh', `Xóa "${item.label}" (${formatMoney(item.amount)})?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteRoomAdjustment(item.id);
            await reloadServicesAndAdj();
            showSuccess('Đã xóa khoản điều chỉnh.');
            onSaved();
          } catch (e: any) {
            showError(e?.message || 'Không thể xóa khoản điều chỉnh.');
          }
        },
      },
    ]);
  };

  if (!room) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>Quản lý Phòng {room.name}</Text>
              <Text style={styles.sheetSub}>Chỉnh sửa thông số, dịch vụ riêng & phụ thu kỳ</Text>
            </View>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Đóng"
            >
              <AppIcon name="close" size={20} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {/* Segmented Tabs */}
          <View style={styles.tabBar}>
            {(
              [
                { key: 'edit', label: 'Thông tin' },
                { key: 'services', label: `DV riêng (${roomServices.length})` },
                { key: 'adjustments', label: `Phụ thu (${adjustments.length})` },
              ] as Array<{ key: TabKey; label: string }>
            ).map((tab) => {
              const active = activeTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.tabBtn, active && styles.tabBtnActive]}
                  onPress={() => setActiveTab(tab.key)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.tabLabel, active && styles.tabLabelActive]} numberOfLines={1}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {activeTab === 'edit' && (
              <View style={styles.formStack}>
                <Input
                  label="Tên / Số phòng"
                  required
                  value={name}
                  onChangeText={setName}
                  placeholder="VD: 101, P202"
                />
                <Input
                  label="Giá thuê hàng tháng (₫)"
                  required
                  keyboardType="numeric"
                  value={price}
                  onChangeText={(v) => setPrice(formatCurrencyInput(v))}
                  placeholder="VD: 3.500.000"
                />
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Diện tích (m²)"
                      keyboardType="decimal-pad"
                      value={area}
                      onChangeText={setArea}
                      placeholder="VD: 22.5"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Tối đa (người)"
                      keyboardType="numeric"
                      value={maxPeople}
                      onChangeText={setMaxPeople}
                      placeholder="VD: 2"
                    />
                  </View>
                </View>

                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchTitle}>Trang bị điều hòa (AC)</Text>
                    <Text style={styles.switchDesc}>
                      Áp dụng đơn giá điện máy lạnh khi tính hóa đơn.
                    </Text>
                  </View>
                  <Switch
                    value={hasAc}
                    onValueChange={setHasAc}
                    trackColor={{ false: colors.borderStrong, true: colors.primary }}
                    thumbColor="#FFFFFF"
                    {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                  />
                </View>

                {blocks.length > 0 && (
                  <View style={styles.blockSection}>
                    <Text style={styles.fieldLabel}>Thuộc Dãy / Tầng</Text>
                    <View style={styles.chipWrap}>
                      <TouchableOpacity
                        style={[styles.chip, !blockId && styles.chipActive]}
                        onPress={() => setBlockId(null)}
                      >
                        <Text style={[styles.chipText, !blockId && styles.chipTextActive]}>
                          Không phân dãy
                        </Text>
                      </TouchableOpacity>
                      {blocks.map((b) => {
                        const selected = String(blockId || '') === String(b.id);
                        return (
                          <TouchableOpacity
                            key={b.id}
                            style={[styles.chip, selected && styles.chipActive]}
                            onPress={() => setBlockId(b.id)}
                          >
                            <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                              {b.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                <Button
                  title={savingEdit ? 'Đang lưu...' : 'Lưu thông tin phòng'}
                  variant="primary"
                  onPress={handleSaveEdit}
                  loading={savingEdit}
                  fullWidth
                />
              </View>
            )}

            {activeTab === 'services' && (
              <View style={styles.formStack}>
                <Text style={styles.helperText}>
                  Dịch vụ riêng (VD: gửi thêm xe máy, thuê tủ lạnh riêng) sẽ được tự động cộng vào hóa đơn hàng tháng của phòng này.
                </Text>

                {loadingAux ? (
                  <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
                ) : roomServices.length === 0 ? (
                  <View style={styles.emptyMini}>
                    <AppIcon name="layers-outline" size={22} color={colors.textMuted} />
                    <Text style={styles.emptyMiniText}>Chưa gán dịch vụ riêng nào cho phòng này.</Text>
                  </View>
                ) : (
                  <View style={styles.listStack}>
                    {roomServices.map((rs, idx) => {
                      const catalogMatch = catalogServices.find((c) => String(c.id) === String(rs.service_id));
                      const displayName = rs.service_name || catalogMatch?.name || 'Dịch vụ';
                      const effectivePrice = rs.custom_unit_price ?? rs.unit_price ?? catalogMatch?.unit_price ?? 0;
                      const active = rs.status !== 'inactive';
                      return (
                        <View key={rs.id || `${rs.service_id || 'svc'}-${idx}`} style={styles.itemRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.itemTitle, !active && { color: colors.textMuted }]}>
                              {displayName}
                            </Text>
                            <Text style={styles.itemMeta}>
                              {formatMoney(effectivePrice)} × SL {rs.quantity ?? 1} · {active ? 'Đang áp dụng' : 'Tạm ngưng'}
                            </Text>
                          </View>
                          <TouchableOpacity
                            style={styles.togglePill}
                            onPress={() => handleToggleRoomService(rs)}
                          >
                            <Text style={styles.togglePillText}>{active ? 'Tạm ngưng' : 'Bật lại'}</Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                )}

                <View style={styles.subCard}>
                  <Text style={styles.subCardTitle}>Gán dịch vụ riêng mới</Text>
                  <Text style={styles.fieldLabel}>Chọn từ danh mục dịch vụ</Text>
                  <View style={styles.chipWrap}>
                    {catalogServices.map((svc) => {
                      const selected = newServiceId === svc.id;
                      return (
                        <TouchableOpacity
                          key={svc.id}
                          style={[styles.chip, selected && styles.chipActive]}
                          onPress={() => {
                            setNewServiceId(svc.id);
                            if (!newServicePrice) setNewServicePrice(formatCurrencyInput(svc.unit_price));
                          }}
                        >
                          <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                            {svc.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Input
                        label="Đơn giá riêng (₫)"
                        keyboardType="numeric"
                        value={newServicePrice}
                        onChangeText={(v) => setNewServicePrice(formatCurrencyInput(v))}
                        placeholder="Mặc định theo bảng giá"
                      />
                    </View>
                    <View style={{ width: 96 }}>
                      <Input
                        label="Số lượng"
                        keyboardType="decimal-pad"
                        value={newServiceQty}
                        onChangeText={setNewServiceQty}
                        placeholder="1"
                      />
                    </View>
                  </View>
                  <Button
                    title={savingService ? 'Đang thêm...' : 'Gán vào phòng'}
                    variant="soft-primary"
                    onPress={handleAddRoomService}
                    loading={savingService}
                    fullWidth
                  />
                </View>
              </View>
            )}

            {activeTab === 'adjustments' && (
              <View style={styles.formStack}>
                <Text style={styles.helperText}>
                  Thêm phụ thu (VD: sửa khóa, làm thẻ từ) hoặc giảm trừ một lần cho một kỳ hóa đơn cụ thể.
                </Text>

                {loadingAux ? (
                  <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
                ) : adjustments.length === 0 ? (
                  <View style={styles.emptyMini}>
                    <AppIcon name="receipt-outline" size={22} color={colors.textMuted} />
                    <Text style={styles.emptyMiniText}>Chưa có khoản phụ thu / giảm trừ nào.</Text>
                  </View>
                ) : (
                  <View style={styles.listStack}>
                    {adjustments.map((adj, idx) => {
                      const isDiscount = Number(adj.amount) < 0;
                      return (
                        <View key={adj.id || `adj-${idx}`} style={styles.itemRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.itemTitle}>{adj.label}</Text>
                            <Text style={styles.itemMeta}>
                              Kỳ T{adj.period_month}/{adj.period_year}
                              {adj.note ? ` · ${adj.note}` : ''}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.adjAmount,
                              { color: isDiscount ? colors.success : colors.danger },
                            ]}
                          >
                            {isDiscount ? '' : '+'}
                            {formatMoney(adj.amount)}
                          </Text>
                          <TouchableOpacity
                            style={styles.trashIconBtn}
                            onPress={() => handleDeleteAdjustment(adj)}
                            accessibilityLabel="Xóa khoản điều chỉnh"
                          >
                            <AppIcon name="trash-outline" size={16} color={colors.danger} />
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                )}

                <View style={styles.subCard}>
                  <Text style={styles.subCardTitle}>Thêm phụ thu / giảm trừ</Text>
                  <View style={styles.twoCol}>
                    <TouchableOpacity
                      style={[styles.typeBtn, adjType === 'add' && styles.typeBtnAdd]}
                      onPress={() => setAdjType('add')}
                    >
                      <Text style={[styles.typeBtnText, adjType === 'add' && { color: colors.danger }]}>
                        + Phụ thu
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.typeBtn, adjType === 'discount' && styles.typeBtnDiscount]}
                      onPress={() => setAdjType('discount')}
                    >
                      <Text style={[styles.typeBtnText, adjType === 'discount' && { color: colors.successDark }]}>
                        − Giảm trừ
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <Input
                    label="Tên khoản mục"
                    required
                    value={adjLabel}
                    onChangeText={setAdjLabel}
                    placeholder="VD: Sửa vòi nước / Giảm giá hỗ trợ"
                  />
                  <Input
                    label="Số tiền (₫)"
                    required
                    keyboardType="numeric"
                    value={adjAmount}
                    onChangeText={(v) => setAdjAmount(formatCurrencyInput(v))}
                    placeholder="VD: 150.000"
                  />
                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Input
                        label="Áp dụng tháng"
                        keyboardType="numeric"
                        value={adjMonth}
                        onChangeText={setAdjMonth}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input
                        label="Năm"
                        keyboardType="numeric"
                        value={adjYear}
                        onChangeText={setAdjYear}
                      />
                    </View>
                  </View>
                  <Input
                    label="Ghi chú (tuỳ chọn)"
                    value={adjNote}
                    onChangeText={setAdjNote}
                    placeholder="Chi tiết hiển thị trên hóa đơn"
                  />
                  <Button
                    title={savingAdj ? 'Đang lưu...' : 'Thêm điều chỉnh kỳ'}
                    variant="primary"
                    onPress={handleAddAdjustment}
                    loading={savingAdj}
                    fullWidth
                  />
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
    paddingBottom: 24,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sheetTitle: {
    fontSize: 17,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  sheetSub: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  tabBtnActive: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primaryAlpha30,
  },
  tabLabel: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
  },
  tabLabelActive: {
    color: colors.primary,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 16,
    paddingBottom: 32,
  },
  formStack: {
    gap: 12,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  switchTitle: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  switchDesc: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    marginTop: 2,
  },
  blockSection: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  chipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  chipText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.primary,
  },
  helperText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  emptyMini: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  emptyMiniText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
  },
  listStack: {
    gap: 8,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  itemTitle: {
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  itemMeta: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  togglePill: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    justifyContent: 'center',
  },
  togglePillText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  adjAmount: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    fontVariant: ['tabular-nums'],
  },
  trashIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subCard: {
    marginTop: 4,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    gap: 10,
  },
  subCardTitle: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  typeBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeBtnAdd: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerLight,
  },
  typeBtnDiscount: {
    borderColor: colors.success,
    backgroundColor: colors.successLight,
  },
  typeBtnText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textSecondary,
  },
});
