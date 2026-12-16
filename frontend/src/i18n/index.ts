import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import pt from './pt.json';
import en from './en.json';
import es from './es.json';

export const LANGS = [
  { code: 'pt', label: 'Português', locale: 'pt-BR' },
  { code: 'en', label: 'English', locale: 'en-US' },
  { code: 'es', label: 'Español', locale: 'es-ES' },
] as const;
export type Lang = (typeof LANGS)[number]['code'];

const KEY = 'mosaico.lang';

export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && LANGS.some((l) => l.code === saved)) return saved as Lang;
  } catch { /* armazenamento indisponível */ }
  for (const tag of navigator.languages ?? [navigator.language]) {
    const base = tag.slice(0, 2).toLowerCase();
    if (LANGS.some((l) => l.code === base)) return base as Lang;
  }
  return 'pt';
}

export function saveLang(lang: Lang) {
  try { localStorage.setItem(KEY, lang); } catch { /* ignora */ }
}

export const localeOf = (lang: string) => LANGS.find((l) => l.code === lang)?.locale ?? 'pt-BR';

void i18n.use(initReactI18next).init({
  resources: { pt: { translation: pt }, en: { translation: en }, es: { translation: es } },
  lng: detectLang(),
  fallbackLng: 'pt',
  interpolation: { escapeValue: false },
});

export default i18n;
