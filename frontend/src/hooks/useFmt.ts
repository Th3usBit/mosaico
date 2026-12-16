import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { localeOf } from '../i18n';
import { makeFmt, type Fmt } from '../lib/format';

/** Formatadores já ligados ao idioma atual da interface. */
export function useFmt(): Fmt {
  const { i18n } = useTranslation();
  return useMemo(() => makeFmt(localeOf(i18n.language)), [i18n.language]);
}
