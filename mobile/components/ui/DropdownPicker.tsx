/**
 * TrọCare Mobile — Theme-Aware Dropdown Filter Pill + Animated Bottom Sheet (DS v3.0)
 * Delegates sheet rendering to unified `BottomSheetModal` so every dropdown glides
 * smoothly with exponential Reanimated transitions across iOS, Android, and Web.
 */

import React, { useState } from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import BottomSheetModal from '@/components/ui/BottomSheetModal';
import { PressableScale } from '@/components/ui/Motion';
import { useThemeColors } from '@/constants/Colors';
import { MotionTokens, Radius } from '@/constants/DesignSystem';
import Typography from '@/constants/Typography';

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  subtitle?: string;
  count?: number;
}

interface DropdownPickerProps<T extends string> {
  title: string;
  options: DropdownOption<T>[];
  value: T;
  onChange: (value: T) => void;
  icon?: AppIconName;
  defaultValue?: T;
  style?: StyleProp<ViewStyle>;
}

export default function DropdownPicker<T extends string>({
  title,
  options,
  value,
  onChange,
  icon,
  defaultValue,
  style,
}: DropdownPickerProps<T>) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value) ?? options[0];
  const isFiltered = defaultValue !== undefined ? value !== defaultValue : false;

  return (
    <>
      <PressableScale
        onPress={() => setOpen(true)}
        scaleTo={MotionTokens.pressScale.button}
        debounceMs={150}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${selected?.label || ''}`}
        style={[
          styles.trigger,
          {
            backgroundColor: isFiltered ? colors.surfaceMuted : colors.surface,
            borderColor: isFiltered ? colors.borderStrong : colors.border,
          },
          style,
        ]}
      >
        {icon ? (
          <AppIcon
            name={icon}
            size={14}
            color={isFiltered ? colors.textPrimary : colors.textSecondary}
          />
        ) : null}
        <Text
          style={[
            styles.triggerText,
            { color: colors.textPrimary },
          ]}
          numberOfLines={1}
        >
          {selected?.label || title}
        </Text>
        {typeof selected?.count === 'number' ? (
          <View
            style={[
              styles.countBadge,
              { backgroundColor: isFiltered ? colors.ctaBg : colors.surfaceMuted },
            ]}
          >
            <Text
              style={[
                styles.countText,
                { color: isFiltered ? colors.ctaText : colors.textSecondary },
              ]}
            >
              {selected.count}
            </Text>
          </View>
        ) : null}
        <AppIcon
          name="chevron-down"
          size={14}
          color={isFiltered ? colors.textPrimary : colors.textMuted}
        />
      </PressableScale>

      <BottomSheetModal
        visible={open}
        title={title}
        onClose={() => setOpen(false)}
        maxHeightPct="72%"
      >
        <View style={styles.listContent}>
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <TouchableOpacity
                key={opt.value}
                style={[
                  styles.optionRow,
                  { backgroundColor: active ? colors.surfaceMuted : colors.surface },
                ]}
                activeOpacity={0.74}
                onPress={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <View style={styles.optionCopy}>
                  <Text
                    style={[
                      styles.optionLabel,
                      {
                        color: colors.textPrimary,
                        fontFamily: active
                          ? Typography.fontFamily.semibold
                          : Typography.fontFamily.medium,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                  {opt.subtitle ? (
                    <Text style={[styles.optionSub, { color: colors.textMuted }]}>
                      {opt.subtitle}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.optionRight}>
                  {typeof opt.count === 'number' ? (
                    <View
                      style={[
                        styles.optCountPill,
                        { backgroundColor: active ? colors.surface : colors.surfaceMuted },
                      ]}
                    >
                      <Text
                        style={[
                          styles.optCountText,
                          { color: active ? colors.textPrimary : colors.textSecondary },
                        ]}
                      >
                        {opt.count}
                      </Text>
                    </View>
                  ) : null}
                  {active ? (
                    <AppIcon name="checkmark-circle" size={20} color={colors.textPrimary} />
                  ) : (
                    <View style={[styles.radioEmpty, { borderColor: colors.borderStrong }]} />
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomSheetModal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  triggerText: {
    flexShrink: 1,
    fontSize: 13,
    fontFamily: Typography.fontFamily.semibold,
  },
  countBadge: {
    minWidth: 19,
    height: 19,
    paddingHorizontal: 5,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
  },
  listContent: {
    gap: 6,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: Radius.md,
  },
  optionCopy: {
    flex: 1,
    minWidth: 0,
  },
  optionLabel: {
    fontSize: 14,
  },
  optionSub: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
  },
  optionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  optCountPill: {
    minWidth: 24,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optCountText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
  },
  radioEmpty: {
    width: 19,
    height: 19,
    borderRadius: 9.5,
    borderWidth: 1.5,
  },
});
