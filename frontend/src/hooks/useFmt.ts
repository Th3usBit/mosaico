import { useTranslation } from 'react-i18next';
import { localeOf } from '../i18n';
import { makeFmt, type Fmt } from '../lib/format';

// Criar formatadores do Intl é caro, e cada bloco do mapa usa um: fica um conjunto por idioma para o site todo.
const byLocale = new Map<string, Fmt>();
function fmtOf(locale: string): Fmt {
  let fmt = byLocale.get(locale);
  if (!fmt) byLocale.set(locale, (fmt = makeFmt(locale)));
  return fmt;
}

/** Formatadores já ligados ao idioma atual da interface. */
export function useFmt(): Fmt {
  const { i18n } = useTranslation();
  return fmtOf(localeOf(i18n.language));
}
