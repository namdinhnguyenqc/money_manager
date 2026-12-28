/**
 * TrọCare Mobile — Contract Print Preview & Share Screen
 * Renders the formal legal contract layout, matching the A4 web structure.
 * Supports sharing via Native Share Sheets (Zalo, Gmail, Messages, etc.).
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Share,
} from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import { CardSkeleton } from '@/components/ui/Skeleton';
import DataErrorState from '@/components/ui/DataErrorState';
import { HeaderIconAction } from '@/components/ui/HeaderActions';
import StickyActionFooter from '@/components/ui/StickyActionFooter';
import Button from '@/components/ui/Button';
import { useAppToast } from '@/components/ui/ToastProvider';
import {
  describeServiceType,
  formatDateVN,
  formatMoney,
  getServiceUnitLabel,
  loadBoardingHouse,
  loadContract,
  loadOwnerProfile,
} from '@/lib/rentalOps';
import { loadProfile } from '@/lib/profile';

export default function ContractPrintScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { showError } = useAppToast();

  const [contract, setContract] = useState<any>(null);
  const [owner, setOwner] = useState<any>(null);
  const [facilityAddress, setFacilityAddress] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [c, o, fullProf] = await Promise.all([
        loadContract(String(id)),
        loadOwnerProfile().catch(() => null),
        loadProfile().catch(() => null),
      ]);
      setContract(c);
      setOwner({ ...(o || {}), ...(fullProf || {}) });
      if (c?.facility_id) {
        const bh = await loadBoardingHouse(String(c.facility_id)).catch(() => null);
        setFacilityAddress(bh?.address || '');
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải thông tin in hợp đồng.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Bản in hợp đồng' }} />
        <View style={styles.loadingContainer} accessibilityLabel="Đang chuẩn bị mẫu hợp đồng">
          <CardSkeleton />
          <CardSkeleton />
        </View>
      </View>
    );
  }

  if (!contract) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Bản in hợp đồng' }} />
        <DataErrorState
          title={loadError ? 'Chưa tải được mẫu hợp đồng' : 'Không tìm thấy hợp đồng'}
          message={loadError || 'Hợp đồng không tồn tại hoặc đã bị xóa.'}
          onRetry={loadData}
        />
      </View>
    );
  }

  const parsedStart = contract.start_date ? new Date(contract.start_date) : null;
  const signDate = parsedStart && !Number.isNaN(parsedStart.getTime()) ? parsedStart : new Date();
  const day = signDate.getDate();
  const month = signDate.getMonth() + 1;
  const year = signDate.getFullYear();

  const ownerName = owner?.fullName || owner?.name || owner?.full_name || '………………………………';
  const ownerPhone = owner?.phone || '…………………';
  const ownerIdCard = owner?.idCard || owner?.id_card || '…………………';
  const ownerFullAddress =
    [owner?.addressLine || owner?.address, owner?.districtName, owner?.provinceName]
      .filter((p) => p && p !== 'mobile' && p !== 'Chưa cập nhật')
      .join(', ') || '………………………………………………';

  const appliedServices: any[] = Array.isArray(contract.applied_services_snapshot)
    ? contract.applied_services_snapshot
    : [];
  const formatServiceLine = (s: any) => {
    const unitLabel = getServiceUnitLabel(s);
    const typeLabel = describeServiceType(s);
    const price = Number(s.applied_unit_price ?? s.unit_price ?? 0);
    const acSuffix =
      s.category === 'electricity'
        ? contract.has_ac
          ? ' (Có máy lạnh)'
          : ' (Không máy lạnh)'
        : '';
    return `${s.name}: ${price > 0 ? `${formatMoney(price)}${unitLabel}` : 'Theo thỏa thuận'} (${typeLabel})${acSuffix}`;
  };

  const displayAddress = facilityAddress || ownerFullAddress;

  const contractTextContent = [
    'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
    'Độc lập – Tự do – Hạnh phúc',
    '--------------------',
    '',
    'HỢP ĐỒNG THUÊ PHÒNG TRỌ',
    '',
    `Hôm nay ngày ${day} tháng ${month} năm ${year}; tại địa chỉ: ${displayAddress}`,
    'Chúng tôi gồm:',
    '',
    '1. Đại diện bên cho thuê phòng trọ (Bên A):',
    `Ông/bà: ${ownerName}`,
    `Địa chỉ: ${ownerFullAddress}`,
    `CMND/CCCD số: ${ownerIdCard}`,
    `Số điện thoại: ${ownerPhone}`,
    '',
    '2. Bên thuê phòng trọ (Bên B):',
    `Ông/bà: ${contract.tenant_name}`,
    `Số CMND/CCCD: ${contract.tenant_id_card || 'Chưa cung cấp'}`,
    `Số điện thoại: ${contract.tenant_phone || 'Chưa cung cấp'}`,
    '',
    `Hai bên cùng thống nhất thỏa thuận thuê phòng ${contract.room_name} tại địa chỉ ${displayAddress} với các điều khoản sau:`,
    `- Giá thuê: ${formatMoney(contract.rent_amount)} / tháng`,
    `- Tiền cọc: ${formatMoney(contract.deposit_amount)}`,
    ...appliedServices.map((s) => `- ${formatServiceLine(s)}`),
    `- Thời hạn hợp đồng: Từ ${formatDateVN(contract.start_date, '…')} đến ${formatDateVN(contract.end_date, '…')}`,
  ].join('\n');

  const handleShare = async () => {
    try {
      await Share.share({
        message: contractTextContent,
        title: `Hợp đồng thuê phòng ${contract.room_name}`,
      });
    } catch {
      showError('Không thể chia sẻ hợp đồng.', 'Chia sẻ chưa thành công');
    }
  };

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Bản in hợp đồng',
          headerRight: () => (
            <HeaderIconAction
              icon="share-outline"
              onPress={handleShare}
              accessibilityLabel="Chia sẻ hợp đồng"
            />
          ),
        }}
      />

      <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
        {/* Printable Paper (Always crisp white paper for clean Zalo/PDF sharing) */}
        <View style={styles.paper}>
          {/* Header */}
          <Text style={styles.nationalTitle}>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</Text>
          <Text style={styles.nationalSubtitle}>Độc lập – Tự do – Hạnh phúc</Text>
          <View style={styles.lineDecoration} />

          <Text style={styles.mainTitle}>HỢP ĐỒNG THUÊ PHÒNG TRỌ</Text>

          {/* Intro */}
          <Text style={styles.paragraph}>
            Hôm nay ngày <Text style={styles.boldText}>{day}</Text> tháng <Text style={styles.boldText}>{month}</Text> năm <Text style={styles.boldText}>{year}</Text>; tại địa điểm: <Text style={styles.italicText}>{displayAddress}</Text>.
          </Text>

          {/* Section A */}
          <Text style={styles.sectionTitle}>Chúng tôi gồm:</Text>
          <Text style={styles.partyTitle}>1. Đại diện bên cho thuê phòng trọ (Bên A):</Text>
          <View style={styles.detailsBlock}>
            <Text style={styles.paragraph}>Ông/bà: <Text style={styles.boldText}>{ownerName}</Text></Text>
            <Text style={styles.paragraph}>Nơi đăng ký HK: {ownerFullAddress}</Text>
            <Text style={styles.paragraph}>CMND/CCCD số: {ownerIdCard}</Text>
            <Text style={styles.paragraph}>Số điện thoại: <Text style={styles.boldText}>{ownerPhone}</Text></Text>
          </View>

          {/* Section B */}
          <Text style={styles.partyTitle}>2. Bên thuê phòng trọ (Bên B):</Text>
          <View style={styles.detailsBlock}>
            <Text style={styles.paragraph}>Ông/bà: <Text style={[styles.boldText, { textTransform: 'uppercase' }]}>{contract.tenant_name}</Text></Text>
            <Text style={styles.paragraph}>HKTT: {contract.tenant_address || "………………………………………………………………………"}</Text>
            <Text style={styles.paragraph}>Số CMND/CCCD: {contract.tenant_id_card || "…………………."}</Text>
            <Text style={styles.paragraph}>Số điện thoại: <Text style={styles.boldText}>{contract.tenant_phone || "………………………………………………..."}</Text></Text>
          </View>

          {/* Specifications */}
          <Text style={styles.paragraph}>
            Sau khi bàn bạc thống nhất, Bên A đồng ý cho Bên B thuê 01 phòng (Phòng <Text style={styles.boldText}>{contract.room_name}</Text>) tại địa chỉ {displayAddress} với các thỏa thuận chi tiết như sau:
          </Text>

          <View style={styles.specList}>
            <Text style={styles.specItem}>
              · Giá thuê phòng: <Text style={styles.boldText}>{formatMoney(contract.rent_amount)} / tháng</Text>.
            </Text>
            <Text style={styles.specItem}>
              · Tiền đặt cọc: <Text style={styles.boldText}>{formatMoney(contract.deposit_amount)}</Text>.
            </Text>
            {appliedServices.map((s, idx) => (
              <Text key={s.service_id || idx} style={styles.specItem}>
                · {s.name}:{' '}
                <Text style={styles.boldText}>
                  {Number(s.applied_unit_price ?? s.unit_price ?? 0) > 0
                    ? `${formatMoney(s.applied_unit_price ?? s.unit_price)}${getServiceUnitLabel(s)}`
                    : 'Theo thỏa thuận'}
                </Text>{' '}
                ({describeServiceType(s)}
                {s.category === 'electricity'
                  ? contract.has_ac
                    ? ', có máy lạnh'
                    : ', không máy lạnh'
                  : ''}
                ).
              </Text>
            ))}
            <Text style={styles.specItem}>
              · Thời hạn hợp đồng: Kể từ ngày <Text style={styles.boldText}>{formatDateVN(contract.start_date, '…')}</Text> đến ngày <Text style={styles.boldText}>{formatDateVN(contract.end_date, '…')}</Text>.
            </Text>
          </View>

          {/* Terms */}
          <Text style={styles.termsHeader}>TRÁCH NHIỆM CHUNG & CAM KẾT</Text>
          <Text style={styles.termParagraph}>
            - Bên B phải có trách nhiệm thanh toán đầy đủ các khoản tiền phòng, dịch vụ đúng hạn định.
          </Text>
          <Text style={styles.termParagraph}>
            - Bên B cam kết giữ gìn vệ sinh chung, bảo quản nguyên vẹn trang thiết bị cơ sở vật chất phòng cho thuê. Không làm ảnh hưởng trật tự công cộng các phòng kế bên.
          </Text>
          <Text style={styles.termParagraph}>
            - Bên A cam kết bàn giao phòng đúng hạn định, cung cấp các điều kiện điện nước ổn định phục vụ nhu cầu sinh hoạt của Bên B.
          </Text>

          {/* Signatures */}
          <View style={styles.signatureSection}>
            <View style={styles.sigCol}>
              <Text style={styles.sigTitle}>ĐẠI DIỆN BÊN B</Text>
              <Text style={styles.sigSubtitle}>(Ký và ghi rõ họ tên)</Text>
              <Text style={styles.sigName}>{contract.tenant_name}</Text>
            </View>
            <View style={styles.sigCol}>
              <Text style={styles.sigTitle}>ĐẠI DIỆN BÊN A</Text>
              <Text style={styles.sigSubtitle}>(Ký và ghi rõ họ tên)</Text>
              <Text style={styles.sigName}>{ownerName}</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      <StickyActionFooter>
        <Button
          title="Chia sẻ hợp đồng qua Zalo / Email"
          variant="primary"
          size="md"
          fullWidth
          onPress={handleShare}
          icon={<AppIcon name="share-social-outline" size={18} color={colors.textWhite} />}
        />
      </StickyActionFooter>
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 40, gap: 16 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: colors.background,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  shareBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primaryAlpha20,
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  loadingContainer: { flex: 1, padding: 16, gap: 14, backgroundColor: colors.background },
  errorText: { fontSize: 14, fontFamily: Typography.fontFamily.regular, color: colors.danger, textAlign: 'center' },
  backButtonOutline: { marginTop: 14, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  backButtonOutlineText: { fontSize: 13, fontFamily: Typography.fontFamily.bold, color: colors.textSecondary },
  
  paper: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
  },
  nationalTitle: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    textAlign: 'center',
    color: '#1e293b',
    letterSpacing: 0.2,
  },
  nationalSubtitle: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    textAlign: 'center',
    color: '#334155',
    marginTop: 2,
  },
  lineDecoration: {
    width: 80,
    height: 1,
    backgroundColor: '#334155',
    alignSelf: 'center',
    marginTop: 6,
    marginBottom: 20,
  },
  mainTitle: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.bold,
    textAlign: 'center',
    color: '#0f172a',
    marginBottom: 24,
  },
  paragraph: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: '#334155',
    lineHeight: 20,
    marginBottom: 8,
  },
  boldText: {
    fontFamily: Typography.fontFamily.bold,
  },
  italicText: {
    fontStyle: 'italic',
  },
  sectionTitle: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    color: '#0f172a',
    marginTop: 12,
    marginBottom: 6,
    textDecorationLine: 'underline',
  },
  partyTitle: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    color: '#1e293b',
    marginTop: 8,
    marginBottom: 4,
  },
  detailsBlock: {
    paddingLeft: 12,
    marginBottom: 10,
  },
  specList: {
    paddingLeft: 4,
    marginVertical: 12,
    gap: 6,
  },
  specItem: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: '#334155',
  },
  termsHeader: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    color: '#0f172a',
    marginTop: 14,
    marginBottom: 8,
  },
  termParagraph: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.regular,
    color: '#475569',
    lineHeight: 18,
    marginBottom: 6,
    paddingLeft: 6,
  },
  signatureSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 36,
    paddingHorizontal: 8,
  },
  sigCol: {
    alignItems: 'center',
    width: '45%',
  },
  sigTitle: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    color: '#0f172a',
  },
  sigSubtitle: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.regular,
    color: '#64748b',
    marginTop: 2,
    marginBottom: 48,
  },
  sigName: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    color: '#0f172a',
    textAlign: 'center',
  },
  shareIndicatorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  shareIndicatorText: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: '#fff',
  },
});
