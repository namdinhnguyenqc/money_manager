/**
 * TrọCare Mobile Design System — Typography Tokens
 * Mirrors web-admin's crisp Inter font grammar (400 / 500 / 600 for UI,
 * 700 reserved for hero money & page titles) with tabular-nums alignment.
 */

const Typography = {
  // ─── Font Families ───
  fontFamily: {
    regular: 'Inter_400Regular',
    medium: 'Inter_500Medium',
    semibold: 'Inter_600SemiBold',
    bold: 'Inter_700Bold',
    extrabold: 'Inter_700Bold', // Normalized away from muddy ExtraBold for Vietnamese diacritics
  },

  // ─── Font Sizes ───
  size: {
    xs: 11,
    sm: 12,
    base: 14,
    md: 16,
    lg: 18,
    xl: 20,
    '2xl': 24,
    '3xl': 28,
  },

  // ─── Line Heights ───
  lineHeight: {
    tight: 1.2,
    normal: 1.45,
    relaxed: 1.65,
  },

  // ─── Letter Spacing ───
  letterSpacing: {
    tight: -0.4,
    normal: -0.15,
    wide: 0.4,
  },

  // ─── Tabular Numbers Helper ───
  tabularNums: {
    fontVariant: ['tabular-nums'] as ('tabular-nums')[],
  },

  // ─── Pre-composed Styles ───
  h1: {
    fontSize: 26,
    fontFamily: 'Inter_700Bold',
    letterSpacing: -0.4,
    lineHeight: 32,
  },
  h2: {
    fontSize: 22,
    fontFamily: 'Inter_700Bold',
    letterSpacing: -0.3,
    lineHeight: 28,
  },
  h3: {
    fontSize: 17,
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: -0.2,
    lineHeight: 23,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: -0.2,
    lineHeight: 22,
  },
  moneyHero: {
    fontSize: 28,
    fontFamily: 'Inter_700Bold',
    letterSpacing: -0.4,
    lineHeight: 34,
    fontVariant: ['tabular-nums'] as ('tabular-nums')[],
  },
  money: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: -0.2,
    lineHeight: 22,
    fontVariant: ['tabular-nums'] as ('tabular-nums')[],
  },
  body: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    letterSpacing: -0.1,
    lineHeight: 20,
  },
  bodyMedium: {
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
    letterSpacing: -0.1,
    lineHeight: 20,
  },
  caption: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    letterSpacing: 0,
    lineHeight: 16,
  },
  captionMedium: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    letterSpacing: 0,
    lineHeight: 16,
  },
  label: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: 0.2,
    lineHeight: 16,
  },
} as const;

export default Typography;
