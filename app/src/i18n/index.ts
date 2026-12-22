import { getLocales } from 'expo-localization';
import type { Language } from '@/lib/types';
import en from './en';
import ru from './ru';

const dictionaries: Record<Language, Record<string, unknown>> = {
  en,
  ru,
};

export function detectDeviceLanguage(): Language {
  try {
    const code = getLocales()[0]?.languageCode?.toLowerCase() ?? 'en';
    if (code.startsWith('ru')) return 'ru';
  } catch {
    // Fallback to English if localization is unavailable
  }
  return 'en';
}

function resolvePath(obj: Record<string, unknown>, key: string): string | undefined {
  const parts = key.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof cur === 'string' ? cur : undefined;
}

export function translate(
  lang: Language,
  key: string,
  params?: Record<string, string | number>
): string {
  const raw =
    resolvePath(dictionaries[lang], key) ??
    resolvePath(dictionaries.en, key) ??
    key;
  if (!params) return raw;
  return raw.replace(/\{\{(\w+)\}\}/g, (_, k: string) =>
    params[k] !== undefined ? String(params[k]) : `{{${k}}}`
  );
}

export function localizeItemName(
  item: { name_en: string; name_ru: string } | null | undefined,
  lang: Language
): string {
  if (!item) return '';
  return lang === 'ru' ? item.name_ru || item.name_en : item.name_en || item.name_ru;
}
