// Treemap "squarified" (Bruls, Huizing e van Wijk). Função pura, sem dependências.

export interface Leaf { id: string; weight: number }
export interface SectorNode { key: string; leaves: Leaf[] }
export interface GroupNode { key: string; sectors: SectorNode[] }
export interface Rect { x: number; y: number; w: number; h: number }
export interface GroupRect extends Rect { key: string; count: number }
export interface TileRect extends Rect { id: string; group: string; sector: string }
export interface LayoutResult { groups: GroupRect[]; tiles: TileRect[] }

interface Box<T> { node: T; area: number; x: number; y: number; w: number; h: number; a: number }

function worst(row: Box<unknown>[], next: Box<unknown>, sum: number, short: number): number {
  let max = next.a, min = next.a;
  for (const r of row) { if (r.a > max) max = r.a; if (r.a < min) min = r.a; }
  const s2 = short * short;
  return Math.max((s2 * max) / (sum * sum), (sum * sum) / (s2 * min));
}

export function squarify<T>(items: Box<T>[], x: number, y: number, w: number, h: number): void {
  const total = items.reduce((s, i) => s + i.area, 0);
  if (!items.length || total <= 0 || w <= 0 || h <= 0) {
    for (const it of items) { it.x = x; it.y = y; it.w = 0; it.h = 0; }
    return;
  }
  const scale = (w * h) / total;
  for (const it of items) it.a = it.area * scale;
  let rest = items.slice();
  while (rest.length) {
    const short = Math.min(w, h);
    const row: Box<T>[] = [];
    let sum = 0, best = Infinity;
    for (const it of rest) {
      const s = sum + it.a;
      const wr = worst(row, it, s, short);
      if (row.length && wr > best) break;
      row.push(it); sum = s; best = wr;
    }
    rest = rest.slice(row.length);
    const thick = sum / short;
    let off = 0;
    if (w >= h) {
      for (const it of row) { const len = it.a / thick; it.x = x; it.y = y + off; it.w = thick; it.h = len; off += len; }
      x += thick; w -= thick;
    } else {
      for (const it of row) { const len = it.a / thick; it.x = x + off; it.y = y; it.w = len; it.h = thick; off += len; }
      y += thick; h -= thick;
    }
  }
}

const box = <T,>(node: T, area: number): Box<T> => ({ node, area, x: 0, y: 0, w: 0, h: 0, a: 0 });
const sum = (leaves: Leaf[]) => leaves.reduce((s, l) => s + l.weight, 0);

export interface LayoutOptions { pad?: number; gap?: number; band?: number }

export function layoutMap(groups: GroupNode[], width: number, height: number, opts: LayoutOptions = {}): LayoutResult {
  const { pad = 3, gap = 1, band = 22 } = opts;
  const out: LayoutResult = { groups: [], tiles: [] };
  const weightOf = (g: GroupNode) => g.sectors.reduce((s, sec) => s + sum(sec.leaves), 0);

  const gBoxes = groups.map((g) => box(g, weightOf(g))).filter((b) => b.area > 0).sort((a, b) => b.area - a.area);
  squarify(gBoxes, 0, 0, width, height);

  for (const gb of gBoxes) {
    const g = gb.node;
    const bandH = Math.min(band, gb.h * 0.4);
    const entry: GroupRect = { key: g.key, x: gb.x, y: gb.y, w: gb.w, h: gb.h, count: 0 };
    out.groups.push(entry);
    const ix = gb.x + pad, iy = gb.y + bandH, iw = Math.max(0, gb.w - pad * 2), ih = Math.max(0, gb.h - bandH - pad);
    const sBoxes = g.sectors.map((s) => box(s, sum(s.leaves))).filter((b) => b.area > 0).sort((a, b) => b.area - a.area);
    squarify(sBoxes, ix, iy, iw, ih);
    for (const sb of sBoxes) {
      const lBoxes = sb.node.leaves.filter((l) => l.weight > 0).map((l) => box(l, l.weight)).sort((a, b) => b.area - a.area);
      squarify(lBoxes, sb.x, sb.y, sb.w, sb.h);
      for (const lb of lBoxes) {
        out.tiles.push({
          id: lb.node.id, group: g.key, sector: sb.node.key,
          x: lb.x + gap / 2, y: lb.y + gap / 2, w: Math.max(0.5, lb.w - gap), h: Math.max(0.5, lb.h - gap),
        });
        entry.count++;
      }
    }
  }
  return out;
}
