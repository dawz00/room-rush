import { useEffect, useRef } from 'react';
import { GAME_CONFIG } from '@/config/app';
import { isSupabaseConfigured, supabase } from './supabase';

export function useMatchRealtime(
  matchId: string | undefined,
  onSignal: (event: 'state' | 'reaction', payload?: Record<string, unknown>) => void,
  pollIntervalMs: number = GAME_CONFIG.pollFallbackMs,
  enabled = true
): void {
  const signalRef = useRef(onSignal);
  useEffect(() => {
    signalRef.current = onSignal;
  }, [onSignal]);

  useEffect(() => {
    if (!matchId || !enabled || !isSupabaseConfigured) return;

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const setup = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token) {
          await supabase.realtime.setAuth(data.session.access_token);
        }
        if (cancelled) return;
        channel = supabase
          .channel(`match:${matchId}`, { config: { private: true } })
          .on('broadcast', { event: 'state' }, (msg) => {
            signalRef.current('state', msg.payload as Record<string, unknown> | undefined);
          })
          .on('broadcast', { event: 'reaction' }, (msg) => {
            signalRef.current('reaction', msg.payload as Record<string, unknown> | undefined);
          })
          .subscribe();
      } catch {
        // Polling fallback handles updates
      }
    };

    void setup();

    const timer = setInterval(() => {
      signalRef.current('state');
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [matchId, pollIntervalMs, enabled]);
}

export function useUserRealtime(
  userId: string | undefined,
  onEvent: (event: 'matched' | 'invite' | 'notification' | 'friend', payload?: Record<string, unknown>) => void
): void {
  const eventRef = useRef(onEvent);
  useEffect(() => {
    eventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!userId || !isSupabaseConfigured) return;

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const setup = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token) {
          await supabase.realtime.setAuth(data.session.access_token);
        }
        if (cancelled) return;
        channel = supabase
          .channel(`user:${userId}`, { config: { private: true } })
          .on('broadcast', { event: 'matched' }, (msg) => {
            eventRef.current('matched', msg.payload as Record<string, unknown> | undefined);
          })
          .on('broadcast', { event: 'invite' }, (msg) => {
            eventRef.current('invite', msg.payload as Record<string, unknown> | undefined);
          })
          .on('broadcast', { event: 'notification' }, (msg) => {
            eventRef.current('notification', msg.payload as Record<string, unknown> | undefined);
          })
          .on('broadcast', { event: 'friend' }, (msg) => {
            eventRef.current('friend', msg.payload as Record<string, unknown> | undefined);
          })
          .subscribe();
      } catch {
        // Ignore realtime errors gracefully
      }
    };

    void setup();

    return () => {
      cancelled = true;
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [userId]);
}
