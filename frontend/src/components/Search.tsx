import { useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toneOf } from '../lib/scale';
import type { Asset } from '../types';
import { useFmt } from '../hooks/useFmt';
import { AssetLogo } from './AssetLogo';

export { findMatches, normalize } from '../lib/search';
import { findMatches, MAX_QUERY } from '../lib/search';

interface Props {
  assets: Asset[];
  query: string;
  onQuery: (query: string) => void;
  onPick: (ticker: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}

export function Search({ assets, query, onQuery, onPick, inputRef }: Props) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const found = useMemo(() => findMatches(assets, query), [assets, query]);
  const shown = found.slice(0, 8);
  const wrap = useRef<HTMLDivElement>(null);
  // Sem ativos, os dados ainda estão chegando: não é hora de dizer "nenhum resultado".
  const expanded = open && assets.length > 0 && query.trim().length > 0;

  const choose = (a: Asset) => { onPick(a.ticker); setOpen(false); };

  return (
    <div className="search" ref={wrap} onBlur={(e) => { if (!wrap.current?.contains(e.relatedTarget)) setOpen(false); }}>
      <label className="sr" htmlFor={`${listId}-input`}>{t('search.label')}</label>
      <svg className="mag" width="15" height="15" viewBox="0 0 15 15" aria-hidden="true"><circle cx="6.5" cy="6.5" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10 10l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      <input
        id={`${listId}-input`} ref={inputRef} type="search" role="combobox" autoComplete="off" spellCheck={false}
        aria-expanded={expanded} aria-controls={listId} aria-autocomplete="list" aria-keyshortcuts="/"
        aria-activedescendant={expanded && shown[active] ? `${listId}-${active}` : undefined}
        placeholder={t('search.placeholder')} value={query} maxLength={MAX_QUERY}
        onChange={(e) => { onQuery(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, shown.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          else if (e.key === 'Home' && expanded) { e.preventDefault(); setActive(0); }
          else if (e.key === 'End' && expanded) { e.preventDefault(); setActive(Math.max(0, shown.length - 1)); }
          else if (e.key === 'Enter' && shown[active]) { e.preventDefault(); choose(shown[active]); }
          else if (e.key === 'Escape') { e.preventDefault(); if (open) setOpen(false); else onQuery(''); }
        }}
      />
      <kbd aria-hidden="true">/</kbd>
      {assets.length > 0 && <span className="sr" role="status" aria-live="polite">
        {expanded ? (found.length ? t('search.count', { count: found.length }) : t('search.none', { query: query.trim().slice(0, MAX_QUERY) })) : ''}
      </span>}
      {expanded && (
        <ul id={listId} role="listbox" aria-label={t('search.results')} className="results">
          {shown.map((a, i) => (
            <li key={a.ticker} id={`${listId}-${i}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} onClick={() => choose(a)}>
              <AssetLogo ticker={a.ticker} size={24} has={a.hasLogo} />
              <span className="t">{a.ticker}</span>
              <span className="n">{a.name}</span>
              <span className={toneOf(a.change)}>{fmt.pct(a.change)}</span>
            </li>
          ))}
          {shown.length === 0 && (
            <li className="none" role="option" aria-selected="false" aria-disabled="true">
              {t('search.none', { query: query.trim().slice(0, MAX_QUERY) })}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
