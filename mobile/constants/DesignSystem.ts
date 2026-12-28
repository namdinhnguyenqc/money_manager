/**
 * TrọCare Mobile — Canonical Design System Tokens (v3.0)
 * Single source of truth for spacing, radii, semantic z-index, surface elevation,
 * and exponential fintech motion curves (no bounce/elastic, honors reduced motion).
 */

import { Platform, type ViewStyle } from 'react-native';
import { Easing } from 'react-native-reanimated';

export const Spacing = {
  xxs: 4,
  xs: 6,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
} as const;

export const Radius = {
  xs: 8,
  sm: 10,
  md: 12,
  control: 14,
  card: 16,
  sheet: 24,
  pill: 999,
} as const;

/** Semantic z-index ladder (replaces arbitrary 999 / 9999 values) */
export const ZIndex = {
  base: 0,
  sticky: 20,
  dropdown: 40,
  transitionBar: 60,
  modalBackdrop: 80,
  modal: 90,
  toast: 100,
} as const;

/** Product-grade exponential ease-out curves & restraint timings (100–260ms) */
export const MotionTokens = {
  duration: {
    press: 90,
    release: 135,
    fast: 150,
    normal: 200,
    sheet: 250,
    staggerStep: 28,
    staggerCap: 6,
  },
  easing: {
    outQuart: Easing.bezier(0.25, 1, 0.5, 1),
    outExpo: Easing.bezier(0.16, 1, 0.3, 1),
    inOutQuad: Easing.inOut(Easing.quad),
  },
  pressScale: {
    button: 0.975,
    card: 0.985,
    tile: 0.96,
  },
} as const;

/**
 * Unified subtle card elevation helper (replaces duplicated `getCardShadow` blocks).
 * Restraint rule: never exceeds 8px soft blur in Light Mode; clean border-only in Dark Mode.
 */
export function getSurfaceShadow(isDark: boolean): ViewStyle {
  if (isDark) return {};
  return (
    Platform.select<ViewStyle>({
      web: { boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)' } as any,
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.035,
        shadowRadius: 4,
      },
      android: { elevation: 0.5 },
    }) ?? {}
  );
}

/** Elevated shadow specifically for floating docks & sticky footers */
export function getFloatingShadow(isDark: boolean): ViewStyle {
  if (isDark) {
    return (
      Platform.select<ViewStyle>({
        web: { boxShadow: '0 4px 12px rgba(0, 0, 0, 0.34)' } as any,
        ios: {
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.28,
          shadowRadius: 8,
        },
        android: { elevation: 3 },
      }) ?? {}
    );
  }
  return (
    Platform.select<ViewStyle>({
      web: { boxShadow: '0 2px 6px rgba(15, 23, 42, 0.05)' } as any,
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: { elevation: 1 },
    }) ?? {}
  );
}
