import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import type { Profile } from '@/lib/types';

export const FIRST_GAME_DONE_KEY = 'roomrush:first_game_done_v1';

let memoryFirstGameDone = false;
const listeners = new Set<(val: boolean) => void>();

export function markFirstGameDone(): void {
  memoryFirstGameDone = true;
  void AsyncStorage.setItem(FIRST_GAME_DONE_KEY, 'true');
  listeners.forEach((fn) => fn(true));
}

export function useProgressionUnlocked(profile: Profile | null, showAdminUI: boolean): boolean {
  const [localDone, setLocalDone] = useState(memoryFirstGameDone);

  useEffect(() => {
    let mounted = true;
    const listener = (val: boolean) => {
      if (mounted) setLocalDone(val);
    };
    listeners.add(listener);

    if (!memoryFirstGameDone) {
      void AsyncStorage.getItem(FIRST_GAME_DONE_KEY).then((v) => {
        if (v === 'true') {
          memoryFirstGameDone = true;
          if (mounted) setLocalDone(true);
        }
      });
    }

    return () => {
      mounted = false;
      listeners.delete(listener);
    };
  }, []);

  if (showAdminUI) return true;
  if ((profile?.matches_played ?? 0) >= 1) return true;
  return localDone;
}
