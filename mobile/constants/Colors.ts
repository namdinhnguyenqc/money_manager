/**
 * TrọCare Mobile Design System — Dual Light ("Xanh – Trắng") & Dark ("Xanh – Đêm Sâu")
 * Use `useThemeColors()` inside components for instant Light/Dark reactivity.
 * Default export `Colors` remains the Light palette for static StyleSheet fallback.
 */

import { useThemeStore } from '@/store/themeStore';

export const LIGHT_COLORS = {
  // ─── TrọCare Icon Brand Palette (Deep Navy #071633 · Royal Blue #0057FF · Aqua Teal #00C8B8 · Pearl Canvas #F3F7FC) ───
  primary: '#0057FF',
  primaryDark: '#0041C2',
  primaryDeep: '#071A3E',
  primaryLight: '#EBF2FF',
  primarySoft: '#EBF2FF',
  primarySoftStrong: '#D7E6FF',
  primarySoftBorder: '#BDD5FF',
  primaryAlpha20: 'rgba(0, 87, 255, 0.14)',
  primaryAlpha30: 'rgba(0, 87, 255, 0.22)',
  primaryAlpha50: 'rgba(0, 87, 255, 0.38)',
  ctaBg: '#071633',
  ctaText: '#FFFFFF',

  // Legacy aliases
  appleBlue: '#0057FF',
  appleBlueHover: '#0041C2',
  appleRed: '#E11D48',
  appleGreen: '#009E90',

  // ─── Brand-Harmonized Semantic Tones (Aqua Success · Rose Alert · Amber Notice) ───
  success: '#009E90',
  successDark: '#0F766E',
  successLight: '#E6FAF8',
  successBorder: '#B8F0E9',
  danger: '#E11D48',
  dangerDark: '#BE123C',
  dangerLight: '#FFF1F2',
  dangerBorder: '#FECDD3',
  warning: '#D97706',
  warningDark: '#B45309',
  warningLight: '#FFFBEB',
  warningBorder: '#FDE68A',
  zalo: '#0057FF',
  zaloSoft: '#EBF2FF',
  zaloBorder: '#BDD5FF',
  neutralAccent: '#64748B',
  neutralBar: '#CBD7E9',

  // ─── Deep Ocean Navy Brand Hero Surface ───
  blueHero: '#071633',
  blueHeroDeep: '#051026',
  blueHeroElevated: 'rgba(255, 255, 255, 0.12)',
  blueHeroBorder: 'rgba(0, 200, 184, 0.28)',
  blueHeroText: '#FFFFFF',
  blueHeroSubtle: '#CCFBF1',
  blueHeroMuted: 'rgba(224, 242, 254, 0.78)',
  blueHeroDivider: 'rgba(255, 255, 255, 0.14)',
  blueHeroAccent: '#16E0CC',
  blueHeroSuccess: '#5EEAD4',
  blueHeroWarning: '#FCD34D',
  blueHeroDanger: '#FDA4AF',

  // Legacy aliases
  navyHero: '#071633',
  navyHeroElevated: 'rgba(255, 255, 255, 0.12)',
  navyHeroBorder: 'rgba(0, 200, 184, 0.28)',
  navyHeroText: '#FFFFFF',
  navyHeroSubtle: '#BAE6FD',
  navyHeroMuted: 'rgba(224, 242, 254, 0.78)',
  navyHeroDivider: 'rgba(255, 255, 255, 0.14)',
  navyAccent: '#16E0CC',
  navySuccess: '#5EEAD4',
  navyWarning: '#FCD34D',

  // ─── Surfaces & Hairlines (Crisp Pearl Ice Canvas + Pure White Elevated Cards) ───
  background: '#F3F7FC',
  surface: '#FFFFFF',
  surfaceMuted: '#EAF0F8',
  inputBg: '#F3F7FC',
  overlay: 'rgba(7, 22, 51, 0.48)',
  border: '#E4ECF7',
  borderLight: '#EEF3FA',
  borderStrong: '#CBD7E9',

  // ─── Typography (Deep Brand Navy Ink & Cool Slate) ───
  textPrimary: '#071633',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textWhite: '#FFFFFF',

  // ─── Shadows ───
  shadowBento: 'rgba(7, 22, 51, 0.06)',
  shadowCard: 'rgba(7, 22, 51, 0.045)',

  // ─── Status Inline Indicators (Clean Brand-Tuned Semantic Pills) ───
  status: {
    vacant: { bg: '#F1F5F9', text: '#475569', border: '#E2E8F0' },
    occupied: { bg: '#E6FAF8', text: '#0F766E', border: '#B8F0E9' },
    maintenance: { bg: '#FFF7ED', text: '#C2410C', border: '#FED7AA' },
    reserved: { bg: '#ECFEFF', text: '#0E7490', border: '#A5F3FC' },
    expiringSoon: { bg: '#FFFBEB', text: '#B45309', border: '#FDE68A' },
    expired: { bg: '#FFF1F2', text: '#BE123C', border: '#FECDD3' },
    disabled: { bg: '#F1F5F9', text: '#94A3B8', border: '#E2E8F0' },

    paid: { bg: '#E6FAF8', text: '#0F766E', border: '#B8F0E9' },
    partial: { bg: '#FFFBEB', text: '#B45309', border: '#FDE68A' },
    sent: { bg: '#EBF2FF', text: '#0047CC', border: '#BDD5FF' },
    overdue: { bg: '#FFF1F2', text: '#BE123C', border: '#FECDD3' },
    draft: { bg: '#F1F5F9', text: '#64748B', border: '#E2E8F0' },
    carried_forward: { bg: '#F1F5F9', text: '#475569', border: '#E2E8F0' },
    merged: { bg: '#F1F5F9', text: '#475569', border: '#E2E8F0' },
    merged_paid: { bg: '#E6FAF8', text: '#0F766E', border: '#B8F0E9' },

    active: { bg: '#E6FAF8', text: '#0F766E', border: '#B8F0E9' },
    ended: { bg: '#F1F5F9', text: '#64748B', border: '#E2E8F0' },

    pending: { bg: '#FFFBEB', text: '#B45309', border: '#FDE68A' },
    holding: { bg: '#EBF2FF', text: '#0047CC', border: '#BDD5FF' },
    held: { bg: '#EBF2FF', text: '#0047CC', border: '#BDD5FF' },
    transferred: { bg: '#E6FAF8', text: '#0F766E', border: '#B8F0E9' },
    forfeited: { bg: '#FFF1F2', text: '#BE123C', border: '#FECDD3' },
    refunded: { bg: '#F1F5F9', text: '#64748B', border: '#E2E8F0' },
    cancelled: { bg: '#F1F5F9', text: '#94A3B8', border: '#E2E8F0' },
  },
} as const;

export const DARK_COLORS = {
  // ─── TrọCare Midnight Aqua Dark Palette (#060E1F Deep Navy · #16E0CC Aqua · #3B82F6 Electric Blue) ───
  primary: '#16E0CC',
  primaryDark: '#5EEAD4',
  primaryDeep: '#99F6E4',
  primaryLight: 'rgba(22, 224, 204, 0.14)',
  primarySoft: 'rgba(22, 224, 204, 0.13)',
  primarySoftStrong: 'rgba(22, 224, 204, 0.24)',
  primarySoftBorder: 'rgba(22, 224, 204, 0.30)',
  primaryAlpha20: 'rgba(22, 224, 204, 0.16)',
  primaryAlpha30: 'rgba(22, 224, 204, 0.26)',
  primaryAlpha50: 'rgba(22, 224, 204, 0.42)',
  ctaBg: '#16E0CC',
  ctaText: '#061430',

  appleBlue: '#3B82F6',
  appleBlueHover: '#60A5FA',
  appleRed: '#FB7185',
  appleGreen: '#16E0CC',

  // ─── Luminous Semantic Operations on Midnight Navy ───
  success: '#16E0CC',
  successDark: '#5EEAD4',
  successLight: 'rgba(22, 224, 204, 0.14)',
  successBorder: 'rgba(22, 224, 204, 0.28)',
  danger: '#FB7185',
  dangerDark: '#FDA4AF',
  dangerLight: 'rgba(244, 63, 94, 0.16)',
  dangerBorder: 'rgba(244, 63, 94, 0.30)',
  warning: '#FBBF24',
  warningDark: '#FDE68A',
  warningLight: 'rgba(251, 191, 36, 0.15)',
  warningBorder: 'rgba(251, 191, 36, 0.28)',
  zalo: '#38BDF8',
  zaloSoft: 'rgba(56, 189, 248, 0.15)',
  zaloBorder: 'rgba(56, 189, 248, 0.28)',
  neutralAccent: '#8DA0BE',
  neutralBar: '#2A3D61',

  // ─── Deep Midnight Aqua Hero ───
  blueHero: '#091A3A',
  blueHeroDeep: '#061026',
  blueHeroElevated: 'rgba(255, 255, 255, 0.08)',
  blueHeroBorder: 'rgba(22, 224, 204, 0.26)',
  blueHeroText: '#FFFFFF',
  blueHeroSubtle: '#99F6E4',
  blueHeroMuted: 'rgba(203, 213, 225, 0.80)',
  blueHeroDivider: 'rgba(255, 255, 255, 0.12)',
  blueHeroAccent: '#16E0CC',
  blueHeroSuccess: '#5EEAD4',
  blueHeroWarning: '#FDE68A',
  blueHeroDanger: '#FDA4AF',

  navyHero: '#091A3A',
  navyHeroElevated: 'rgba(255, 255, 255, 0.08)',
  navyHeroBorder: 'rgba(22, 224, 204, 0.26)',
  navyHeroText: '#FFFFFF',
  navyHeroSubtle: '#99F6E4',
  navyHeroMuted: 'rgba(203, 213, 225, 0.80)',
  navyHeroDivider: 'rgba(255, 255, 255, 0.12)',
  navyAccent: '#16E0CC',
  navySuccess: '#5EEAD4',
  navyWarning: '#FDE68A',

  // ─── Midnight Navy Dark Surfaces & Subtle Borders ───
  background: '#060E1F',
  surface: '#0E1930',
  surfaceMuted: '#152444',
  inputBg: '#0E1930',
  overlay: 'rgba(3, 8, 20, 0.80)',
  border: '#1B2D4E',
  borderLight: '#13213D',
  borderStrong: '#283F6B',

  // ─── Crisp Luminous Ink on Midnight Navy ───
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#8DA0BE',
  textWhite: '#FFFFFF',

  shadowBento: 'rgba(0, 0, 0, 0.45)',
  shadowCard: 'rgba(0, 0, 0, 0.35)',

  // ─── Status Capsule Badge Colors (Midnight Aqua Dark) ───
  status: {
    vacant: { bg: 'rgba(148, 163, 184, 0.14)', text: '#CBD5E1', border: 'rgba(148, 163, 184, 0.24)' },
    occupied: { bg: 'rgba(22, 224, 204, 0.15)', text: '#5EEAD4', border: 'rgba(22, 224, 204, 0.28)' },
    maintenance: { bg: 'rgba(251, 146, 60, 0.16)', text: '#FDBA74', border: 'rgba(251, 146, 60, 0.28)' },
    reserved: { bg: 'rgba(56, 189, 248, 0.16)', text: '#7DD3FC', border: 'rgba(56, 189, 248, 0.28)' },
    expiringSoon: { bg: 'rgba(251, 191, 36, 0.16)', text: '#FCD34D', border: 'rgba(251, 191, 36, 0.28)' },
    expired: { bg: 'rgba(244, 63, 94, 0.18)', text: '#FDA4AF', border: 'rgba(244, 63, 94, 0.32)' },
    disabled: { bg: '#13213D', text: '#64748B', border: '#1B2D4E' },

    paid: { bg: 'rgba(22, 224, 204, 0.15)', text: '#5EEAD4', border: 'rgba(22, 224, 204, 0.28)' },
    partial: { bg: 'rgba(251, 191, 36, 0.16)', text: '#FCD34D', border: 'rgba(251, 191, 36, 0.28)' },
    sent: { bg: 'rgba(59, 130, 246, 0.16)', text: '#93C5FD', border: 'rgba(59, 130, 246, 0.28)' },
    overdue: { bg: 'rgba(244, 63, 94, 0.18)', text: '#FDA4AF', border: 'rgba(244, 63, 94, 0.32)' },
    draft: { bg: 'rgba(148, 163, 184, 0.14)', text: '#94A3B8', border: 'rgba(148, 163, 184, 0.24)' },
    carried_forward: { bg: 'rgba(148, 163, 184, 0.14)', text: '#CBD5E1', border: 'rgba(148, 163, 184, 0.24)' },
    merged: { bg: 'rgba(148, 163, 184, 0.14)', text: '#CBD5E1', border: 'rgba(148, 163, 184, 0.24)' },
    merged_paid: { bg: 'rgba(22, 224, 204, 0.15)', text: '#5EEAD4', border: 'rgba(22, 224, 204, 0.28)' },

    active: { bg: 'rgba(22, 224, 204, 0.15)', text: '#5EEAD4', border: 'rgba(22, 224, 204, 0.28)' },
    ended: { bg: 'rgba(148, 163, 184, 0.14)', text: '#94A3B8', border: 'rgba(148, 163, 184, 0.24)' },

    pending: { bg: 'rgba(251, 191, 36, 0.16)', text: '#FCD34D', border: 'rgba(251, 191, 36, 0.28)' },
    holding: { bg: 'rgba(59, 130, 246, 0.16)', text: '#93C5FD', border: 'rgba(59, 130, 246, 0.28)' },
    held: { bg: 'rgba(59, 130, 246, 0.16)', text: '#93C5FD', border: 'rgba(59, 130, 246, 0.28)' },
    transferred: { bg: 'rgba(22, 224, 204, 0.15)', text: '#5EEAD4', border: 'rgba(22, 224, 204, 0.28)' },
    forfeited: { bg: 'rgba(244, 63, 94, 0.18)', text: '#FDA4AF', border: 'rgba(244, 63, 94, 0.32)' },
    refunded: { bg: 'rgba(148, 163, 184, 0.14)', text: '#94A3B8', border: 'rgba(148, 163, 184, 0.24)' },
    cancelled: { bg: '#13213D', text: '#64748B', border: '#1B2D4E' },
  },
} as const;

export type ThemePalette = typeof LIGHT_COLORS | typeof DARK_COLORS;

export function getThemeColors(isDark: boolean): ThemePalette {
  return isDark ? DARK_COLORS : LIGHT_COLORS;
}

export function useThemeColors(): ThemePalette {
  const isDark = useThemeStore((s) => s.isDark);
  return isDark ? DARK_COLORS : LIGHT_COLORS;
}

export default LIGHT_COLORS;
