/**
 * TrọCare Mobile — Real Mercury iOS Visual Charts
 * 1. CashflowAreaChart: Smooth cubic-bezier SVG gradient area curve (zero heavy gridlines,
 *    interactive scrub points, subtle inline range tabs — signature Mercury Home visual).
 * 2. DonutChart: Crisp 360° SVG ring with refined thin-to-medium numerals.
 */

import React, { useMemo, useState } from 'react';
import {
  LayoutChangeEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import { formatMoney } from '@/lib/rentalOps';

export type DonutSegment = {
  value: number;
  color: string;
};

export interface DonutChartProps {
  size?: number;
  strokeWidth?: number;
  segments: DonutSegment[];
  centerValue: string;
  centerLabel?: string;
  compactCenter?: boolean;
}

export function DonutChart({
  size = 104,
  strokeWidth = 9,
  segments,
  centerValue,
  centerLabel,
  compactCenter = false,
}: DonutChartProps) {
  const colors = useThemeColors();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, seg) => sum + Math.max(0, Number(seg.value || 0)), 0);

  let cumulative = 0;
  const rendered = segments
    .map((seg, index) => {
      const val = Math.max(0, Number(seg.value || 0));
      if (total <= 0 || val <= 0) return null;
      const fraction = val / total;
      const strokeLength = fraction * circumference;
      const offset = -cumulative * circumference;
      cumulative += fraction;
      return (
        <Circle
          key={index}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={seg.color}
          strokeWidth={strokeWidth}
          strokeDasharray={`${strokeLength} ${circumference}`}
          strokeDashoffset={offset}
          strokeLinecap="butt"
        />
      );
    })
    .filter(Boolean);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colors.border}
          strokeWidth={strokeWidth}
        />
        {rendered}
      </Svg>
      <View style={styles.donutCenter} pointerEvents="none">
        <Text
          style={[
            compactCenter ? styles.donutValCompact : styles.donutVal,
            { color: colors.textPrimary },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
        >
          {centerValue}
        </Text>
        {centerLabel ? (
          <Text style={[styles.donutSub, { color: colors.textMuted }]} numberOfLines={1}>
            {centerLabel}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export type CashflowPoint = {
  month: number;
  year: number;
  income: number;
  expense: number;
  profit?: number;
};

export interface CashflowAreaChartProps {
  months: CashflowPoint[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  range: '3' | '6' | '12';
  onRangeChange: (next: '3' | '6' | '12') => void;
}

function compactShort(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(abs / 1_000_000_000).toFixed(1).replace('.0', '').replace('.', ',')} tỷ`;
  if (abs >= 1_000_000) return `${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1).replace('.0', '').replace('.', ',')} tr`;
  if (abs >= 1_000) return `${Math.round(abs / 1_000)}k`;
  return String(Math.round(abs));
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

/**
 * Signature Mercury Smooth Gradient Area Curve (embedded right below the unboxed Home Balance).
 */
export function CashflowAreaChart({
  months,
  selectedIndex,
  onSelectIndex,
  range,
  onRangeChange,
}: CashflowAreaChartProps) {
  const colors = useThemeColors();
  const s = useMemo(() => createAreaStyles(colors), [colors]);
  const [width, setWidth] = useState(340);

  const height = 112;
  const padX = 10;
  const padTop = 14;
  const padBottom = 10;

  const safeIndex = Math.min(Math.max(0, selectedIndex), Math.max(0, months.length - 1));
  const active = months[safeIndex];
  const activeProfit = active ? Number(active.income || 0) - Number(active.expense || 0) : 0;

  const values = useMemo(
    () => months.map((m) => Math.max(0, Number(m.income || 0) - Number(m.expense || 0))),
    [months],
  );
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const span = Math.max(maxVal - minVal, 1);

  const points = useMemo(() => {
    if (months.length === 0) return [];
    const usableW = Math.max(10, width - padX * 2);
    const usableH = height - padTop - padBottom;
    return values.map((val, idx) => {
      const x = months.length === 1 ? width / 2 : padX + (idx / (months.length - 1)) * usableW;
      const norm = (val - minVal) / span;
      const y = padTop + (1 - norm) * usableH;
      return { x, y };
    });
  }, [height, minVal, months.length, span, values, width]);

  const linePath = useMemo(() => buildSmoothPath(points), [points]);
  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const first = points[0];
    const last = points[points.length - 1];
    return `${linePath} L ${last.x.toFixed(1)} ${height} L ${first.x.toFixed(1)} ${height} Z`;
  }, [height, linePath, points]);

  const activePoint = points[safeIndex];

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 40 && Math.abs(w - width) > 2) setWidth(w);
  };

  return (
    <View style={s.wrap}>
      {/* Interactive Scrub Header: Selected Month Readout + Quiet Inline Range Switcher */}
      <View style={s.topRow}>
        {active ? (
          <View style={s.readout}>
            <Text style={s.readoutPeriod}>T{active.month}/{active.year}</Text>
            <Text style={s.readoutDot}>·</Text>
            <Text style={s.readoutMetric}>
              Thu <Text style={s.readoutVal}>{compactShort(active.income)}</Text>
            </Text>
            <Text style={s.readoutDot}>·</Text>
            <Text style={s.readoutMetric}>
              Chi <Text style={s.readoutVal}>{compactShort(active.expense)}</Text>
            </Text>
          </View>
        ) : (
          <View />
        )}

        <View style={s.rangeTabs}>
          {(['3', '6', '12'] as const).map((r) => {
            const isActive = range === r;
            return (
              <TouchableOpacity
                key={r}
                onPress={() => onRangeChange(r)}
                style={[s.rangePill, isActive && s.rangePillActive]}
                activeOpacity={0.72}
                accessibilityRole="button"
                accessibilityLabel={`Xem ${r} tháng`}
              >
                <Text style={[s.rangeText, isActive && s.rangeTextActive]}>{r}T</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Smooth Gradient Area SVG Canvas (Zero Heavy Gridlines, Pure Air) */}
      <View style={[s.svgBox, { height }]} onLayout={handleLayout}>
        {points.length > 0 ? (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="mercuryAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.primary} stopOpacity="0.22" />
                <Stop offset="0.72" stopColor={colors.primary} stopOpacity="0.04" />
                <Stop offset="1" stopColor={colors.primary} stopOpacity="0" />
              </LinearGradient>
              <LinearGradient id="mercuryLineGrad" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={colors.textPrimary} stopOpacity="0.88" />
                <Stop offset="1" stopColor={colors.primary} stopOpacity="1" />
              </LinearGradient>
            </Defs>

            {/* Area Fill */}
            <Path d={areaPath} fill="url(#mercuryAreaGrad)" />

            {/* Subtle Vertical Scrub Hairline on Selected Month */}
            {activePoint ? (
              <Line
                x1={activePoint.x}
                y1={padTop}
                x2={activePoint.x}
                y2={height - 2}
                stroke={colors.textPrimary}
                strokeOpacity={0.22}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ) : null}

            {/* Smooth Gradient Curve */}
            <Path
              d={linePath}
              fill="none"
              stroke="url(#mercuryLineGrad)"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Glowing Active Point Halo */}
            {activePoint ? (
              <>
                <Circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r={7}
                  fill={colors.primary}
                  fillOpacity={0.16}
                />
                <Circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r={4}
                  fill={colors.primary}
                  stroke={colors.surface}
                  strokeWidth={2}
                />
              </>
            ) : null}
          </Svg>
        ) : null}

        {/* Invisible Full-Height Touch Columns so Tapping Any Part of the Curve Scrubs Smoothly */}
        <View style={s.touchOverlay}>
          {months.map((m, idx) => (
            <TouchableOpacity
              key={`${m.year}-${m.month}`}
              style={s.touchCol}
              onPress={() => onSelectIndex(idx)}
              activeOpacity={1}
              accessibilityRole="button"
              accessibilityLabel={`Tháng ${m.month}/${m.year}: Lãi ${formatMoney(Number(m.income || 0) - Number(m.expense || 0))}`}
            />
          ))}
        </View>
      </View>

      {/* Clean Minimal X-Axis Month Labels */}
      <View style={s.axisRow}>
        {months.map((m, idx) => {
          const isSelected = idx === safeIndex;
          const showLabel = months.length <= 6 || idx === 0 || idx === months.length - 1 || idx % 2 === 1 || isSelected;
          return (
            <TouchableOpacity
              key={`${m.year}-${m.month}`}
              style={s.axisBtn}
              onPress={() => onSelectIndex(idx)}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  s.axisLabel,
                  isSelected && s.axisLabelActive,
                  !showLabel && { opacity: 0 },
                ]}
              >
                T{m.month}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {active && activeProfit < 0 ? (
        <Text style={s.negNote}>
          Tháng {active.month}: chi vượt thu {formatMoney(Math.abs(activeProfit))}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  donutCenter: {
    position: 'absolute',
    inset: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  donutVal: {
    fontSize: 17,
    lineHeight: 21,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
  },
  donutValCompact: {
    fontSize: 13.5,
    lineHeight: 17,
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.25,
  },
  donutSub: {
    marginTop: 1,
    fontSize: 10.5,
    fontFamily: Typography.fontFamily.regular,
  },
});

const createAreaStyles = (colors: ThemePalette) =>
  StyleSheet.create({
    wrap: { marginTop: 6 },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 4,
    },
    readout: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      flexShrink: 1,
    },
    readoutPeriod: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    readoutDot: {
      fontSize: 12,
      color: colors.textMuted,
    },
    readoutMetric: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    readoutVal: {
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    rangeTabs: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    rangePill: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 7,
    },
    rangePillActive: {
      backgroundColor: colors.surfaceMuted,
    },
    rangeText: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textMuted,
    },
    rangeTextActive: {
      color: colors.textPrimary,
      fontFamily: Typography.fontFamily.semibold,
    },
    svgBox: {
      position: 'relative',
      width: '100%',
    },
    touchOverlay: {
      position: 'absolute',
      inset: 0,
      flexDirection: 'row',
    },
    touchCol: {
      flex: 1,
      height: '100%',
    },
    axisRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 4,
    },
    axisBtn: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 2,
    },
    axisLabel: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    axisLabelActive: {
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
    },
    negNote: {
      marginTop: 4,
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.danger,
    },
  });
