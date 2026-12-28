/**
 * TrọCare Mobile — Optional Co-Tenants / Roommates Editor
 * Matches web-admin/src/components/ops/CoTenantsEditor.tsx:
 * - Zero required fields: every input is explicitly marked "(tùy chọn)".
 * - Auto-suggests occupant_count = 1 + coTenants.length on add/remove.
 */

import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { CoTenant, createEmptyCoTenant } from '@/lib/coTenants';

type Props = {
  items: CoTenant[];
  onChange: (next: CoTenant[]) => void;
  onSuggestedOccupantCount?: (suggestedTotal: number) => void;
};

export default function CoTenantsEditor({
  items,
  onChange,
  onSuggestedOccupantCount,
}: Props) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const handleAdd = () => {
    const next = [...items, createEmptyCoTenant()];
    onChange(next);
    onSuggestedOccupantCount?.(1 + next.length);
  };

  const handleRemove = (id: string) => {
    const next = items.filter((item) => item.id !== id);
    onChange(next);
    onSuggestedOccupantCount?.(1 + next.length);
  };

  const handlePatch = (id: string, patch: Partial<CoTenant>) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.headerRow}>
        <View style={styles.headerIcon}>
          <AppIcon name="people-outline" size={18} color={colors.primary} />
        </View>
        <View style={styles.headerCopy}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>Người ở cùng</Text>
            <View style={styles.optionalBadge}>
              <Text style={styles.optionalText}>Không bắt buộc</Text>
            </View>
            {items.length > 0 ? (
              <View style={styles.countBadge}>
                <Text style={styles.countText}>+{items.length} người</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.subtitle}>
            Phòng 2–3 người? Ghi thêm bạn cùng phòng (mọi ô đều tùy chọn — hỗ trợ khai báo tạm trú).
          </Text>
        </View>
      </View>

      <Button
        title="Thêm người ở cùng"
        variant="soft-primary"
        size="xs"
        onPress={handleAdd}
        icon={<AppIcon name="person-add-outline" size={15} color={colors.primaryDark} />}
        style={styles.addBtn}
      />

      {items.map((person, index) => (
        <View key={person.id} style={styles.personCard}>
          <View style={styles.personHeader}>
            <Text style={styles.personTitle}>Người ở cùng #{index + 1}</Text>
            <Pressable
              onPress={() => handleRemove(person.id)}
              accessibilityRole="button"
              accessibilityLabel={`Xóa người ở cùng #${index + 1}`}
              hitSlop={8}
              style={styles.removeBtn}
            >
              <AppIcon name="trash-outline" size={18} color={colors.danger} />
            </Pressable>
          </View>

          <Input
            label="Họ và tên (tùy chọn)"
            value={person.name || ''}
            onChangeText={(v) => handlePatch(person.id, { name: v })}
            placeholder="Ví dụ: Lê Minh Khoa"
            containerStyle={styles.compactInput}
          />
          <Input
            label="Số điện thoại (tùy chọn)"
            keyboardType="phone-pad"
            value={person.phone || ''}
            onChangeText={(v) => handlePatch(person.id, { phone: v })}
            placeholder="0908xxxxxx"
            containerStyle={styles.compactInput}
          />
          <Input
            label="CCCD / CMND tạm trú (tùy chọn)"
            keyboardType="numeric"
            value={person.idCard || ''}
            onChangeText={(v) => handlePatch(person.id, { idCard: v })}
            placeholder="12 chữ số"
            containerStyle={styles.compactInput}
          />
          <Input
            label="Quan hệ / Ghi chú (tùy chọn)"
            value={person.relationship || ''}
            onChangeText={(v) => handlePatch(person.id, { relationship: v })}
            placeholder="Bạn cùng phòng, vợ/chồng, anh/em..."
            containerStyle={styles.lastInput}
          />
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  wrapper: {
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primarySoftBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  title: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  optionalBadge: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  optionalText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  countBadge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  countText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  subtitle: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  addBtn: {
    alignSelf: 'flex-start',
  },
  personCard: {
    backgroundColor: colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  personHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  personTitle: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  removeBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactInput: {
    marginBottom: 10,
  },
  lastInput: {
    marginBottom: 0,
  },
});
