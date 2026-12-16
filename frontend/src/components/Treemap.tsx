import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Asset, Metric } from '../types';
import { layoutMap, type GroupNode, type TileRect } from '../lib/layout';
import { binOf } from '../lib/scale';
import { labelPlan } from '../lib/labels';
import { useFmt } from '../hooks/useFmt';
import { AssetLogo } from './AssetLogo';
import { logoUrl } from '../lib/paths';

interface Props {
  assets: Asset[];              // já filtrados por tipo
  metric: Metric;
  matches: Set<string> | null;  // resultado da busca; null = sem busca
  selected: string | null;
  onSelect: (ticker: string | null) => void;
  onDrill: (category: string) => void;
}

const TIP_W = 290;
const TIP_H = 210; // só um palpite inicial: o tamanho real é medido depois de desenhar
const TIP_GAP = 16;
const PULSE_MS = 1400;

/** Menor bloco que ainda comporta logo, código e variação. */
const MIN_TILE_W = 50;
const MIN_TILE_H = 44;
const MIN_TYPE_SHARE = 0.14;

function buildGroups(assets: Asset[], metric: Metric, skip: Set<string>): GroupNode[] {
  const cats = new Map<string, Map<string, { id: string; weight: number }[]>>();
  for (const a of assets) {
    const raw = metric === 'turnover' ? a.turnover : a.marketCap ?? 0;
    // O mapa mostra só ativos com logo de verdade; os demais seguem na tabela e na busca.
    if (!(raw > 0) || !a.hasLogo || skip.has(a.ticker)) continue;
    let secs = cats.get(a.category);
    if (!secs) cats.set(a.category, (secs = new Map()));
    let leaves = secs.get(a.sector);
    if (!leaves) secs.set(a.sector, (leaves = []));
    // Expoente menor que 1/2 aproxima o tamanho dos blocos: os pequenos continuam visíveis.
    leaves.push({ id: a.ticker, weight: Math.pow(raw, 0.4) });
  }
  // Cada tipo ocupa pelo menos uma fatia mínima do mapa, para os blocos dele também comportarem logo e dados.
  const totals = new Map<string, number>();
  let grand = 0;
  for (const [key, secs] of cats) {
    let sum = 0;
    for (const leaves of secs.values()) for (const l of leaves) sum += l.weight;
    totals.set(key, sum);
    grand += sum;
  }
  return [...cats].map(([key, secs]) => {
    const boost = Math.max(1, (MIN_TYPE_SHARE * grand) / (totals.get(key) || 1));
    return { key, sectors: [...secs].map(([k, leaves]) => ({ key: k, leaves: leaves.map((l) => ({ ...l, weight: l.weight * boost })) })) };
  });
}

/**
 * Deixa no mapa só os ativos cujo bloco comporta logo e dados. Quem não cabe sai, o espaço volta
 * para os que ficam, e o cálculo repete até todos caberem. Os que saem seguem na tabela e na busca.
 */
function fitLayout(assets: Asset[], metric: Metric, w: number, h: number) {
  // Só entram no mapa os ativos de maior negociação (classificados pelo exportador) e com logo de verdade.
  // O resto segue na tabela e na busca.
  const pool = assets.filter((x) => x.hasLogo && x.liquid);
  const poolIds = new Set(pool.map((x) => x.ticker));
  const skip = new Set(assets.filter((x) => !poolIds.has(x.ticker)).map((x) => x.ticker));
  // Posição relativa dentro do tipo (0 = o mais negociado, 1 = o menos), para sair primeiro o menos negociado de cada tipo.
  const size = new Map<string, number>();
  for (const x of pool) size.set(x.category, (size.get(x.category) ?? 0) + 1);
  const relative = new Map(pool.map((x) => [x.ticker, x.rank / (size.get(x.category) ?? 1)]));
  // Cada tipo mantém pelo menos o ativo mais negociado, para nenhum sumir do mapa.
  const protectedIds = new Set(pool.filter((x) => x.rank === 1).map((x) => x.ticker));
  let result = layoutMap(buildGroups(assets, metric, skip), w, h);
  for (let round = 0; round < 80; round++) {
    const bad = result.tiles.filter((t) => (t.w < MIN_TILE_W || t.h < MIN_TILE_H) && !protectedIds.has(t.id));
    if (!bad.length) break;
    // Quando falta espaço, saem primeiro os menos negociados; o espaço volta aos que ficam.
    bad.sort((x, y) => (relative.get(y.id) ?? 1) - (relative.get(x.id) ?? 1));
    for (const t of bad.slice(0, Math.max(1, Math.ceil(bad.length / 3)))) skip.add(t.id);
    result = layoutMap(buildGroups(assets, metric, skip), w, h);
  }
  return result;
}

function useSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setSize({ w: Math.floor(width), h: Math.floor(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** O bloco mais próximo na direção da seta. Home e End vão ao primeiro e ao último bloco. */
function nearestTile(tiles: TileRect[], from: TileRect, key: string): TileRect | null {
  if (key === 'Home') return tiles[0] ?? null;
  if (key === 'End') return tiles[tiles.length - 1] ?? null;
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  let best: TileRect | null = null;
  let bestScore = Infinity;
  for (const t of tiles) {
    if (t.id === from.id) continue;
    const dx = t.x + t.w / 2 - cx;
    const dy = t.y + t.h / 2 - cy;
    const along = key === 'ArrowRight' ? dx : key === 'ArrowLeft' ? -dx : key === 'ArrowDown' ? dy : key === 'ArrowUp' ? -dy : NaN;
    if (!(along > 1)) continue;
    const across = key === 'ArrowLeft' || key === 'ArrowRight' ? Math.abs(dy) : Math.abs(dx);
    const score = along + 2 * across; // prefere o vizinho alinhado, mesmo que um pouco mais longe
    if (score < bestScore) { bestScore = score; best = t; }
  }
  return best;
}

interface TileProps { rect: TileRect; asset: Asset; dim: boolean; kin: boolean; pulse: boolean; hot: boolean }

/** Um bloco do mapa. Memoizado: passar o mouse só redesenha os blocos que mudaram de estado. */
const Tile = memo(function Tile({ rect: t, asset: a, dim, kin, pulse, hot }: TileProps) {
  const fmt = useFmt();
  const plan = labelPlan(t.w, t.h, a.ticker.length);
  const cls = `tile bin-${binOf(a.change)}${dim ? ' dim' : ''}${kin ? ' kin' : ''}${pulse ? ' pulse' : ''}${hot ? ' hot' : ''}`;
  // O bloco é posicionado por transform, assim a mudança de lugar pode ser animada.
  return (
    <g data-id={a.ticker} className={cls} style={{ transform: `translate(${t.x + t.w / 2}px, ${t.y + t.h / 2}px)` }}>
      <rect x={-t.w / 2} y={-t.h / 2} width={t.w} height={t.h} />
      {plan.kind !== 'none' && (
        <g>
          {plan.logo > 0 && (
            <image className="tile-logo" href={logoUrl(a.ticker)} x={-plan.logo / 2} y={plan.logoY} width={plan.logo} height={plan.logo}
              onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          )}
          {plan.ticker && <text y={plan.tickerY} fontSize={plan.fs} className="tk" textAnchor="middle">{a.ticker}</text>}
          {plan.change && <text y={plan.changeY} fontSize={Math.max(9, plan.fs * 0.66)} className="ch" textAnchor="middle">{fmt.pct(a.change)}</text>}
        </g>
      )}
    </g>
  );
});

function TreemapImpl({ assets, metric, matches, selected, onSelect, onDrill }: Props) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const host = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const { w, h } = useSize(host);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  // Foco do teclado: o bloco ativo e se o cartão está aberto (Esc só fecha o cartão).
  const [kbd, setKbd] = useState<{ id: string; tip: boolean } | null>(null);
  const [pulse, setPulse] = useState<Set<string>>(new Set());
  const previousBins = useRef<Map<string, number>>(new Map());
  const tipRef = useRef<HTMLDivElement>(null);
  const [tipSize, setTipSize] = useState({ w: TIP_W, h: TIP_H });
  const byId = useMemo(() => new Map(assets.map((a) => [a.ticker, a])), [assets]);
  const result = useMemo(
    () => (w > 0 && h > 0 ? fitLayout(assets, metric, w, h) : { groups: [], tiles: [] }),
    [assets, metric, w, h],
  );
  // Se nenhum resultado da busca está no mapa, o mapa não escurece à toa.
  const dimming = !!matches && result.tiles.some((tl) => matches.has(tl.id));
  // Quantos ativos existem em cada tipo (o mapa mostra só os que cabem).
  const totals = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of assets) m.set(a.category, (m.get(a.category) ?? 0) + 1);
    return m;
  }, [assets]);
  const tileById = useMemo(() => new Map(result.tiles.map((tile) => [tile.id, tile])), [result]);
  // Depois de uma atualização, destaca por um instante só os ativos que mudaram de faixa de cor.
  useEffect(() => {
    const next = new Map(assets.map((a) => [a.ticker, binOf(a.change)]));
    const changed = new Set<string>();
    for (const [ticker, bin] of next) {
      const before = previousBins.current.get(ticker);
      if (before !== undefined && before !== bin) changed.add(ticker);
    }
    previousBins.current = next;
    if (!changed.size) return;
    setPulse(changed);
    const id = window.setTimeout(() => setPulse(new Set()), PULSE_MS);
    return () => window.clearTimeout(id);
  }, [assets]);

  // Mede o cartão de verdade, para ele nunca passar da borda do mapa.
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (el && (el.offsetWidth !== tipSize.w || el.offsetHeight !== tipSize.h)) setTipSize({ w: el.offsetWidth, h: el.offsetHeight });
  });

  const idOf = (target: EventTarget | null) => (target as SVGElement | null)?.closest?.('[data-id]')?.getAttribute('data-id') ?? null;

  const sel = selected ? tileById.get(selected) : null;
  const kbdTile = kbd ? tileById.get(kbd.id) : undefined;
  const activeId = hover?.id ?? (kbdTile ? kbd!.id : null);
  const hov = activeId ? tileById.get(activeId) : null;
  const hovered = hover ? byId.get(hover.id) : kbdTile && kbd!.tip ? byId.get(kbd!.id) : null;

  // Esc fecha o cartão sem mover o mouse nem o foco (WCAG 1.4.13).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setHover(null);
      setKbd((k) => (k ? { ...k, tip: false } : k));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const moveFocus = (key: string) => {
    const tiles = result.tiles;
    if (!tiles.length) return;
    const from = kbdTile ?? (selected ? tileById.get(selected) : undefined);
    if (key === 'Start' || !from) { setKbd({ id: (key === 'Start' && from ? from : tiles[0]).id, tip: true }); return; }
    const next = nearestTile(tiles, from, key);
    if (next) setKbd({ id: next.id, tip: true });
  };

  // Posição do cartão: abaixo e à direita do cursor, virando para o outro lado perto das bordas.
  let tipStyle: React.CSSProperties | undefined;
  if (hovered && (hover || kbdTile) && host.current) {
    const box = host.current.getBoundingClientRect();
    const px = hover ? hover.x - box.left : kbdTile!.x + kbdTile!.w / 2;
    const py = hover ? hover.y - box.top : kbdTile!.y + kbdTile!.h / 2;
    const left = px + TIP_GAP + tipSize.w > w ? px - TIP_GAP - tipSize.w : px + TIP_GAP;
    const top = py + TIP_GAP + tipSize.h > h ? py - TIP_GAP - tipSize.h : py + TIP_GAP;
    tipStyle = { transform: `translate(${Math.max(6, left)}px, ${Math.max(6, top)}px)` };
  }

  return (
    <div className="treemap" ref={host}>
      {w > 0 && (
        <svg
          ref={svgRef} width={w} height={h} role="group" tabIndex={0} className={activeId ? 'has-hover' : ''}
          aria-label={t('map.aria', { count: result.tiles.length })}
          onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) moveFocus('Start'); }}
          onBlur={() => setKbd(null)}
          onKeyDown={(e) => {
            if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') { e.preventDefault(); moveFocus(e.key); }
            else if ((e.key === 'Enter' || e.key === ' ') && kbdTile) { e.preventDefault(); onSelect(kbd!.id); }
          }}
          onPointerMove={(e) => {
            const id = idOf(e.target);
            setHover(id ? { id, x: e.clientX, y: e.clientY } : null);
          }}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => {
            const drill = (e.target as SVGElement).closest('[data-drill]')?.getAttribute('data-drill');
            if (drill) return onDrill(drill);
            onSelect(idOf(e.target));
          }}
        >
          {result.tiles.map((tile) => (
            <Tile
              key={tile.id} rect={tile} asset={byId.get(tile.id)!}
              dim={dimming && !matches!.has(tile.id)}
              kin={!!sel && tile.id !== selected && tile.group === sel.group && tile.sector === sel.sector}
              pulse={pulse.has(tile.id)}
              hot={activeId === tile.id}
            />
          ))}
          {result.groups.map((g) => (
            <g key={g.key} className="group" data-drill={g.key}>
              <title>{`${t('map.drill', { name: t(`category.${g.key}`) })}. ${t('map.rule')}`}</title>
              {/* Corredor na cor do fundo + linha: separa os grupos sem usar cor. */}
              <rect className="gutter" x={g.x} y={g.y} width={g.w} height={g.h} />
              <rect className="frame" x={g.x} y={g.y} width={g.w} height={g.h} />
              {g.w > 60 && g.h > 26 && (
                <text className="gl" x={g.x + 8} y={g.y + 15}>
                  {t(`category.${g.key}`)}
                  {g.w >= 230 && <tspan className="gc" dx="6">{t('map.shownOf', { shown: fmt.count(g.count), total: fmt.count(totals.get(g.key) ?? g.count) })}</tspan>}
                </text>
              )}
              <rect className="hit" x={g.x} y={g.y} width={g.w} height={Math.min(22, g.h)} />
            </g>
          ))}
          {hov && (
            <>
              <rect className="outline halo" x={hov.x} y={hov.y} width={hov.w} height={hov.h} pointerEvents="none" />
              <rect className="outline hover" x={hov.x} y={hov.y} width={hov.w} height={hov.h} pointerEvents="none" />
            </>
          )}
          {sel && (
            <rect key={selected} className="outline selected" pathLength={1} x={sel.x} y={sel.y} width={sel.w} height={sel.h} pointerEvents="none" />
          )}
        </svg>
      )}
      <span className="sr" role="status" aria-live="polite">
        {kbdTile && byId.get(kbd!.id)
          ? t('map.focus', { ticker: kbd!.id, name: byId.get(kbd!.id)!.name, change: fmt.pct(byId.get(kbd!.id)!.change) })
          : ''}
      </span>
      {hovered && tipStyle && (
        <div className="tip" ref={tipRef} aria-hidden="true" style={tipStyle}>
          <div className="tip-head">
            <AssetLogo ticker={hovered.ticker} size={30} has={hovered.hasLogo} />
            <strong>{hovered.ticker}</strong>
            <span className={`chip-chg bin-${binOf(hovered.change)}`}>{fmt.pct(hovered.change)}</span>
          </div>
          <p className="tip-name">{hovered.name}</p>
          <dl>
            <dt>{t('table.price')}</dt><dd>{fmt.price(hovered.price)}</dd>
            <dt>{t('detail.turnover')}</dt><dd>{hovered.turnover > 0 ? fmt.money(hovered.turnover) : t('detail.noTrades')}</dd>
            <dt>{t('detail.marketCap')}</dt><dd>{fmt.money(hovered.marketCap)}</dd>
            <dt>{t('detail.type')}</dt><dd>{t(`category.${hovered.category}`)}</dd>
            <dt>{t('detail.sector')}</dt><dd>{t(`sector.${hovered.sector}`, { defaultValue: hovered.sector })}</dd>
          </dl>
          <p className="tip-hint">{t('map.hint')}</p>
        </div>
      )}
    </div>
  );
}

export const Treemap = memo(TreemapImpl);
