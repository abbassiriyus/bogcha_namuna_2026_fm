'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import uzbek from './uz.json';
import crmUzbek from './crm-uz.json';
import callsUzbek from './calls-uz.json';

export type Language = 'ru' | 'uz';
const storageKey = 'namuna-language';
const messages: Readonly<Record<string, string>> = {...uzbek,...crmUzbek,...callsUzbek};
const locales = { ru: 'ru-RU', uz: 'uz-Latn-UZ' } as const;
const numberFormats = { ru: new Intl.NumberFormat(locales.ru), uz: new Intl.NumberFormat(locales.uz) };
const titles = { ru: 'NAMUNA BABY — забота в порядке', uz: 'NAMUNA BABY — bog‘cha boshqaruvi' };
const LanguageContext = createContext({ language: 'ru' as Language, selectLanguage: (_: Language) => {} });

function validLanguage(value: string | null): value is Language {
  return value === 'ru' || value === 'uz';
}
function savePreference(value: Language) {
  try { localStorage.setItem(storageKey, value); } catch { /* The switch also works with storage disabled. */ }
}
function initialLanguage(): Language {
  const linked = new URL(window.location.href).searchParams.get('lang');
  if (validLanguage(linked)) { savePreference(linked); return linked; }
  try {
    const saved = localStorage.getItem(storageKey);
    if (validLanguage(saved)) return saved;
  } catch { /* Fall back to the original interface language. */ }
  return 'ru';
}
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>('ru');
  useEffect(() => { setLanguage(initialLanguage()); }, []);
  useEffect(() => {
    document.documentElement.lang = language === 'uz' ? 'uz-Latn' : 'ru';
    document.title = titles[language];
  }, [language]);
  function selectLanguage(next: Language) {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', next);
    window.history.replaceState(window.history.state, '', url);
    savePreference(next);
    setLanguage(next);
  }
  return <LanguageContext.Provider value={{ language, selectLanguage }}>{children}</LanguageContext.Provider>;
}

export function useInterface() {
  const { language } = useContext(LanguageContext);
  function tr(key: string): string {
    if (language === 'ru') return key;
    const trimmed = key.trim();
    return Object.hasOwn(messages, trimmed) ? key.replace(trimmed, () => messages[trimmed]) : key;
  }
  function note(entry: { key?: string; note?: string }) {
    const text = entry.note ?? '';
    if (!entry.key || language === 'ru') return text;
    const days = /^Посещения: (\d+) дн\.$/.exec(text);
    if (days) return `${tr('Посещения:')} ${days[1]} ${tr('дн.')}`;
    const discount = /^(Скидка на месяц(?: снята)?): ([\s\S]*)$/.exec(text);
    return discount ? `${tr(discount[1])}: ${discount[2]}` : tr(text);
  }
  const money = (value: number) => numberFormats[language].format(value);
  const short = (value: number) => value >= 1e6 ? `${money(Math.round(value / 1e4) / 100)} ${tr('млн')}` : money(value);
  return { language, locale: locales[language], tr, money, short, note };
}
export function LanguageSwitch() {
  const { language, selectLanguage } = useContext(LanguageContext);
  return <div className="language-switch" role="group" aria-label={language === 'uz' ? 'Interfeys tili' : 'Язык интерфейса'}>
    <button type="button" lang="ru" aria-pressed={language === 'ru'} onClick={() => selectLanguage('ru')}>Русский</button>
    <button type="button" lang="uz-Latn" aria-pressed={language === 'uz'} onClick={() => selectLanguage('uz')}>O‘zbekcha</button>
  </div>;
}
