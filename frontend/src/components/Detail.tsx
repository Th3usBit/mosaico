import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { binOf } from '../lib/scale';
import type { Asset, Profile } from '../types';
import type { Fmt } from '../lib/format';
import { tradingViewUrl } from '../lib/format';
import { useFmt } from '../hooks/useFmt';
import { useProfile } from '../hooks/useProfile';
import { LANGS } from '../i18n';
import { AssetLogo } from './AssetLogo';

const External = () => (
  <svg width="12" height="12" viewBox="0 0 13 13" aria-hidden="true"><path d="M5 2H2.5A1.5 1.5 0 0 0 1 3.5v7A1.5 1.5 0 0 0 2.5 12h7a1.5 1.5 0 0 0 1.5-1.5V8M8 1h4v4M12 1L6 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/** "https://www.petrobras.com.br/pt/" -> "petrobras.com.br". Só aceita https. */
function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.hostname.replace(/^www\./, '') : null;
  } catch { return null; }
}

const FUNDS = new Set<Profile['kind']>(['fii', 'etf', 'bdr-etf']);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** O texto do "Sobre": da Wikipédia quando há; senão, montado com os dados públicos, no idioma da interface. */
function aboutText(p: Profile, t: TFunction, fmt: Fmt): { text: string; lang: string | null } {
  const f = p.facts;
  if (p.summary) return { text: p.summary, lang: p.lang };
  switch (p.kind) {
    case 'fii': {
      const management = f.management ? t(`detail.managements.${f.management}`, { defaultValue: f.management.toLowerCase() }) : '—';
      if (!f.segment && !f.management) return { text: t('detail.fiiTextBare'), lang: null };
      let text = f.segment
        ? t('detail.fiiText', { segment: t(`detail.segments.${f.segment}`, { defaultValue: f.segment.toLowerCase() }), management })
        : t('detail.fiiTextNoSeg', { management });
      if (f.since) {
        const worth = f.netWorth != null ? fmt.money(f.netWorth) : null;
        const tail = worth == null ? '.'
          : f.holders != null ? t('detail.fiiSize', { holders: fmt.count(f.holders), worth })
            : t('detail.fiiSizeNoHolders', { worth });
        text += ` ${t('detail.fiiSince', { year: f.since })}${tail}`;
      }
      return { text, lang: null };
    }
    case 'etf': {
      let text = t(`detail.etfTexts.${f.segment ?? 'ANY'}`, { defaultValue: t('detail.etfTexts.ANY') });
      if (f.administrator && f.manager) text += ` ${t('detail.etfWho', { administrator: f.administrator, manager: f.manager })}`;
      if (f.netWorth != null) text += ` ${t('detail.etfWorth', { worth: fmt.money(f.netWorth) })}`;
      return { text, lang: null };
    }
    case 'bdr-etf':
      return { text: t('detail.bdrEtfText'), lang: null };
    case 'bdr':
      return { text: t('detail.bdrNoText', { name: f.name ?? p.ticker }), lang: null };
    default:
      // Sem artigo: a atividade que a empresa declara à B3 (só existe em português).
      if (f.activity) return { text: f.activity, lang: 'pt' };
      // Nem atividade: ao menos o setor, no nível mais específico.
      return { text: f.industry ? t('detail.companyInSector', { industry: f.industry.split(' / ').at(-1)!.toLocaleLowerCase('pt') }) : t('detail.companyNoText'), lang: null };
  }
}

/** Linhas da ficha, só com o que a origem informou. */
function factRows(p: Profile, t: TFunction, fmt: Fmt): [string, string][] {
  const f = p.facts;
  const rows: [string, string | number | null | undefined][] = [];
  rows.push(['name', f.name]);
  if (p.kind === 'fii') {
    rows.push(['segment', f.segment && cap(t(`detail.segments.${f.segment}`, { defaultValue: f.segment }))]);
    // Gestão e início já estão no texto.
    rows.push(['administrator', f.administrator]);
    rows.push(['netWorth', f.netWorth != null ? fmt.money(f.netWorth) : null], ['holders', f.holders != null ? fmt.count(f.holders) : null]);
  } else if (p.kind === 'etf') {
    rows.push(['etfKind', f.segment && t(`detail.etfKinds.${f.segment}`, { defaultValue: '' })]);
    rows.push(['administrator', f.administrator], ['manager', f.manager], ['netWorth', f.netWorth != null ? fmt.money(f.netWorth) : null]);
  } else {
    if (f.bdr) rows.push(['origin', t(p.kind === 'bdr-etf' ? 'detail.foreignFund' : 'detail.foreign')]);
    rows.push(['founded', f.founded], ['industry', f.industry], ['listing', f.listing && cap(f.listing.toLowerCase())]);
    // Com texto da Wikipédia, a atividade declarada à B3 completa a ficha; sem ele, ela já é o texto.
    if (p.summary) rows.push(['activity', f.activity]);
  }
  return rows.filter((r): r is [string, string | number] => r[1] != null && r[1] !== '')
    .map(([k, v]) => [t(`detail.f.${k}`), String(v)]);
}

export function Detail({ asset, onClose, liquidTotal }: { asset: Asset; onClose: () => void; liquidTotal: number }) {
  const { t, i18n } = useTranslation();
  const fmt = useFmt();
  const profile = useProfile(asset.ticker, i18n.language);
  const p = profile.status === 'ready' ? profile.profile : null;
  const about = p ? aboutText(p, t, fmt) : null;
  const site = p ? hostOf(p.facts.website) : null;
  const otherLang = about?.lang && about.lang !== i18n.language ? LANGS.find((l) => l.code === about.lang)?.label : undefined;
  const fund = p ? FUNDS.has(p.kind) : asset.category === 'fii' || asset.category === 'etf';
  const heading = t(fund ? 'detail.aboutFund' : 'detail.aboutCompany');

  return (
    <div className="detail">
      <button type="button" className="close" onClick={onClose} aria-label={t('detail.close')}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>

      <div className="ident">
        <AssetLogo ticker={asset.ticker} size={56} has={asset.hasLogo} />
        <h2>{asset.ticker}</h2>
        <p className="name">{asset.name}</p>
      </div>

      <p className="quote">
        <span className="px">{fmt.price(asset.price)}</span>
        <span className={`chg chip-chg bin-${binOf(asset.change)}`}>{fmt.pct(asset.change)}</span>
      </p>

      <dl className="stats">
        <div><dt>{t('detail.turnover')}</dt><dd>{asset.turnover > 0 ? fmt.money(asset.turnover) : t('detail.noTrades')}</dd></div>
        <div><dt>{t('detail.marketCap')}</dt><dd>{fmt.money(asset.marketCap)}</dd></div>
        <div><dt>{t('detail.volume')}</dt><dd title={fmt.count(asset.volume)}>{fmt.qty(asset.volume)}</dd></div>
        <div>
          <dt>{t('detail.rankShort')}</dt>
          <dd>{asset.liquid ? t('detail.rankValue', { rank: asset.rank, total: liquidTotal }) : t('detail.rankNone')}</dd>
        </div>
      </dl>

      <ul className="tags" aria-label={t('detail.tags')}>
        <li>{t(`category.${asset.category}`)}</li>
        <li>{t(`sector.${asset.sector}`, { defaultValue: asset.sector })}</li>
      </ul>

      {profile.status === 'loading' && (
        <section className="about" aria-busy="true" aria-label={heading}>
          <h3>{heading}</h3>
          <div className="skeleton" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        </section>
      )}
      {p && about && (
        <section className="about" aria-label={heading}>
          <h3>{heading}</h3>
          {/* No computador, só esta parte rola: fonte e botão ficam sempre à vista. */}
          <div className="about-body" tabIndex={0} aria-label={heading}>
            <p className="summary-text" lang={about.lang ?? undefined}>{about.text}</p>
            {otherLang && (
              <p className="other-lang">
                {p.source === 'wikipedia' ? t('detail.otherLang', { lang: otherLang }) : t('detail.activityLang')}
              </p>
            )}
            <FactList rows={factRows(p, t, fmt)} label={t('detail.facts')} />
          </div>
          <p className="links">
            <a href={p.url} target="_blank" rel="noopener noreferrer">
              {t('detail.source', { name: t(`detail.sourceName.${p.source}`) })} <External /><span className="sr">{t('detail.newTab')}</span>
            </a>
            {site && p.facts.website && (
              <a href={p.facts.website} target="_blank" rel="noopener noreferrer">
                {site} <External /><span className="sr">{t('detail.newTab')}</span>
              </a>
            )}
          </p>
        </section>
      )}

      <a className="cta" href={tradingViewUrl(asset.ticker)} target="_blank" rel="noopener noreferrer">
        {t('detail.chart')}
        <External />
        <span className="sr">{t('detail.newTab')}</span>
      </a>
    </div>
  );
}

function FactList({ rows, label }: { rows: [string, string][]; label: string }) {
  if (rows.length === 0) return null;
  return (
    <dl className="facts" aria-label={label}>
      {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}
