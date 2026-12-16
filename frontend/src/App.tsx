import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGS, saveLang, type Lang } from './i18n';
import { useMarket } from './hooks/useMarket';
import { useFmt } from './hooks/useFmt';
import type { Metric, Palette, View } from './types';
import { Brand, Logo } from './components/Logo';
import { Search, findMatches } from './components/Search';
import { Flag } from './components/Flag';
import { Treemap } from './components/Treemap';
import { Legend } from './components/Legend';
import { Summary } from './components/Summary';
import { PanelBoundary } from './components/PanelBoundary';
import { Detail } from './components/Detail';
import { AssetTable } from './components/AssetTable';
import { MarketHours } from './components/MarketHours';
import { parseUrlState, toSearch } from './lib/urlState';
import { sameB3Day } from './lib/format';
import { pricesAreFinal } from './lib/b3Hours';

const PALETTE_KEY = 'mosaico.palette';
/** Nome novo de propósito: o antigo (`mosaico.theme`) era gravado até sem a pessoa escolher, e prendia gente no escuro. */
const THEME_KEY = 'mosaico.tema';
type Theme = 'light' | 'dark';
/** Enquanto os dados chegam, a barra já ocupa o lugar dela: nada pula quando o mapa aparece. */
const EXPECTED: Array<[string, number]> = [['bdr', 0], ['stock', 0], ['fii', 0], ['etf', 0]];

/** Tema salvo; sem escolha, o padrão é o claro. */
function loadTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch { /* ignora */ }
  return 'light';
}

function loadPalette(): Palette {
  try { return localStorage.getItem(PALETTE_KEY) === 'accessible' ? 'accessible' : 'classic'; } catch { return 'classic'; }
}

export function App() {
  const { t, i18n } = useTranslation();
  const fmt = useFmt();
  const market = useMarket();

  // O link guarda vista, tipo, tamanho e ativo aberto: dá para compartilhar e recarregar a mesma tela.
  const initial = useRef(parseUrlState(window.location.search)).current;
  const [view, setView] = useState<View>(initial.view);
  const [category, setCategory] = useState<string>(initial.category);
  const [metric, setMetric] = useState<Metric>(initial.metric);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(initial.selected);
  const opener = useRef<HTMLElement | null>(null);
  const [palette, setPalette] = useState<Palette>(loadPalette);
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const searchRef = useRef<HTMLInputElement>(null);
  // Só o arquivo completo serve à busca, à tabela e ao resumo: com o do mapa, faltariam ativos.
  const all = useMemo(() => (market.status === 'ready' ? market.data.assets : []), [market.status, market.data]);
  const selectedAsset = useMemo(() => all.find((a) => a.ticker === selected) ?? null, [all, selected]);
  const ready = market.status === 'ready';
  const counted = market.data !== null;

  // Idioma, paleta e título refletidos no documento.
  useEffect(() => {
    document.documentElement.lang = i18n.language;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('meta.description'));
  }, [i18n.language, t]);
  useEffect(() => {
    document.title = selectedAsset ? `${selectedAsset.ticker} ${fmt.pct(selectedAsset.change)} · Mosaico` : t('meta.title');
  }, [selectedAsset, fmt, t]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* ignora */ }
  };
  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    try { localStorage.setItem(PALETTE_KEY, palette); } catch { /* ignora */ }
  }, [palette]);

  // Ao fechar o detalhe, o foco volta para onde estava antes de abrir.
  const refocus = useCallback(() => {
    const back = opener.current;
    if (back) window.requestAnimationFrame(() => { if (back.isConnected) back.focus(); });
  }, []);

  // A URL acompanha a tela. Abrir um ativo cria um passo no histórico, para o botão voltar (do celular, sobretudo)
  // fechar o painel em vez de sair do site; trocar de ativo ou de filtro só atualiza o passo atual.
  const search = toSearch({ view, category, metric, selected });
  const filters = useRef({ view, category, metric });
  filters.current = { view, category, metric };
  const shown = useRef(initial.selected);
  useEffect(() => {
    const url = window.location.pathname + search + window.location.hash;
    const before = shown.current;
    shown.current = selected;
    try {
      if (selected && !before) window.history.pushState({ panel: true }, '', url);
      else if (!selected && before && window.history.state?.panel) window.history.back();
      else window.history.replaceState(window.history.state, '', url);
    } catch { /* ignora */ }
  }, [search, selected]);
  useEffect(() => {
    const onPop = () => {
      const ticker = parseUrlState(window.location.search).selected;
      const closing = shown.current !== null && ticker === null;
      shown.current = ticker;
      setSelected(ticker);
      // Os filtros podem ter mudado com o painel aberto: o passo anterior passa a dizer o que está na tela.
      window.history.replaceState(window.history.state, '', window.location.pathname + toSearch({ ...filters.current, selected: ticker }) + window.location.hash);
      if (closing) refocus();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [refocus]);

  // Atalhos: "/" foca a busca, Esc fecha o detalhe.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.matches?.('input, textarea, select');
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'Escape' && !typing) setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const categories = useMemo(() => {
    if (!market.data) return EXPECTED;
    const counts = new Map<string, number>(market.status === 'map' ? Object.entries(market.data.totals) : []);
    for (const a of all) counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [all, market.status, market.data]);
  const totals = useMemo(() => new Map(categories), [categories]);
  const mapAssets = useMemo(() => (market.mapAssets ?? []).filter((a) => category === 'all' || a.category === category), [market.mapAssets, category]);
  const filtered = useMemo(() => (category === 'all' ? all : all.filter((a) => a.category === category)), [all, category]);
  const matches = useMemo(() => {
    const found = findMatches(filtered, query);
    return query.trim() ? new Set(found.map((a) => a.ticker)) : null;
  }, [filtered, query]);

  // Link com tipo ou ativo que não existem mais: volta ao padrão em vez de mostrar tela vazia.
  useEffect(() => {
    if (market.status !== 'ready') return;
    if (category !== 'all' && !categories.some(([code]) => code === category)) setCategory('all');
    if (selected && !all.some((a) => a.ticker === selected)) setSelected(null);
  }, [market.status, all, categories, category, selected]);

  const closeDetail = useCallback(() => { setSelected(null); refocus(); }, [refocus]);
  const open = useCallback((ticker: string | null) => {
    if (ticker) opener.current = document.activeElement as HTMLElement | null;
    setSelected(ticker);
  }, []);

  const pick = useCallback((ticker: string) => {
    const asset = all.find((a) => a.ticker === ticker);
    // Se o ativo está fora do filtro atual, voltamos para "todos" para ele aparecer.
    if (asset && category !== 'all' && asset.category !== category) setCategory('all');
    open(ticker);
  }, [all, category, open]);

  /** De quando são os preços. Com o pregão encerrado eles são finais: não há o que avisar, e a linha some. */
  const sourceNote = (() => {
    if (market.status !== 'ready') return null;
    const at = market.data.updatedAt;
    const when = { time: fmt.clock(at), date: fmt.day(at) };
    const today = sameB3Day(at);
    if (market.stale) return t(today ? 'status.stale' : 'status.staleOn', when);
    if (pricesAreFinal(new Date(at))) return null;
    return `${t(today ? 'status.updated' : 'status.updatedOn', when)} · ${t('status.delay')}`;
  })();

  const changeLang = (lang: Lang) => { void i18n.changeLanguage(lang); saveLang(lang); };

  return (
    <div className="app">
      <a className="skip" href="#content">{t('skip')}</a>

      <header className="top">
        <h1 className="sr">{t('meta.title')}</h1>
        <div className="brand">
          <Brand height={26} />
        </div>
        {market.status !== 'error' && (
          <Search assets={all} query={query} onQuery={setQuery} onPick={pick} inputRef={searchRef} />
        )}
        <MarketHours />
        <div className="prefs">
          <label className="field">
            <span className="sr">{t('header.palette')}</span>
            <select value={palette} onChange={(e) => setPalette(e.target.value as Palette)} aria-label={t('header.palette')}>
              <option value="classic">{t('header.paletteClassic')}</option>
              <option value="accessible">{t('header.paletteAccessible')}</option>
            </select>
          </label>
          <div className="langs" role="group" aria-label={t('header.language')}>
            {LANGS.map((l) => (
              <button key={l.code} type="button" lang={l.code} aria-pressed={i18n.language === l.code} aria-label={l.label} title={l.label}
                onClick={() => changeLang(l.code)}>
                <Flag code={l.code} />
              </button>
            ))}
          </div>
          <button type="button" className="theme-btn" aria-pressed={theme === 'dark'} onClick={toggleTheme}
            aria-label={theme === 'dark' ? t('header.themeToLight') : t('header.themeToDark')} title={theme === 'dark' ? t('header.themeToLight') : t('header.themeToDark')}>
            {theme === 'dark' ? (
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M9 1.5v2M9 14.5v2M1.5 9h2M14.5 9h2M3.7 3.7l1.4 1.4M12.9 12.9l1.4 1.4M3.7 14.3l1.4-1.4M12.9 5.1l1.4-1.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M15.2 10.6A6.6 6.6 0 0 1 7.4 2.8a6.6 6.6 0 1 0 7.8 7.8z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
            )}
          </button>
        </div>
      </header>

      {market.status !== 'error' && (
        <section className="toolbar" aria-label={t('toolbar.label')}>
          <div className="seg" role="group" aria-label={t('toolbar.view')}>
            {(['map', 'table'] as View[]).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{t(`toolbar.${v}`)}</button>
            ))}
          </div>
          <div className="chips" role="group" aria-label={t('toolbar.filter')}>
            <button type="button" className="chip" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>
              {t('toolbar.all')} {counted ? <small>{fmt.count(market.data?.count ?? 0)}</small> : <small className="wait" aria-hidden="true">0.000</small>}
            </button>
            {categories.map(([code, n]) => (
              <button key={code} type="button" className="chip" aria-pressed={category === code} onClick={() => setCategory(code)}>
                {t(`category.${code}`)} {counted ? <small>{fmt.count(n)}</small> : <small className="wait" aria-hidden="true">000</small>}
              </button>
            ))}
          </div>
          {view === 'map' && <Legend />}
          {view === 'map' && (
            <label className="field metric">
              <span>{t('toolbar.metric')}</span>
              <select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
                <option value="turnover">{t('toolbar.turnover')}</option>
                <option value="marketCap">{t('toolbar.marketCap')}</option>
              </select>
            </label>
          )}
        </section>
      )}

      <main id="content" className="content">
        {(market.status === 'loading' || (market.status === 'map' && view === 'table')) && (
          <div className="state" role="status">
            <Logo size={64} loop />
            <p>{t('state.loading')}</p>
          </div>
        )}
        {market.status === 'error' && (
          <div className="state" role="alert">
            <h2>{t('state.errorTitle')}</h2>
            <p>{t('state.errorBody')}</p>
            <button type="button" className="primary" onClick={market.retry}>{t('state.retry')}</button>
          </div>
        )}
        {(ready || (market.status === 'map' && view === 'map')) && (
          <>
            <section className="main" aria-label={t(`toolbar.${view}`)}>
              {view === 'map' ? (
                <>
                  <Treemap assets={mapAssets} totals={totals} metric={metric} matches={matches} selected={selected}
                    onSelect={open} onDrill={setCategory} />
                </>
              ) : (
                <AssetTable assets={filtered} selected={selected} onSelect={pick} />
              )}
            </section>
            <aside className="side" aria-live="polite">
              {market.status === 'ready' && <><PanelBoundary resetKey={selectedAsset?.ticker ?? ''} fallback={<p className="panel-error" role="alert">{t('state.panelError')}</p>}>
                {selectedAsset
                  ? <Detail asset={selectedAsset} onClose={closeDetail}
                      liquidTotal={all.filter((x) => x.liquid && x.category === selectedAsset.category).length} />
                  : <Summary assets={filtered} onSelect={pick} />}
              </PanelBoundary>
              {sourceNote && <p className={market.stale ? 'source stale' : 'source'}>{sourceNote}</p>}</>}
            </aside>
          </>
        )}
      </main>
    </div>
  );
}
