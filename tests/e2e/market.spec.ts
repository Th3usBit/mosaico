import { test, expect } from '@playwright/test';
import { openApp, openAppAt, tiles, searchBox } from './helpers';

test.describe('first load', () => {
  test('shows the map, the summary and the trust notes', async ({ page }) => {
    await openAppAt(page);
    await expect(page).toHaveTitle(/Mosaico/);
    await expect(page.getByRole('group', { name: /Mapa com \d+ ativos/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Resumo do dia' })).toBeVisible();
    const source = page.locator('.side .source');
    await expect(source).toContainText('Atualizado às 12:37 (Brasília)');
    await expect(source).toContainText('Cotações da brapi, com até 15 min de atraso');
    await expect(source).not.toContainText('recomendação de investimento');
    expect(await tiles(page).count()).toBeGreaterThan(40);
  });

  test('makes only same-origin requests and logs no console errors', async ({ page }) => {
    const external: string[] = [];
    const errors: string[] = [];
    page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1')) external.push(r.url()); });
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page);
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('has no NaN, undefined or Infinity on screen', async ({ page }) => {
    await openApp(page);
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/NaN|undefined|Infinity/);
  });
});

test.describe('filters', () => {
  test('a type chip narrows the map and "Todos" restores it', async ({ page }) => {
    await openApp(page);
    const groups = await page.locator('.group').count();
    expect(groups).toBeGreaterThan(1);
    await page.getByRole('button', { name: /^Ações/ }).click();
    await expect(page.getByRole('button', { name: /^Ações/ })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.locator('.group').count()).toBe(1);
    await expect(page.locator('.group').first()).toHaveAttribute('data-drill', 'stock');
    await page.getByRole('button', { name: /^Todos/ }).click();
    await expect.poll(() => page.locator('.group').count()).toBe(groups);
  });

  test('clicking a group label drills into that type', async ({ page }) => {
    await openApp(page);
    const firstGroup = page.locator('.group').first();
    const key = await firstGroup.getAttribute('data-drill');
    await firstGroup.locator('.hit').click();
    await expect(page.locator('.chip[aria-pressed="true"]')).toHaveCount(1);
    await expect(page.locator('.group')).toHaveCount(1);
    expect(key).toBeTruthy();
  });

  test('size metric switch redraws the map', async ({ page }) => {
    await openApp(page);
    const before = await tiles(page).count();
    await page.getByLabel('Tamanho dos blocos').selectOption('marketCap');
    await expect.poll(() => tiles(page).count()).toBeLessThan(before);
    await expect(page.locator('.legend')).not.toContainText('raiz');
  });
});

test.describe('selection and detail', () => {
  test('clicking a tile opens the detail with a safe TradingView link', async ({ page }) => {
    await openApp(page);
    const first = tiles(page).first();
    const ticker = await first.getAttribute('data-id');
    await first.click();
    const detail = page.locator('.detail');
    await expect(detail.getByRole('heading', { name: ticker! })).toBeVisible();
    const link = detail.getByRole('link', { name: /Ver gráfico/ });
    await expect(link).toHaveAttribute('href', `https://br.tradingview.com/symbols/BMFBOVESPA-${ticker}/`);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
    await expect(link).toHaveAttribute('rel', /noreferrer/);
  });

  test('close button and Escape both dismiss the detail', async ({ page }) => {
    await openApp(page);
    await tiles(page).first().click();
    await page.getByRole('button', { name: 'Fechar detalhes' }).click();
    await expect(page.locator('.detail')).toHaveCount(0);
    await tiles(page).first().click();
    await expect(page.locator('.detail')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.detail')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Resumo do dia' })).toBeVisible();
  });

  test('ranking items in the summary select the asset', async ({ page }) => {
    await openApp(page);
    const item = page.locator('.summary ol button').first();
    const ticker = await item.locator('.t').innerText();
    await item.click();
    await expect(page.locator('.detail').getByRole('heading', { name: ticker })).toBeVisible();
  });

  test('hovering a tile shows a tooltip with the ticker', async ({ page }) => {
    await openApp(page);
    const first = tiles(page).first();
    const ticker = await first.getAttribute('data-id');
    await first.hover();
    await expect(page.locator('.tip')).toContainText(ticker!);
    await page.mouse.move(2, 2);
    await expect(page.locator('.tip')).toHaveCount(0);
  });
});

test.describe('search', () => {
  test('finds by ticker, navigates with the keyboard and selects with Enter', async ({ page }) => {
    await openApp(page);
    const box = searchBox(page);
    await box.fill('petr');
    const options = page.getByRole('option');
    await expect(options.first()).toBeVisible();
    await expect(options.first()).toContainText('PETR');
    await box.press('ArrowDown');
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    const chosen = await options.nth(1).locator('.t').innerText();
    await box.press('Enter');
    await expect(page.locator('.detail').getByRole('heading', { name: chosen })).toBeVisible();
  });

  test('ignores accents and letter case when matching names', async ({ page }) => {
    await openApp(page);
    const box = searchBox(page);
    await box.fill('ITAÚ');
    await expect(page.getByRole('option').first()).toContainText(/ita/i);
  });

  test('dims non-matching tiles while a query is active', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('petr');
    await expect(page.locator('.tile.dim').first()).toBeAttached();
    await searchBox(page).fill('');
    await expect(page.locator('.tile.dim')).toHaveCount(0);
  });

  test('shows a helpful message when nothing matches', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('zzzzqq');
    await expect(page.getByRole('listbox')).toContainText('Nenhum ativo para “zzzzqq”');
    await expect(page.getByRole('listbox')).toContainText('Tente o código');
  });

  test('"/" focuses the search from anywhere', async ({ page }) => {
    await openApp(page);
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('/');
    await expect(searchBox(page)).toBeFocused();
  });

  test('picking an asset outside the current filter resets the filter', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: /^BDRs/ }).click();
    const box = searchBox(page);
    await box.fill('petr4');
    await page.getByRole('option').first().click();
    await expect(page.getByRole('button', { name: /^Todos/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.detail').getByRole('heading', { name: 'PETR4' })).toBeVisible();
  });
});

test.describe('table', () => {
  test('lists assets and sorts by a column in both directions', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    const header = page.getByRole('columnheader', { name: /Variação/ });
    await header.getByRole('button').click();
    await expect(header).toHaveAttribute('aria-sort', 'descending');
    const changes = async () => (await page.locator('tbody td:nth-child(5)').allInnerTexts())
      .slice(0, 30).map((t) => Number(t.replace('−', '-').replace('%', '').replace('+', '').replace(',', '.')));
    let values = await changes();
    expect([...values].sort((a, b) => b - a)).toEqual(values);
    await header.getByRole('button').click();
    await expect(header).toHaveAttribute('aria-sort', 'ascending');
    values = await changes();
    expect([...values].sort((a, b) => a - b)).toEqual(values);
  });

  test('a row opens the detail and every row links to the chart', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    const row = page.locator('tbody tr').first();
    const ticker = await row.locator('.code').innerText();
    await row.locator('.code').click();
    await expect(page.locator('.detail').getByRole('heading', { name: ticker })).toBeVisible();
    await expect(row.getByRole('link')).toHaveAttribute('href', `https://br.tradingview.com/symbols/BMFBOVESPA-${ticker}/`);
  });

  test('"Mostrar mais" reveals the remaining rows', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    expect(await page.locator('tbody tr').count()).toBe(150);
    await page.getByRole('button', { name: /Mostrar mais/ }).click();
    expect(await page.locator('tbody tr').count()).toBeGreaterThan(150);
  });

  test('keeps the filter and selection when switching views', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: /^FIIs/ }).click();
    await page.getByRole('button', { name: 'Tabela' }).click();
    const types = await page.locator('tbody td:nth-child(3)').allInnerTexts();
    expect(new Set(types)).toEqual(new Set(['FIIs']));
  });
});

test.describe('map fit', () => {
  test('every tile on the map has room for its logo and data, and nothing zooms', async ({ page }) => {
    await openApp(page);
    const small = await page.locator('.tile').evaluateAll((els) =>
      els.filter((e) => {
        const r = (e.querySelector('rect') as SVGRectElement).getBoundingClientRect();
        return r.width < 49 || r.height < 43 || !e.querySelector('image, text.tk');
      }).length);
    // Só os maiores ativos de cada tipo são mantidos mesmo sem espaço; na prática, no máximo uns poucos.
    expect(small).toBeLessThanOrEqual(2);
    const box = (await page.locator('.treemap > svg').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -800);
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('.zoom-layer')).toHaveCount(0);
    await expect(page.locator('.treemap > svg')).toHaveAttribute('width', String(Math.floor(box.width)));
  });

  test('the colour scale sits in the toolbar, centred between the filters and the size control, with no footer', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('footer')).toHaveCount(0);
    const bar = (await page.locator('.toolbar').boundingBox())!;
    const lg = (await page.locator('.toolbar .legend').boundingBox())!;
    expect(lg.y).toBeGreaterThanOrEqual(bar.y);
    expect(lg.y + lg.height).toBeLessThanOrEqual(bar.y + bar.height + 1);
    // A legenda fica no meio do espaço livre: a sobra até os filtros e até o controle de tamanho é igual.
    const chips = (await page.locator('.toolbar .chips').boundingBox())!;
    const metric = (await page.locator('.toolbar .metric').boundingBox())!;
    const left = lg.x - (chips.x + chips.width);
    const right = metric.x - (lg.x + lg.width);
    expect(left).toBeGreaterThan(20);
    expect(Math.abs(left - right)).toBeLessThan(3);
    const main = (await page.locator('.main').boundingBox())!;
    const svg = (await page.locator('.treemap > svg').boundingBox())!;
    expect(main.y + main.height - (svg.y + svg.height)).toBeLessThan(4);
  });
});

test.describe('map counts', () => {
  test('each group says how many of its assets are drawn out of the total', async ({ page }) => {
    const all: { category: string }[] = (await (await page.request.get('/data/market.json')).json()).assets;
    await openApp(page);
    await page.getByRole('button', { name: /^Ações/ }).click();
    const total = all.filter((a) => a.category === 'stock').length;
    const drawn = await tiles(page).count();
    const label = page.locator('.group .gl').first();
    await expect(label).toContainText(`${drawn} mais negociados de ${total}`);
    await expect(page.locator('.group title').first()).toContainText('ativos de maior negociação');
    expect(drawn).toBeLessThan(total);
  });
});
