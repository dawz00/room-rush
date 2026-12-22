import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, Screen } from '@/components/ui';
import { getLegalDoc } from '@/content/legal';
import { useAuth } from '@/lib/authContext';
import { colors, spacing } from '@/theme';

export default function LegalScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { language } = useAuth();
  const doc = getLegalDoc(slug, language);

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.white} />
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

const styles = StyleSheet.create({
  content: {
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '900',
    flex: 1,
    textAlign: 'center',
  },
  spacer: { width: 40 },
  updated: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
  section: { gap: spacing.xs },
  heading: { color: colors.neonLime, fontSize: 15, fontWeight: '900' },
  body: { color: colors.textSecondary, fontSize: 14, lineHeight: 21 },
});
