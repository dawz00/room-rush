import { Redirect } from 'expo-router';
import React from 'react';
import { LoadingState, Screen } from '@/components/ui';
import { useAuth } from '@/lib/authContext';

export default function IndexGate() {
  const { ready, session, profile, onboardingDone, supabaseReady, t } = useAuth();

  if (!ready) {
    return (
      <Screen>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }

  // Allow inspecting home shell even before env vars are filled in preview
  if (!supabaseReady) {
    return <Redirect href="/(tabs)" />;
  }

  if (!session) {
    return <Redirect href={onboardingDone ? '/auth' : '/onboarding'} />;
  }

  if (!profile) {
    return <Redirect href="/profile-setup" />;
  }

  return <Redirect href="/(tabs)" />;
}
