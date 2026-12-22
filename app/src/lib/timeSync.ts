import { GAME_CONFIG } from '@/config/app';
import { computeClockOffset, type ClockSample } from './gameRules';
import { isSupabaseConfigured, supabase } from './supabase';

let currentOffsetMs = 0;
let lastSyncAt = 0;
let inflightSync: Promise<number> | null = null;

export function getClockOffsetMs(): number {
  return currentOffsetMs;
}

export function getServerNowMs(): number {
  return Date.now() + currentOffsetMs;
}

export function getLastSyncAgeMs(): number {
  return lastSyncAt ? Date.now() - lastSyncAt : Infinity;
}

export function getMonotonicMs(): number {
  if (typeof globalThis.performance?.now === 'function') {
    return globalThis.performance.now();
  }
  return Date.now();
}

export async function syncServerTime(force = false): Promise<number> {
  if (!isSupabaseConfigured) return currentOffsetMs;
  if (!force && lastSyncAt > 0 && Date.now() - lastSyncAt < GAME_CONFIG.timeSyncIntervalMs) {
    return currentOffsetMs;
  }
  if (inflightSync) return inflightSync;

  inflightSync = (async () => {
    const samples: ClockSample[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = Date.now();
      try {
        const { data, error } = await supabase.rpc('server_time');
        const t1 = Date.now();
        if (!error && data !== null && data !== undefined) {
          const serverMs = Number(data);
          if (Number.isFinite(serverMs)) {
            samples.push({ t0, t1, serverMs });
          }
        }
      } catch {
        // Ignore single sample failure
      }
    }
    if (samples.length > 0) {
      currentOffsetMs = computeClockOffset(samples);
      lastSyncAt = Date.now();
    }
    inflightSync = null;
    return currentOffsetMs;
  })();

  return inflightSync;
}
