/**
 * TrọCare Mobile — Theme-Aware Filter Chips (Light & Dark Mode)
 */

import React from 'react';
import { Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useThemeColors } from '@/constants/Colors';
import Typography from '@/constants/Typography';

export type FilterChipOption<T extends string = string> = {
  value: T;
  label: string;
  count?: number;
};

interface FilterChipsProps<T extends string> {
  options: FilterChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}

export default function FilterChips<T extends string>({
  options,
  value,
  onChange,
  style,
}: FilterChipsProps<T>) {
  const colors = useThemeColors();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.row, style]}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => onChange(opt.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: active ? colors.primary : colors.surface,
                borderColor: active ? colors.primary : colors.border,
              },
              pressed && { opacity: 0.86 },
            ]}
          >
            <Text
              style={[
                styles.label,
                {
                  color: active ? colors.textWhite : colors.textSecondary,
                  fontFamily: active
                    ? Typography.fontFamily.semibold
                    : Typography.fontFamily.medium,
                },
              ]}
            >
              {opt.label}
            </Text>
            {typeof opt.count === 'number' ? (
              <View
                style={[
                  styles.countPill,
                  {
                    backgroundColor: active ? 'rgba(255, 255, 255, 0.24)' : colors.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.countText,
                    { color: active ? colors.textWhite : colors.textSecondary },
                  ]}
                >
                  {opt.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    gap: 6,
  },
  label: { fontSize: 12.5 },
  countPill: {
    minWidth: 19,
    height: 19,
    paddingHorizontal: 5,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
  },
});
