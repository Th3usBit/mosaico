import { test, expect } from '@playwright/test';
import { openApp, tiles, searchBox } from './helpers';

/** Espera a imagem terminar de carregar e confirma que ela tem tamanho real. */
const loaded = (img: import('@playwright/test').Locator) =>
  expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);

test.describe('asset logos', () => {
  test('the detail panel shows the logo from the site itself', async ({ page }) => {
    await openApp(page);
    const first = tiles(page).first();
    const ticker = await first.getAttribute('data-id');
    await first.click();
    const img = page.locator('.detail img.asset-logo');
    await expect(img).toHaveAttribute('src', `./logos/${ticker}.svg`);
    await loaded(img);
  });

  test('the hover card shows the logo', async ({ page }) => {
    await openApp(page);
    await tiles(page).first().hover();
    await loaded(page.locator('.tip img.asset-logo'));
  });

  test('every tile on the map carries its logo', async ({ page }) => {
    await openApp(page);
    const total = await tiles(page).count();
    expect(await page.locator('.tile image.tile-logo').count()).toBe(total);
    await expect(page.locator('.tile image.tile-logo').first()).toHaveAttribute('href', /^\.\/logos\/[A-Z0-9]+\.svg$/);
  });

  test('table rows and search results show logos', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('pet');
    await loaded(page.getByRole('listbox').locator('img.asset-logo').first());
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Tabela' }).click();
    await loaded(page.locator('tbody tr').first().locator('img.asset-logo'));
  });

  test('summary rankings show logos', async ({ page }) => {
    await openApp(page);
    await loaded(page.locator('.summary ol img.asset-logo').first());
  });

  test('falls back to a two-letter monogram when the logo is missing', async ({ page }) => {
    await page.route('**/logos/*.svg', (route) => route.fulfill({ status: 404 }));
    await openApp(page);
    const first = tiles(page).first();
    const ticker = (await first.getAttribute('data-id'))!;
    await first.click();
    const fallback = page.locator('.detail .logo-fallback');
    await expect(fallback).toHaveText(ticker.slice(0, 2));
    await expect(page.locator('.detail img.asset-logo')).toHaveCount(0);
  });

  test('logos are decorative: empty alt, never announced twice', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    const alts = await page.locator('img.asset-logo').evaluateAll((els) => els.map((e) => e.getAttribute('alt')));
    expect(alts.length).toBeGreaterThan(0);
    expect(new Set(alts)).toEqual(new Set(['']));
  });
});

test.describe('logo files', () => {
  test('are svg files of the site; an asset without a logo has no file', async ({ request }) => {
    const ok = await request.get('/logos/PETR4.svg');
    expect(ok.status()).toBe(200);
    expect(ok.headers()['content-type']).toContain('image/svg+xml');
    expect(await ok.text()).toContain('<svg');
    // Sem arquivo: o GitHub Pages responde 404; a prévia local do Vite devolve a página. Nunca um SVG.
    const missing = await request.get('/logos/ZZTOP1.svg');
    expect(missing.status() === 404 || !(missing.headers()['content-type'] ?? '').includes('svg')).toBe(true);
  });
});
