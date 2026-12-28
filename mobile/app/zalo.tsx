/**
 * TrọCare Mobile — Zalo Connection & Message Templates
 * Full parity with web-admin ZaloSettingsTab:
 * - ZCA QR Login, status poll & disconnect
 * - Auto-send payment confirmation toggle (zalo_payment_received_enabled)
 * - Customizable templates: zalo_invoice_template, zalo_payment_received_template, zalo_reminder_template
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import DataErrorState from '@/components/ui/DataErrorState';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { useAppToast } from '@/components/ui/ToastProvider';
import { apiGet, apiPost } from '@/lib/api';
import { useAppResume, useIsAppActive } from '@/lib/appLifecycle';
import { loadSettingsMap, saveOwnerSettings } from '@/lib/rentalOps';

const ZCA_API = '/api/zca';
const PENDING_QR_STATES = new Set(['pending', 'qr_ready', 'scanned']);

const DEFAULT_INVOICE_TEMPLATE =
  'Chào {{tenant_name}}, gửi bạn hóa đơn tiền phòng {{room_name}} tháng {{month}}/{{year}}. Tổng thanh toán: {{amount}}. Vui lòng quét mã VietQR trong ảnh đính kèm để thanh toán nhé!';
const DEFAULT_PAYMENT_RECEIVED_TEMPLATE =
  'Cảm ơn {{tenant_name}}! Chủ trọ đã nhận đủ {{amount}} thanh toán hóa đơn phòng {{room_name}} kỳ T{{month}}/{{year}}.';
const DEFAULT_REMINDER_TEMPLATE =
  'Chào {{tenant_name}}, hóa đơn phòng {{room_name}} kỳ T{{month}}/{{year}} còn {{amount}} chưa thanh toán. Mong bạn sớm hoàn tất giúp chủ trọ nhé!';

export default function ZaloSettingsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [starting, setStarting] = useState(false);
  const [retrying, setRetrying] = useState(false);

  // Zalo Templates & Auto-send settings
  const [autoSendPaid, setAutoSendPaid] = useState(true);
  const [invoiceTpl, setInvoiceTpl] = useState(DEFAULT_INVOICE_TEMPLATE);
  const [paidTpl, setPaidTpl] = useState(DEFAULT_PAYMENT_RECEIVED_TEMPLATE);
  const [reminderTpl, setReminderTpl] = useState(DEFAULT_REMINDER_TEMPLATE);
  const [activeTplField, setActiveTplField] = useState<'invoice' | 'paid' | 'reminder'>('invoice');
  const [savingTemplates, setSavingTemplates] = useState(false);

  const insertVarIntoTemplate = (token: string) => {
    const appendToken = (prev: string) =>
      prev.endsWith(' ') || prev.length === 0 ? `${prev}${token}` : `${prev} ${token}`;
    if (activeTplField === 'invoice') setInvoiceTpl(appendToken);
    else if (activeTplField === 'paid') setPaidTpl(appendToken);
    else setReminderTpl(appendToken);
  };

  const renderSamplePreview = (tpl: string) =>
    tpl
      .replace(/\{\{tenant_name\}\}/g, 'Nguyễn Văn An')
      .replace(/\{\{room_name\}\}/g, 'P101')
      .replace(/\{\{month\}\}/g, String(new Date().getMonth() + 1))
      .replace(/\{\{year\}\}/g, String(new Date().getFullYear()))
      .replace(/\{\{amount\}\}/g, '3.990.000\u00A0₫');

  const mounted = useRef(true);
  const connectionNotified = useRef(false);
  const terminalStateNotified = useRef<string | null>(null);
  const { showToast, showSuccess, showError } = useAppToast();

  const applyStatus = useCallback((result: any) => {
    if (mounted.current) setStatus(result?.data ?? result ?? null);
  }, []);

  const loadAll = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoadError('');
      try {
        const [zcaRes, settingsMap] = await Promise.all([
          apiGet<any>(`${ZCA_API}/status`, { cacheTtlMs: 0, forceRefresh: true }),
          loadSettingsMap({ forceRefresh: true }).catch(() => ({} as Record<string, any>)),
        ]);
        applyStatus(zcaRes);
        if (mounted.current) {
          const rawEnabled = settingsMap.zalo_payment_received_enabled;
          setAutoSendPaid(rawEnabled === undefined ? true : String(rawEnabled) !== 'false' && rawEnabled !== false);
          setInvoiceTpl(String(settingsMap.zalo_invoice_template || DEFAULT_INVOICE_TEMPLATE));
          setPaidTpl(String(settingsMap.zalo_payment_received_template || DEFAULT_PAYMENT_RECEIVED_TEMPLATE));
          setReminderTpl(String(settingsMap.zalo_reminder_template || DEFAULT_REMINDER_TEMPLATE));
        }
      } catch (error: any) {
        const msg =
          error?.status === 404
            ? 'Phiên bản backend chưa hỗ trợ Zalo QR.'
            : error?.message || 'Không tải được trạng thái Zalo.';
        if (!quiet) setLoadError(msg);
      } finally {
        if (mounted.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [applyStatus],
  );

  const loadQrSession = useCallback(
    async (sessionId: string) => {
      try {
        const result = await apiGet<any>(`${ZCA_API}/qr/${sessionId}`, {
          cacheTtlMs: 0,
          forceRefresh: true,
          silentError: true,
        });
        const login = result?.data ?? result;
        if (!mounted.current) return;
        if (login?.status === 'not_found') {
          setStatus((previous: any) => ({ ...previous, login: null }));
          showToast('Mã QR đã hết hạn. Hãy tạo mã mới.', 'warning');
          return;
        }
        setStatus((previous: any) => ({ ...previous, login }));
        if (login?.status === 'connected') {
          if (!connectionNotified.current) {
            connectionNotified.current = true;
            showSuccess('Tài khoản Zalo đã kết nối. Bạn có thể gửi hóa đơn ngay.', 'Kết nối thành công');
          }
          void loadAll(true);
        } else if (['expired', 'failed', 'declined'].includes(login?.status)) {
          if (terminalStateNotified.current !== login.status) {
            terminalStateNotified.current = login.status;
            showToast(
              login?.error || 'Mã QR không còn hiệu lực. Hãy tạo mã mới để kết nối.',
              'warning',
              'Kết nối chưa hoàn tất',
            );
          }
        }
      } catch {
        // background poll silently retries
      }
    },
    [loadAll, showToast],
  );

  useEffect(() => {
    mounted.current = true;
    void loadAll(false);
    return () => {
      mounted.current = false;
    };
  }, [loadAll]);

  const isAppActive = useIsAppActive();
  const sessionId = status?.login?.sessionId;
  const loginStatus = status?.login?.status;
  useEffect(() => {
    if (!isAppActive || !sessionId || status?.connected || !PENDING_QR_STATES.has(loginStatus)) return;
    void loadQrSession(sessionId);
    const timer = setInterval(() => void loadQrSession(sessionId), 2500);
    return () => clearInterval(timer);
  }, [isAppActive, loadQrSession, loginStatus, sessionId, status?.connected]);

  // Immediately verify QR / connection status when user returns from the Zalo app
  useAppResume(
    () => {
      if (sessionId && !status?.connected && PENDING_QR_STATES.has(loginStatus)) {
        void loadQrSession(sessionId);
      } else {
        void loadAll(true);
      }
    },
    { minAwayMs: 0 },
  );

  const startQr = async () => {
    if (starting) return;
    setStarting(true);
    try {
      const result = await apiPost<any>(`${ZCA_API}/qr/start`, {});
      const login = result?.data ?? result;
      if (!login?.sessionId) throw new Error('Máy chủ chưa trả về phiên QR. Vui lòng thử lại.');
      connectionNotified.current = false;
      terminalStateNotified.current = null;
      setStatus((previous: any) => ({
        ...(previous || {}),
        connected: false,
        login: { ...login, sessionId: login.sessionId, status: login.status || 'pending' },
      }));
      void loadQrSession(login.sessionId);
      if (!login.qrImage) {
        showToast('Đang tạo mã QR. Mã sẽ xuất hiện trong vài giây.', 'info', 'Đang kết nối Zalo');
      }
    } catch (error: any) {
      showError(error?.message || 'Không tạo được mã QR. Hãy thử lại.');
    } finally {
      if (mounted.current) setStarting(false);
    }
  };

  const retryStatus = async () => {
    setRetrying(true);
    await loadAll(false);
    if (mounted.current) setRetrying(false);
  };

  const disconnect = () =>
    Alert.alert(
      'Ngắt kết nối Zalo',
      'Bạn sẽ không thể gửi hóa đơn qua Zalo cho đến khi quét QR lại.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Ngắt kết nối',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiPost(`${ZCA_API}/disconnect`, {});
              await loadAll(true);
              showSuccess('Tài khoản Zalo đã được ngắt kết nối.');
            } catch (error: any) {
              showError(error?.message || 'Không thể ngắt kết nối Zalo.');
            }
          },
        },
      ],
    );

  const handleSaveTemplates = async () => {
    try {
      setSavingTemplates(true);
      await saveOwnerSettings([
        {
          key: 'zalo_payment_received_enabled',
          value: autoSendPaid,
          type: 'boolean',
          category: 'zalo',
        },
        {
          key: 'zalo_invoice_template',
          value: invoiceTpl.trim() || DEFAULT_INVOICE_TEMPLATE,
          type: 'string',
          category: 'zalo',
        },
        {
          key: 'zalo_payment_received_template',
          value: paidTpl.trim() || DEFAULT_PAYMENT_RECEIVED_TEMPLATE,
          type: 'string',
          category: 'zalo',
        },
        {
          key: 'zalo_reminder_template',
          value: reminderTpl.trim() || DEFAULT_REMINDER_TEMPLATE,
          type: 'string',
          category: 'zalo',
        },
      ]);
      showSuccess('Đã lưu mẫu tin nhắn và cài đặt gửi tự động Zalo.', 'Đã lưu cấu hình');
    } catch (e: any) {
      showError(e?.message || 'Không thể lưu mẫu tin nhắn Zalo.');
    } finally {
      setSavingTemplates(false);
    }
  };

  const resetDefaults = () => {
    setInvoiceTpl(DEFAULT_INVOICE_TEMPLATE);
    setPaidTpl(DEFAULT_PAYMENT_RECEIVED_TEMPLATE);
    setReminderTpl(DEFAULT_REMINDER_TEMPLATE);
    showToast('Đã khôi phục nội dung mẫu mặc định. Nhấn Lưu để áp dụng.', 'info');
  };

  const qrImage = status?.login?.qrImage;
  const hasActiveQr = Boolean(sessionId && PENDING_QR_STATES.has(loginStatus));

  return (
    <>
      <Stack.Screen options={{ title: 'Kết nối & Mẫu Zalo', headerShown: true }} />
      {loadError && !status && !loading ? (
        <DataErrorState
          title="Chưa tải được cấu hình Zalo"
          message={loadError}
          onRetry={() => {
            setLoading(true);
            loadAll(false);
          }}
        />
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  loadAll(false);
                }}
                tintColor={colors.primary}
              />
            }
          >
            <View style={styles.header}>
              <View style={styles.icon}>
                <AppIcon name="chatbubble-ellipses-outline" size={24} color={colors.primary} />
              </View>
              <View style={styles.headerCopy}>
                <Text style={styles.title}>Gửi hóa đơn & cọc qua Zalo</Text>
                <Text style={styles.copy}>
                  Quét QR một lần. Sau đó gửi ảnh hóa đơn, phiếu cọc và thông báo đã thu tiền ngay trên app.
                </Text>
              </View>
            </View>

            {loading ? (
              <CardSkeleton />
            ) : status?.connected ? (
              <Card style={styles.connectedCard}>
                <View style={styles.connectedTop}>
                  <View style={styles.connectedIcon}>
                    <AppIcon name="checkmark-circle" size={24} color={colors.success} />
                  </View>
                  <View style={styles.headerCopy}>
                    <Text style={styles.connectedTitle}>Zalo đã sẵn sàng</Text>
                    <Text style={styles.copy}>
                      {status?.account?.name || 'Bạn có thể gửi hóa đơn và phiếu cọc cho khách thuê.'}
                    </Text>
                  </View>
                </View>
                <Button title="Ngắt kết nối Zalo" variant="outline" fullWidth onPress={disconnect} textStyle={{ color: colors.danger }} />
              </Card>
            ) : (
              <Card style={styles.card}>
                {qrImage ? (
                  <>
                    <Text style={styles.qrTitle}>Mở Zalo và quét mã này</Text>
                    <Image source={{ uri: qrImage }} style={styles.qr} resizeMode="contain" />
                    <View style={styles.qrState}>
                      <AppIcon name="radio-button-on" size={14} color={colors.primary} />
                      <Text style={styles.qrStateText}>
                        {loginStatus === 'scanned'
                          ? 'Đã quét — xác nhận trên Zalo để hoàn tất'
                          : 'Đang chờ bạn quét mã'}
                      </Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.emptyIcon}>
                      <AppIcon name="qr-code-outline" size={40} color={colors.primary} />
                    </View>
                    <Text style={styles.qrTitle}>
                      {hasActiveQr ? 'Đang chuẩn bị mã QR…' : 'Kết nối tài khoản Zalo'}
                    </Text>
                    <Text style={styles.copyCenter}>
                      {hasActiveQr
                        ? 'Vui lòng chờ một chút, mã sẽ tự xuất hiện.'
                        : 'Bấm tạo QR rồi dùng ứng dụng Zalo trên điện thoại để quét.'}
                    </Text>
                  </>
                )}

                <Button
                  title={
                    starting
                      ? 'Đang tạo QR...'
                      : hasActiveQr && !qrImage
                      ? 'Đang chuẩn bị mã QR...'
                      : qrImage
                      ? 'Tạo mã QR mới'
                      : 'Tạo QR đăng nhập Zalo'
                  }
                  variant="primary"
                  fullWidth
                  loading={starting || (hasActiveQr && !qrImage)}
                  disabled={starting || (hasActiveQr && !qrImage)}
                  onPress={startQr}
                  icon={<AppIcon name="qr-code-outline" size={18} color={colors.textWhite} />}
                />
                {!loading && !hasActiveQr ? (
                  <TouchableOpacity style={styles.retryButton} onPress={retryStatus} disabled={retrying}>
                    <AppIcon name="refresh-outline" size={17} color={colors.primary} />
                    <Text style={styles.retryText}>
                      {retrying ? 'Đang kiểm tra…' : 'Kiểm tra lại kết nối'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </Card>
            )}

            {/* Message Templates & Auto-Send Settings (Web Parity) */}
            <Card style={styles.templatesCard}>
              <View style={styles.tplHeader}>
                <Text style={styles.tplSectionTitle}>Mẫu tin nhắn & Tự động gửi</Text>
                <TouchableOpacity onPress={resetDefaults}>
                  <Text style={styles.resetLink}>Khôi phục mẫu</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchTitle}>Tự động báo Zalo khi khách đóng tiền</Text>
                  <Text style={styles.switchDesc}>
                    Gửi xác nhận tự động khi SePay khớp tiền hoặc bạn ghi nhận đã thu.
                  </Text>
                </View>
                <Switch
                  value={autoSendPaid}
                  onValueChange={setAutoSendPaid}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor="#FFFFFF"
                  {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={{ fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.textMuted }}>
                  Chạm để chèn nhanh vào mẫu đang sửa:
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {[
                    { label: '+ Tên khách', token: '{{tenant_name}}' },
                    { label: '+ Tên phòng', token: '{{room_name}}' },
                    { label: '+ Tháng', token: '{{month}}' },
                    { label: '+ Năm', token: '{{year}}' },
                    { label: '+ Số tiền', token: '{{amount}}' },
                  ].map((item) => (
                    <TouchableOpacity
                      key={item.token}
                      onPress={() => insertVarIntoTemplate(item.token)}
                      activeOpacity={0.76}
                      accessibilityRole="button"
                      style={{
                        height: 32,
                        paddingHorizontal: 10,
                        borderRadius: 10,
                        backgroundColor: colors.primarySoft,
                        borderWidth: 1,
                        borderColor: colors.primarySoftBorder,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.primaryDark }}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.tplField}>
                <Text style={styles.tplLabel}>Mẫu gửi hóa đơn mới</Text>
                <TextInput
                  style={[
                    styles.tplInput,
                    { minHeight: 118, lineHeight: 20, backgroundColor: colors.inputBg, textAlignVertical: 'top' },
                    activeTplField === 'invoice' && { borderColor: colors.primary, borderWidth: 1.5 },
                    Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null,
                  ]}
                  multiline
                  numberOfLines={5}
                  value={invoiceTpl}
                  onFocus={() => setActiveTplField('invoice')}
                  onChangeText={setInvoiceTpl}
                  placeholderTextColor={colors.textMuted}
                />
                {activeTplField === 'invoice' ? (
                  <View style={{ backgroundColor: colors.surfaceMuted, borderRadius: 10, padding: 10, marginTop: 4 }}>
                    <Text style={{ fontSize: 11.5, lineHeight: 17, color: colors.textSecondary }}>
                      Xem thử: {renderSamplePreview(invoiceTpl)}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.tplField}>
                <Text style={styles.tplLabel}>Mẫu xác nhận đã thu tiền</Text>
                <TextInput
                  style={[
                    styles.tplInput,
                    { minHeight: 118, lineHeight: 20, backgroundColor: colors.inputBg, textAlignVertical: 'top' },
                    activeTplField === 'paid' && { borderColor: colors.primary, borderWidth: 1.5 },
                    Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null,
                  ]}
                  multiline
                  numberOfLines={5}
                  value={paidTpl}
                  onFocus={() => setActiveTplField('paid')}
                  onChangeText={setPaidTpl}
                  placeholderTextColor={colors.textMuted}
                />
                {activeTplField === 'paid' ? (
                  <View style={{ backgroundColor: colors.surfaceMuted, borderRadius: 10, padding: 10, marginTop: 4 }}>
                    <Text style={{ fontSize: 11.5, lineHeight: 17, color: colors.textSecondary }}>
                      Xem thử: {renderSamplePreview(paidTpl)}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.tplField}>
                <Text style={styles.tplLabel}>Mẫu nhắc thanh toán quá hạn</Text>
                <TextInput
                  style={[
                    styles.tplInput,
                    { minHeight: 118, lineHeight: 20, backgroundColor: colors.inputBg, textAlignVertical: 'top' },
                    activeTplField === 'reminder' && { borderColor: colors.primary, borderWidth: 1.5 },
                    Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null,
                  ]}
                  multiline
                  numberOfLines={5}
                  value={reminderTpl}
                  onFocus={() => setActiveTplField('reminder')}
                  onChangeText={setReminderTpl}
                  placeholderTextColor={colors.textMuted}
                />
                {activeTplField === 'reminder' ? (
                  <View style={{ backgroundColor: colors.surfaceMuted, borderRadius: 10, padding: 10, marginTop: 4 }}>
                    <Text style={{ fontSize: 11.5, lineHeight: 17, color: colors.textSecondary }}>
                      Xem thử: {renderSamplePreview(reminderTpl)}
                    </Text>
                  </View>
                ) : null}
              </View>

              <Button
                title={savingTemplates ? 'Đang lưu...' : 'Lưu mẫu tin nhắn Zalo'}
                variant="primary"
                onPress={handleSaveTemplates}
                loading={savingTemplates}
                fullWidth
              />
            </Card>

            <Text style={styles.note}>
              Hóa đơn và phiếu cọc luôn được gửi kèm ảnh mã VietQR sắc nét đến số Zalo của khách thuê.
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 36, gap: 14 },
  header: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  headerCopy: { flex: 1, minWidth: 0 },
  icon: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: Typography.fontFamily.bold, fontSize: 17.5, color: colors.textPrimary },
  copy: {
    marginTop: 4,
    fontFamily: Typography.fontFamily.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  copyCenter: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  card: { alignItems: 'center', gap: 12, padding: 18 },
  emptyIcon: {
    width: 66,
    height: 66,
    borderRadius: 16,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qr: { width: 240, height: 240, backgroundColor: '#FFFFFF', borderRadius: 12 },
  qrTitle: { fontFamily: Typography.fontFamily.bold, fontSize: 15.5, color: colors.textPrimary, textAlign: 'center' },
  qrState: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 4 },
  qrStateText: { fontFamily: Typography.fontFamily.medium, fontSize: 12, color: colors.primaryDark },
  connectedCard: { padding: 16, gap: 12, borderColor: colors.success },
  connectedTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  connectedIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectedTitle: { fontFamily: Typography.fontFamily.bold, fontSize: 15, color: colors.successDark },
  retryButton: { minHeight: 40, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  retryText: { fontFamily: Typography.fontFamily.semibold, fontSize: 13, color: colors.primary },
  templatesCard: { padding: 16, gap: 12 },
  tplHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tplSectionTitle: { fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  resetLink: { fontSize: 12.5, fontFamily: Typography.fontFamily.semibold, color: colors.primary },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  switchTitle: { fontSize: 13.5, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  switchDesc: { fontSize: 11.5, color: colors.textMuted, marginTop: 2, lineHeight: 16 },
  varHint: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
    backgroundColor: colors.background,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  tplField: { gap: 6 },
  tplLabel: { fontSize: 12.5, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  tplInput: {
    minHeight: 78,
    textAlignVertical: 'top',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: 12,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textPrimary,
  },
  note: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
