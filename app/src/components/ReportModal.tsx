import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { getFriendlyError, reportUser } from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';
import { Button } from './ui/Button';
import { ModalSheet } from './ui/ModalSheet';
import { useToast } from './ui/Toast';

const REASONS = [
  'cheating',
  'harassment',
  'inappropriate_name',
  'unsafe_photo',
  'other',
] as const;

interface ReportModalProps {
  visible: boolean;
  onClose: () => void;
  userId: string | null;
  matchId?: string | null;
  username?: string;
}

export function ReportModal({
  visible,
  onClose,
  userId,
  matchId = null,
  username,
}: ReportModalProps) {
  const { t, language } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [reason, setReason] = useState<string>('cheating');
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!userId) return;
    setLoading(true);
    try {
      await reportUser(userId, matchId, reason, details);
      showToast(t('report.submitted'), 'success');
      setDetails('');
      onClose();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={username ? `${t('report.title')} @${username}` : t('report.title')}
    >
      <View style={styles.list}>
        {REASONS.map((r) => {
          const active = r === reason;
          return (
            <Pressable
              key={r}
              onPress={() => setReason(r)}
              style={[styles.reason, active && styles.reasonActive]}
            >
              <Text allowFontScaling style={[styles.reasonText, active && styles.reasonTextActive]}>
                {t(`report.reasons.${r}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={details}
        onChangeText={setDetails}
        placeholder={t('report.detailsPlaceholder')}
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        multiline
        maxLength={300}
      />
      <Button
        title={t('report.submit')}
        onPress={handleSubmit}
        loading={loading}
        variant="danger"
      />
    </ModalSheet>
  );
}

const makeStyles = (c: PaletteColors) => ({
  list: {
    gap: spacing.xs,
  },
  reason: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: c.surface2,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  reasonActive: {
    borderColor: c.error,
    backgroundColor: 'rgba(239, 112, 118, 0.14)',
  },
  reasonText: {
    color: c.textSecondary,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  reasonTextActive: {
    color: c.textPrimary,
  },
  input: {
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    color: c.textPrimary,
    padding: spacing.md,
    minHeight: 74,
    textAlignVertical: 'top' as const,
    fontSize: 14,
  },
});
