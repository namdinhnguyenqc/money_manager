/**
 * TrọCare Mobile — Standardized System Error Modal & React ErrorBoundary
 * Provides one calm, consistent popup for offline/network/timeout/5xx/429/403/crash states
 * with deduplication (×N), 3s dismiss cooldown, collapsible technical details, and clipboard copy.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import {
  SystemErrorKind,
  SystemErrorPayload,
  subscribeSystemError,
} from '@/lib/systemError';

type ErrorMeta = {
  eyebrow: string;
  icon: AppIconName;
  tint: string;
  softBg: string;
  border: string;
};

function getKindMeta(colors: ThemePalette): Record<SystemErrorKind, ErrorMeta> {
  return {
    offline: {
      eyebrow: 'NGOẠI TUYẾN',
      icon: 'cloud-offline-outline',
      tint: colors.warningDark,
      softBg: colors.warningLight,
      border: colors.warningBorder,
    },
    network: {
      eyebrow: 'LỖI KẾT NỐI',
      icon: 'wifi-outline',
      tint: colors.warningDark,
      softBg: colors.warningLight,
      border: colors.warningBorder,
    },
    timeout: {
      eyebrow: 'QUÁ THỜI GIAN CHỜ',
      icon: 'time-outline',
      tint: colors.warningDark,
      softBg: colors.warningLight,
      border: colors.warningBorder,
    },
    server: {
      eyebrow: 'SỰ CỐ MÁY CHỦ',
      icon: 'server-outline',
      tint: colors.dangerDark,
      softBg: colors.dangerLight,
      border: colors.dangerBorder,
    },
    rate_limit: {
      eyebrow: 'GIỚI HẠN TẦN SUẤT',
      icon: 'speedometer-outline',
      tint: colors.warningDark,
      softBg: colors.warningLight,
      border: colors.warningBorder,
    },
    forbidden: {
      eyebrow: 'QUYỀN TRUY CẬP',
      icon: 'shield-outline',
      tint: colors.dangerDark,
      softBg: colors.dangerLight,
      border: colors.dangerBorder,
    },
    runtime: {
      eyebrow: 'LỖI ỨNG DỤNG',
      icon: 'alert-circle-outline',
      tint: colors.dangerDark,
      softBg: colors.dangerLight,
      border: colors.dangerBorder,
    },
  };
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return iso;
  }
}

export function SystemErrorDialog({
  error,
  occurrences = 1,
  onClose,
  onRetry,
}: {
  error: SystemErrorPayload | null;
  occurrences?: number;
  onClose: () => void;
  onRetry?: () => void;
}) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [showTech, setShowTech] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setShowTech(false);
    setCopied(false);
  }, [error?.code, error?.timestamp]);

  if (!error) return null;
  const kindMeta = getKindMeta(colors);
  const meta = kindMeta[error.kind] || kindMeta.server;

  const copyDiagnostic = async () => {
    const lines = [
      `TrọCare Mobile Error`,
      `Code: ${error.code}`,
      error.status ? `Status: ${error.status}` : null,
      error.endpoint ? `API: ${error.endpoint}` : null,
      `Time: ${error.timestamp}`,
      error.detail ? `Detail: ${error.detail}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    await Clipboard.setStringAsync(lines).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={error.fatal ? undefined : onClose}>
        <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={[styles.iconBox, { backgroundColor: meta.softBg, borderColor: meta.border }]}>
              <AppIcon name={meta.icon} size={22} color={meta.tint} />
            </View>
            <View style={styles.headerCopy}>
              <View style={styles.metaRow}>
                <Text style={[styles.eyebrow, { color: meta.tint }]}>{meta.eyebrow}</Text>
                <View style={styles.codeBadge}>
                  <Text style={styles.codeText}>{error.code}</Text>
                </View>
                {occurrences > 1 ? (
                  <View style={styles.countBadge}>
                    <Text style={styles.countText}>×{occurrences}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.title}>{error.title}</Text>
            </View>
            {!error.fatal ? (
              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Đóng thông báo lỗi"
                style={styles.closeIconBtn}
              >
                <AppIcon name="close" size={20} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <Text style={styles.message}>{error.message}</Text>

          {/* Collapsible technical details */}
          <View style={styles.techBox}>
            <Pressable
              onPress={() => setShowTech((v) => !v)}
              accessibilityRole="button"
              style={styles.techToggle}
            >
              <Text style={styles.techToggleText}>Chi tiết kỹ thuật</Text>
              <AppIcon                name={showTech ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={colors.textMuted}
              />
            </Pressable>
            {showTech ? (
              <View style={styles.techContent}>
                <View style={styles.techRow}>
                  <Text style={styles.techLabel}>Mã lỗi</Text>
                  <Text style={styles.techValue}>{error.code}</Text>
                </View>
                {error.endpoint ? (
                  <View style={styles.techRow}>
                    <Text style={styles.techLabel}>API</Text>
                    <Text style={styles.techValue} numberOfLines={2}>
                      {error.endpoint}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.techRow}>
                  <Text style={styles.techLabel}>Thời gian</Text>
                  <Text style={styles.techValue}>{formatTime(error.timestamp)}</Text>
                </View>
                {error.detail ? (
                  <Text style={styles.techDetailText} numberOfLines={4}>
                    {error.detail}
                  </Text>
                ) : null}
                <Pressable onPress={copyDiagnostic} style={styles.copyBtn} accessibilityRole="button">
                  <AppIcon                    name={copied ? 'checkmark-outline' : 'copy-outline'}
                    size={15}
                    color={copied ? colors.successDark : colors.textSecondary}
                  />
                  <Text style={[styles.copyBtnText, copied && { color: colors.successDark }]}>
                    {copied ? 'Đã sao chép mã lỗi' : 'Sao chép mã lỗi'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          {/* Actions */}
          <View style={styles.actionsRow}>
            {!error.fatal ? (
              <Button title="Đóng" variant="outline" size="sm" onPress={onClose} style={styles.actionFlex} />
            ) : null}
            <Button
              title={error.fatal ? 'Khôi phục màn hình' : 'Thử lại'}
              variant="primary"
              size="sm"
              onPress={onRetry || onClose}
              style={styles.actionFlex}
              icon={<AppIcon name="refresh-outline" size={16} color={colors.textWhite} />}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function SystemErrorProvider({ children }: { children: React.ReactNode }) {
  const [activeError, setActiveError] = useState<SystemErrorPayload | null>(null);
  const [occurrences, setOccurrences] = useState(1);
  const lastDismissedRef = useRef<{ code: string; at: number } | null>(null);

  useEffect(() => {
    return subscribeSystemError((incoming) => {
      const now = Date.now();
      const dismissed = lastDismissedRef.current;
      if (dismissed && dismissed.code === incoming.code && now - dismissed.at < 3500) {
        return;
      }
      setActiveError((prev) => {
        if (prev && prev.code === incoming.code && prev.kind === incoming.kind) {
          setOccurrences((c) => c + 1);
          return { ...incoming, detail: incoming.detail || prev.detail };
        }
        setOccurrences(1);
        return incoming;
      });
    });
  }, []);

  const handleClose = useCallback(() => {
    setActiveError((prev) => {
      if (prev) {
        lastDismissedRef.current = { code: prev.code, at: Date.now() };
      }
      return null;
    });
    setOccurrences(1);
  }, []);

  return (
    <>
      {children}
      <SystemErrorDialog
        error={activeError}
        occurrences={occurrences}
        onClose={handleClose}
        onRetry={handleClose}
      />
    </>
  );
}

type BoundaryState = {
  error: SystemErrorPayload | null;
};

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  BoundaryState
> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      error: {
        kind: 'runtime',
        title: 'Ứng dụng vừa gặp sự cố hiển thị',
        message:
          'Một thành phần giao diện gặp lỗi ngoài dự kiến. Dữ liệu của bạn vẫn an toàn — hãy nhấn Khôi phục màn hình để tiếp tục.',
        code: 'ERR_UI_CRASH',
        detail: error?.message || String(error),
        timestamp: new Date().toISOString(),
        fatal: true,
      },
    };
  }

  componentDidCatch(error: Error) {
    console.error('[AppErrorBoundary] Uncaught render error:', error);
  }

  render() {
    if (this.state.error) {
      const isDark = useThemeStore.getState().isDark;
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: isDark ? '#0B1220' : '#F3F7FD' }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}>
            <SystemErrorDialog
              error={this.state.error}
              onClose={() => this.setState({ error: null })}
              onRetry={() => this.setState({ error: null })}
            />
          </ScrollView>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  eyebrow: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    letterSpacing: 0.4,
  },
  codeBadge: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  codeText: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
  },
  countBadge: {
    backgroundColor: colors.dangerLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  countText: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.dangerDark,
    fontVariant: ['tabular-nums'],
  },
  title: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
    lineHeight: 22,
  },
  closeIconBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -4,
    marginRight: -6,
  },
  message: {
    marginTop: 12,
    fontSize: 14,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  techBox: {
    marginTop: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  techToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  techToggleText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  techContent: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    padding: 12,
    gap: 6,
  },
  techRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  techLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  techValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  techDetailText: {
    marginTop: 4,
    fontSize: 11,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    lineHeight: 16,
  },
  copyBtn: {
    marginTop: 6,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  copyBtnText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  actionsRow: {
    marginTop: 18,
    flexDirection: 'row',
    gap: 10,
  },
  actionFlex: {
    flex: 1,
  },
});
