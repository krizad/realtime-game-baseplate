import { useCallback, useEffect, useState } from 'react';
import { useI18nStore } from '@/store/useI18nStore';
import { dictionaries, Language } from '@/i18n/dictionaries';

export function useTranslate() {
  const language = useI18nStore((state) => state.language);
  const setLanguage = useI18nStore((state) => state.setLanguage);

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const t = useCallback(
    (keyString: string, params?: Record<string, string | number>) => {
      const activeLanguage = mounted ? language : 'en';
      const keys = keyString.split('.');

      const getTranslation = (lang: Language): unknown => {
        let current: unknown = dictionaries[lang];
        for (const key of keys) {
          if (typeof current !== 'object' || current === null) return undefined;
          const next = (current as Record<string, unknown>)[key];
          if (next === undefined) return undefined;
          current = next;
        }
        return current;
      };

      let translation = getTranslation(activeLanguage);
      if (translation === undefined && activeLanguage !== 'en') {
        translation = getTranslation('en');
      }
      if (typeof translation !== 'string') return keyString;

      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          translation = (translation as string).replace(
            new RegExp(`{${key}}`, 'g'),
            String(value),
          );
        });
      }

      return translation;
    },
    [language, mounted],
  );

  return { t, language: mounted ? language : 'en', setLanguage, mounted };
}
