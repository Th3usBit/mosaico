import { test, expect } from '@playwright/test';
import { openApp } from './helpers';

test.describe('loading, error and stale states', () => {
  test('shows a clear error with a retry that recovers', async ({ page }) => {
    await page.route('**/data/market.json', (route) => route.fulfill({ status: 500, body: 'boom' }));
    await page.goto('/');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Não conseguimos carregar o mercado');
    await expect(alert).toContainText('Verifique sua conexão');
    await page.unroute('**/data/market.json');
    await alert.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.locator('.tile').first()).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('data from another day (weekend, holiday) shows the date too', async ({ page }) => {
    await page.route('**/data/market.json', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.updatedAt = '2026-12-11T21:07:00Z'; // sexta-feira, 18:07 em Brasília
      await route.fulfill({ response, json: body });
    });
    await openApp(page);
    await expect(page.locator('.side .source')).toContainText('Atualizado em 11/12 às 18:07 (Brasília)');
  });

  test('keeps the old data and says so when a refresh fails', async ({ page }) => {
    await page.clock.install();
    await openApp(page);
    await page.waitForTimeout(300); // deixa o timer de atualização ser registrado antes de avançar o relógio
    await page.route('**/data/market.json', (route) => route.abort());
    await page.clock.fastForward(125_000);
    const source = page.locator('.side .source');
    await expect(source).toContainText('Mostrando os dados das');
    await expect(source).toHaveClass(/stale/);
    expect(await page.locator('.tile').count()).toBeGreaterThan(40);
  });
});

test.describe('preferences', () => {
  test('the color-blind palette is applied and remembered', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'classic');
    await page.getByLabel('Cores do mapa').selectOption('accessible');
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'accessible');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'accessible');
  });

  test('the color-blind palette really changes the tile colors', async ({ page }) => {
    await openApp(page);
    const fill = () => page.locator('.tile.bin-6 rect').first().evaluate((el) => getComputedStyle(el).fill);
    const classic = await fill();
    await page.getByLabel('Cores do mapa').selectOption('accessible');
    expect(await fill()).not.toBe(classic);
  });

  test('reduced motion removes the tile color transition', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openApp(page);
    const duration = await page.locator('.tile rect').first().evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(duration).toBe('0s');
  });
});
