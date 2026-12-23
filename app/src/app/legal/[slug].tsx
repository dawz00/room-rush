import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, Screen } from '@/components/ui';
import { getLegalDoc } from '@/content/legal';
import { useAuth } from '@/lib/authContext';
import { spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export default function LegalScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { language } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const doc = getLegalDoc(slug, language);

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text allowFontScaling numberOfLines={1} style={styles.navTitle}>
          {doc.title}
        </Text>
        <View style={styles.spacer} />
      </View>

      <Text allowFontScaling style={styles.updated}>
        {doc.updated}
      </Text>

      {doc.sections.map((sec) => (
        <Card key={sec.heading} style={styles.section}>
          <Text allowFontScaling style={styles.heading}>
            {sec.heading}
          </Text>
          <Text allowFontScaling style={styles.body}>
            {sec.body}
          </Text>
        </Card>
      ))}
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  navBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  navTitle: {
    color: c.textPrimary,
    fontSize: 16,
    fontWeight: '900' as const,
    flex: 1,
    textAlign: 'center' as const,
  },
  spacer: { width: 40 },
  updated: {
    color: c.textMuted,
    fontSize: 12,
    textAlign: 'center' as const,
  },
  section: { gap: spacing.xs },
  heading: { color: c.neonLime, fontSize: 15, fontWeight: '900' as const },
  body: { color: c.textSecondary, fontSize: 14, lineHeight: 21 },
});
