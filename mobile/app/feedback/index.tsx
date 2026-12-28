import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import { HeaderIconAction } from '@/components/ui/HeaderActions';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { ListScreenSkeleton } from '@/components/ui/Skeleton';
import { ScreenReveal } from '@/components/ui/Motion';
import { apiGet } from '@/lib/api';

type FeedbackReport = {
  id: string;
  title: string;
  description: string;
  type: 'bug' | 'suggestion' | 'support';
  category: 'ui' | 'function' | 'data' | 'payment' | 'invoice' | 'other';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'new' | 'in_progress' | 'resolved' | 'reopened' | 'closed';
  created_at: string;
  comments_count: number;
};

const typeLabels = {
  bug: 'Báo lỗi',
  suggestion: 'Góp ý',
  support: 'Hỗ trợ',
};

export default function FeedbackListScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const statusMap = useMemo(
    () => ({
      new: { label: 'Mới gửi', color: colors.primary, bg: colors.primaryLight },
      in_progress: { label: 'Đang xử lý', color: colors.warning, bg: colors.warningLight },
      resolved: { label: 'Đã xử lý xong', color: colors.successDark, bg: colors.successLight },
      reopened: { label: 'Yêu cầu lại', color: colors.danger, bg: colors.dangerLight },
      closed: { label: 'Đã đóng', color: colors.textMuted, bg: colors.surfaceMuted },
    }),
    [colors],
  );
  const router = useRouter();
  const [reports, setReports] = useState<FeedbackReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'all' | 'active' | 'resolved'>('all');

  const fetchReports = useCallback(async () => {
    try {
      const res = await apiGet<{ data: FeedbackReport[] }>('/owner/feedback');
      setReports(res?.data || []);
    } catch (err: any) {
      console.warn('Failed to load feedback reports on mobile:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchReports();
    }, [fetchReports])
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchReports();
  };

  const filteredReports = reports.filter((r) => {
    if (activeTab === 'active') return ['new', 'in_progress', 'reopened'].includes(r.status);
    if (activeTab === 'resolved') return ['resolved', 'closed'].includes(r.status);
    return true;
  });

  const renderItem = ({ item }: { item: FeedbackReport }) => {
    const config = statusMap[item.status] || { label: item.status, color: colors.textMuted, bg: colors.border };
    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.72}
        onPress={() => router.push(`/feedback/${item.id}` as any)}
      >
        <View style={styles.cardHeader}>
          <View style={styles.typeBadge}>
            <Text style={styles.typeText}>{typeLabels[item.type] || item.type}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: config.bg }]}>
            <Text style={[styles.statusText, { color: config.color }]}>{config.label}</Text>
          </View>
        </View>

        <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.desc} numberOfLines={2}>{item.description}</Text>

        <View style={styles.cardFooter}>
          <View style={styles.meta}>
            <AppIcon name="time-outline" size={13} color={colors.textMuted} />
            <Text style={styles.metaText}>{new Date(item.created_at).toLocaleDateString('vi-VN')}</Text>
          </View>
          <View style={styles.commentsBadge}>
            <AppIcon name="chatbubble-ellipses-outline" size={13} color={colors.primary} />
            <Text style={styles.commentsText}>{item.comments_count} phản hồi</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Báo cáo lỗi & Góp ý',
          headerRight: () => (
            <HeaderIconAction
              icon="add"
              tone="primary"
              onPress={() => router.push('/feedback/new' as any)}
              accessibilityLabel="Tạo báo cáo mới"
            />
          ),
        }}
      />

      <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 }}>
        <SegmentedControl
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { key: 'all', label: 'Tất cả' },
            { key: 'active', label: 'Đang xử lý' },
            { key: 'resolved', label: 'Lịch sử' },
          ]}
        />
      </View>

      {loading ? (
        <ListScreenSkeleton rows={4} />
      ) : filteredReports.length === 0 ? (
        <View style={styles.empty}>
          <AppIcon name="chatbubbles-outline" size={48} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Chưa có báo cáo nào</Text>
          <Text style={styles.emptyText}>Bấm nút (+) để gửi góp ý hoặc báo lỗi.</Text>
          <TouchableOpacity
            style={styles.emptyAction}
            onPress={() => router.push('/feedback/new' as any)}
            activeOpacity={0.82}
          >
            <AppIcon name="add" size={18} color={colors.textWhite} />
            <Text style={styles.emptyActionText}>Tạo báo cáo</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredReports}
          renderItem={renderItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        />
      )}

      {!loading && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => router.push('/feedback/new' as any)}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="Tạo báo cáo mới"
        >
          <AppIcon name="add" size={28} color={colors.textWhite} />
        </TouchableOpacity>
      )}
    </View>
  );
}

function TabButton({ styles, label, active, onPress }: { styles: ReturnType<typeof createStyles>; label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      style={[styles.tabButton, active && styles.tabButtonActive]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  addButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  tabContainer: {
    flexDirection: 'row',
    padding: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  tabButton: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  tabButtonActive: {
    backgroundColor: colors.primaryAlpha20,
  },
  tabLabel: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  tabLabelActive: {
    color: colors.primary,
    fontFamily: Typography.fontFamily.bold,
  },
  list: {
    padding: 16,
    paddingBottom: 104,
    gap: 12,
  },
  card: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: colors.background,
  },
  typeText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  statusText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
  },
  title: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  desc: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: 10,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderColor: colors.borderLight,
    paddingTop: 8,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
  },
  commentsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  commentsText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.primary,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  emptyText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyAction: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: colors.primary,
  },
  emptyActionText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textWhite,
  },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 22,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 14,
    elevation: 8,
  },
});
