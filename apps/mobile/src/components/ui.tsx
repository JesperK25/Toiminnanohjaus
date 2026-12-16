// Small shared UI pieces. Touch targets are at least 48 dp, and status is always shown
// with text as well as colour.
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import type { VisitStatus } from '@kotiohjaus/shared';
import { fi } from '@/lib/fi';

export const colors = {
  background: '#f1f5f9',
  surface: '#ffffff',
  border: '#cbd5e1',
  text: '#0f172a',
  muted: '#475569',
  primary: '#3730a3',
  primaryPressed: '#312e81',
  onPrimary: '#ffffff',
  danger: '#b91c1c',
  dangerSurface: '#fef2f2',
  warningSurface: '#fffbeb',
  warningText: '#78350f',
  successSurface: '#ecfdf5',
  successText: '#065f46',
  infoSurface: '#e0f2fe',
  infoText: '#075985',
} as const;

/** The coloured header panels (day and visit): indigo with soft sky-blue shapes. */
export const heroColors = {
  background: '#3f3cbb',
  shapeA: '#38bdf8',
  shapeB: '#818cf8',
  text: '#ffffff',
  soft: '#e0e7ff',
  button: 'rgba(255, 255, 255, 0.18)',
  tile: 'rgba(255, 255, 255, 0.14)',
} as const;

type ButtonVariant = 'primary' | 'secondary' | 'danger';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  busy?: boolean;
  /** Extra tall, for the main action of a screen (start / end visit). */
  large?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
  large = false,
  style,
  testID,
}: ButtonProps) {
  const inactive = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        large && styles.buttonLarge,
        variant === 'primary' && {
          backgroundColor: pressed ? colors.primaryPressed : colors.primary,
        },
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'danger' && styles.buttonDanger,
        inactive && styles.buttonDisabled,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={variant === 'primary' ? colors.onPrimary : colors.primary} />
      ) : (
        <Text
          style={[
            styles.buttonLabel,
            large && styles.buttonLabelLarge,
            variant === 'secondary' && { color: colors.text },
            variant === 'danger' && { color: colors.danger },
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const STATUS_STYLE: Record<VisitStatus, { backgroundColor: string; color: string }> = {
  planned: { backgroundColor: '#e2e8f0', color: colors.text },
  in_progress: { backgroundColor: colors.infoSurface, color: colors.infoText },
  done: { backgroundColor: colors.successSurface, color: colors.successText },
  cancelled: { backgroundColor: '#e2e8f0', color: colors.muted },
  missed: { backgroundColor: colors.warningSurface, color: colors.warningText },
};

export function StatusBadge({ status }: { status: VisitStatus }) {
  const tone = STATUS_STYLE[status];
  return (
    <View style={[styles.badge, { backgroundColor: tone.backgroundColor }]}>
      <Text style={[styles.badgeText, { color: tone.color }]}>{fi.status[status]}</Text>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" style={styles.sectionTitle}>
      {children}
    </Text>
  );
}

type NoticeTone = 'info' | 'warning' | 'error' | 'success';

const NOTICE_STYLE: Record<NoticeTone, { backgroundColor: string; color: string }> = {
  info: { backgroundColor: colors.infoSurface, color: colors.infoText },
  warning: { backgroundColor: colors.warningSurface, color: colors.warningText },
  error: { backgroundColor: colors.dangerSurface, color: colors.danger },
  success: { backgroundColor: colors.successSurface, color: colors.successText },
};

export function Notice({ tone = 'info', children }: { tone?: NoticeTone; children: ReactNode }) {
  const palette = NOTICE_STYLE[tone];
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[styles.notice, { backgroundColor: palette.backgroundColor }]}
    >
      <Text style={[styles.noticeText, { color: palette.color }]}>{children}</Text>
    </View>
  );
}

export function CenteredMessage({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

export function LoadingScreen() {
  return (
    <CenteredMessage>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.loadingText}>{fi.loading}</Text>
    </CenteredMessage>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12 },
  button: {
    minHeight: 52,
    borderRadius: 10,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  buttonLarge: { minHeight: 64 },
  buttonSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  buttonDanger: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.danger },
  buttonDisabled: { opacity: 0.5 },
  buttonLabel: { color: colors.onPrimary, fontSize: 17, fontWeight: '600' },
  buttonLabelLarge: { fontSize: 20 },
  badge: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 13, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 6,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  notice: { borderRadius: 10, padding: 12 },
  noticeText: { fontSize: 15, lineHeight: 21 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  loadingText: { color: colors.muted, fontSize: 15 },
  title: { fontSize: 24, fontWeight: '700', color: colors.text },
  body: { fontSize: 16, lineHeight: 23, color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 17,
    color: colors.text,
  },
});
