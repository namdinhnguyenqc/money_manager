/**
 * TrọCare Mobile — SePay, Payment Channels & Static Bank QR Config
 * 100% API parity with web-admin:
 * - Webhook URL includes ?user_id=<ownerId>
 * - Full CRUD for /payment-channels (includeDisabled=true)
 * - Static bank QR fallback via PUT /bank-config
 * - SePay API key / webhook secret / payment prefix via POST /owner/settings
 * - Webhook event logs & reprocess (/owner/sepay/events)
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Stack } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import FilterChips from '@/components/ui/FilterChips';
import DataErrorState from '@/components/ui/DataErrorState';
import { CardSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { apiGet, apiPost } from '@/lib/api';
import { useAppResume } from '@/lib/appLifecycle';
import {
  createPaymentChannel,
  disablePaymentChannel,
  formatMoney,
  loadBankConfig,
  loadPaymentChannels,
  loadSettingsMap,
  loadWallets,
  type PaymentChannel,
  saveBankConfig,
  saveOwnerSettings,
  updatePaymentChannel,
  type Wallet,
} from '@/lib/rentalOps';
import Config from '@/constants/Config';
import { useAppToast } from '@/components/ui/ToastProvider';
import { useAuthStore } from '@/store/authStore';

const POPULAR_BANKS = ['MB', 'VCB', 'TCB', 'ACB', 'BIDV', 'VPB', 'TPB', 'VIB', 'ICB', 'STB'];

export default function SepayScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();
  const { user, isDemo } = useAuthStore();

  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [loading, setLoading] = useState(true);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [eventFilter, setEventFilter] = useState<'needs_action' | 'matched' | 'all'>('needs_action');
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);

  // Static Bank QR config
  const [bankId, setBankId] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [accountName, setAccountName] = useState('');
  const [savingBank, setSavingBank] = useState(false);
  const [bankExpanded, setBankExpanded] = useState(false);

  // SePay security keys
  const [sepayApiKey, setSepayApiKey] = useState('');
  const [sepayWebhookSecret, setSepayWebhookSecret] = useState('');
  const [sepayPrefix, setSepayPrefix] = useState('TCINV');
  const [savingKeys, setSavingKeys] = useState(false);
  const [keysExpanded, setKeysExpanded] = useState(false);
  const [webhookExpanded, setWebhookExpanded] = useState(false);

  // Add Channel modal
  const [addVisible, setAddVisible] = useState(false);
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [channelForm, setChannelForm] = useState({
    provider: 'sepay' as 'sepay' | 'bank_transfer',
    displayName: 'Tài khoản SePay chính',
    bankId: 'MB',
    accountNo: '',
    accountName: '',
    walletId: '',
    autoReconcileEnabled: true,
    isDefault: true,
  });

  const webhookUrl = useMemo(() => {
    const base = `${Config.API_URL.replace(/\/$/, '')}/webhooks/sepay`;
    return user?.id ? `${base}?user_id=${encodeURIComponent(user.id)}` : base;
  }, [user?.id]);

  const load = useCallback(async (force = false) => {
    setLoadError('');
    try {
      const [allChannels, eventsRes, bankCfg, walletList, settingsMap] = await Promise.all([
        loadPaymentChannels(true),
        apiGet<any>('/owner/sepay/events', force ? { forceRefresh: true } : undefined),
        loadBankConfig().catch(() => null),
        loadWallets(force ? { forceRefresh: true } : undefined).catch(() => []),
        loadSettingsMap(force ? { forceRefresh: true } : undefined).catch(() => ({} as Record<string, any>)),
      ]);
      setChannels(allChannels);
      setEvents(eventsRes?.data || []);
      setWallets(walletList);
      if (bankCfg) {
        setBankId(String(bankCfg.bank_id || bankCfg.bank_name || ''));
        setAccountNo(String(bankCfg.account_no || ''));
        setAccountName(String(bankCfg.account_name || ''));
      }
      setSepayApiKey(String(settingsMap.sepay_api_key || ''));
      setSepayWebhookSecret(String(settingsMap.sepay_webhook_secret || ''));
      setSepayPrefix(String(settingsMap.sepay_payment_prefix || 'TCINV'));

      const defaultWallet =
        walletList.find((w) => w.type === 'rental') || walletList[0];
      setChannelForm((prev) => ({
        ...prev,
        walletId: prev.walletId || defaultWallet?.id || '',
      }));
    } catch (error: any) {
      setLoadError(error?.message || 'Không tải được dữ liệu SePay và kênh thanh toán.');
    } finally {
      setLoading(false);
      setRevalidating(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  useAppResume(
    () => {
      setRevalidating(true);
      void load(true);
    },
    { minAwayMs: 3000 },
  );

  const metrics = useMemo(() => {
    const activeChannels = channels.filter((c) => c.enabled !== false);
    const autoCount = activeChannels.filter(
      (item) => item.autoReconcileEnabled || item.auto_reconcile_enabled,
    ).length;
    const unresolved = events.filter((event) =>
      ['pending_wallet', 'unmatched', 'error'].includes(String(event.status || '')),
    ).length;
    return { activeCount: activeChannels.length, autoCount, unresolved };
  }, [channels, events]);

  const copyWebhook = async () => {
    await Clipboard.setStringAsync(webhookUrl);
    showSuccess('Đã sao chép đường dẫn Webhook SePay.');
  };

  const shareWebhook = () => {
    Share.share({ title: 'SePay Webhook URL', message: webhookUrl }).catch(() => {});
  };

  const handleCreateChannel = async () => {
    if (!channelForm.displayName.trim()) {
      showError('Vui lòng nhập tên gợi nhớ cho kênh thanh toán.', 'Thiếu thông tin');
      return;
    }
    if (!channelForm.bankId.trim() || !channelForm.accountNo.trim() || !channelForm.accountName.trim()) {
      showError('Vui lòng nhập đủ Ngân hàng, Số tài khoản và Tên chủ tài khoản.', 'Thiếu thông tin');
      return;
    }
    try {
      setCreatingChannel(true);
      await createPaymentChannel({
        provider: channelForm.provider,
        displayName: channelForm.displayName.trim(),
        bankId: channelForm.bankId.trim().toUpperCase(),
        accountNo: channelForm.accountNo.trim(),
        accountName: channelForm.accountName.trim().toUpperCase(),
        walletId: channelForm.walletId || null,
        enabled: true,
        autoReconcileEnabled: channelForm.provider === 'sepay' ? channelForm.autoReconcileEnabled : false,
        isDefault: channelForm.isDefault,
      });
      setAddVisible(false);
      setChannelForm((prev) => ({ ...prev, accountNo: '', accountName: '' }));
      await load(true);
      showSuccess('Đã thêm kênh nhận tiền mới.', 'Thành công');
    } catch (e: any) {
      showError(e?.message || 'Không thể tạo kênh thanh toán.');
    } finally {
      setCreatingChannel(false);
    }
  };

  const handleUpdateChannel = async (
    channel: PaymentChannel,
    patch: Parameters<typeof updatePaymentChannel>[1],
    msg: string,
  ) => {
    try {
      await updatePaymentChannel(channel.id, patch);
      await load(true);
      showSuccess(msg);
    } catch (e: any) {
      showError(e?.message || 'Không thể cập nhật kênh thanh toán.');
    }
  };

  const handleDisableChannel = (channel: PaymentChannel) => {
    Alert.alert(
      'Tắt / xóa kênh thanh toán',
      `Tắt kênh "${channel.displayName || channel.display_name || channel.accountNo}"?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xác nhận',
          style: 'destructive',
          onPress: async () => {
            try {
              await disablePaymentChannel(channel.id);
              await load(true);
              showSuccess('Đã vô hiệu hóa kênh thanh toán.');
            } catch (e: any) {
              showError(e?.message || 'Không thể tắt kênh thanh toán.');
            }
          },
        },
      ],
    );
  };

  const handleSaveBankConfig = async () => {
    if (!bankId.trim() || !accountNo.trim() || !accountName.trim()) {
      showError('Vui lòng điền đủ Mã ngân hàng, Số tài khoản và Tên chủ tài khoản.', 'Thiếu thông tin');
      return;
    }
    try {
      setSavingBank(true);
      await saveBankConfig({
        bank_id: bankId.trim().toUpperCase(),
        account_no: accountNo.trim(),
        account_name: accountName.trim().toUpperCase(),
      });
      showSuccess('Đã lưu tài khoản ngân hàng tĩnh dùng cho QR dự phòng.');
    } catch (e: any) {
      showError(e?.message || 'Không thể lưu cấu hình ngân hàng tĩnh.');
    } finally {
      setSavingBank(false);
    }
  };

  const handleSaveKeys = async () => {
    try {
      setSavingKeys(true);
      await saveOwnerSettings([
        { key: 'sepay_api_key', value: sepayApiKey.trim(), type: 'string', category: 'payment' },
        { key: 'sepay_webhook_secret', value: sepayWebhookSecret.trim(), type: 'string', category: 'payment' },
        {
          key: 'sepay_payment_prefix',
          value: (sepayPrefix.trim() || 'TCINV').toUpperCase(),
          type: 'string',
          category: 'payment',
        },
      ]);
      showSuccess('Đã lưu cấu hình bảo mật và tiền tố mã thanh toán SePay.');
    } catch (e: any) {
      showError(e?.message || 'Không thể lưu cấu hình khóa SePay.');
    } finally {
      setSavingKeys(false);
    }
  };

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return events;
    if (eventFilter === 'matched') {
      return events.filter((event) => ['paid', 'partial', 'overpaid', 'matched'].includes(String(event.status || '')));
    }
    return events.filter((event) =>
      ['pending_wallet', 'unmatched', 'error'].includes(String(event.status || '')),
    );
  }, [eventFilter, events]);

  const reprocessEvent = async (event: any) => {
    if (!event?.id || reprocessingId) return;
    try {
      setReprocessingId(String(event.id));
      await apiPost(`/owner/sepay/events/${event.id}/reprocess`, {});
      await load(true);
      showSuccess('Giao dịch đã được đối soát lại với cấu hình hiện tại.', 'Đã đối soát lại');
    } catch (error: any) {
      showError(
        error?.message || 'Hãy kiểm tra mã thanh toán và ví liên kết rồi thử lại.',
        'Chưa thể đối soát',
      );
    } finally {
      setReprocessingId(null);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    load(true);
  };

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: 'SePay & Ngân hàng', headerBackTitle: 'Cài đặt' }} />
        <View style={styles.skeletonWrap}>
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </View>
      </>
    );
  }

  if (loadError && channels.length === 0 && events.length === 0) {
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: 'SePay & Ngân hàng', headerBackTitle: 'Cài đặt' }} />
        <DataErrorState
          title="Chưa tải được cấu hình SePay"
          message={loadError}
          onRetry={() => {
            setLoading(true);
            load(true);
          }}
        />
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'SePay & Ngân hàng', headerBackTitle: 'Cài đặt' }} />
      <TopLoadingBar visible={revalidating && !refreshing} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Summary Metrics Strip */}
        <Card style={styles.summaryCard}>
          <View style={styles.summaryTop}>
            <View style={styles.heroIcon}>
              <AppIcon name="shield-checkmark-outline" size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>SePay & Tự đối soát VietQR</Text>
              <Text style={styles.heroDesc}>
                Tiền hóa đơn & tiền cọc tự động khớp về ví khi khách chuyển đúng mã QR.
              </Text>
            </View>
          </View>
          <View style={styles.kpiStrip}>
            <View style={styles.kpiCell}>
              <Text style={styles.kpiVal}>{metrics.activeCount}</Text>
              <Text style={styles.kpiLbl}>TK bật</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiCell}>
              <Text style={[styles.kpiVal, { color: colors.success }]}>{metrics.autoCount}</Text>
              <Text style={styles.kpiLbl}>Tự báo tiền</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiCell}>
              <Text style={styles.kpiVal}>{events.length}</Text>
              <Text style={styles.kpiLbl}>Đã khớp</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiCell}>
              <Text
                style={[
                  styles.kpiVal,
                  { color: metrics.unresolved > 0 ? colors.warning : colors.success },
                ]}
              >
                {metrics.unresolved}
              </Text>
              <Text style={styles.kpiLbl}>Chưa khớp</Text>
            </View>
          </View>
        </Card>

        {/* Payment Channels CRUD (Primary Landlord Task First!) */}
        <Card style={styles.sectionCard}>
          <View style={styles.sectionHeaderBetween}>
            <View style={styles.sectionHeaderLeft}>
              <AppIcon name="card-outline" size={18} color={colors.primary} />
              <Text style={styles.sectionTitle}>Kênh thanh toán ({channels.length})</Text>
            </View>
            <TouchableOpacity style={styles.addChipBtn} onPress={() => setAddVisible(true)}>
              <AppIcon name="add" size={16} color={colors.textWhite} />
              <Text style={styles.addChipText}>Thêm kênh</Text>
            </TouchableOpacity>
          </View>

          {channels.length === 0 ? (
            <Text style={styles.emptyText}>
              Chưa có kênh thanh toán. Nhấn "Thêm kênh" để cấu hình tài khoản ngân hàng nhận tiền SePay.
            </Text>
          ) : (
            <View style={styles.list}>
              {channels.map((channel) => {
                const enabled = channel.enabled !== false;
                const auto = Boolean(channel.autoReconcileEnabled || channel.auto_reconcile_enabled);
                const isDefault = Boolean(channel.isDefault || channel.is_default);
                const rawName = String(channel.displayName || channel.display_name || 'Kênh nhận tiền');
                const cleanName = isDefault
                  ? rawName.replace(/\s*\(mặc định\)\s*$/i, '').trim()
                  : rawName;
                const linkedWallet = wallets.find(
                  (w) => String(w.id) === String(channel.walletId || channel.wallet_id || ''),
                );
                return (
                  <View key={channel.id} style={styles.channelRow}>
                    <View style={styles.channelTop}>
                      <View style={{ flex: 1 }}>
                        <View style={styles.channelTitleRow}>
                          <Text style={styles.rowTitle}>{cleanName}</Text>
                          {isDefault ? (
                            <View style={[styles.pill, styles.pillPrimary]}>
                              <Text style={[styles.pillText, { color: colors.primary }]}>Mặc định</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.rowSub}>
                          {channel.bankId || channel.bank_id || '-'} · {channel.accountNo || channel.account_no || '-'}
                        </Text>
                        <Text style={styles.rowSub}>
                          {channel.accountName || channel.account_name || 'Chưa có chủ TK'}
                          {linkedWallet ? ` · Ví: ${linkedWallet.name}` : ''}
                        </Text>
                      </View>
                      <View style={[styles.pill, enabled ? styles.pillOk : styles.pillOff]}>
                        <Text style={[styles.pillText, { color: enabled ? colors.successDark : colors.textMuted }]}>
                          {enabled ? 'Đang bật' : 'Đã tắt'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.channelActions}>
                      {channel.provider === 'sepay' ? (
                        <TouchableOpacity
                          style={styles.miniActionBtn}
                          onPress={() =>
                            handleUpdateChannel(
                              channel,
                              { autoReconcileEnabled: !auto },
                              !auto ? 'Đã bật tự đối soát SePay.' : 'Đã tắt tự đối soát.',
                            )
                          }
                        >
                          <AppIcon                            name={auto ? 'sync-circle' : 'sync-outline'}
                            size={15}
                            color={auto ? colors.successDark : colors.textSecondary}
                          />
                          <Text style={styles.miniActionText}>
                            {auto ? 'Tự báo tiền về: Bật' : 'Tự báo tiền về: Tắt'}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                      {!isDefault && enabled ? (
                        <TouchableOpacity
                          style={styles.miniActionBtn}
                          onPress={() =>
                            handleUpdateChannel(channel, { isDefault: true }, 'Đã đặt làm kênh mặc định.')
                          }
                        >
                          <AppIcon name="star-outline" size={14} color={colors.primary} />
                          <Text style={styles.miniActionText}>Đặt mặc định</Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={styles.miniActionBtn}
                        onPress={() =>
                          enabled
                            ? handleDisableChannel(channel)
                            : handleUpdateChannel(channel, { enabled: true }, 'Đã kích hoạt lại kênh.')
                        }
                      >
                        <AppIcon                          name={enabled ? 'pause-outline' : 'play-outline'}
                          size={14}
                          color={enabled ? colors.danger : colors.successDark}
                        />
                        <Text
                          style={[
                            styles.miniActionText,
                            { color: enabled ? colors.danger : colors.successDark },
                          ]}
                        >
                          {enabled ? 'Tắt' : 'Bật lại'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        {/* Collapsed 3-Step Plain-Vietnamese Setup Guide (hides raw Webhook URL by default) */}
        <Card style={styles.sectionCard}>
          <TouchableOpacity
            style={styles.collapsibleHeader}
            onPress={() => setWebhookExpanded((v) => !v)}
            activeOpacity={0.74}
            accessibilityRole="button"
          >
            <View style={[styles.sectionHeaderLeft, { flex: 1 }]}>
              <AppIcon name="link-outline" size={18} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>Hướng dẫn bật tự động báo tiền về (3 bước)</Text>
                <Text style={styles.helperText}>
                  Chỉ cần cài 1 lần trên SePay.vn · Bấm để xem
                </Text>
              </View>
            </View>
            <AppIcon              name={webhookExpanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.textMuted}
            />
          </TouchableOpacity>
          {webhookExpanded ? (
            <View style={styles.collapsibleBody}>
              <View style={{ gap: 8 }}>
                {[
                  '1. Đăng nhập tài khoản của bạn tại SePay.vn → chọn mục Kết nối tự động.',
                  '2. Sao chép đường dẫn kết nối bên dưới và dán vào ô nhận thông báo tiền về.',
                  '3. Chuyển thử 10.000 ₫ kèm mã hóa đơn để kiểm tra hệ thống tự gạch nợ.',
                ].map((step) => (
                  <Text key={step} style={styles.helperText}>
                    {step}
                  </Text>
                ))}
              </View>
              {isDemo ? (
                <View style={styles.webhookBox}>
                  <Text style={styles.helperText}>
                    Đường dẫn kết nối riêng sẽ được cấp tự động khi bạn đăng nhập tài khoản thật.
                  </Text>
                </View>
              ) : (
                <>
                  <View style={styles.webhookBox}>
                    <Text style={styles.webhookText} selectable>
                      {webhookUrl}
                    </Text>
                  </View>
                  <View style={styles.twoCol}>
                    <Button
                      title="Sao chép"
                      variant="soft-primary"
                      size="sm"
                      onPress={copyWebhook}
                      icon={<AppIcon name="copy-outline" size={15} color={colors.primaryDark} />}
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Chia sẻ"
                      variant="outline"
                      size="sm"
                      onPress={shareWebhook}
                      icon={<AppIcon name="share-outline" size={15} color={colors.textPrimary} />}
                      style={{ flex: 1 }}
                    />
                  </View>
                </>
              )}
            </View>
          ) : null}
        </Card>

        {/* Static Bank QR Fallback */}
        <Card style={styles.sectionCard}>
          <TouchableOpacity
            style={styles.collapsibleHeader}
            onPress={() => setBankExpanded((v) => !v)}
            activeOpacity={0.7}
          >
            <View style={styles.sectionHeaderLeft}>
              <AppIcon name="qr-code-outline" size={18} color={colors.primary} />
              <Text style={styles.sectionTitle}>Tài khoản QR ngân hàng tĩnh (Dự phòng)</Text>
            </View>
            <AppIcon              name={bankExpanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.textMuted}
            />
          </TouchableOpacity>
          {bankExpanded && (
            <View style={styles.collapsibleBody}>
              <Text style={styles.helperText}>
                Dùng làm tài khoản nhận tiền dự phòng nếu chưa bật kênh SePay mặc định.
              </Text>
              <Input
                label="Mã ngân hàng (VietQR)"
                value={bankId}
                onChangeText={setBankId}
                placeholder="VD: MB, VCB, TCB, ACB"
                autoCapitalize="characters"
              />
              <Input
                label="Số tài khoản"
                value={accountNo}
                onChangeText={setAccountNo}
                placeholder="VD: 0987654321"
                keyboardType="number-pad"
              />
              <Input
                label="Tên chủ tài khoản (không dấu)"
                value={accountName}
                onChangeText={setAccountName}
                placeholder="VD: NGUYEN VAN A"
                autoCapitalize="characters"
              />
              <Button
                title={savingBank ? 'Đang lưu...' : 'Lưu tài khoản ngân hàng tĩnh'}
                variant="soft-primary"
                onPress={handleSaveBankConfig}
                loading={savingBank}
                fullWidth
              />
            </View>
          )}
        </Card>

        {/* SePay API Keys & Prefix */}
        <Card style={styles.sectionCard}>
          <TouchableOpacity
            style={styles.collapsibleHeader}
            onPress={() => setKeysExpanded((v) => !v)}
            activeOpacity={0.7}
          >
            <View style={styles.sectionHeaderLeft}>
              <AppIcon name="key-outline" size={18} color={colors.primary} />
              <Text style={styles.sectionTitle}>Cài đặt nâng cao (Mã bảo mật & Nội dung CK)</Text>
            </View>
            <AppIcon              name={keysExpanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.textMuted}
            />
          </TouchableOpacity>
          {keysExpanded && (
            <View style={styles.collapsibleBody}>
              <Input
                label="Tiền tố mã thanh toán"
                value={sepayPrefix}
                onChangeText={setSepayPrefix}
                placeholder="TCINV"
                autoCapitalize="characters"
              />
              <Input
                label="SePay API Key (tuỳ chọn)"
                value={sepayApiKey}
                onChangeText={setSepayApiKey}
                placeholder="Nhập API Key từ cổng SePay"
                secureTextEntry
              />
              <Input
                label="Webhook Secret (tuỳ chọn)"
                value={sepayWebhookSecret}
                onChangeText={setSepayWebhookSecret}
                placeholder="Khóa xác thực chữ ký Webhook"
                secureTextEntry
              />
              <Button
                title={savingKeys ? 'Đang lưu...' : 'Lưu cấu hình SePay'}
                variant="primary"
                onPress={handleSaveKeys}
                loading={savingKeys}
                fullWidth
              />
            </View>
          )}
        </Card>

        {/* Webhook Event Logs */}
        <Card style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <AppIcon name="time-outline" size={18} color={colors.primary} />
            <Text style={styles.sectionTitle}>Lịch sử giao dịch tự báo</Text>
          </View>
          <View style={{ marginBottom: 12 }}>
            <FilterChips
              value={eventFilter}
              onChange={(v) => setEventFilter(v as any)}
              options={[
                { value: 'needs_action', label: 'Cần xử lý', count: metrics.unresolved },
                { value: 'matched', label: 'Đã khớp' },
                { value: 'all', label: 'Tất cả', count: events.length },
              ]}
            />
          </View>
          {filteredEvents.length === 0 ? (
            <Text style={styles.emptyText}>
              {eventFilter === 'needs_action'
                ? 'Không có giao dịch nào cần xử lý.'
                : 'Chưa có giao dịch trong nhóm này.'}
            </Text>
          ) : (
            <View style={styles.list}>
              {filteredEvents.slice(0, 50).map((event) => (
                <EventRow
                  key={event.id}
                  event={event}
                  reprocessing={reprocessingId === String(event.id)}
                  onReprocess={() => reprocessEvent(event)}
                  styles={styles}
                  colors={colors}
                />
              ))}
            </View>
          )}
        </Card>
      </ScrollView>

      {/* Add Payment Channel Modal */}
      <Modal
        visible={addVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAddVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setAddVisible(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Thêm kênh thanh toán</Text>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setAddVisible(false)}
                accessibilityLabel="Đóng"
              >
                <AppIcon name="close" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.fieldLabel}>Loại kênh</Text>
              <View style={styles.twoCol}>
                <TouchableOpacity
                  style={[
                    styles.choiceBtn,
                    channelForm.provider === 'sepay' && styles.choiceBtnActive,
                  ]}
                  onPress={() => setChannelForm((p) => ({ ...p, provider: 'sepay' }))}
                >
                  <Text
                    style={[
                      styles.choiceBtnText,
                      channelForm.provider === 'sepay' && { color: colors.primary },
                    ]}
                  >
                    SePay tự đối soát
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.choiceBtn,
                    channelForm.provider === 'bank_transfer' && styles.choiceBtnActive,
                  ]}
                  onPress={() =>
                    setChannelForm((p) => ({
                      ...p,
                      provider: 'bank_transfer',
                      autoReconcileEnabled: false,
                    }))
                  }
                >
                  <Text
                    style={[
                      styles.choiceBtnText,
                      channelForm.provider === 'bank_transfer' && { color: colors.primary },
                    ]}
                  >
                    Chuyển khoản thường
                  </Text>
                </TouchableOpacity>
              </View>

              <Input
                label="Tên gợi nhớ"
                required
                value={channelForm.displayName}
                onChangeText={(v) => setChannelForm((p) => ({ ...p, displayName: v }))}
                placeholder="VD: MB Bank thu tiền trọ"
              />

              <Text style={styles.fieldLabel}>Chọn nhanh ngân hàng</Text>
              <View style={styles.bankChipWrap}>
                {POPULAR_BANKS.map((code) => {
                  const active = channelForm.bankId.toUpperCase() === code;
                  return (
                    <TouchableOpacity
                      key={code}
                      style={[styles.bankChip, active && styles.bankChipActive]}
                      onPress={() => setChannelForm((p) => ({ ...p, bankId: code }))}
                    >
                      <Text style={[styles.bankChipText, active && { color: colors.primary }]}>
                        {code}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Input
                label="Mã ngân hàng VietQR"
                required
                value={channelForm.bankId}
                onChangeText={(v) => setChannelForm((p) => ({ ...p, bankId: v }))}
                autoCapitalize="characters"
              />
              <Input
                label="Số tài khoản"
                required
                keyboardType="number-pad"
                value={channelForm.accountNo}
                onChangeText={(v) => setChannelForm((p) => ({ ...p, accountNo: v }))}
                placeholder="VD: 0987654321"
              />
              <Input
                label="Tên chủ tài khoản"
                required
                value={channelForm.accountName}
                onChangeText={(v) => setChannelForm((p) => ({ ...p, accountName: v }))}
                placeholder="VD: NGUYEN VAN AN"
                autoCapitalize="characters"
              />

              {wallets.length > 0 && (
                <View style={{ gap: 6 }}>
                  <Text style={styles.fieldLabel}>Ví ghi nhận tiền vào</Text>
                  <View style={styles.bankChipWrap}>
                    {wallets.map((w) => {
                      const active = channelForm.walletId === w.id;
                      return (
                        <TouchableOpacity
                          key={w.id}
                          style={[styles.bankChip, active && styles.bankChipActive]}
                          onPress={() => setChannelForm((p) => ({ ...p, walletId: w.id }))}
                        >
                          <Text style={[styles.bankChipText, active && { color: colors.primary }]}>
                            {w.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {channelForm.provider === 'sepay' && (
                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchTitle}>Bật tự động đối soát</Text>
                    <Text style={styles.switchDesc}>Tự đánh dấu đã thu khi SePay báo tiền vào.</Text>
                  </View>
                  <Switch
                    value={channelForm.autoReconcileEnabled}
                    onValueChange={(v) => setChannelForm((p) => ({ ...p, autoReconcileEnabled: v }))}
                    trackColor={{ false: colors.borderStrong, true: colors.primary }}
                    thumbColor="#FFFFFF"
                    {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                  />
                </View>
              )}

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchTitle}>Đặt làm kênh mặc định</Text>
                  <Text style={styles.switchDesc}>Ưu tiên hiển thị QR này trên hóa đơn và phiếu cọc.</Text>
                </View>
                <Switch
                  value={channelForm.isDefault}
                  onValueChange={(v) => setChannelForm((p) => ({ ...p, isDefault: v }))}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor="#FFFFFF"
                  {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                />
              </View>

              <Button
                title={creatingChannel ? 'Đang tạo...' : 'Lưu kênh thanh toán'}
                variant="primary"
                onPress={handleCreateChannel}
                loading={creatingChannel}
                fullWidth
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

function EventRow({
  event,
  reprocessing,
  onReprocess,
  styles,
  colors,
}: {
  event: any;
  reprocessing: boolean;
  onReprocess: () => void;
  styles: ReturnType<typeof createStyles>;
  colors: ThemePalette;
}) {
  const status = String(event.status || '').toLowerCase();
  const ok = status === 'paid' || status === 'overpaid';
  const partial = status === 'partial';
  const warning = status === 'pending_wallet' || status === 'unmatched' || partial;

  return (
    <View style={styles.eventRow}>
      <View style={styles.rowMain}>
        <Text style={styles.eventCode}>
          {event.payment_code || event.sepay_transaction_id || 'Không rõ mã'}
        </Text>
        <Text style={styles.rowSub}>
          {event.created_at ? new Date(event.created_at).toLocaleString('vi-VN') : '-'}
        </Text>
        {event.error_message ? <Text style={styles.errorText}>{event.error_message}</Text> : null}
      </View>
      <View style={styles.eventRight}>
        <Text style={styles.eventAmount}>+{formatMoney(event.transfer_amount || 0)}</Text>
        <View
          style={[
            styles.pill,
            ok ? styles.pillOk : warning ? styles.pillWarn : styles.pillError,
          ]}
        >
          <Text
            style={[
              styles.pillText,
              { color: ok ? colors.successDark : warning ? colors.warningDark : colors.danger },
            ]}
          >
            {getStatusLabel(status)}
          </Text>
        </View>
        {(status === 'pending_wallet' || status === 'unmatched' || status === 'error') ? (
          <TouchableOpacity
            style={styles.retryButton}
            onPress={onReprocess}
            disabled={reprocessing}
            accessibilityRole="button"
            accessibilityLabel="Thử đối soát lại giao dịch"
          >
            <AppIcon name="refresh-outline" size={14} color={colors.primary} />
            <Text style={styles.retryText}>{reprocessing ? 'Đang xử lý' : 'Thử lại'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

function getStatusLabel(status: string) {
  if (status === 'paid') return 'Thành công';
  if (status === 'partial') return 'Thu một phần';
  if (status === 'overpaid') return 'Thanh toán dư';
  if (status === 'pending_wallet') return 'Chờ ví';
  if (status === 'unmatched') return 'Không khớp';
  if (status === 'ignored') return 'Bỏ qua';
  return status || 'Lỗi';
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  skeletonWrap: { flex: 1, backgroundColor: colors.background, padding: 16, gap: 14 },
  scroll: { padding: 16, paddingBottom: 40, gap: 14 },
  summaryCard: { padding: 16, gap: 14 },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 16.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  heroDesc: {
    marginTop: 3,
    fontSize: 12.5,
    lineHeight: 17,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
  },
  kpiStrip: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
  },
  kpiCell: { flex: 1, alignItems: 'center' },
  kpiDivider: { width: 1, backgroundColor: colors.border },
  kpiVal: {
    fontSize: 18,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  kpiLbl: {
    marginTop: 2,
    fontSize: 10.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textMuted,
  },
  sectionCard: { padding: 16, gap: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionHeaderBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  sectionTitle: { fontSize: 14.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  addChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  addChipText: { fontSize: 12, fontFamily: Typography.fontFamily.bold, color: colors.textWhite },
  webhookBox: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 12,
  },
  webhookText: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
  },
  twoCol: { flexDirection: 'row', gap: 10 },
  emptyText: {
    fontSize: 12.5,
    lineHeight: 18,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  list: { gap: 10 },
  channelRow: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  channelTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  channelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 14, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  rowSub: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  channelActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  miniActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  miniActionText: { fontSize: 11.5, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  pillPrimary: { backgroundColor: colors.primaryLight },
  pillOk: { backgroundColor: colors.successLight },
  pillWarn: { backgroundColor: colors.warningLight },
  pillOff: { backgroundColor: colors.borderLight },
  pillError: { backgroundColor: colors.dangerLight },
  pillText: { fontSize: 10.5, fontFamily: Typography.fontFamily.bold },
  collapsibleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
  collapsibleBody: { gap: 10, paddingTop: 4 },
  helperText: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  eventRow: {
    flexDirection: 'row',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
  },
  eventCode: { fontSize: 12.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  eventRight: { alignItems: 'flex-end', gap: 6 },
  eventAmount: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    color: colors.success,
    fontVariant: ['tabular-nums'],
  },
  retryButton: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
  },
  retryText: { fontSize: 11.5, fontFamily: Typography.fontFamily.bold, color: colors.primary },
  errorText: { marginTop: 4, fontSize: 11, lineHeight: 15, color: colors.danger },
  modalBackdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { fontSize: 16.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 18, paddingBottom: 36, gap: 12 },
  fieldLabel: { fontSize: 12.5, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  choiceBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceBtnActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  choiceBtnText: { fontSize: 12.5, fontFamily: Typography.fontFamily.bold, color: colors.textSecondary },
  bankChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bankChip: {
    minHeight: 34,
    paddingHorizontal: 11,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  bankChipActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  bankChipText: { fontSize: 12, fontFamily: Typography.fontFamily.bold, color: colors.textSecondary },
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
  switchDesc: { fontSize: 11.5, color: colors.textMuted, marginTop: 2 },
});
