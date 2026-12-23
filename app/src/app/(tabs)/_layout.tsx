import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useToast } from '@/components/ui';
import { useAuth } from '@/lib/authContext';
import { useProgressionUnlocked } from '@/lib/progression';
import { useAppTheme } from '@/theme';

export default function TabsLayout() {
  const { profile, showAdminUI, t, language } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const unlocked = useProgressionUnlocked(profile, showAdminUI);

  const lockedListener = {
    tabPress: (e: { preventDefault: () => void }) => {
      if (!unlocked) {
        e.preventDefault();
        showToast(
          language === 'ru'
            ? '🔒 Сыграй 1 матч, чтобы открыть этот раздел!'
            : '🔒 Play 1 match to unlock this tab!',
          'info'
        );
      }
    },
  };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.neonLime,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.surfaceBorder,
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 88 : 68,
          paddingBottom: Platform.OS === 'ios' ? 24 : 8,
          paddingTop: 8,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '800',
          letterSpacing: 0.3,
        },
      }}
    >
      <Tabs.Screen
        name="shop"
        listeners={lockedListener}
        options={{
          title: t('tabs.shop'),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={!unlocked ? 'lock-closed' : focused ? 'storefront' : 'storefront-outline'}
              size={!unlocked ? size - 3 : size}
              color={!unlocked ? colors.textMuted : typeof color === 'string' ? color : colors.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="leaderboard"
        listeners={lockedListener}
        options={{
          title: t('tabs.leaderboard'),
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name={!unlocked ? 'lock-closed' : 'trophy'}
              size={!unlocked ? size - 3 : size}
              color={!unlocked ? colors.textMuted : typeof color === 'string' ? color : colors.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: '',
          tabBarLabel: () => null,
          tabBarAccessibilityLabel: t('tabs.home'),
          tabBarIcon: ({ focused }) => (
            <View
              style={[
                styles.homePill,
                {
                  backgroundColor: colors.neonLime,
                  borderColor: colors.neonLimeDark,
                  shadowColor: colors.neonLime,
                  shadowOpacity: focused ? 0.5 : 0.25,
                  transform: [{ scale: focused ? 1.04 : 1 }],
                },
              ]}
            >
              <Ionicons
                name="flash"
                size={26}
                color={colors.inkOnLime}
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="friends"
        listeners={lockedListener}
        options={{
          title: language === 'ru' ? 'Социум' : 'Social',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name={!unlocked ? 'lock-closed' : 'shield-half'}
              size={!unlocked ? size - 3 : size}
              color={!unlocked ? colors.textMuted : typeof color === 'string' ? color : colors.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person" size={size} color={typeof color === 'string' ? color : colors.textMuted} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  homePill: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    borderBottomWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Platform.OS === 'ios' ? -10 : -14,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 7,
  },
});
