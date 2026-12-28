import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import * as ImagePicker from 'expo-image-picker';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import { apiPost } from '@/lib/api';
import { useAppToast } from '@/components/ui/ToastProvider';

type AttachmentPayload = {
  fileUrl: string;
  fileName: string;
  fileType: string;
};

export default function NewFeedbackScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<'bug' | 'suggestion' | 'support'>('bug');
  const [category, setCategory] = useState<'ui' | 'function' | 'data' | 'payment' | 'invoice' | 'other'>('ui');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [relatedScreen, setRelatedScreen] = useState('');
  const [attachments, setAttachments] = useState<AttachmentPayload[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const handlePickImage = async () => {
    if (attachments.length >= 5) {
      Alert.alert('Giới hạn', 'Bạn chỉ có thể chọn tối đa 5 ảnh đính kèm.');
      return;
    }

    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== ImagePicker.PermissionStatus.GRANTED) {
      Alert.alert('Quyền truy cập', 'Cần quyền truy cập thư viện ảnh để đính kèm minh chứng.');
      return;
    }

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: 5 - attachments.length,
        quality: 0.6,
        base64: true,
      });

      if (result.canceled || !result.assets) return;

      const newAttachments: AttachmentPayload[] = result.assets.map((asset) => {
        const fileType = asset.mimeType || 'image/jpeg';
        const fileName = asset.fileName || `attachment_${Date.now()}.jpg`;
        const fileUrl = `data:${fileType};base64,${asset.base64}`;
        return { fileUrl, fileName, fileType };
      });

      setAttachments((prev) => [...prev, ...newAttachments]);
    } catch (err: any) {
      console.warn('Image picking error:', err.message);
    }
  };

  const handleRemoveImage = (idx: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      showError('Vui lòng nhập tiêu đề ngắn gọn.', 'Thiếu thông tin');
      return;
    }
    if (!description.trim()) {
      showError('Vui lòng mô tả chi tiết lỗi hoặc góp ý.', 'Thiếu thông tin');
      return;
    }

    setSubmitting(true);
    try {
      await apiPost('/owner/feedback', {
        title: title.trim(),
        description: description.trim(),
        type,
        category,
        priority,
        relatedScreen: relatedScreen.trim() || undefined,
        attachments,
      });

      showSuccess('Báo cáo lỗi/góp ý đã được gửi.');
      router.back();
    } catch (err: any) {
      showError(err.message || 'Không thể gửi báo cáo lỗi. Vui lòng thử lại.', 'Gửi báo cáo chưa thành công');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} hitSlop={12} onPress={() => router.back()}>
          <AppIcon name="chevron-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Tạo báo cáo lỗi mới</Text>
        <View style={{ width: 44 }} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Tiêu đề lỗi / góp ý *</Text>
          <TextInput
            style={styles.textInput}
            placeholder="Ví dụ: Lỗi lưu hóa đơn"
            placeholderTextColor={colors.textMuted}
            value={title}
            onChangeText={setTitle}
            maxLength={100}
          />
        </View>

        <View style={styles.row}>
          <View style={[styles.inputGroup, { flex: 1 }]}>
            <Text style={styles.label}>Phân loại</Text>
            <View style={styles.selectorContainer}>
              <TouchableOpacity
                style={[styles.selectorButton, type === 'bug' && styles.selectorActive]}
                onPress={() => setType('bug')}
              >
                <Text style={[styles.selectorLabel, type === 'bug' && styles.selectorLabelActive]}>Báo lỗi</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.selectorButton, type === 'suggestion' && styles.selectorActive]}
                onPress={() => setType('suggestion')}
              >
                <Text style={[styles.selectorLabel, type === 'suggestion' && styles.selectorLabelActive]}>Góp ý</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Lĩnh vực liên quan</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {Object.entries({
              ui: 'Giao diện',
              function: 'Tính năng',
              data: 'Dữ liệu',
              payment: 'Thanh toán',
              invoice: 'Hóa đơn',
              other: 'Khác',
            }).map(([key, value]) => {
              const active = category === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setCategory(key as any)}
                >
                  <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{value}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Mức độ cấp thiết</Text>
          <View style={styles.priorityRow}>
            {(['low', 'medium', 'high', 'urgent'] as const).map((p) => {
              const active = priority === p;
              const labels = { low: 'Thấp', medium: 'Vừa', high: 'Cao', urgent: 'Khẩn' };
              const priorityColors = { low: colors.textMuted, medium: colors.primary, high: colors.warning, urgent: colors.danger };
              return (
                <TouchableOpacity
                  key={p}
                  style={[styles.priorityBtn, active && { borderColor: priorityColors[p], backgroundColor: `${priorityColors[p]}18` }]}
                  onPress={() => setPriority(p)}
                >
                  <Text style={[styles.priorityText, active && { color: priorityColors[p], fontFamily: Typography.fontFamily.bold }]}>
                    {labels[p]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Màn hình liên quan</Text>
          <TextInput
            style={styles.textInput}
            placeholder="Ví dụ: Hóa đơn, Thu/Chi, Báo cáo..."
            placeholderTextColor={colors.textMuted}
            value={relatedScreen}
            onChangeText={setRelatedScreen}
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Mô tả chi tiết *</Text>
          <TextInput
            style={[styles.textInput, styles.textArea]}
            placeholder="Mô tả lỗi, các bước đã thao tác, kết quả mong đợi..."
            placeholderTextColor={colors.textMuted}
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={5}
            textAlignVertical="top"
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Hình ảnh minh chứng ({attachments.length}/5)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.imageScroll}>
            {attachments.map((att, idx) => (
              <View key={idx} style={styles.imageWrapper}>
                <Image source={{ uri: att.fileUrl }} style={styles.previewImage} />
                <TouchableOpacity style={styles.removeImageBtn} onPress={() => handleRemoveImage(idx)}>
                  <AppIcon name="close" size={14} color={colors.textWhite} />
                </TouchableOpacity>
              </View>
            ))}

            {attachments.length < 5 && (
              <TouchableOpacity style={styles.pickImageBtn} onPress={handlePickImage} activeOpacity={0.72}>
                <AppIcon name="camera-outline" size={24} color={colors.textMuted} />
                <Text style={styles.pickImageText}>Thêm ảnh</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </View>

        <TouchableOpacity
          style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
          onPress={handleSubmit}
          disabled={submitting}
          activeOpacity={0.8}
        >
          {submitting ? (
            <ActivityIndicator size="small" color={colors.textWhite} />
          ) : (
            <Text style={styles.submitText}>Gửi báo cáo lỗi</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: { flex: 1 },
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
    fontSize: 16,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  scroll: {
    padding: 16,
    gap: 16,
    paddingBottom: 48,
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
  },
  textInput: {
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    fontSize: 14,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textPrimary,
  },
  textArea: {
    height: 110,
    paddingTop: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  selectorContainer: {
    flexDirection: 'row',
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: 3,
    gap: 4,
  },
  selectorButton: {
    flex: 1,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectorActive: {
    backgroundColor: colors.primaryAlpha20,
  },
  selectorLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textMuted,
  },
  selectorLabelActive: {
    color: colors.primary,
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 4,
  },
  chip: {
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryAlpha20,
  },
  chipLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  chipLabelActive: {
    color: colors.primary,
    fontFamily: Typography.fontFamily.semibold,
  },
  priorityRow: {
    flexDirection: 'row',
    gap: 8,
  },
  priorityBtn: {
    flex: 1,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  priorityText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  imageScroll: {
    gap: 10,
    paddingVertical: 4,
  },
  imageWrapper: {
    position: 'relative',
    width: 68,
    height: 68,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  previewImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  removeImageBtn: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickImageBtn: {
    width: 68,
    height: 68,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.surface,
  },
  pickImageText: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textMuted,
  },
  submitBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  submitBtnDisabled: {
    backgroundColor: colors.textMuted,
  },
  submitText: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textWhite,
  },
});
