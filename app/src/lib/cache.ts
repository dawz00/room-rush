import AsyncStorage from '@react-native-async-storage/async-storage';

const CACHE_PREFIX = 'rr_cache:';
const memoryCache = new Map<string, unknown>();

/**
 * Synchronous read from the in-memory SWR cache for 0 ms tab switches.
 */
export function getCached<T>(key: string): T | null {
  if (!memoryCache.has(key)) return null;
  return memoryCache.get(key) as T;
}

/**
 * Writes to the in-memory cache immediately and persists asynchronously to AsyncStorage.
 */
export function setCached<T>(key: string, value: T): void {
  memoryCache.set(key, value);
  void AsyncStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(value)).catch(() => {
    // ignore storage write failures (e.g., quota limits or restricted environments)
  });
}

/**
 * Reads from memory first; otherwise loads from AsyncStorage and populates the memory map.
 */
export async function hydrateCache<T>(key: string): Promise<T | null> {
  if (memoryCache.has(key)) {
    return memoryCache.get(key) as T;
  }
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}
