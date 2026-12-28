/**
 * TrọCare Mobile — Theme-Aware StatusBadge (Light & Dark Mode)
 */

import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useThemeColors } from '@/constants/Colors';
import Typography from '@/constants/Typography';

type StatusType = 'room' | 'invoice' | 'contract' | 'deposit' | 'zalo';

interface StatusBadgeProps {
  status: string;
  type?: StatusType;
  style?: StyleProp<ViewStyle>;
}

const LABELS: Record<StatusType, Record<string, string>> = {
  room: {
    vacant: 'Trống',
    occupied: 'Đang thuê',
    maintenance: 'Bảo trì',
    reserved: 'Đã cọc',
    expiring_soon: 'Sắp hết HĐ',
    expired: 'Quá hạn HĐ',
    disabled: 'Ngưng SD',
  },
  invoice: {
    paid: 'Đã thu',
    partial: 'Thu 1 phần',
    sent: 'Chưa thu',
    overdue: 'Quá hạn',
    draft: 'Bản nháp',
    carried_forward: 'Chuyển kỳ sau',
    merged: 'Đã gộp',
    merged_paid: 'Đã thu (gộp)',
  },
  contract: {
    active: 'Hiệu lực',
    expiring_soon: 'Sắp hết HĐ',
    ended: 'Đã kết thúc',
    expired: 'Quá hạn',
    cancelled: 'Đã hủy',
  },
  deposit: {
    pending: 'Chờ chuyển cọc',
    holding: 'Đang giữ cọc',
    held: 'Đang giữ cọc',
    transferred: 'Đã chuyển HĐ',
    forfeited: 'Mất cọc',
    refunded: 'Đã hoàn cọc',
    cancelled: 'Đã hủy',
  },
  zalo: {
    sent: 'Đã gửi',
    success: 'Đã gửi',
    failed: 'Thất bại',
    error: 'Thất bại',
    pending: 'Đang gửi',
  },
};

export default function StatusBadge({ status, type = 'room', style }: StatusBadgeProps) {
  const colors = useThemeColors();
  const normalized = String(status || '').toLowerCase().replace(/\s+/g, '_');
  const label = LABELS[type]?.[normalized] || status;

  const isAlert =
    normalized === 'overdue' ||
    normalized === 'expired' ||
    normalized === 'forfeited' ||
    normalized === 'failed' ||
    normalized === 'error';

  const dotColor = isAlert
    ? colors.danger
    : normalized === 'paid' || normalized === 'merged_paid' || normalized === 'active' || normalized === 'transferred' || normalized === 'sent' && type === 'zalo'
    ? colors.success
    : normalized === 'reserved' || normalized === 'expiring_soon' || normalized === 'pending'
    ? colors.warning
    : normalized === 'occupied' || normalized === 'partial' || normalized === 'holding' || normalized === 'held'
    ? colors.textPrimary
    : colors.textMuted;

  return (
    <View
      style={[
        styles.badge,
        isAlert && { backgroundColor: colors.dangerLight, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 6 },
        style,
      ]}
    >
      <View style={[styles.dot, { backgroundColor: dotColor }]} />
      <Text
        style={[
          styles.text,
          { color: isAlert ? colors.danger : colors.textSecondary },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
  },
  dot: { width: 5.5, height: 5.5, borderRadius: 3 },
  text: { fontSize: 11.5, fontFamily: Typography.fontFamily.medium, letterSpacing: -0.05 },
});
