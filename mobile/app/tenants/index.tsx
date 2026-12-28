/**
 * TrọCare Mobile — Tenants Directory Screen
 * Full CRUD (Create / Edit / Guarded Delete), enriched with active room & unpaid debt,
 * FilterChips (All / Renting / In Debt / No Room), and deep-link to Tenant Dossier (/tenants/[id]).
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import DropdownPicker from '@/components/ui/DropdownPicker';
import { HeaderIconAction } from '@/components/ui/HeaderActions';
import { ListScreenSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { runAfterTransition } from '@/components/ui/Motion';
import DataErrorState from '@/components/ui/DataErrorState';
import { useAppToast } from '@/components/ui/ToastProvider';
import { peekApiCache } from '@/lib/api';
import { useAppResume } from '@/lib/appLifecycle';
import {
  createTenant,
  deleteTenant,
  formatMoney,
  Invoice,
  isInvoiceUnpaid,
  loadInvoices,
  loadRentalRooms,
  loadTenants,
  RentalRoom,
  updateTenant,
} from '@/lib/rentalOps';

type TenantFilter = 'all' | 'renting' | 'debt' | 'unassigned';

type EnrichedTenant = {
  id: string;
  name: string;
  phone?: string;
  id_card?: string;
  idCard?: string;
  email?: string;
  address?: string;
  activeRooms: RentalRoom[];
  unpaidDebt: number;
};

export default function TenantsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();

  const initialTenants = useMemo(() => peekApiCache<any>('/rental/tenants')?.data ?? null, []);
  const [tenants, setTenants] = useState<any[]>(initialTenants ?? []);
  const [rooms, setRooms] = useState<RentalRoom[]>(() => peekApiCache<any>('/rental/rooms')?.data ?? []);
  const [invoices, setInvoices] = useState<Invoice[]>(() => peekApiCache<any>('/invoices')?.data ?? []);
  const [loading, setLoading] = useState(!initialTenants);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<TenantFilter>('all');

  // Create / Edit Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [editingTenant, setEditingTenant] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    idCard: '',
    email: '',
    address: '',
  });

  const hasTenantsRef = React.useRef((initialTenants ?? []).length > 0);

  const fetchData = useCallback(async (isRef = false) => {
    try {
      setLoadError('');
      if (isRef) setRefreshing(true);
      else if (hasTenantsRef.current) setRevalidating(true);
      else setLoading(true);

      const opts = isRef ? { forceRefresh: true } : undefined;
      const [tenantList, roomList, invoiceList] = await Promise.all([
        loadTenants(),
        loadRentalRooms(undefined, opts).catch(() => []),
        loadInvoices(undefined, opts).catch(() => []),
      ]);
      hasTenantsRef.current = tenantList.length > 0;
      setTenants(tenantList);
      setRooms(roomList);
      setInvoices(invoiceList);
    } catch (e: any) {
      setLoadError(e?.message || 'Không tải được danh sách khách thuê.');
    } finally {
      setLoading(false);
      setRevalidating(false);
      setRefreshing(false);
    }
  }, []);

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

  // Enrich tenants with current occupied room(s) and total unpaid debt
  const enriched = useMemo<EnrichedTenant[]>(() => {
    const roomsByTenantId = new Map<string, RentalRoom[]>();
    const roomsByPhone = new Map<string, RentalRoom[]>();
    for (const r of rooms) {
      const st = String(r.status || '').toLowerCase();
      if (st !== 'occupied' && st !== 'occupied_soon') continue;
      if (r.tenant_id) {
        const key = String(r.tenant_id);
        roomsByTenantId.set(key, [...(roomsByTenantId.get(key) || []), r]);
      }
      const phone = String(r.tenant_phone || '').replace(/\D/g, '');
      if (phone) {
        roomsByPhone.set(phone, [...(roomsByPhone.get(phone) || []), r]);
      }
    }

    const debtByRoomId = new Map<string, number>();
    for (const inv of invoices) {
      if (!isInvoiceUnpaid(inv)) continue;
      const rem = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
      const key = String(inv.room_id);
      debtByRoomId.set(key, (debtByRoomId.get(key) || 0) + rem);
    }

    return tenants.map((t) => {
      const byId = roomsByTenantId.get(String(t.id)) || [];
      const cleanPhone = String(t.phone || '').replace(/\D/g, '');
      const byPhone = byId.length > 0 ? byId : cleanPhone ? roomsByPhone.get(cleanPhone) || [] : [];
      const unpaidDebt = byPhone.reduce((sum, r) => sum + (debtByRoomId.get(String(r.id)) || 0), 0);
      return {
        ...t,
        activeRooms: byPhone,
        unpaidDebt,
      };
    });
  }, [tenants, rooms, invoices]);

  const counts = useMemo(() => {
    return {
      all: enriched.length,
      renting: enriched.filter((t) => t.activeRooms.length > 0).length,
      debt: enriched.filter((t) => t.unpaidDebt > 0).length,
      unassigned: enriched.filter((t) => t.activeRooms.length === 0).length,
    };
  }, [enriched]);

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return enriched.filter((t) => {
      if (filter === 'renting' && t.activeRooms.length === 0) return false;
      if (filter === 'debt' && t.unpaidDebt <= 0) return false;
      if (filter === 'unassigned' && t.activeRooms.length > 0) return false;
      if (!query) return true;
      const roomNames = t.activeRooms.map((r) => r.name).join(' ');
      const hay = `${t.name || ''} ${t.phone || ''} ${t.id_card || t.idCard || ''} ${roomNames}`.toLowerCase();
      return hay.includes(query);
    });
  }, [enriched, filter, searchQuery]);

  const handleCall = (phone?: string) => {
    if (!phone) return;
    const digits = phone.replace(/\D/g, '');
    if (!digits) return;
    Linking.openURL(`tel:${digits}`).catch(() => {
      showError('Thiết bị không hỗ trợ gọi điện trực tiếp.');
    });
  };

  const openCreateModal = () => {
    setEditingTenant(null);
    setForm({ name: '', phone: '', idCard: '', email: '', address: '' });
    setModalVisible(true);
  };

  const openEditModal = (tenant: EnrichedTenant) => {
    setEditingTenant(tenant);
    setForm({
      name: tenant.name || '',
      phone: tenant.phone || '',
      idCard: tenant.id_card || tenant.idCard || '',
      email: tenant.email || '',
      address: tenant.address || '',
    });
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      showError('Họ tên khách thuê không được để trống.', 'Thiếu thông tin');
      return;
    }

    const cleanPhone = form.phone.replace(/\D/g, '');
    if (cleanPhone && cleanPhone.length !== 10) {
      showError('Số điện thoại phải có đúng 10 chữ số (hoặc để trống).', 'Thông tin không hợp lệ');
      return;
    }

    const cleanIdCard = form.idCard.replace(/\D/g, '');
    if (cleanIdCard && cleanIdCard.length !== 12) {
      showError('Số CCCD phải có đúng 12 chữ số.', 'Thông tin không hợp lệ');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        name: form.name.trim(),
        phone: cleanPhone || undefined,
        idCard: cleanIdCard || undefined,
        email: form.email.trim() || undefined,
        address: form.address.trim() || undefined,
      };
      if (editingTenant) {
        await updateTenant(editingTenant.id, payload);
        showSuccess('Thông tin khách thuê đã được cập nhật.', 'Đã lưu');
      } else {
        await createTenant(payload);
        showSuccess('Đã thêm khách thuê mới vào hệ thống.', 'Tạo thành công');
      }
      setModalVisible(false);
      setEditingTenant(null);
      await fetchData(true);
    } catch (e: any) {
      showError(e?.message || 'Không thể lưu thông tin khách thuê.', 'Thao tác chưa thành công');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (tenant: EnrichedTenant) => {
    if (tenant.activeRooms.length > 0) {
      showError(
        `Khách "${tenant.name}" đang thuê ${tenant.activeRooms.map((r) => `Phòng ${r.name}`).join(', ')}. Hãy thanh lý hợp đồng trước khi xóa.`,
        'Không thể xóa khách đang thuê',
      );
      return;
    }

    Alert.alert('Xóa khách thuê', `Xóa hồ sơ khách thuê "${tenant.name}"? Hành động không thể hoàn tác.`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTenant(tenant.id);
            showSuccess(`Đã xóa khách thuê "${tenant.name}".`);
            await fetchData(true);
          } catch (e: any) {
            showError(e?.message || 'Không thể xóa khách thuê.');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: `Khách thuê (${enriched.length})`,
          headerRight: () => (
            <HeaderIconAction
              icon="add"
              tone="primary"
              onPress={openCreateModal}
              accessibilityLabel="Thêm khách thuê mới"
            />
          ),
        }}
      />
      <TopLoadingBar visible={revalidating && !refreshing} />

      <View style={styles.container}>
        {/* Search & Filter Controls */}
        <View style={styles.controlsWrap}>
          <View style={styles.searchBox}>
            <AppIcon name="search-outline" size={18} color={colors.textMuted} />
            <TextInput
              placeholder="Tìm tên, SĐT, CCCD, số phòng..."
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              style={[
                styles.searchInput,
                Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null,
              ]}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
                <AppIcon name="close-circle" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          <DropdownPicker<TenantFilter>
            title="Lọc theo trạng thái thuê"
            icon="funnel-outline"
            value={filter}
            defaultValue="all"
            onChange={(v) => setFilter(v)}
            options={[
              { value: 'all', label: 'Tất cả khách thuê', count: counts.all },
              { value: 'renting', label: 'Đang thuê phòng', count: counts.renting },
              { value: 'debt', label: 'Đang có công nợ', count: counts.debt },
              { value: 'unassigned', label: 'Chưa gắn phòng', count: counts.unassigned },
            ]}
          />
        </View>

        {loading ? (
          <ListScreenSkeleton rows={5} />
        ) : loadError && tenants.length === 0 ? (
          <DataErrorState message={loadError} onRetry={() => fetchData(true)} />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            refreshing={refreshing}
            onRefresh={() => fetchData(true)}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <AppIcon name="people-outline" size={44} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>
                  {searchQuery || filter !== 'all' ? 'Không tìm thấy khách thuê' : 'Chưa có khách thuê'}
                </Text>
                <Text style={styles.emptyDesc}>
                  {searchQuery || filter !== 'all'
                    ? 'Thử đổi từ khóa tìm kiếm hoặc chọn bộ lọc khác.'
                    : 'Nhấn dấu + ở góc trên để thêm khách thuê hoặc tạo trực tiếp khi lập hợp đồng.'}
                </Text>
                {!searchQuery && filter === 'all' ? (
                  <Button
                    title="Thêm khách thuê"
                    variant="primary"
                    size="sm"
                    onPress={openCreateModal}
                    style={{ marginTop: 12 }}
                  />
                ) : null}
              </View>
            }
            renderItem={({ item }) => {
              const initial = (item.name || 'K').charAt(0).toUpperCase();
              const hasRoom = item.activeRooms.length > 0;
              return (
                <TouchableOpacity
                  activeOpacity={0.74}
                  onPress={() => router.push(`/tenants/${item.id}` as any)}
                >
                  <Card style={styles.tenantCard}>
                    <View style={styles.cardHeader}>
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{initial}</Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.tenantName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <View style={styles.badgeRow}>
                          {hasRoom ? (
                            <View style={styles.roomBadge}>
                              <Text style={styles.roomBadgeText}>
                                {item.activeRooms.map((r) => `Phòng ${r.name}`).join(', ')}
                              </Text>
                            </View>
                          ) : (
                            <View style={styles.unassignedBadge}>
                              <Text style={styles.unassignedBadgeText}>Chưa có phòng</Text>
                            </View>
                          )}
                          {item.unpaidDebt > 0 ? (
                            <View style={styles.debtBadge}>
                              <Text style={styles.debtBadgeText}>Nợ {formatMoney(item.unpaidDebt)}</Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                      <AppIcon name="chevron-forward" size={18} color={colors.textMuted} />
                    </View>

                    <View style={styles.divider} />

                    <View style={styles.footerRow}>
                      <View style={styles.contactCol}>
                        <View style={styles.detailRow}>
                          <AppIcon name="call-outline" size={13} color={colors.textMuted} />
                          <Text style={styles.detailValue}>{item.phone || 'Chưa có SĐT'}</Text>
                        </View>
                        {item.id_card || item.idCard ? (
                          <View style={styles.detailRow}>
                            <AppIcon name="card-outline" size={13} color={colors.textMuted} />
                            <Text style={styles.detailValue}>{item.id_card || item.idCard}</Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.cardActions}>
                        {item.phone ? (
                          <TouchableOpacity
                            style={styles.actionIcon}
                            onPress={(e) => {
                              e.stopPropagation();
                              handleCall(item.phone);
                            }}
                            accessibilityLabel={`Gọi ${item.name}`}
                          >
                            <AppIcon name="call-outline" size={17} color={colors.primary} />
                          </TouchableOpacity>
                        ) : null}
                        <TouchableOpacity
                          style={styles.actionIcon}
                          onPress={(e) => {
                            e.stopPropagation();
                            openEditModal(item);
                          }}
                          accessibilityLabel={`Sửa ${item.name}`}
                        >
                          <AppIcon name="create-outline" size={17} color={colors.textSecondary} />
                        </TouchableOpacity>
                        {!hasRoom ? (
                          <TouchableOpacity
                            style={[styles.actionIcon, styles.deleteActionIcon]}
                            onPress={(e) => {
                              e.stopPropagation();
                              handleDelete(item);
                            }}
                            accessibilityLabel={`Xóa ${item.name}`}
                          >
                            <AppIcon name="trash-outline" size={17} color={colors.danger} />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    </View>
                  </Card>
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>

      {/* Create / Edit Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setModalVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingTenant ? 'Cập nhật khách thuê' : 'Thêm khách thuê mới'}
              </Text>
              <TouchableOpacity
                onPress={() => setModalVisible(false)}
                style={styles.closeBtn}
                accessibilityLabel="Đóng"
              >
                <AppIcon name="close" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={styles.modalScroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Input
                label="Họ và tên"
                required
                value={form.name}
                onChangeText={(v) => setForm({ ...form, name: v })}
                placeholder="Ví dụ: Nguyễn Văn An"
              />
              <Input
                label="Số điện thoại (10 số, không bắt buộc)"
                value={form.phone}
                onChangeText={(v) => setForm({ ...form, phone: v.replace(/\D/g, '').slice(0, 10) })}
                placeholder="Ví dụ: 0987654321"
                keyboardType="phone-pad"
                maxLength={10}
              />
              <Input
                label="Số CCCD / CMND (12 số, không bắt buộc)"
                value={form.idCard}
                onChangeText={(v) => setForm({ ...form, idCard: v.replace(/\D/g, '').slice(0, 12) })}
                placeholder="Ví dụ: 030098765432"
                keyboardType="number-pad"
                maxLength={12}
              />
              <Input
                label="Địa chỉ email"
                value={form.email}
                onChangeText={(v) => setForm({ ...form, email: v })}
                placeholder="Ví dụ: email@gmail.com"
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <Input
                label="Quê quán / Hộ khẩu thường trú"
                value={form.address}
                onChangeText={(v) => setForm({ ...form, address: v })}
                placeholder="Ví dụ: Quận 1, TP. Hồ Chí Minh"
              />

              <View style={{ marginTop: 8 }}>
                <Button
                  title={saving ? 'Đang lưu...' : editingTenant ? 'Lưu thay đổi' : 'Tạo khách thuê'}
                  variant="primary"
                  onPress={handleSave}
                  disabled={saving}
                  fullWidth
                  icon={saving ? <ActivityIndicator size="small" color="#fff" /> : undefined}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    gap: 10,
  },
  headerIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  headerAddBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  container: { flex: 1 },
  controlsWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    padding: 0,
    fontSize: 14,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
  },
  loadingContainer: { flex: 1, padding: 16, gap: 12 },
  list: { padding: 16, paddingTop: 6, paddingBottom: 32, gap: 12 },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 64, gap: 8 },
  emptyTitle: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  emptyDesc: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: 32,
    lineHeight: 19,
  },
  tenantCard: { padding: 14, borderRadius: 16 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 17, fontFamily: Typography.fontFamily.bold, color: colors.primary },
  tenantName: {
    fontSize: 15.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.2,
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  roomBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.primaryLight,
  },
  roomBadgeText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.primary,
  },
  unassignedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  unassignedBadgeText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
  },
  debtBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.dangerLight,
  },
  debtBadgeText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    color: colors.danger,
    fontVariant: ['tabular-nums'],
  },
  divider: { height: 1, backgroundColor: colors.borderLight, marginVertical: 10 },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  contactCol: { flex: 1, gap: 4 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  detailValue: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  cardActions: { flexDirection: 'row', gap: 6 },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteActionIcon: {
    backgroundColor: colors.dangerLight,
    borderColor: 'transparent',
  },
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalContent: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '86%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { fontSize: 16.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalScroll: { padding: 18, paddingBottom: 36, gap: 12 },
});
