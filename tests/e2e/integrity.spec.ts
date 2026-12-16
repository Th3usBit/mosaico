import { test, expect, type Page } from '@playwright/test';
import { openApp, tiles } from './helpers';

// Estes testes comparam o que está na tela com os números crus da API,
// usando formatadores escritos aqui, independentes do código do app.

interface A { ticker: string; name: string; price: number; change: number; volume: number; turnover: number; marketCap: number | null; category: string; sector: string; hasLogo: boolean }
interface M { updatedAt: string; count: number; assets: A[] }

const nb = (s: string) => s.replace(/\u00a0|\u202f/g, ' ').trim();
const pct = (v: number) => {
  const s = Math.abs(v).toFixed(2).replace('.', ',');
  return Number(s.replace(',', '.')) === 0 ? `${s}%` : `${v > 0 ? '+' : '−'}${s}%`;
};
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const price = (v: number) => nb(brl.format(v));

/** Lê "R$ 320,3 mi" de volta como número, para comparar com o valor real. */
function parseMoney(text: string): number {
  const m = nb(text).match(/^R\$ ([\d.]+(?:,\d+)?)(?: (mil|mi|bi|tri))?$/);
  if (!m) throw new Error(`unexpected money text: ${text}`);
  const unit = { mil: 1e3, mi: 1e6, bi: 1e9, tri: 1e12 }[m[2] as 'mil'] ?? 1;
  return Number(m[1].replace(/\./g, '').replace(',', '.')) * unit;
}
/** Lê "53,7 mi" (ou "980") de volta como número. */
function expectQty(text: string, actual: number) {
  const m = nb(text).match(/^([\d.]+(?:,\d+)?)(?: (mil|mi|bi|tri))?$/);
  if (!m) throw new Error(`unexpected quantity text: ${text}`);
  const unit = { mil: 1e3, mi: 1e6, bi: 1e9, tri: 1e12 }[m[2] as 'mil'] ?? 1;
  const shown = Number(m[1].replace(/\./g, '').replace(',', '.')) * unit;
  expect(Math.abs(shown - actual) / Math.max(1, actual), `${text} vs ${actual}`).toBeLessThan(0.051);
}
/** O texto abreviado precisa estar dentro do erro de arredondamento do valor real. */
function expectMoney(text: string, actual: number) {
  const shown = parseMoney(text);
  expect(Math.abs(shown - actual) / actual, `${text} vs ${actual}`).toBeLessThan(0.051);
}

async function api(page: Page): Promise<M> {
  const res = await page.request.get('/data/market.json');
  expect(res.status()).toBe(200);
  return res.json();
}

test.describe('data integrity: the screen shows the real numbers', () => {
  test('the API itself is clean and consistent', async ({ page }) => {
    const m = await api(page);
    expect(m.count).toBe(m.assets.length);
    expect(new Set(m.assets.map((a) => a.ticker)).size).toBe(m.assets.length);
    expect(new Set(m.assets.map((a) => a.category))).toEqual(new Set(['stock', 'fii', 'etf', 'bdr']));
    for (const a of m.assets) {
      for (const v of [a.price, a.change, a.volume, a.turnover]) expect(Number.isFinite(v), a.ticker).toBe(true);
      if (a.marketCap !== null) expect(Number.isFinite(a.marketCap), a.ticker).toBe(true);
      expect(a.price, a.ticker).toBeGreaterThan(0);
      expect(a.volume, a.ticker).toBeGreaterThanOrEqual(0);
      expect(Math.abs(a.turnover - a.price * a.volume), `${a.ticker} turnover = price x volume`).toBeLessThan(0.02 + a.turnover * 1e-9);
      expect(a.ticker).toMatch(/^[A-Z0-9]{4,8}$/);
    }
  });

  test('the map only shows assets that really have a logo', async ({ page }) => {
    const m = await api(page);
    const withLogo = new Set(m.assets.filter((a) => a.hasLogo).map((a) => a.ticker));
    await openApp(page);
    const ids = await tiles(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-id')!));
    for (const id of ids) expect(withLogo.has(id), id).toBe(true);
  });

  test('filter chips and summary counts match the data', async ({ page }) => {
    const m = await api(page);
    await openApp(page);
    await expect(page.locator('.chip').first()).toContainText(m.count.toLocaleString('pt-BR'));
    for (const cat of ['stock', 'fii', 'etf', 'bdr']) {
      const n = m.assets.filter((a) => a.category === cat).length;
      const label = { stock: 'Ações', fii: 'FIIs', etf: 'ETFs', bdr: 'BDRs' }[cat]!;
      await expect(page.locator('.chip', { hasText: label })).toContainText(n.toLocaleString('pt-BR'));
    }
    // Mesma regra do mapa e da legenda: variação de até ±0,25% (já arredondada em 2 casas) é estável.
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const up = m.assets.filter((a) => r2(a.change) > 0.25).length;
    const down = m.assets.filter((a) => r2(a.change) < -0.25).length;
    const flat = m.assets.length - up - down;
    const counts = page.locator('.summary .counts dd');
    await expect(counts.nth(0)).toHaveText(up.toLocaleString('pt-BR'));
    await expect(counts.nth(1)).toHaveText(flat.toLocaleString('pt-BR'));
    await expect(counts.nth(2)).toHaveText(down.toLocaleString('pt-BR'));
    expect(up + flat + down).toBe(m.count);
  });

  test('the gainers and losers rankings are the real top ten', async ({ page }) => {
    const m = await api(page);
    await openApp(page);
    const liquid = m.assets.filter((a) => a.turnover >= 1_000_000);
    const gain = [...liquid].filter((a) => a.change > 0).sort((a, b) => b.change - a.change || b.turnover - a.turnover || a.ticker.localeCompare(b.ticker)).slice(0, 10);
    const lose = [...liquid].filter((a) => a.change < 0).sort((a, b) => a.change - b.change || b.turnover - a.turnover || a.ticker.localeCompare(b.ticker)).slice(0, 10);
    const lists = page.locator('.summary section');
    for (const [i, expected] of [[0, gain], [1, lose]] as const) {
      const rows = lists.nth(i).locator('li');
      await expect(rows).toHaveCount(expected.length);
      for (const [j, a] of expected.entries()) {
        await expect(rows.nth(j).locator('.t')).toHaveText(a.ticker);
        await expect(rows.nth(j)).toContainText(pct(a.change));
      }
    }
  });

  test('every tile on the map carries the exact ticker and change of its asset', async ({ page }) => {
    const m = await api(page);
    const byTicker = new Map(m.assets.map((a) => [a.ticker, a]));
    await openApp(page);
    const rows = await tiles(page).evaluateAll((els) => els.map((e) => ({
      id: e.getAttribute('data-id')!, cls: e.getAttribute('class')!,
      ticker: e.querySelector('text.tk')?.textContent ?? null, change: e.querySelector('text.ch')?.textContent ?? null,
    })));
    expect(rows.length).toBeGreaterThan(40);
    const bin = (c: number) => (c <= -3 ? 0 : c <= -1 ? 1 : c < -0.25 ? 2 : c <= 0.25 ? 3 : c < 1 ? 4 : c < 3 ? 5 : 6);
    for (const r of rows) {
      const a = byTicker.get(r.id);
      expect(a, `${r.id} exists in the API`).toBeTruthy();
      expect(r.ticker, r.id).toBe(a!.ticker);
      expect(r.change, r.id).toBe(pct(a!.change));
      expect(r.cls, `${r.id} colour band`).toContain(`bin-${bin(a!.change)}`);
    }
  });

  test('the hover card shows the exact figures for several assets', async ({ page }) => {
    const m = await api(page);
    const byTicker = new Map(m.assets.map((a) => [a.ticker, a]));
    await openApp(page);
    const n = await tiles(page).count();
    for (const i of [0, Math.floor(n / 3), Math.floor(n / 2), n - 1]) {
      const tile = tiles(page).nth(i);
      const id = (await tile.getAttribute('data-id'))!;
      const a = byTicker.get(id)!;
      await tile.hover();
      const tip = page.locator('.tip');
      await expect(tip.locator('strong')).toHaveText(a.ticker);
      await expect(tip.locator('.chip-chg')).toHaveText(pct(a.change));
      await expect(tip.locator('.tip-name')).toHaveText(a.name);
      const dd = tip.locator('dd');
      expect(nb(await dd.nth(0).innerText())).toBe(price(a.price));
      if (a.turnover > 0) expectMoney(await dd.nth(1).innerText(), a.turnover);
      if (a.marketCap) expectMoney(await dd.nth(2).innerText(), a.marketCap);
      else expect(await dd.nth(2).innerText()).toBe('—');
    }
  });

  test('the detail panel shows the exact figures', async ({ page }) => {
    const m = await api(page);
    const byTicker = new Map(m.assets.map((a) => [a.ticker, a]));
    await openApp(page);
    const id = (await tiles(page).nth(5).getAttribute('data-id'))!;
    const a = byTicker.get(id)!;
    await tiles(page).nth(5).click();
    const d = page.locator('.detail');
    await expect(d.locator('h2')).toHaveText(a.ticker);
    await expect(d.locator('.name')).toHaveText(a.name);
    expect(nb(await d.locator('.px').innerText())).toBe(price(a.price));
    await expect(d.locator('.chg')).toHaveText(pct(a.change));
    // Cartões: negociado hoje, valor de mercado, títulos negociados (abreviado; o número exato fica na dica) e ranking.
    const dd = d.locator('.stats dd');
    expectMoney(await dd.nth(0).innerText(), a.turnover);
    if (a.marketCap) expectMoney(await dd.nth(1).innerText(), a.marketCap);
    await expect(dd.nth(2)).toHaveAttribute('title', a.volume.toLocaleString('pt-BR'));
    expectQty(await dd.nth(2).innerText(), a.volume);
    await expect(d.getByRole('link', { name: /Ver gráfico/ })).toHaveAttribute('href', `https://br.tradingview.com/symbols/BMFBOVESPA-${a.ticker}/`);
  });

  test('the table lists the real assets in the right order with the exact figures', async ({ page }) => {
    const m = await api(page);
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    const expected = [...m.assets].sort((a, b) => b.turnover - a.turnover).slice(0, 150);
    const rows = page.locator('tbody tr');
    await expect(rows).toHaveCount(expected.length);
    const cells = await rows.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.querySelector('.code') ?? td).textContent ?? '')));
    for (const [i, a] of expected.entries()) {
      const c = cells[i].map(nb);
      expect(c[0], `row ${i} ticker`).toBe(a.ticker);
      expect(c[1], a.ticker).toBe(a.name);
      expect(c[3], `${a.ticker} price`).toBe(price(a.price));
      expect(c[4], `${a.ticker} change`).toBe(pct(a.change));
      if (a.turnover > 0) expectMoney(c[5], a.turnover); else expect(c[5]).toBe('—');
      if (a.marketCap) expectMoney(c[6], a.marketCap); else expect(c[6]).toBe('—');
    }
  });

  test('sorting by change orders the table by the real values', async ({ page }) => {
    const m = await api(page);
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    await page.getByRole('button', { name: /Variação/ }).click();
    const top = [...m.assets].sort((a, b) => b.change - a.change).slice(0, 150).map((a) => a.change);
    const shown = (await page.locator('tbody tr td:nth-child(5)').allInnerTexts()).map(nb);
    expect(shown).toEqual(top.map(pct));
  });

  test('searching returns the real asset and nothing invented', async ({ page }) => {
    const m = await api(page);
    await openApp(page);
    const target = m.assets.find((a) => a.ticker.startsWith('PETR'))!;
    await page.getByRole('combobox', { name: 'Buscar ativo ou empresa' }).fill(target.ticker);
    const first = page.getByRole('listbox').getByRole('option').first();
    await expect(first).toContainText(target.ticker);
    await expect(first).toContainText(target.name);
  });

  test('no screen ever prints NaN, undefined, null or Infinity', async ({ page }) => {
    await openApp(page);
    const bad = /\b(NaN|undefined|null|Infinity)\b/;
    expect(await page.locator('body').innerText()).not.toMatch(bad);
    await tiles(page).nth(2).click();
    expect(await page.locator('body').innerText()).not.toMatch(bad);
    await page.getByRole('button', { name: 'Tabela' }).click();
    expect(await page.locator('body').innerText()).not.toMatch(bad);
  });
});
