/**
 * TrọCare Mobile — High-Scanability VietQR Payment Card + Tap-to-Zoom Modal
 * - Automatically converts VietQR `compact2`/`compact` poster URLs to full-bleed `qr_only`
 *   so 96% of the square frame is crisp, scannable QR modules (never squished by tiny poster text)
 * - Keeps custom static QR URLs untouched, and falls back gracefully if `qr_only` errors
 * - Always renders crisp white printable surface (#FFFFFF) so Zalo receipt exports scan reliably
 * - Tap QR to open a giant 300×300 high-contrast fullscreen modal for in-person scanning
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LIGHT_COLORS } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import AppIcon from '@/components/ui/AppIcon';
import { formatMoney } from '@/lib/rentalOps';

export function toHighDensityVietQrUrl(url?: string | null): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (!/img\.vietqr\.io\/image\//i.test(raw)) return raw;
  return raw.replace(/-(compact2|compact|print)\.(png|jpg|jpeg|svg)(\?|$)/i, '-qr_only.$2$3');
}

export type VietQrCardProps = {
  title?: string;
  amount: number;
  qrUrl?: string | null;
  bankLabel?: string;
  accountNo?: string;
  accountName?: string;
  transferContent?: string;
  helperNote?: string;
  liveStatusText?: string;
  qrSize?: number;
  onCopy?: (label: string, value: string) => void;
};

export default function VietQrCard({
  title = 'Chuyển khoản',
  amount,
  qrUrl,
  bankLabel,
  accountNo,
  accountName,
  transferContent,
  helperNote,
  liveStatusText,
  qrSize = 232,
  onCopy,
}: VietQrCardProps) {
  const optimizedUrl = useMemo(() => toHighDensityVietQrUrl(qrUrl), [qrUrl]);
  const [useFallbackRaw, setUseFallbackRaw] = useState(false);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [hasError, setHasError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);

  const activeSrc = useFallbackRaw ? String(qrUrl || '').trim() : optimizedUrl;

  useEffect(() => {
    setUseFallbackRaw(false);
    setHasError(false);
  }, [qrUrl]);

  useEffect(() => {
    if (!activeSrc || loadedSrc === activeSrc || hasError) return;
    const timer = setTimeout(() => {
      setLoadedSrc(activeSrc);
    }, 1200);
    return () => clearTimeout(timer);
  }, [activeSrc, loadedSrc, hasError, retryKey]);

  const handleImageError = () => {
    if (!useFallbackRaw && qrUrl && optimizedUrl !== qrUrl) {
      setUseFallbackRaw(true);
      setLoadedSrc(null);
      return;
    }
    setLoadedSrc(activeSrc);
    setHasError(true);
  };

  const hasAccountInfo = Boolean(bankLabel || accountNo || accountName || transferContent);

  return (
    <View style={styles.card}>
      {/* Header row: VietQR title + bold amount */}
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <View style={styles.vietqrBadge}>
            <Text style={styles.vietqrBadgeText}>VIETQR</Text>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {amount > 0 ? (
          <Text style={[styles.amount, Typography.tabularNums]}>{formatMoney(amount)}</Text>
        ) : null}
      </View>

      {/* Large Crisp QR Box (Tap to Zoom Fullscreen) */}
      {activeSrc && !hasError ? (
        <TouchableOpacity
          style={styles.qrFrameBtn}
          onPress={() => setZoomOpen(true)}
          activeOpacity={0.88}
          accessibilityRole="button"
          accessibilityLabel="Phóng to mã VietQR"
        >
          <View style={[styles.qrCanvas, { width: qrSize + 20, height: qrSize + 20 }]}>
            {loadedSrc !== activeSrc ? (
              <View style={styles.loadingLayer}>
                <ActivityIndicator size="small" color={LIGHT_COLORS.primary} />
                <Text style={styles.loadingText}>Đang tải mã QR...</Text>
              </View>
            ) : null}
            <Image
              key={`${activeSrc}-${retryKey}`}
              source={{ uri: activeSrc }}
              style={[styles.qrImg, { width: qrSize, height: qrSize }]}
              resizeMode="contain"
              onLoad={() => {
                setLoadedSrc(activeSrc);
                setHasError(false);
              }}
              onLoadEnd={() => setLoadedSrc(activeSrc)}
              onError={handleImageError}
            />
          </View>
          <View style={styles.zoomHintRow}>
            <AppIcon name="scan-outline" size={13} color={LIGHT_COLORS.primaryDark} />
            <Text style={styles.zoomHintText}>Chạm vào mã QR để phóng to cho khách quét</Text>
          </View>
        </TouchableOpacity>
      ) : activeSrc && hasError ? (
        <View style={styles.missingBox}>
          <AppIcon name="cloud-offline-outline" size={20} color={LIGHT_COLORS.warningDark} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.missingText}>
              Chưa tải được ảnh VietQR. Bạn vẫn có thể sao chép số tài khoản và nội dung CK bên dưới.
            </Text>
            <Pressable
              onPress={() => {
                setHasError(false);
                setLoadedSrc(null);
                setRetryKey((k) => k + 1);
              }}
            >
              <Text style={styles.retryLink}>Thử tải lại mã QR →</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.missingBox}>
          <AppIcon name="alert-circle-outline" size={20} color={LIGHT_COLORS.warningDark} />
          <Text style={styles.missingText}>
            Chưa cấu hình tài khoản ngân hàng / SePay. Vào Tiện ích → Thanh toán & Tự động để bật mã VietQR.
          </Text>
        </View>
      )}

      {helperNote ? <Text style={styles.helperNote}>{helperNote}</Text> : null}

      {/* Clean Bank Transfer Details with 1-Tap Copy */}
      {hasAccountInfo ? (
        <View style={styles.bankBox}>
          {bankLabel ? (
            <View style={styles.bankRow}>
              <Text style={styles.bankLabel}>Ngân hàng</Text>
              <Text style={styles.bankVal}>{bankLabel}</Text>
            </View>
          ) : null}
          {accountNo ? (
            <View style={styles.bankRow}>
              <Text style={styles.bankLabel}>Số tài khoản</Text>
              <Pressable
                onPress={() => onCopy?.('số tài khoản', accountNo)}
                style={styles.copyInline}
                hitSlop={6}
              >
                <Text style={[styles.bankVal, Typography.tabularNums]}>{accountNo}</Text>
                {onCopy ? <AppIcon name="copy-outline" size={14} color={LIGHT_COLORS.primary} /> : null}
              </Pressable>
            </View>
          ) : null}
          {accountName ? (
            <View style={styles.bankRow}>
              <Text style={styles.bankLabel}>Chủ tài khoản</Text>
              <Text style={styles.bankVal} numberOfLines={1}>
                {accountName}
              </Text>
            </View>
          ) : null}
          {transferContent ? (
            <View style={styles.bankRow}>
              <Text style={styles.bankLabel}>Nội dung CK</Text>
              <Pressable
                onPress={() => onCopy?.('nội dung chuyển khoản', transferContent)}
                style={styles.copyInline}
                hitSlop={6}
              >
                <Text style={styles.codeInline}>{transferContent}</Text>
                {onCopy ? <AppIcon name="copy-outline" size={14} color={LIGHT_COLORS.primary} /> : null}
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {liveStatusText ? (
        <View style={styles.livePollRow}>
          <View style={styles.liveDot} />
          <Text style={styles.livePollText}>{liveStatusText}</Text>
        </View>
      ) : null}

      {/* Fullscreen High-Contrast Zoom Modal for In-Person Scanning */}
      <Modal
        visible={zoomOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setZoomOpen(false)}
      >
        <View style={styles.zoomOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setZoomOpen(false)} />
          <View style={styles.zoomCard}>
            <View style={styles.zoomHeader}>
              <View style={styles.titleWrap}>
                <View style={styles.vietqrBadge}>
                  <Text style={styles.vietqrBadgeText}>VIETQR</Text>
                </View>
                <Text style={styles.zoomTitle} numberOfLines={1}>
                  {title}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.zoomCloseBtn}
                onPress={() => setZoomOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Đóng phóng to QR"
              >
                <AppIcon name="close" size={19} color={LIGHT_COLORS.textPrimary} />
              </TouchableOpacity>
            </View>

            {amount > 0 ? (
              <Text style={[styles.zoomAmount, Typography.tabularNums]}>{formatMoney(amount)}</Text>
            ) : null}

            <View style={styles.zoomQrBox}>
              {activeSrc ? (
                <Image
                  source={{ uri: activeSrc }}
                  style={styles.zoomQrImg}
                  resizeMode="contain"
                />
              ) : null}
            </View>

            {hasAccountInfo ? (
              <View style={styles.zoomMetaBox}>
                {bankLabel && accountNo ? (
                  <Text style={[styles.zoomMetaLine, Typography.tabularNums]}>
                    {bankLabel} · <Text style={styles.zoomMetaStrong}>{accountNo}</Text>
                  </Text>
                ) : null}
                {accountName ? <Text style={styles.zoomMetaSub}>{accountName}</Text> : null}
                {transferContent ? (
                  <Pressable
                    style={styles.zoomCodePill}
                    onPress={() => onCopy?.('nội dung chuyển khoản', transferContent)}
                  >
                    <Text style={styles.zoomCodeLabel}>Nội dung:</Text>
                    <Text style={styles.zoomCodeVal}>{transferContent}</Text>
                    {onCopy ? <AppIcon name="copy-outline" size={14} color={LIGHT_COLORS.primaryDark} /> : null}
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LIGHT_COLORS.primarySoftBorder,
    backgroundColor: '#F8FBFF',
    padding: 14,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  vietqrBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: LIGHT_COLORS.primary,
  },
  vietqrBadgeText: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.extrabold,
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  title: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.primaryDeep,
  },
  amount: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.extrabold,
    color: LIGHT_COLORS.primary,
  },
  qrFrameBtn: {
    alignItems: 'center',
    gap: 8,
  },
  qrCanvas: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: LIGHT_COLORS.primarySoftBorder,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    position: 'relative',
    overflow: 'hidden',
  },
  loadingLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    zIndex: 0,
  },
  loadingText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.textMuted,
  },
  qrImg: {
    backgroundColor: '#FFFFFF',
    zIndex: 1,
  },
  zoomHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: LIGHT_COLORS.primarySoft,
  },
  zoomHintText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: LIGHT_COLORS.primaryDark,
  },
  helperNote: {
    textAlign: 'center',
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
    color: LIGHT_COLORS.primaryDark,
  },
  missingBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: LIGHT_COLORS.warningLight,
    borderWidth: 1,
    borderColor: LIGHT_COLORS.warningBorder,
  },
  missingText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.warningDark,
  },
  retryLink: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.primary,
  },
  bankBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LIGHT_COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 7,
  },
  bankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  bankLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.textMuted,
  },
  bankVal: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.textPrimary,
    textAlign: 'right',
    flexShrink: 1,
  },
  copyInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  codeInline: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.extrabold,
    color: LIGHT_COLORS.primary,
    letterSpacing: 0.2,
  },
  livePollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 2,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: LIGHT_COLORS.success,
  },
  livePollText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.textSecondary,
  },
  zoomOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  zoomCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    gap: 14,
    alignItems: 'center',
  },
  zoomHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  zoomTitle: {
    flex: 1,
    fontSize: 15,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.textPrimary,
  },
  zoomCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: LIGHT_COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomAmount: {
    fontSize: 26,
    fontFamily: Typography.fontFamily.extrabold,
    color: LIGHT_COLORS.primary,
    letterSpacing: -0.5,
  },
  zoomQrBox: {
    width: 312,
    height: 312,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: LIGHT_COLORS.primarySoftBorder,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomQrImg: {
    width: 294,
    height: 294,
    backgroundColor: '#FFFFFF',
  },
  zoomMetaBox: {
    width: '100%',
    alignItems: 'center',
    gap: 4,
  },
  zoomMetaLine: {
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.textSecondary,
  },
  zoomMetaStrong: {
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.textPrimary,
  },
  zoomMetaSub: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: LIGHT_COLORS.textMuted,
  },
  zoomCodePill: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: LIGHT_COLORS.primarySoft,
    borderWidth: 1,
    borderColor: LIGHT_COLORS.primarySoftBorder,
  },
  zoomCodeLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.textSecondary,
  },
  zoomCodeVal: {
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.extrabold,
    color: LIGHT_COLORS.primaryDark,
  },
});
