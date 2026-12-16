import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localeOf } from '../i18n';
import { b3Session } from '../lib/b3Hours';
import { B3_TIME_ZONE } from '../lib/format';

/** Diz se o pregão está aberto e até quando, ou quando ele abre. */
export function MarketHours() {
  const { t, i18n } = useTranslation();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const s = b3Session(now);
  const locale = localeOf(i18n.language);
  // O horário segue o jeito do idioma (17:55 ou 05:55 PM), como o resto da tela.
  const clock = (time: string) => new Date(`2026-01-05T${time}:00-03:00`)
    .toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: B3_TIME_ZONE });
  // O próximo pregão nunca está a uma semana ou mais: o dia da semana basta ("segunda", sem o "-feira").
  const weekday = (day: string) => new Date(`${day}T12:00:00Z`)
    .toLocaleDateString(locale, { weekday: 'long', timeZone: 'UTC' }).replace('-feira', '');
  return (
    <p className={s.open ? 'hours open' : 'hours'}>
      <strong>{t(s.open ? 'hours.open' : 'hours.closed')}</strong>
      {' - '}{s.open ? t('hours.closes', { time: clock(s.closes) }) : t(`hours.${s.when}`, { time: clock(s.opens), day: weekday(s.day) })}
      <span className="zone"> {t('hours.zone')}</span>
    </p>
  );
}
