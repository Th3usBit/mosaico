import { describe, expect, it } from 'vitest';
import { layoutMap, type GroupNode } from '../../../frontend/src/lib/layout';

const tree = (): GroupNode[] => [
  { key: 'A', sectors: [
    { key: 'a1', leaves: [{ id: 'x', weight: 50 }, { id: 'y', weight: 30 }, { id: 'z', weight: 20 }] },
    { key: 'a2', leaves: [{ id: 'w', weight: 40 }] },
  ] },
  { key: 'B', sectors: [{ key: 'b1', leaves: [{ id: 'q', weight: 60 }, { id: 'r', weight: 10 }] }] },
];

describe('layoutMap', () => {
  it('places each leaf once, inside the map', () => {
    const { tiles } = layoutMap(tree(), 800, 500);
    expect(tiles.map((t) => t.id).sort()).toEqual(['q', 'r', 'w', 'x', 'y', 'z']);
    for (const t of tiles) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.x + t.w).toBeLessThanOrEqual(800.001);
      expect(t.y + t.h).toBeLessThanOrEqual(500.001);
      expect(Number.isFinite(t.w * t.h)).toBe(true);
    }
  });

  it('does not overlap tiles', () => {
    const { tiles } = layoutMap(tree(), 800, 500);
    for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) {
      const a = tiles[i], b = tiles[j];
      const overlap = a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
      expect(overlap, `${a.id} x ${b.id}`).toBe(false);
    }
  });

  it('heavier tile gets more area', () => {
    const { tiles } = layoutMap(tree(), 800, 500);
    const area = (id: string) => { const t = tiles.find((v) => v.id === id)!; return t.w * t.h; };
    expect(area('x')).toBeGreaterThan(area('z'));
  });

  it('ignores zero weight and accepts empty input', () => {
    const t: GroupNode[] = [{ key: 'A', sectors: [{ key: 's', leaves: [{ id: 'n', weight: 0 }, { id: 'p', weight: 5 }] }] }];
    expect(layoutMap(t, 100, 100).tiles.map((x) => x.id)).toEqual(['p']);
    expect(layoutMap([], 100, 100).tiles).toHaveLength(0);
  });

  it('counts the tiles of each group', () => {
    const { groups } = layoutMap(tree(), 800, 500);
    expect(groups.find((g) => g.key === 'A')!.count).toBe(4);
  });
});
