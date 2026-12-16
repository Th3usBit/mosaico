import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toneOf } from '../lib/scale';
import type { Asset } from '../types';
import { summarize } from '../lib/summary';
import { useFmt } from '../hooks/useFmt';
import { AssetLogo } from './AssetLogo';

interface RankingProps { title: string; items: Asset[]; onSelect: (ticker: string) => void }

function Ranking({ title, items, onSelect }: RankingProps) {
  const fmt = useFmt();
  return (
    <section>
      <h3>{title}</h3>
      <ol>
        {items.map((a) => (
          <li key={a.ticker}>
            <button type="button" onClick={() => onSelect(a.ticker)}>
              <AssetLogo ticker={a.ticker} size={20} has={a.hasLogo} />
              <span className="t">{a.ticker}</span>
              <span className={toneOf(a.change)}>{fmt.pct(a.change)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Summary({ assets, onSelect }: { assets: Asset[]; onSelect: (ticker: string) => void }) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const s = useMemo(() => summarize(assets), [assets]);
  const total = Math.max(1, s.up + s.down + s.flat);
  return (
    <div className="summary">
      <h2>{t('summary.title')}</h2>
      <div className="breadth" role="img" aria-label={t('summary.aria', { up: s.up, down: s.down, flat: s.flat })}>
        <span className="b-up" style={{ flexGrow: s.up / total }} />
        <span className="b-flat" style={{ flexGrow: s.flat / total }} />
        <span className="b-down" style={{ flexGrow: s.down / total }} />
      </div>
      <dl className="counts">
        <div><dt>{t('summary.up')}</dt><dd className="up">{fmt.count(s.up)}</dd></div>
        <div className="mid"><dt>{t('summary.flat')}</dt><dd data-hint={t('summary.flatHint')}>{fmt.count(s.flat)}</dd></div>
        <div><dt>{t('summary.down')}</dt><dd className="down">{fmt.count(s.down)}</dd></div>
      </dl>
      <Ranking title={t('summary.gainers')} items={s.gainers} onSelect={onSelect} />
      <Ranking title={t('summary.losers')} items={s.losers} onSelect={onSelect} />
      <p className="note">{t('summary.note')}</p>
    </div>
  );
}
