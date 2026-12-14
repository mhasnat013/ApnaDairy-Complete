// Shared i18n: app language (English default + full Urdu), persisted in
// expo-secure-store under 'apnadairy.language'. The theme agent wraps the
// root layout with <LanguageProvider>, so useLanguage() works anywhere
// inside the app. t() falls back to English when Urdu is missing/empty.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

export type Language = 'en' | 'ur';
export const LANGUAGE_KEY = 'apnadairy.language';

export interface LangEntry {
  en: string;
  ur?: string;
}

interface LanguageValue {
  lang: Language;
  /** True for Urdu — screens flip rows/alignment with this. */
  isRTL: boolean;
  setLang: (l: Language) => void;
  t: (entry: LangEntry) => string;
}

const LanguageContext = createContext<LanguageValue>({
  lang: 'en',
  isRTL: false,
  setLang: () => {},
  t: (entry) => entry.en,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>('en');

  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(LANGUAGE_KEY)
      .then((v) => {
        if (alive && (v === 'en' || v === 'ur')) setLangState(v);
      })
      .catch(() => { /* default 'en' */ });
    return () => {
      alive = false;
    };
  }, []);

  const setLang = useCallback((l: Language) => {
    setLangState(l);
    // A storage failure never blocks the UI switch.
    SecureStore.setItemAsync(LANGUAGE_KEY, l).catch(() => {});
  }, []);

  const t = useCallback(
    (entry: LangEntry): string => {
      if (lang === 'ur' && entry.ur && entry.ur.trim()) return entry.ur;
      return entry.en;
    },
    [lang],
  );

  const value = useMemo(() => ({ lang, isRTL: lang === 'ur', setLang, t }), [lang, setLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageValue {
  return useContext(LanguageContext);
}
