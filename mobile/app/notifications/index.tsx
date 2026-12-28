/**
 * TrọCare Mobile — Owner Notifications Screen
 * Normalized eventType & snake_case/camelCase deep links (including deposit VietQR),
 * fixed relative-time math, and "Đọc tất cả" action.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import { HeaderPillAction } from '@/components/ui/HeaderActions';
import EmptyState from '@/components/ui/EmptyState';
import { ListItemSkeleton } from '@/components/ui/Skeleton';
import DataErrorState from '@/components/ui/DataErrorState';
import { useAppToast } from '@/components/ui/ToastProvider';
import { apiGet, apiPost } from '@/lib/api';

export default function NotificationsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();

  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const fetchNotifications = async (isRef = false) => {
    try {
      if (isRef) setRefreshing(true);
      else setLoading(true);

      const res = await apiGet<any>('/owner/notifications', isRef ? { forceRefresh: true } : undefined);
      const list = res?.data ?? res ?? [];
      setNotifications(Array.isArray(list) ? list : []);
      setUnreadCount(
        Number(res?.unreadCount ?? (Array.isArray(list) ? list.filter((item: any) => !item.readAt && !item.read_at).length : 0)),
      );
      setLoadError(false);
    } catch {
      setLoadError(true);
      setNotifications([]);
      setUnreadCount(0);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchNotifications(false);
  }, []);

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount <= 0) return;
    try {
      setMarkingAll(true);
      const nowIso = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || nowIso, read_at: n.read_at || nowIso })));
      setUnreadCount(0);
      await apiPost('/owner/notifications/read-all', {});
      showSuccess('Đã đánh dấu tất cả thông báo là đã đọc.');
    } catch (e: any) {
      showError(e?.message || 'Chưa thể đánh dấu đã đọc tất cả.');
      void fetchNotifications(true);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleNotificationPress = async (item: any) => {
    const isUnread = !item.readAt && !item.read_at;
    if (isUnread) {
      try {
        const nowIso = new Date().toISOString();
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, readAt: nowIso, read_at: nowIso } : n)),
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
        await apiPost(`/owner/notifications/${item.id}/read`, {}, { silentError: true });
      } catch {
        // non-blocking
      }
    }

    const type = String(item.eventType || item.event_type || '').toLowerCase();
    const payload = item.payload || {};
    const invoiceId = payload.invoiceId ?? payload.invoice_id;
    const contractId = payload.contractId ?? payload.contract_id;
    const depositId = payload.depositId ?? payload.deposit_id;
    const roomId = payload.roomId ?? payload.room_id;
    const facilityId = payload.facilityId ?? payload.facility_id ?? payload.boarding_house_id;

    if (type.includes('deposit')) {
      if (depositId) router.push(`/deposit/${depositId}` as any);
      else router.push('/deposit' as any);
      return;
    }
    if (type.includes('contract')) {
      if (contractId) router.push(`/contract/${contractId}` as any);
      else router.push('/(tabs)/contracts' as any);
      return;
    }
    if (type.includes('invoice') || type.includes('payment')) {
      if (invoiceId) router.push(`/invoice/${invoiceId}` as any);
      else router.push('/(tabs)/invoices' as any);
      return;
    }
    if (invoiceId) {
      router.push(`/invoice/${invoiceId}` as any);
    } else if (depositId) {
      router.push(`/deposit/${depositId}` as any);
    } else if (contractId) {
      router.push(`/contract/${contractId}` as any);
    } else if (roomId) {
      router.push(`/room/${roomId}` as any);
    } else if (facilityId) {
      router.push(`/facility/${facilityId}` as any);
    }
  };

  const getNotificationIcon = (item: any) => {
    const type = String(item?.eventType || item?.event_type || '').toLowerCase();
    const text = `${item?.title || ''} ${item?.body || ''} ${item?.message || ''}`.toLowerCase();
    if (
      type.includes('overdue') ||
      type.includes('alert') ||
      type.includes('warning') ||
      text.includes('quá hạn') ||
      text.includes('chưa thanh toán')
    ) {
      return { name: 'alert-circle-outline' as const, color: colors.danger, bg: colors.dangerLight };
    }
    if (type.includes('deposit')) {
      return { name: 'qr-code-outline' as const, color: colors.primary, bg: colors.primaryLight };
    }
    if (type.includes('booking')) {
      return { name: 'calendar-outline' as const, color: colors.warningDark, bg: colors.warningLight };
    }
    if (type.includes('contract')) {
      return { name: 'document-text-outline' as const, color: colors.primary, bg: colors.primaryLight };
    }
    if (type.includes('member') || type.includes('checkin') || type.includes('checkout')) {
      return { name: 'people-outline' as const, color: colors.successDark, bg: colors.successLight };
    }
    if (type.includes('invoice') || type.includes('payment')) {
      return { name: 'cash-outline' as const, color: colors.successDark, bg: colors.successLight };
    }
    return { name: 'notifications-outline' as const, color: colors.textSecondary, bg: colors.background };
  };

  const formatTime = (dateStr?: string) => {
    if (!dateStr) return '';
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const diffMs = Math.max(0, now.getTime() - date.getTime());
      const diffMins = Math.floor(diffMs / 60000);
      const diffHours = Math.floor(diffMins / 60);

      if (diffMins < 1) return 'Vừa xong';
      if (diffMins < 60) return `${diffMins} phút trước`;
      if (diffHours < 24) return `${diffHours} giờ trước`;
      return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    } catch {
      return '';
    }
  };

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Thông báo',
          headerRight: () =>
            unreadCount > 0 ? (
              <HeaderPillAction
                label="Đọc tất cả"
                icon="checkmark-done-outline"
                variant="soft"
                onPress={handleMarkAllRead}
                disabled={markingAll}
                accessibilityLabel="Đánh dấu đọc tất cả"
              />
            ) : null,
        }}
      />

      <View style={styles.container}>
        {loading ? (
          <View style={styles.loadingContainer} accessibilityLabel="Đang tải thông báo">
            <ListItemSkeleton />
            <ListItemSkeleton />
            <ListItemSkeleton />
          </View>
        ) : loadError && notifications.length === 0 ? (
          <DataErrorState
            message="Không tải được thông báo. Vui lòng thử lại."
            onRetry={() => fetchNotifications(true)}
          />
        ) : (
          <FlatList
            data={notifications}
            keyExtractor={(item) => String(item.id)}
            refreshing={refreshing}
            onRefresh={() => fetchNotifications(true)}
            contentContainerStyle={styles.list}
            ListHeaderComponent={
              notifications.length > 0 ? (
                <Text style={[styles.summaryText, { paddingHorizontal: 2, marginBottom: 4 }]}>
                  {unreadCount > 0
                    ? `${unreadCount} thông báo chưa đọc`
                    : 'Tất cả thông báo đã được đọc'}
                </Text>
              ) : null
            }
            ListEmptyComponent={
              <EmptyState
                title={loadError ? 'Chưa tải được thông báo' : 'Không có thông báo nào'}
                description={
                  loadError
                    ? 'Kéo xuống để thử tải lại.'
                    : 'Hệ thống sẽ thông báo khi khách thanh toán hóa đơn, đặt cọc QR hoặc có hợp đồng mới.'
                }
                icon={loadError ? 'cloud-offline-outline' : 'notifications-outline'}
              />
            }
            renderItem={({ item }) => {
              const iconMeta = getNotificationIcon(item);
              const isUnread = !item.readAt && !item.read_at;

              return (
                <Card
                  onPress={() => handleNotificationPress(item)}
                  style={StyleSheet.flatten([styles.card, isUnread && styles.cardUnread])}
                >
                  <View style={[styles.iconContainer, { backgroundColor: iconMeta.bg }]}>
                    <AppIcon name={iconMeta.name} size={20} color={iconMeta.color} />
                  </View>

                  <View style={styles.content}>
                    <View style={styles.headerRow}>
                      <Text style={styles.title} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {isUnread && <View style={styles.unreadDot} />}
                    </View>

                    <Text style={styles.body}>{item.body}</Text>
                    <Text style={styles.time}>{formatTime(item.createdAt || item.created_at)}</Text>
                  </View>
                </Card>
              );
            }}
          />
        )}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1 },
  loadingContainer: { flex: 1, padding: 16, gap: 12 },
  list: { padding: 16, gap: 10, paddingBottom: 32 },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryTitle: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  summaryText: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  readAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
  },
  readAllText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.primary,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardUnread: {
    borderColor: colors.primaryAlpha30,
    backgroundColor: colors.surface,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flex: 1,
    marginLeft: 12,
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    flex: 1,
    marginRight: 8,
    letterSpacing: -0.15,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  body: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  time: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
    marginTop: 2,
  },
});
