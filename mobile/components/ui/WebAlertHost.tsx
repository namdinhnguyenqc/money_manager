/**
 * TrọCare Mobile — Cross-Platform Alert Host for Web Preview
 *
 * React Native Web's built-in Alert.alert is a no-op, which silently disables
 * confirmation dialogs (Delete, Send Zalo, Merge, Disconnect, Logout, etc.).
 * Mounting <WebAlertHost /> in the root layout bridges Alert.alert on web into
 * a crisp, accessible TrọCare confirmation modal while leaving iOS/Android native
 * Alert.alert completely untouched.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AlertButton,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';

type AlertRequest = {
  title: string;
  message?: string;
  buttons: AlertButton[];
};

type Listener = (req: AlertRequest) => void;
let activeListener: Listener | null = null;
const pendingQueue: AlertRequest[] = [];
let bridgeInstalled = false;

export function showWebAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
): void {
  const normalizedButtons: AlertButton[] =
    Array.isArray(buttons) && buttons.length > 0
      ? buttons
      : [{ text: 'Đóng', style: 'default' }];
  const req: AlertRequest = { title, message, buttons: normalizedButtons };
  if (activeListener) {
    activeListener(req);
  } else {
    pendingQueue.push(req);
  }
}

export function installWebAlertBridge(): void {
  if (Platform.OS !== 'web' || bridgeInstalled) return;
  bridgeInstalled = true;
  (Alert as any).alert = (
    title: string,
    message?: string,
    buttons?: AlertButton[],
  ) => {
    showWebAlert(title, message, buttons);
  };
}

export default function WebAlertHost() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [queue, setQueue] = useState<AlertRequest[]>([]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    installWebAlertBridge();
    const listener: Listener = (req) => {
      setQueue((prev) => [...prev, req]);
    };
    activeListener = listener;
    if (pendingQueue.length > 0) {
      const drained = pendingQueue.splice(0, pendingQueue.length);
      setQueue((prev) => [...prev, ...drained]);
    }
    return () => {
      if (activeListener === listener) activeListener = null;
    };
  }, []);

  if (Platform.OS !== 'web' || queue.length === 0) return null;

  const current = queue[0];

  const dismissAndRun = (btn?: AlertButton) => {
    setQueue((prev) => prev.slice(1));
    if (btn?.onPress) {
      // Run callback on next tick so modal closes smoothly before navigation/state updates
      setTimeout(() => {
        try {
          btn.onPress?.();
        } catch (err) {
          console.error('[WebAlertHost] Button callback failed:', err);
        }
      }, 0);
    }
  };

  const cancelButton = current.buttons.find((b) => b.style === 'cancel');

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => dismissAndRun(cancelButton)}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => dismissAndRun(cancelButton)}
        />
        <View
          style={styles.card}
          accessibilityRole="alert"
          accessibilityLabel={current.title}
        >
          <Text style={styles.title}>{current.title}</Text>
          {current.message ? (
            <Text style={styles.message}>{current.message}</Text>
          ) : null}

          <View
            style={[
              styles.actions,
              current.buttons.length > 2 && styles.actionsStacked,
            ]}
          >
            {current.buttons.map((btn, idx) => {
              const isDestructive = btn.style === 'destructive';
              const isCancel = btn.style === 'cancel';
              const isPrimary = !isCancel && !isDestructive;
              return (
                <TouchableOpacity
                  key={`${btn.text || 'btn'}-${idx}`}
                  style={[
                    styles.btn,
                    current.buttons.length <= 2 && styles.btnFlex,
                    isCancel && styles.btnCancel,
                    isPrimary && styles.btnPrimary,
                    isDestructive && styles.btnDestructive,
                  ]}
                  onPress={() => dismissAndRun(btn)}
                  activeOpacity={0.78}
                  accessibilityRole="button"
                  accessibilityLabel={btn.text || 'OK'}
                >
                  <Text
                    style={[
                      styles.btnText,
                      isCancel && styles.btnTextCancel,
                      (isPrimary || isDestructive) && styles.btnTextSolid,
                    ]}
                    numberOfLines={1}
                  >
                    {btn.text || 'OK'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 348,
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: {
    fontSize: 17,
    lineHeight: 23,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.2,
  },
  message: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
  },
  actions: {
    marginTop: 20,
    flexDirection: 'row',
    gap: 10,
  },
  actionsStacked: {
    flexDirection: 'column',
  },
  btn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnFlex: {
    flex: 1,
  },
  btnCancel: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  btnPrimary: {
    backgroundColor: colors.primary,
  },
  btnDestructive: {
    backgroundColor: colors.danger,
  },
  btnText: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.semibold,
  },
  btnTextCancel: {
    color: colors.textPrimary,
  },
  btnTextSolid: {
    color: colors.textWhite,
  },
});
