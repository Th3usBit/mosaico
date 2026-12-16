import { test, expect } from '@playwright/test';
import { openApp, tiles } from './helpers';

test.describe('brand', () => {
  test('uses the Mosaico name in the title, header and document', async ({ page }) => {
    await openApp(page);
    await expect(page).toHaveTitle(/Mosaico/);
    await expect(page.getByRole('img', { name: 'Mosaico' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/tessera/i);
  });

  test('the header logo assembles once and the legend is only the colour scale', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('.top .brand-lockup .logo.assemble')).toBeAttached();
    await expect(page.locator('.legend p')).toHaveCount(0);
    await expect(page.locator('footer')).toHaveCount(0);
    await expect(page.locator('.legend .swatches li')).toHaveCount(7);
  });

  test('the loading state shows the animated logo', async ({ page }) => {
    // O arquivo do mercado demora a chegar: enquanto isso, o logo animado.
    await page.route('**/data/market.json', () => new Promise(() => { }));
    await page.goto('/');
    await expect(page.locator('.state .logo.loop')).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Carregando o mercado');
  });
});

test.describe('hover card', () => {
  test('shows price, turnover, market cap, type, sector and a click hint', async ({ page }) => {
    await openApp(page);
    const first = tiles(page).first();
    const ticker = await first.getAttribute('data-id');
    await first.hover();
    const tip = page.locator('.tip');
    await expect(tip).toContainText(ticker!);
    for (const label of ['Preço', 'Negociado hoje', 'Valor de mercado', 'Tipo', 'Setor']) await expect(tip).toContainText(label);
    await expect(tip).toContainText('R$');
    await expect(tip).toContainText('Clique para ver os detalhes');
  });

  test('the card never leaves the map, even at the right and bottom edges', async ({ page }) => {
    await openApp(page);
    const area = (await page.locator('.treemap').boundingBox())!;
    for (const [fx, fy] of [[0.97, 0.5], [0.5, 0.97], [0.97, 0.97], [0.03, 0.03]]) {
      await page.mouse.move(area.x + area.width * fx, area.y + area.height * fy);
      const tip = page.locator('.tip');
      if (!(await tip.count())) continue;
      const box = (await tip.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(area.x - 1);
      expect(box.y).toBeGreaterThanOrEqual(area.y - 1);
      expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height + 1);
    }
  });

  test('the hovered tile gets an outline and the others are NOT darkened', async ({ page }) => {
    await openApp(page);
    const first = tiles(page).first();
    await first.hover();
    await expect(page.locator('.treemap svg')).toHaveClass(/has-hover/);
    await expect(first).toHaveClass(/hot/);
    // Passar o mouse não escurece os outros blocos: só a busca escurece o que não combina.
    const other = await tiles(page).nth(5).evaluate((el) => getComputedStyle(el).opacity);
    expect(Number(other)).toBe(1);
    await expect(page.locator('.outline.hover')).toBeAttached();
  });

  test('the change chip uses the same color as the tile', async ({ page }) => {
    await openApp(page);
    const first = tiles(page).first();
    await first.hover();
    const tileFill = await first.locator('rect').evaluate((el) => getComputedStyle(el).fill);
    const chip = await page.locator('.tip .chip-chg').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(chip.replace(/\s/g, '')).toBe(tileFill.replace(/\s/g, ''));
  });
});

test.describe('motion with purpose', () => {
  test('selecting draws the outline and highlights the same sector', async ({ page }) => {
    await openApp(page);
    await tiles(page).first().click();
    await expect(page.locator('.outline.selected')).toBeAttached();
    expect(await page.locator('.tile.kin').count()).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.outline.selected')).toHaveCount(0);
    await expect(page.locator('.tile.kin')).toHaveCount(0);
  });

  test('tiles that change color band pulse after a refresh, then settle', async ({ page }) => {
    await page.clock.install();
    await openApp(page);
    await page.waitForTimeout(300);
    await page.route('**/data/market.json', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      const a = body.assets[0];
      a.change = a.change > 0 ? -6 : 6; // atravessa sempre para outra faixa de cor
      await route.fulfill({ response, json: body });
    });
    await page.clock.fastForward(125_000);
    await expect(page.locator('.tile.pulse')).toHaveCount(1);
    await page.clock.runFor(2_000);
    await expect(page.locator('.tile.pulse')).toHaveCount(0);
  });

  test('tile color and position changes are animated', async ({ page }) => {
    await openApp(page);
    const t = await page.locator('.tile').first().evaluate((el) => getComputedStyle(el).transitionDuration);
    const r = await page.locator('.tile rect').first().evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(t).toContain('0.8s');
    expect(r).toContain('0.8s');
  });

  test('reduced motion turns every animation off', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openApp(page);
    await tiles(page).first().click();
    const names = await page.evaluate(() => ({
      piece: getComputedStyle(document.querySelector('.top .brand-lockup .piece')!).animationName,
      outline: getComputedStyle(document.querySelector('.outline.selected')!).animationName,
      tile: getComputedStyle(document.querySelector('.tile')!).transitionDuration,
    }));
    expect(names.piece).toBe('none');
    expect(names.outline).toBe('none');
    expect(names.tile).toBe('0s');
  });
});
