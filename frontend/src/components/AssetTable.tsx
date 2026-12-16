import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toneOf } from '../lib/scale';
import type { Asset } from '../types';
import { tradingViewUrl } from '../lib/format';
import { useFmt } from '../hooks/useFmt';
import { AssetLogo } from './AssetLogo';

type SortKey = 'ticker' | 'name' | 'category' | 'price' | 'change' | 'turnover' | 'marketCap' | 'rank';
// `label` é a chave da tradução do título da coluna.
const COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: 'ticker', label: 'ticker', numeric: false },
  { key: 'name', label: 'name', numeric: false },
  { key: 'category', label: 'type', numeric: false },
  { key: 'price', label: 'price', numeric: true },
  { key: 'change', label: 'change', numeric: true },
  { key: 'turnover', label: 'turnover', numeric: true },
  { key: 'marketCap', label: 'marketCap', numeric: true },
  { key: 'rank', label: 'rank', numeric: true },
];
const PAGE_SIZE = 150;

interface Props { assets: Asset[]; selected: string | null; onSelect: (ticker: string) => void }

export function AssetTable({ assets, selected, onSelect }: Props) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'turnover', dir: -1 });
  const [limit, setLimit] = useState(PAGE_SIZE);

  const rows = useMemo(() => {
    const { key, dir } = sort;
    return [...assets].sort((a, b) => {
      // Quem está fora dos mais negociados (posição 0) vai para o fim, em qualquer sentido da ordem.
      if (key === 'rank') {
        if (!a.rank || !b.rank) return !a.rank && !b.rank ? 0 : !a.rank ? 1 : -1;
        return (a.rank - b.rank) * dir;
      }
      const av = a[key], bv = b[key];
      if (av == null) return 1;
      if (bv == null) return -1;
      // Tipo é ordenado pelo nome traduzido, não pelo código.
      if (key === 'category') return t(`category.${a.category}`).localeCompare(t(`category.${b.category}`)) * dir;
      return (typeof av === 'string' ? av.localeCompare(bv as string) : (av as number) - (bv as number)) * dir;
    });
  }, [assets, sort, t]);

  const sortBy = (key: SortKey, numeric: boolean) => {
    setLimit(PAGE_SIZE);
    setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : numeric ? -1 : 1 }));
  };

  return (
    <div className="table-wrap">
      <table>
        <caption className="sr">{t('table.caption', { column: t(`table.${COLUMNS.find((c) => c.key === sort.key)!.label}`) })}</caption>
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th key={c.key} scope="col" className={`c-${c.key}${c.numeric ? ' num' : ''}`}
                aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                <button type="button" onClick={() => sortBy(c.key, c.numeric)}>
                  {t(`table.${c.label}`)}
                  {sort.key === c.key && <span aria-hidden="true">{sort.dir === 1 ? ' ↑' : ' ↓'}</span>}
                </button>
              </th>
            ))}
            <th scope="col"><span className="sr">{t('table.chart')}</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((a) => (
            <tr key={a.ticker} className={a.ticker === selected ? 'sel' : ''}>
              <td className="codetd">
                <div className="codecell">
                  <AssetLogo ticker={a.ticker} size={24} has={a.hasLogo} />
                  <div>
                    <button type="button" className="code" onClick={() => onSelect(a.ticker)}>{a.ticker}</button>
                    {/* No celular o nome fica aqui, e a coluna dele some: preço e variação cabem na tela. */}
                    <span className="nm-short">{a.name}</span>
                  </div>
                </div>
              </td>
              <td className="nm">{a.name}</td>
              <td className="ty">{t(`category.${a.category}`)}</td>
              <td className="num">{fmt.price(a.price)}</td>
              <td className={`num ${toneOf(a.change)}`}>{fmt.pct(a.change)}</td>
              <td className="num">{a.turnover > 0 ? fmt.money(a.turnover) : '—'}</td>
              <td className="num">{fmt.money(a.marketCap)}</td>
              <td className="num">{a.rank > 0 ? `${a.rank}º` : '—'}</td>
              <td>
                <a href={tradingViewUrl(a.ticker)} target="_blank" rel="noopener noreferrer"
                  aria-label={t('table.chartAria', { ticker: a.ticker })}>{t('table.chart')}</a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="empty">{t('table.empty')}</p>}
      {rows.length > limit && (
        <button type="button" className="more" onClick={() => setLimit((l) => l + 300)}>
          {t('table.more', { count: rows.length - limit })}
        </button>
      )}
    </div>
  );
}
