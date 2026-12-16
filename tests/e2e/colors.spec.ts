import { test, expect } from '@playwright/test';
import { openApp, tiles } from './helpers';

/** Lê "+1,23%", "−0,60%" ou "0,00%" como número. */
const num = (text: string) => Number(text.replace('−', '-').replace('%', '').replace(/\./g, '').replace(',', '.'));

/** A regra única de faixas, escrita de novo aqui de propósito: o teste confere o app contra ela. */
function expectedBin(v: number): number {
  if (v <= -3) return 0;
  if (v <= -1) return 1;
  if (v < -0.25) return 2;
  if (v <= 0.25) return 3;
  if (v < 1) return 4;
  if (v < 3) return 5;
  return 6;
}
const expectedTone = (v: number) => (expectedBin(v) > 3 ? 'up' : expectedBin(v) < 3 ? 'down' : '');

test.describe('cores e números seguem uma regra só', () => {
  test('cada bloco do mapa está na faixa do número que mostra', async ({ page }) => {
    await openApp(page);
    const rows = await tiles(page).evaluateAll((els) => els.map((el) => ({
      cls: el.getAttribute('class') ?? '',
      text: el.querySelector('text.ch')?.textContent ?? '',
    })));
    const shown = rows.filter((r) => r.text);
    expect(shown.length).toBeGreaterThan(20);
    for (const r of shown) {
      expect(r.cls, `${r.text}`).toContain(`bin-${expectedBin(num(r.text))}`);
    }
  });

  test('a cor do texto da tabela segue a mesma faixa do mapa', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    const rows = await page.locator('tbody td.num').evaluateAll((cells) => cells.map((c) => ({ cls: c.className, text: c.textContent ?? '' })));
    const pct = rows.filter((r) => r.text.includes('%'));
    expect(pct.length).toBeGreaterThan(50);
    for (const r of pct) {
      const tone = expectedTone(num(r.text));
      expect(r.cls.includes('up') ? 'up' : r.cls.includes('down') ? 'down' : '', r.text).toBe(tone);
    }
  });

  test('o resumo conta alta, estável e queda como o mapa pinta', async ({ page }) => {
    await openApp(page);
    const market = await (await page.request.get('/data/market.json')).json() as { assets: Array<{ change: number }> };
    const round = (v: number) => Math.round(v * 100) / 100;
    const want = { up: 0, flat: 0, down: 0 };
    for (const a of market.assets) {
      const b = expectedBin(round(a.change));
      if (b > 3) want.up++; else if (b < 3) want.down++; else want.flat++;
    }
    const read = async (label: string) => Number((await page.locator('.counts div', { hasText: label }).locator('dd').innerText()).replace(/\D/g, ''));
    expect(await read('Em alta')).toBe(want.up);
    expect(await read('Estáveis')).toBe(want.flat);
    expect(await read('Em queda')).toBe(want.down);
    expect(want.up + want.flat + want.down).toBe(market.assets.length);
  });

  test('a legenda marca os limites entre as cores, não o meio de cada cor', async ({ page }) => {
    await openApp(page);
    const li = page.locator('.swatches li');
    const boxes = await li.evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      const tick = el.querySelector('.tick')?.getBoundingClientRect();
      return { left: r.left, right: r.right, mid: (r.left + r.right) / 2, tick: tick ? (tick.left + tick.right) / 2 : null,
        label: el.querySelector('.tick')?.textContent ?? null };
    }));
    expect(boxes).toHaveLength(7);
    // −3% e −1% no limite à direita da faixa; +1% e +3% idem; "0" no centro da faixa neutra.
    const at = (i: number, x: number) => expect(Math.abs(boxes[i].tick! - x), boxes[i].label ?? '').toBeLessThanOrEqual(1.5);
    at(0, boxes[0].right); at(1, boxes[1].right); at(4, boxes[4].right); at(5, boxes[5].right); at(3, boxes[3].mid);
    expect(boxes.map((b) => b.label)).toEqual(['−3%', '−1%', null, '0', '+1%', '+3%', null]);
    // Cada faixa diz o intervalo exato para quem usa leitor de tela.
    await expect(li.nth(3)).toContainText('de −0,25% a +0,25%');
    await expect(li.nth(0)).toContainText('até −3,00%');
    await expect(li.nth(6)).toContainText('a partir de +3,00%');
  });

  test('nenhum rótulo da legenda se sobrepõe a outro', async ({ page }) => {
    await openApp(page);
    const ticks = await page.locator('.swatches .tick').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right }; }));
    for (let i = 1; i < ticks.length; i++) expect(ticks[i].l, `rótulo ${i}`).toBeGreaterThan(ticks[i - 1].r);
  });
});

for (const [name, theme, palette] of [['claro', 'light', 'classic'], ['escuro', 'dark', 'classic'], ['claro acessível', 'light', 'accessible'], ['escuro acessível', 'dark', 'accessible']] as const) {
  test(`a escala de cores tem 7 cores diferentes entre si (${name})`, async ({ page }) => {
    await page.addInitScript(([t, p]) => { localStorage.setItem('mosaico.theme', t); localStorage.setItem('mosaico.palette', p); }, [theme, palette]);
    await openApp(page);
    const colors = await page.locator('.swatches li').evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
    expect(new Set(colors).size).toBe(7);
  });
}
