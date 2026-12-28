/**
 * TrọCare Mobile — Room Detail Screen
 * Shows:
 * - Room details (Name, Price, Area, Status badge)
 * - Tenant details (if occupied)
 * - Lease agreement summary (if occupied)
 * - Actions:
 *   - Create contract (if vacant)
 *   - Create invoice (if occupied)
 *   - Toggle Maintenance status
 *   - Delete room
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  Linking,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import StatusBadge from '@/components/ui/StatusBadge';
import Button from '@/components/ui/Button';
import { HeaderIconAction } from '@/components/ui/HeaderActions';
import DataErrorState from '@/components/ui/DataErrorState';
import { DetailScreenSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { ScreenReveal, runAfterTransition } from '@/components/ui/Motion';
import { useAppToast } from '@/components/ui/ToastProvider';
import { extractCoTenants } from '@/lib/coTenants';
import { apiGet, peekApiCache } from '@/lib/api';
import { useAppResume } from '@/lib/appLifecycle';
import { useFacilityStore } from '@/store/facilityStore';
import RoomManageModal from '@/components/ops/RoomManageModal';
import {
  loadRoom,
  loadInvoicesByContract,
  isInvoiceUnpaid,
  updateRoom,
  deleteRoom,
  forfeitReservationDeposit,
  formatDateVN,
  formatMoney,
  getRoomArea,
} from '@/lib/rentalOps';

export default function RoomDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();

  const initialRoom = React.useMemo(() => {
    if (!id) return null;
    const cached = peekApiCache<any>('/rental/rooms');
    const list = Array.isArray(cached?.data) ? cached.data : [];
    return list.find((r: any) => String(r.id) === String(id)) || null;
  }, [id]);

  // Loading states
  const [loading, setLoading] = useState(!initialRoom);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Business Data
  const [room, setRoom] = useState<any | null>(initialRoom);
  const [roomInvoices, setRoomInvoices] = useState<any[]>([]);
  const [loadError, setLoadError] = useState('');
  const [manageVisible, setManageVisible] = useState(false);
  const fetchData = useCallback(async () => {
    if (!id) return;
    setLoadError('');
    if (room) setRevalidating(true);
    try {
      const roomData = await loadRoom(id);
      if (roomData) {
        const byRoomRes = await apiGet<any>(`/invoices?roomId=${encodeURIComponent(String(roomData.id))}`, {
          forceRefresh: true,
          silentError: true,
        }).catch(() => null);
        let invs: any[] = Array.isArray(byRoomRes?.data) ? byRoomRes.data : [];
        if (invs.length === 0 && roomData.contract_id) {
          invs = await loadInvoicesByContract(roomData.contract_id).catch(() => []);
        }
        const sorted = [...invs].sort(
          (a, b) => Number(b.year) * 12 + Number(b.month) - (Number(a.year) * 12 + Number(a.month)),
        );
        setRoomInvoices(sorted);
        if (roomData.contract_id && !roomData.latest_invoice_id && sorted.length > 0) {
          const unpaid = sorted.filter((inv) => isInvoiceUnpaid(inv));
          const outstanding = unpaid.reduce(
            (sum, inv) => sum + Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0)),
            0,
          );
          const target = unpaid.length > 0 ? unpaid[unpaid.length - 1] : sorted[0] || null;
          setRoom({
            ...roomData,
            outstanding_amount: outstanding,
            unpaid_invoice_count: unpaid.length,
            latest_invoice_id: target?.id || null,
            latest_invoice_label: target
              ? unpaid.length > 1
                ? `Gồm ${unpaid.length} hóa đơn chưa thu · ưu tiên kỳ T${target.month}/${target.year}`
                : `Hóa đơn kỳ T${target.month}/${target.year}`
              : null,
            latest_invoice_total: target ? Number(target.total_amount || 0) : 0,
          });
        } else {
          setRoom(roomData);
        }
      } else {
        setRoomInvoices([]);
        setRoom(roomData);
      }
    } catch (e: any) {
      if (!room) setLoadError(e?.message || 'Không thể tải thông tin phòng.');
    } finally {
      setLoading(false);
      setRevalidating(false);
      setRefreshing(false);
    }
  }, [id, room]);

  useEffect(() => {
    return runAfterTransition(() => {
      void fetchData();
    });
  }, [id]);

  useAppResume(
    () => {
      void fetchData();
    },
    { minAwayMs: 5000 },
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const handleDelete = () => {
    Alert.alert(
      'Xóa phòng trọ',
      'Hành động này sẽ xóa phòng trọ vĩnh viễn khỏi hệ thống. Bạn chắc chắn muốn xóa?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa',
          style: 'destructive',
          onPress: async () => {
            try {
              setActionLoading(true);
              await deleteRoom(id!);
              useFacilityStore.getState().clearCache();
              showSuccess('Phòng đã được xóa khỏi danh sách.', 'Đã xóa phòng');
              setTimeout(() => router.back(), 600);
            } catch (e: any) {
              showError(e?.message || 'Không thể xóa phòng trọ.', 'Xóa chưa thành công');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  const toggleMaintenance = async () => {
    if (!room) return;
    const isMaintenance = room.status === 'maintenance';
    const newStatus = isMaintenance ? 'vacant' : 'maintenance';
    
    try {
      setActionLoading(true);
      await updateRoom(room.id, { status: newStatus });
      useFacilityStore.getState().clearCache();
      showSuccess(
        isMaintenance ? 'Phòng hiện sẵn sàng để cho thuê.' : 'Phòng đã được đánh dấu bảo trì.',
        'Đã cập nhật trạng thái'
      );
      fetchData();
    } catch (e: any) {
      showError(e?.message || 'Không thể cập nhật trạng thái.', 'Cập nhật chưa thành công');
    } finally {
      setActionLoading(false);
    }
  };

  const handleForfeitReservation = () => {
    if (!room?.reservation_deposit_id) return;
    const paidDeposit = Number(room.reservation_paid_amount ?? room.reservation_amount ?? 0);
    Alert.alert(
      `Bỏ cọc phòng ${room.name}?`,
      `Khách ${room.reservation_tenant_name || 'đặt cọc'} sẽ không nhận phòng. Phòng sẽ trở lại trạng thái Trống; ${formatMoney(paidDeposit)} cọc đã thu được giữ lại và không tạo thêm giao dịch.`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Bỏ cọc',
          style: 'destructive',
          onPress: async () => {
            try {
              setActionLoading(true);
              await forfeitReservationDeposit(room.reservation_deposit_id);
              useFacilityStore.getState().clearCache();
              showSuccess('Phòng đã trở lại trạng thái trống. Khoản cọc giữ chỗ được lưu trong lịch sử.', 'Đã bỏ cọc');
              await fetchData();
            } catch (e: any) {
              showError(e?.message || 'Chưa thể bỏ cọc giữ chỗ.', 'Thao tác chưa thành công');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  if (loading && !room) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Chi tiết phòng' }} />
        <DetailScreenSkeleton />
      </View>
    );
  }

  if (!room) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Chi tiết phòng' }} />
        <DataErrorState
          title={loadError ? 'Chưa tải được thông tin phòng' : 'Không tìm thấy phòng trọ'}
          message={loadError || 'Phòng trọ có thể đã bị xóa hoặc bạn không còn quyền truy cập.'}
          onRetry={fetchData}
        />
      </View>
    );
  }

  const coTenants = extractCoTenants(room);

  const isOccupied = room.status === 'occupied' || room.status === 'occupied_soon';
  const isReserved = room.status === 'reserved';
  const isVacant = room.status === 'vacant';
  const isMaintenance = room.status === 'maintenance';
  const outstandingAmount = Number(room.outstanding_amount || 0);

  const handleCallTenant = () => {
    const digits = String(room.tenant_phone || '').replace(/\D/g, '');
    if (!digits) return;
    Linking.openURL(`tel:${digits}`).catch(() => {
      showError('Thiết bị không hỗ trợ gọi điện trực tiếp.');
    });
  };

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: `Phòng ${room.name}`,
          headerRight: () => (
            <HeaderIconAction
              icon="create-outline"
              onPress={() => setManageVisible(true)}
              accessibilityLabel="Sửa phòng và dịch vụ riêng"
            />
          ),
        }}
      />
      <TopLoadingBar visible={revalidating && !refreshing} />
      <ScreenReveal style={styles.container}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Room Header Card */}
        <Card style={styles.summaryCard}>
          <View style={styles.headerRow}>
            <View style={styles.rowIcon}>
              <AppIcon name="bed-outline" size={24} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.roomName}>Phòng {room.name}</Text>
              <Text style={styles.priceVal}>{formatMoney(room.price)} / tháng</Text>
            </View>
            <StatusBadge status={room.status} type="room" />
          </View>

          <View style={styles.divider} />

          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Diện tích</Text>
              <Text style={styles.metaVal}>{getRoomArea(room)} m²</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Số người tối đa</Text>
              <Text style={styles.metaVal}>{room.max_people || 1} người</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Điều hòa (AC)</Text>
              <Text style={styles.metaVal}>{room.has_ac ? 'Có' : 'Không'}</Text>
            </View>
          </View>
        </Card>

        {/* Outstanding Debt / Latest Invoice Banner (Command Center on occupied rooms) */}
        {isOccupied && (outstandingAmount > 0 || room.latest_invoice_id) ? (
          <Card
            style={[
              styles.card,
              outstandingAmount > 0 && { borderColor: colors.dangerBorder, backgroundColor: colors.dangerLight },
            ]}
          >
            <View style={styles.headerRow}>
              <View
                style={[
                  styles.rowIcon,
                  { backgroundColor: outstandingAmount > 0 ? colors.surface : colors.primarySoft },
                ]}
              >
                <AppIcon                  name={outstandingAmount > 0 ? 'alert-circle-outline' : 'receipt-outline'}
                  size={22}
                  color={outstandingAmount > 0 ? colors.danger : colors.primary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.sectionHeader,
                    outstandingAmount > 0 && { color: colors.dangerDark },
                  ]}
                >
                  {outstandingAmount > 0
                    ? `Còn nợ ${formatMoney(outstandingAmount)}`
                    : room.latest_invoice_label || 'Hóa đơn gần nhất đã thu đủ'}
                </Text>
                <Text style={styles.sectionMeta}>
                  {outstandingAmount > 0
                    ? room.latest_invoice_label || 'Hóa đơn đang chờ thanh toán'
                    : `Tổng hóa đơn: ${formatMoney(room.latest_invoice_total)}`}
                </Text>
              </View>
              {room.latest_invoice_id ? (
                <Button
                  title={outstandingAmount > 0 ? 'Thu tiền' : 'Xem HĐ'}
                  variant={outstandingAmount > 0 ? 'primary' : 'soft-primary'}
                  size="xs"
                  onPress={() =>
                    router.push(
                      outstandingAmount > 0
                        ? (`/payment/new?invoice_id=${room.latest_invoice_id}` as any)
                        : (`/invoice/${room.latest_invoice_id}` as any),
                    )
                  }
                />
              ) : null}
            </View>
          </Card>
        ) : null}

        {/* Tenant Information Card (If occupied) */}
        {isOccupied && (
          <Card style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionHeader}>Khách thuê hiện tại</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Họ và tên</Text>
              <Text style={styles.detailValue}>{room.tenant_name || 'Khách thuê'}</Text>
            </View>
            {room.tenant_phone ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Điện thoại</Text>
                <TouchableOpacity onPress={handleCallTenant} activeOpacity={0.72}>
                  <Text style={[styles.detailValue, { color: colors.primary }]}>{room.tenant_phone}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {room.tenant_id_card ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Số CCCD / ID</Text>
                <Text style={styles.detailValue}>{room.tenant_id_card}</Text>
              </View>
            ) : null}
            <View style={[styles.detailRow, coTenants.length === 0 && styles.detailRowLast]}>
              <Text style={styles.detailLabel}>Số người ở</Text>
              <Text style={styles.detailValue}>{room.occupant_count || room.num_people || 1} người</Text>
            </View>
            {coTenants.length > 0 ? (
              <View style={[styles.detailRow, styles.detailRowLast]}>
                <Text style={styles.detailLabel}>Ở cùng</Text>
                <Text style={[styles.detailValue, { flex: 1 }]}>
                  {coTenants.map((c, i) => c.name || c.phone || `Người #${i + 1}`).join(', ')}
                </Text>
              </View>
            ) : null}

            {room.tenant_phone ? (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <TouchableOpacity
                  onPress={handleCallTenant}
                  activeOpacity={0.76}
                  accessibilityRole="button"
                  accessibilityLabel={`Gọi điện ${room.tenant_name || 'khách thuê'}`}
                  style={{
                    flex: 1,
                    height: 40,
                    borderRadius: 12,
                    backgroundColor: colors.primarySoft,
                    borderWidth: 1,
                    borderColor: colors.primarySoftBorder,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <AppIcon name="call-outline" size={16} color={colors.primaryDark} />
                  <Text style={{ fontSize: 13.5, fontFamily: Typography.fontFamily.semibold, color: colors.primaryDark }}>
                    Gọi điện
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    const digits = String(room.tenant_phone || '').replace(/\D/g, '');
                    if (!digits) return;
                    Linking.openURL(`https://zalo.me/${digits}`).catch(() => {
                      showError('Không mở được Zalo trên thiết bị này.');
                    });
                  }}
                  activeOpacity={0.76}
                  accessibilityRole="button"
                  accessibilityLabel={`Nhắn Zalo ${room.tenant_name || 'khách thuê'}`}
                  style={{
                    flex: 1,
                    height: 40,
                    borderRadius: 12,
                    backgroundColor: colors.zaloSoft,
                    borderWidth: 1,
                    borderColor: colors.zaloBorder,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <AppIcon name="chatbubble-ellipses-outline" size={16} color={colors.zalo} duotone />
                  <Text style={{ fontSize: 13.5, fontFamily: Typography.fontFamily.semibold, color: colors.zalo }}>
                    Nhắn Zalo
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </Card>
        )}

        {/* Inline Recent Invoices Card (so landlord inspects & collects each period right inside Room Detail) */}
        {roomInvoices.length > 0 || isOccupied ? (
          <Card style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionHeader}>
                Hóa đơn phòng ({roomInvoices.length})
              </Text>
              <TouchableOpacity
                onPress={() =>
                  router.push({
                    pathname: '/room/invoices',
                    params: {
                      roomId: String(room.id),
                      contractId: room.contract_id ? String(room.contract_id) : '',
                      roomName: String(room.name || ''),
                      tenantName: String(room.tenant_name || ''),
                    },
                  } as any)
                }
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Xem tất cả hóa đơn của ${room.tenant_name || room.name || 'phòng này'}`}
              >
                <Text style={styles.viewContractLink}>Xem tất cả →</Text>
              </TouchableOpacity>
            </View>
            {roomInvoices.length === 0 ? (
              <Text style={{ fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, paddingVertical: 6 }}>
                Chưa có hóa đơn nào cho phòng này.
              </Text>
            ) : null}
            {roomInvoices.slice(0, 4).map((inv, idx) => {
              const unpaid = isInvoiceUnpaid(inv);
              const rem = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
              return (
                <TouchableOpacity
                  key={inv.id}
                  activeOpacity={0.75}
                  onPress={() => router.push(`/invoice/${inv.id}` as any)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    minHeight: 50,
                    paddingVertical: 9,
                    borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                    borderTopColor: colors.border,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary }}>
                      Tháng {inv.month}/{inv.year}
                    </Text>
                    <Text
                      style={{
                        fontSize: 12,
                        fontFamily: Typography.fontFamily.medium,
                        color: unpaid ? colors.danger : colors.successDark,
                        marginTop: 2,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {unpaid ? `Còn nợ ${formatMoney(rem)}` : 'Đã thanh toán đủ'}
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontFamily: Typography.fontFamily.bold,
                      color: colors.textPrimary,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {formatMoney(inv.total_amount)}
                  </Text>
                  {unpaid ? (
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        router.push(`/payment/new?invoice_id=${inv.id}` as any);
                      }}
                      activeOpacity={0.76}
                      accessibilityRole="button"
                      accessibilityLabel={`Thu tiền hóa đơn tháng ${inv.month}`}
                      style={{
                        height: 32,
                        paddingHorizontal: 11,
                        borderRadius: 9,
                        backgroundColor: colors.primarySoft,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 12, fontFamily: Typography.fontFamily.bold, color: colors.primaryDark }}>
                        Thu
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <AppIcon name="chevron-forward" size={16} color={colors.textMuted} />
                  )}
                </TouchableOpacity>
              );
            })}
          </Card>
        ) : null}

        {/* Lease Agreement Summary (If occupied) */}
        {isOccupied && room.contract_id && (
          <Card style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionHeader}>Thông tin hợp đồng</Text>
              <TouchableOpacity
                onPress={() => router.push(`/contract/${room.contract_id}`)}
                activeOpacity={0.7}
              >
                <Text style={styles.viewContractLink}>Xem chi tiết →</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Tiền cọc</Text>
              <Text style={styles.detailValue}>{formatMoney(room.deposit)}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Ngày bắt đầu</Text>
              <Text style={styles.detailValue}>{formatDateVN(room.start_date)}</Text>
            </View>
            <View style={[styles.detailRow, styles.detailRowLast]}>
              <Text style={styles.detailLabel}>Ngày hết hạn</Text>
              <Text style={styles.detailValue}>{formatDateVN(room.end_date)}</Text>
            </View>
          </Card>
        )}

        {/* Deposit has reserved the room, but it is not a lease until a contract exists. */}
        {isReserved && !room.contract_id && (
          <Card style={styles.pendingContractCard}>
            <View style={styles.pendingContractIcon}>
              <AppIcon name="document-text-outline" size={22} color={colors.primary} />
            </View>
            <View style={styles.pendingContractCopy}>
              <Text style={styles.pendingContractTitle}>Chờ ký hợp đồng</Text>
              <Text style={styles.pendingContractDesc}>
                Phòng đã nhận cọc cho {room.reservation_tenant_name || 'khách thuê'}. Hoàn tất hợp đồng để bắt đầu quản lý kỳ thu và dịch vụ.
              </Text>
            </View>
            {room.reservation_deposit_id ? (
              <Button
                title="Xem phiếu cọc VietQR"
                variant="soft-primary"
                onPress={() => router.push(`/deposit/${room.reservation_deposit_id}` as any)}
                icon={<AppIcon name="qr-code-outline" size={16} color={colors.primaryDark} />}
                style={styles.pendingContractButton}
              />
            ) : null}
            <Button
              title="Ký hợp đồng"
              variant="primary"
              onPress={() => router.push({
                pathname: '/contract/new',
                params: {
                  room_id: room.id,
                  facility_id: room.boarding_house_id,
                  deposit_id: room.reservation_deposit_id || '',
                  tenant_name: room.reservation_tenant_name || '',
                  tenant_phone: room.reservation_tenant_phone || '',
                },
              })}
              icon={<AppIcon name="create-outline" size={16} color={colors.textWhite} />}
              style={styles.pendingContractButton}
            />
            <Button
              title="Bỏ cọc"
              variant="outline"
              onPress={handleForfeitReservation}
              disabled={actionLoading || !room.reservation_deposit_id}
              icon={<AppIcon name="close-circle-outline" size={16} color={colors.danger} />}
              style={styles.pendingContractButton}
              textStyle={{ color: colors.danger }}
            />
          </Card>
        )}

        {/* Vacant Call to Action */}
        {isVacant && (
          <Card style={styles.vacantCard}>
            <AppIcon name="bed-outline" size={28} color={colors.primary} style={styles.vacantIcon} />
            <Text style={styles.vacantTitle}>Phòng đang trống</Text>
            <Text style={styles.vacantDesc}>
              Tạo phiếu cọc VietQR giữ chỗ hoặc lập hợp đồng thuê mới ngay cho khách dọn vào.
            </Text>
            <Button
              title="Tạo phiếu cọc VietQR"
              variant="soft-primary"
              onPress={() => router.push(`/deposit/new?room_id=${room.id}` as any)}
              icon={<AppIcon name="qr-code-outline" size={18} color={colors.primaryDark} />}
              style={styles.vacantBtn}
            />
            <Button
              title="Thiết lập hợp đồng mới"
              variant="primary"
              onPress={() => router.push(`/contract/new?room_id=${room.id}&facility_id=${room.boarding_house_id}`)}
              style={[styles.vacantBtn, { marginTop: 10 }]}
            />
          </Card>
        )}

        {/* Maintenance Call to Action */}
        {isMaintenance && (
          <Card style={styles.maintenanceCard}>
            <AppIcon name="construct-outline" size={28} color={colors.warning} style={styles.vacantIcon} />
            <Text style={styles.maintenanceTitle}>Phòng đang bảo trì</Text>
            <Text style={styles.vacantDesc}>
              Phòng đang tạm khóa để sửa chữa cơ sở vật chất. Không thể tạo hợp đồng mới khi phòng bảo trì.
            </Text>
            <Button
              title="Hoàn tất bảo trì"
              variant="success"
              onPress={toggleMaintenance}
              disabled={actionLoading}
              style={styles.vacantBtn}
            />
          </Card>
        )}

        {/* Compact Actions Footer */}
        <View style={styles.actionsContainer}>
          {isOccupied ? (
            <>
              <View style={styles.actionRow}>
                {room.contract_id ? (
                  <Button
                    title="Hợp đồng"
                    variant="soft-primary"
                    size="md"
                    onPress={() => router.push(`/contract/${room.contract_id}`)}
                    icon={<AppIcon name="document-text-outline" size={16} color={colors.primaryDark} />}
                    style={{ flex: 1 }}
                  />
                ) : null}
                <Button
                  title="Tạo hóa đơn"
                  variant="primary"
                  size="md"
                  onPress={() =>
                    router.push({
                      pathname: '/invoice/new',
                      params: { contract_id: room.contract_id },
                    })
                  }
                  icon={<AppIcon name="receipt-outline" size={16} color={colors.textWhite} />}
                  style={{ flex: 1 }}
                />
              </View>
              <Button
                title="Sửa phòng, DV riêng & Phụ thu"
                variant="outline"
                size="sm"
                fullWidth
                onPress={() => setManageVisible(true)}
                icon={<AppIcon name="options-outline" size={16} color={colors.textPrimary} />}
              />
            </>
          ) : (
            <View style={styles.actionRow}>
              <Button
                title="Sửa & DV riêng"
                variant="outline"
                size="md"
                onPress={() => setManageVisible(true)}
                icon={<AppIcon name="options-outline" size={16} color={colors.textPrimary} />}
                style={{ flex: 1 }}
              />
              {!isReserved ? (
                <Button
                  title={isMaintenance ? 'Mở khóa' : 'Bảo trì'}
                  variant="secondary"
                  size="md"
                  onPress={toggleMaintenance}
                  disabled={actionLoading}
                  icon={<AppIcon name="construct-outline" size={16} color={colors.textPrimary} />}
                  style={{ flex: 1 }}
                />
              ) : null}
            </View>
          )}

          {!isOccupied && (
            <Button
              title="Xóa phòng trọ"
              variant="danger-ghost"
              size="sm"
              onPress={handleDelete}
              disabled={actionLoading}
              icon={<AppIcon name="trash-outline" size={15} color={colors.danger} />}
              fullWidth
            />
          )}
        </View>
      </ScrollView>
      </ScreenReveal>

      <RoomManageModal
        visible={manageVisible}
        room={room}
        onClose={() => setManageVisible(false)}
        onSaved={() => {
          useFacilityStore.getState().clearCache();
          void fetchData();
        }}
      />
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
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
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
    fontSize: 16.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.25,
  },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
  detailSkeleton: { flex: 1, padding: 16, gap: 14, backgroundColor: colors.background },
  errorText: { fontSize: 14, fontFamily: Typography.fontFamily.regular, color: colors.danger, textAlign: 'center' },
  card: { padding: 16, backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  summaryCard: { padding: 16, backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 16 },
  callPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  roomName: { fontSize: 18, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, letterSpacing: -0.3 },
  priceVal: { fontSize: 14, fontFamily: Typography.fontFamily.bold, color: colors.primary, marginTop: 4, fontVariant: ['tabular-nums'] },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 14 },
  metaGrid: { flexDirection: 'row', gap: 16 },
  metaItem: { flex: 1, alignItems: 'center' },
  metaLabel: { fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  metaVal: { fontSize: 14, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, marginTop: 4 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  sectionHeader: { fontSize: 14.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, letterSpacing: -0.2 },
  sectionMeta: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  viewContractLink: { fontSize: 12.5, fontFamily: Typography.fontFamily.semibold, color: colors.primary },
  detailRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  detailRowLast: { borderBottomWidth: 0, paddingBottom: 2 },
  detailLabel: { fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary },
  detailValue: { fontSize: 13.5, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary, textAlign: 'right', fontVariant: ['tabular-nums'] },
  vacantCard: { alignItems: 'center', padding: 24, backgroundColor: colors.surface, borderColor: colors.borderLight },
  vacantIcon: { marginBottom: 12 },
  vacantTitle: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  vacantDesc: { fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, textAlign: 'center', marginTop: 6, lineHeight: 18, paddingHorizontal: 10 },
  vacantBtn: { marginTop: 18, alignSelf: 'stretch' },
  maintenanceCard: { alignItems: 'center', padding: 24, backgroundColor: colors.surface, borderColor: colors.warning },
  maintenanceTitle: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.warning },
  pendingContractCard: { padding: 16, backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.primaryAlpha20 },
  pendingContractIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  pendingContractCopy: { minWidth: 0 },
  pendingContractTitle: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  pendingContractDesc: { marginTop: 4, fontSize: 13, lineHeight: 19, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary },
  pendingContractButton: { marginTop: 14 },
  actionsContainer: { gap: 8, marginTop: 6 },
  actionRow: { flexDirection: 'row', gap: 10 },
  actionBtn: { paddingVertical: 12 },
});
