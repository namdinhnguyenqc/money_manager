/**
 * TrọCare Mobile — Services Management Screen
 * CRUD, Seed Default Services, Effective-Date Price Update, and Price Change History.
 */

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import DataErrorState from '@/components/ui/DataErrorState';
import { ListItemSkeleton } from '@/components/ui/Skeleton';
import { HeaderIconAction } from '@/components/ui/HeaderActions';
import { useAppToast } from '@/components/ui/ToastProvider';
import { CardSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { useAppResume } from '@/lib/appLifecycle';
import {
  createService,
  deleteService,
  describeServiceType,
  formatMoney,
  getServiceCategory,
  loadServiceConfigs,
  loadServicePriceHistory,
  seedDefaultServices,
  type ServiceConfig,
  type ServicePriceHistoryEntry,
  todayInVietnam,
  toggleServiceStatus,
  updateService,
  updateServicePrice,
} from '@/lib/rentalOps';
import { formatCurrencyInput, parseCurrencyVnd } from '@/lib/numberInput';

const SERVICE_TYPES = [
  { value: 'metered', label: 'Theo số đo' },
  { value: 'per_person', label: 'Theo người' },
  { value: 'per_room', label: 'Theo phòng' },
  { value: 'fixed', label: 'Cố định' },
];

function getServiceIconName(service: ServiceConfig): AppIconName {
  const cat = getServiceCategory(service);
  if (cat === 'electricity') return 'flash-outline';
  if (cat === 'water') return 'water-outline';
  if (cat === 'wifi') return 'wifi-outline';
  if (cat === 'trash') return 'trash-outline';
  if (cat === 'parking') return 'bicycle-outline';
  return 'layers-outline';
}

export default function ServicesScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();
  const [services, setServices] = useState<ServiceConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [seeding, setSeeding] = useState(false);

  // Add / Edit inline form
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    type: 'metered',
    unitPrice: '',
    unitPriceAc: '',
    unit: '',
  });

  // Effective-date price update modal
  const [priceModalService, setPriceModalService] = useState<ServiceConfig | null>(null);
  const [newUnitPrice, setNewUnitPrice] = useState('');
  const [newUnitPriceAc, setNewUnitPriceAc] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(todayInVietnam());
  const [priceNote, setPriceNote] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);

  // Price history modal
  const [historyService, setHistoryService] = useState<ServiceConfig | null>(null);
  const [historyEntries, setHistoryEntries] = useState<ServicePriceHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const fetchData = useCallback(async (force = false) => {
    setLoadError('');
    try {
      const data = await loadServiceConfigs(false, force ? { forceRefresh: true } : undefined);
      setServices(data);
    } catch (err: any) {
      setLoadError(err?.message || 'Không tải được bảng giá dịch vụ.');
    } finally {
      setLoading(false);
      setRevalidating(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  useAppResume(
    () => {
      setRevalidating(true);
      void fetchData(true);
    },
    { minAwayMs: 5000 },
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchData(true);
  };

  const resetForm = () => {
    setForm({ name: '', type: 'metered', unitPrice: '', unitPriceAc: '', unit: '' });
    setEditingId(null);
  };

  const handleToggleAdd = () => {
    if (showAdd) {
      setShowAdd(false);
      resetForm();
    } else {
      resetForm();
      setShowAdd(true);
    }
  };

  const handleSeedDefaults = async () => {
    try {
      setSeeding(true);
      const res = await seedDefaultServices();
      showSuccess(
        res.created > 0
          ? `Đã khởi tạo ${res.created} dịch vụ mặc định (Điện, Nước, WiFi, Rác...).`
          : 'Các dịch vụ mặc định đã tồn tại trong bảng giá.',
        'Khởi tạo hoàn tất',
      );
      await fetchData(true);
    } catch (err: any) {
      showError(err?.message || 'Không thể khởi tạo dịch vụ mặc định.');
    } finally {
      setSeeding(false);
    }
  };

  const handleSubmit = async () => {
    if (!form.name.trim()) {
      showError('Vui lòng nhập tên dịch vụ.', 'Thiếu thông tin');
      return;
    }
    setSaving(true);
    try {
      const unitPrice = parseCurrencyVnd(form.unitPrice);
      const unitPriceAc = parseCurrencyVnd(form.unitPriceAc);
      if (editingId) {
        await updateService(editingId, {
          name: form.name.trim(),
          type: form.type,
          unitPrice,
          unitPriceAc,
          unit: form.unit.trim() || undefined,
        });
        showSuccess('Dịch vụ đã được cập nhật.');
      } else {
        await createService({
          name: form.name.trim(),
          type: form.type,
          unitPrice,
          unitPriceAc: unitPriceAc || undefined,
          unit: form.unit.trim() || undefined,
        });
        showSuccess('Dịch vụ mới đã được thêm.');
      }
      resetForm();
      setShowAdd(false);
      await fetchData(true);
    } catch (err: any) {
      showError(err?.message || 'Không thể lưu dịch vụ.', 'Lưu chưa thành công');
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (service: ServiceConfig) => {
    setEditingId(service.id);
    setForm({
      name: service.name,
      type: service.type,
      unitPrice: formatCurrencyInput(service.unit_price || 0),
      unitPriceAc: service.unit_price_ac ? formatCurrencyInput(service.unit_price_ac) : '',
      unit: service.unit || '',
    });
    setShowAdd(true);
  };

  const openPriceUpdate = (service: ServiceConfig) => {
    setPriceModalService(service);
    setNewUnitPrice(formatCurrencyInput(service.unit_price || 0));
    setNewUnitPriceAc(service.unit_price_ac ? formatCurrencyInput(service.unit_price_ac) : '');
    setEffectiveDate(todayInVietnam());
    setPriceNote('');
  };

  const handleSavePriceUpdate = async () => {
    if (!priceModalService) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate.trim())) {
      showError('Ngày hiệu lực cần đúng định dạng YYYY-MM-DD.', 'Ngày không hợp lệ');
      return;
    }
    try {
      setSavingPrice(true);
      const parsedAc = newUnitPriceAc.trim() ? parseCurrencyVnd(newUnitPriceAc) : undefined;
      await updateServicePrice(priceModalService.id, {
        newUnitPrice: parseCurrencyVnd(newUnitPrice),
        ...(parsedAc !== undefined ? { newUnitPriceAc: parsedAc } : {}),
        effectiveDate: effectiveDate.trim(),
        note: priceNote.trim() || undefined,
      });
      showSuccess('Đã cập nhật đơn giá mới theo ngày hiệu lực và lưu lịch sử.', 'Cập nhật giá thành công');
      setPriceModalService(null);
      await fetchData(true);
    } catch (err: any) {
      showError(err?.message || 'Không thể cập nhật giá theo ngày hiệu lực.');
    } finally {
      setSavingPrice(false);
    }
  };

  const openHistory = async (service: ServiceConfig) => {
    setHistoryService(service);
    setHistoryEntries([]);
    setLoadingHistory(true);
    try {
      const entries = await loadServicePriceHistory(service.id);
      setHistoryEntries(entries);
    } catch (err: any) {
      showError(err?.message || 'Không tải được lịch sử giá.');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleDelete = (id: string, name: string) => {
    Alert.alert('Xóa dịch vụ', `Bạn có chắc muốn xóa "${name}"?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteService(id);
            showSuccess('Dịch vụ đã được xóa.');
            await fetchData(true);
          } catch (err: any) {
            showError(err?.message || 'Không thể xóa dịch vụ.', 'Xóa chưa thành công');
          }
        },
      },
    ]);
  };

  const handleToggle = async (service: ServiceConfig) => {
    try {
      await toggleServiceStatus(service);
      showSuccess(service.active ? 'Dịch vụ đã được tạm ngưng.' : 'Dịch vụ đã được kích hoạt.');
      await fetchData(true);
    } catch (err: any) {
      showError(err?.message || 'Không thể cập nhật trạng thái.');
    }
  };

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Bảng giá dịch vụ',
          headerRight: () => (
            <HeaderIconAction
              icon={showAdd ? 'close' : 'add'}
              tone={showAdd ? 'soft' : 'primary'}
              onPress={handleToggleAdd}
              accessibilityLabel={showAdd ? 'Đóng biểu mẫu' : 'Thêm dịch vụ'}
            />
          ),
        }}
      />
      <TopLoadingBar visible={revalidating && !refreshing} />

      {loading ? (
        <View style={styles.scroll}>
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </View>
      ) : loadError && services.length === 0 ? (
        <DataErrorState
          title="Chưa tải được bảng giá dịch vụ"
          message={loadError}
          onRetry={() => {
            setLoading(true);
            fetchData(true);
          }}
        />
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            style={styles.container}
            contentContainerStyle={styles.scroll}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {/* Add / Edit Form */}
            {showAdd && (
              <Card style={styles.addCard}>
                <Text style={styles.addTitle}>
                  {editingId ? 'Chỉnh sửa dịch vụ' : 'Thêm dịch vụ mới'}
                </Text>
                <Input
                  label="Tên dịch vụ"
                  required
                  placeholder="VD: Điện sinh hoạt, Nước, WiFi, Rác"
                  value={form.name}
                  onChangeText={(v) => setForm({ ...form, name: v })}
                />
                <View style={styles.typeRow}>
                  {SERVICE_TYPES.map((t) => (
                    <TouchableOpacity
                      key={t.value}
                      style={[styles.typeChip, form.type === t.value && styles.typeChipActive]}
                      onPress={() => setForm({ ...form, type: t.value })}
                    >
                      <Text style={[styles.typeChipText, form.type === t.value && styles.typeChipTextActive]}>
                        {t.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={styles.priceRow}>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Đơn giá (₫)"
                      placeholder="0 = Miễn phí"
                      keyboardType="number-pad"
                      value={form.unitPrice}
                      onChangeText={(v) => setForm({ ...form, unitPrice: formatCurrencyInput(v) })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Giá máy lạnh (tuỳ chọn)"
                      placeholder="VD: 4.000"
                      keyboardType="number-pad"
                      value={form.unitPriceAc}
                      onChangeText={(v) => setForm({ ...form, unitPriceAc: formatCurrencyInput(v) })}
                    />
                  </View>
                </View>
                <Input
                  label="Đơn vị hiển thị"
                  placeholder="kWh, m³, người, phòng, tháng..."
                  value={form.unit}
                  onChangeText={(v) => setForm({ ...form, unit: v })}
                />
                <View style={styles.addActions}>
                  <Button
                    title="Hủy"
                    variant="outline"
                    size="sm"
                    onPress={() => {
                      setShowAdd(false);
                      resetForm();
                    }}
                  />
                  <Button
                    title={saving ? 'Đang lưu...' : editingId ? 'Cập nhật' : 'Lưu dịch vụ'}
                    variant="primary"
                    size="sm"
                    onPress={handleSubmit}
                    loading={saving}
                  />
                </View>
                {editingId ? (
                  <Button
                    title="Xóa dịch vụ này"
                    variant="danger-outline"
                    size="sm"
                    fullWidth
                    onPress={() => {
                      const targetId = editingId;
                      const targetName = form.name;
                      setShowAdd(false);
                      resetForm();
                      handleDelete(targetId, targetName);
                    }}
                    icon={<AppIcon name="trash-outline" size={15} color={colors.dangerDark} />}
                  />
                ) : null}
              </Card>
            )}

            {/* Service List */}
            {services.length === 0 ? (
              <Card style={styles.emptyCard}>
                <AppIcon name="flash-outline" size={40} color={colors.primary} />
                <Text style={styles.emptyText}>Chưa có bảng giá dịch vụ</Text>
                <Text style={styles.emptySubtext}>
                  Khởi tạo nhanh bộ dịch vụ mặc định (Điện, Nước, WiFi, Rác, Gửi xe) hoặc tự thêm bằng dấu +.
                </Text>
                <Button
                  title={seeding ? 'Đang khởi tạo...' : 'Khởi tạo dịch vụ mặc định'}
                  variant="primary"
                  onPress={handleSeedDefaults}
                  loading={seeding}
                  icon={<AppIcon name="sparkles-outline" size={16} color={colors.textWhite} />}
                  style={{ marginTop: 10 }}
                />
              </Card>
            ) : (
              <>
                {services.map((service) => {
                  const isFree = Number(service.unit_price || 0) <= 0;
                  return (
                    <Card key={service.id} style={styles.serviceCard}>
                      <View style={styles.serviceHeader}>
                        <View style={styles.serviceIcon}>
                          <AppIcon name={getServiceIconName(service)} size={20} color={colors.primary} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.serviceName}>{service.name}</Text>
                          <Text style={styles.serviceType}>
                            {describeServiceType(service)}
                            {service.unit ? ` · /${service.unit}` : ''}
                          </Text>
                        </View>
                        <View style={styles.servicePriceCol}>
                          <Text style={[styles.servicePrice, isFree && { color: colors.successDark }]}>
                            {isFree ? 'Miễn phí' : formatMoney(service.unit_price)}
                          </Text>
                          {Number(service.unit_price_ac || 0) > 0 ? (
                            <Text style={styles.servicePriceAc}>
                              Máy lạnh: {formatMoney(service.unit_price_ac)}
                            </Text>
                          ) : null}
                        </View>
                      </View>

                      <View style={styles.serviceActions}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Switch
                            value={Boolean(service.active)}
                            onValueChange={() => handleToggle(service)}
                            trackColor={{ false: colors.border, true: colors.primary }}
                            thumbColor="#FFFFFF"
                            {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                            accessibilityLabel={`Bật tắt dịch vụ ${service.name}`}
                          />
                          <Text
                            style={[
                              styles.statusText,
                              service.active ? styles.statusTextActive : styles.statusTextInactive,
                            ]}
                          >
                            {service.active ? 'Đang dùng' : 'Tạm ngưng'}
                          </Text>
                        </View>

                        <View style={styles.rightActions}>
                          <TouchableOpacity
                            onPress={() => openPriceUpdate(service)}
                            style={styles.pillAction}
                            accessibilityRole="button"
                            accessibilityLabel={`Đổi giá mới ${service.name}`}
                          >
                            <AppIcon name="pricetag-outline" size={14} color={colors.primary} />
                            <Text style={styles.pillActionText}>Đổi giá mới</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => openHistory(service)}
                            style={styles.iconBtn}
                            accessibilityRole="button"
                            accessibilityLabel={`Lịch sử giá ${service.name}`}
                          >
                            <AppIcon name="time-outline" size={17} color={colors.textSecondary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handleStartEdit(service)}
                            style={styles.iconBtn}
                            accessibilityRole="button"
                            accessibilityLabel={`Sửa ${service.name}`}
                          >
                            <AppIcon name="create-outline" size={17} color={colors.primary} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    </Card>
                  );
                })}

                <TouchableOpacity
                  style={styles.seedFooterBtn}
                  onPress={handleSeedDefaults}
                  disabled={seeding}
                  activeOpacity={0.75}
                >
                  <AppIcon name="sparkles-outline" size={16} color={colors.primary} />
                  <Text style={styles.seedFooterText}>
                    {seeding ? 'Đang bổ sung dịch vụ mặc định...' : 'Bổ sung các dịch vụ mặc định còn thiếu'}
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {/* Effective-Date Price Update Modal */}
      <Modal
        visible={!!priceModalService}
        transparent
        animationType="slide"
        onRequestClose={() => setPriceModalService(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPriceModalService(null)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Cập nhật giá theo ngày hiệu lực</Text>
                <Text style={styles.modalSub}>{priceModalService?.name}</Text>
              </View>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setPriceModalService(null)}
                accessibilityLabel="Đóng"
              >
                <AppIcon name="close" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.helperCopy}>
                Đơn giá mới sẽ được áp dụng từ ngày hiệu lực trở đi và lưu vết lịch sử, không làm sai lệch các hóa đơn kỳ cũ.
              </Text>
              <Input
                label="Đơn giá mới (₫)"
                required
                keyboardType="numeric"
                value={newUnitPrice}
                onChangeText={(v) => setNewUnitPrice(formatCurrencyInput(v))}
              />
              <Input
                label="Đơn giá phòng máy lạnh (tuỳ chọn)"
                keyboardType="numeric"
                value={newUnitPriceAc}
                onChangeText={(v) => setNewUnitPriceAc(formatCurrencyInput(v))}
                placeholder="Để trống nếu giữ như cũ"
              />
              <Input
                label="Ngày hiệu lực (YYYY-MM-DD)"
                required
                value={effectiveDate}
                onChangeText={setEffectiveDate}
                placeholder="VD: 2026-05-01"
              />
              <Input
                label="Ghi chú lý do điều chỉnh"
                value={priceNote}
                onChangeText={setPriceNote}
                placeholder="VD: EVN điều chỉnh giá điện"
              />
              <Button
                title={savingPrice ? 'Đang cập nhật...' : 'Áp dụng giá mới'}
                variant="primary"
                onPress={handleSavePriceUpdate}
                loading={savingPrice}
                fullWidth
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Price History Modal */}
      <Modal
        visible={!!historyService}
        transparent
        animationType="slide"
        onRequestClose={() => setHistoryService(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setHistoryService(null)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Lịch sử đơn giá</Text>
                <Text style={styles.modalSub}>{historyService?.name}</Text>
              </View>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setHistoryService(null)}
                accessibilityLabel="Đóng"
              >
                <AppIcon name="close" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody}>
              {loadingHistory ? (
                <View style={{ gap: 6 }}>
                  <ListItemSkeleton />
                  <ListItemSkeleton />
                </View>
              ) : historyEntries.length === 0 ? (
                <View style={styles.emptyHistory}>
                  <AppIcon name="time-outline" size={28} color={colors.textMuted} />
                  <Text style={styles.emptyHistoryText}>Chưa có lịch sử điều chỉnh đơn giá.</Text>
                </View>
              ) : (
                historyEntries.map((entry) => (
                  <View key={entry.id} style={styles.historyRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.historyPrice}>
                        {Number(entry.unit_price || 0) <= 0 ? 'Miễn phí' : formatMoney(entry.unit_price)}
                        {Number(entry.unit_price_ac || 0) > 0
                          ? ` · ML ${formatMoney(entry.unit_price_ac)}`
                          : ''}
                      </Text>
                      {entry.note ? <Text style={styles.historyNote}>{entry.note}</Text> : null}
                    </View>
                    <View style={styles.dateBadge}>
                      <Text style={styles.dateBadgeText}>{entry.effective_date}</Text>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: colors.background },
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
    fontSize: 17.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { padding: 16, paddingBottom: 40, gap: 12 },
  addCard: { padding: 16, gap: 12 },
  addTitle: { fontSize: 15.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  typeChipActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  typeChipText: { fontSize: 12.5, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  typeChipTextActive: { color: colors.primary },
  priceRow: { flexDirection: 'row', gap: 10 },
  addActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  emptyCard: { alignItems: 'center', padding: 32, gap: 8 },
  emptyText: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  emptySubtext: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  serviceCard: { padding: 14, gap: 12 },
  serviceHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  serviceIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceName: { fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  serviceType: { fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, marginTop: 2 },
  servicePriceCol: { alignItems: 'flex-end' },
  servicePrice: {
    fontSize: 14.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  servicePriceAc: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  serviceActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: 10,
    gap: 8,
  },
  statusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    minHeight: 36,
    borderRadius: 10,
  },
  statusActive: { backgroundColor: colors.successLight },
  statusInactive: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  statusText: { fontSize: 12, fontFamily: Typography.fontFamily.semibold },
  statusTextActive: { color: colors.successDark },
  statusTextInactive: { color: colors.textMuted },
  rightActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    minHeight: 36,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
  },
  pillActionText: { fontSize: 12, fontFamily: Typography.fontFamily.bold, color: colors.primary },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  deleteBtn: { backgroundColor: colors.dangerLight, borderColor: 'transparent' },
  seedFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginTop: 4,
  },
  seedFooterText: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.primary },
  modalBackdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '82%',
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
  modalTitle: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  modalSub: { fontSize: 12.5, fontFamily: Typography.fontFamily.medium, color: colors.textMuted, marginTop: 2 },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 18, paddingBottom: 36, gap: 12 },
  helperCopy: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  emptyHistory: { alignItems: 'center', paddingVertical: 28, gap: 8 },
  emptyHistoryText: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  historyPrice: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  historyNote: { fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary, marginTop: 2 },
  dateBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
  },
  dateBadgeText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
});
