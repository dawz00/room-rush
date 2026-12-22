import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect } from 'react';
import { LoadingState, Screen, useToast } from '@/components/ui';
import { getFriendlyError, joinLobby } from '@/lib/api';
import { useAuth } from '@/lib/authContext';

export default function JoinByCodeScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { language, t } = useAuth();
  const { showToast } = useToast();

  useEffect(() => {
    let active = true;
    const join = async () => {
      if (!code) {
        router.replace('/(tabs)');
        return;
      }
      try {
        const res = await joinLobby(code);
        if (!active) return;
        router.replace({ pathname: '/lobby/[id]', params: { id: res.match_id } });
      } catch (err) {
        if (!active) return;
        showToast(getFriendlyError(err, language), 'error');
        router.replace('/(tabs)');
      }
    };
    void join();
    return () => {
      active = false;
    };
  }, [code, language, showToast]);

  return (
    <Screen>
      <LoadingState label={t('common.loading')} />
    </Screen>
  );
}
