import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { LoadingState, Screen } from '@/components/ui';
import { useAuth } from '@/lib/authContext';

export default function AuthCallbackScreen() {
  const { refreshProfile, t } = useAuth();

  useEffect(() => {
    let active = true;
    const finish = async () => {
      const p = await refreshProfile();
      if (!active) return;
      router.replace(p ? '/(tabs)' : '/profile-setup');
    };
    void finish();
    return () => {
      active = false;
    };
  }, [refreshProfile]);

  return (
    <Screen>
      <LoadingState label={t('common.loading')} />
    </Screen>
  );
}
