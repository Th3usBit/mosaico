import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openApp } from './helpers';

const bg = (page: import('@playwright/test').Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const audit = async (page: import('@playwright/test').Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations;
const toggle = (page: import('@playwright/test').Page) => page.locator('.theme-btn');

test.describe('theme button', () => {
  test('the light theme is the default, even when the system prefers dark', async ({ page }) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/');
      await expect(page.locator('.tile').first()).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
      await expect(toggle(page)).toHaveAttribute('aria-label', 'Usar tema escuro');
      expect(await bg(page)).toMatch(/rgb\(2[0-9]{2}/);
    }
  });

  test('a theme saved by an old version, without a choice, does not force the dark one', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('mosaico.theme', 'dark'));
    await openApp(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await page.evaluate(() => localStorage.getItem('mosaico.tema')), 'só grava quando a pessoa escolhe').toBeNull();
  });

  test('the button switches to dark and back', async ({ page }) => {
    await openApp(page);
    const light = await bg(page);
    await toggle(page).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(toggle(page)).toHaveAttribute('aria-label', 'Usar tema claro');
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await bg(page)).not.toBe(light);
    await toggle(page).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await bg(page)).toBe(light);
  });

  test('the chosen theme survives a reload', async ({ page }) => {
    await openApp(page);
    await toggle(page).click();
    const dark = await bg(page);
    await page.reload();
    await expect(page.locator('.tile').first()).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await bg(page)).toBe(dark);
    await toggle(page).click();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('the button is keyboard operable and visible at every width', async ({ page }) => {
    for (const w of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width: w, height: 800 });
      await openApp(page);
      const b = (await toggle(page).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(w + 0.5);
      expect(b.width).toBeGreaterThanOrEqual(24);
    }
    await toggle(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', /dark|light/);
  });

  for (const theme of ['light', 'dark']) {
    test(`no accessibility violations in the ${theme} theme, on the map and the table`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('mosaico.tema', t), theme);
      await openApp(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(await audit(page)).toEqual([]);
      await page.getByRole('button', { name: 'Tabela' }).click();
      await expect(page.locator('tbody tr').first()).toBeVisible();
      expect(await audit(page)).toEqual([]);
    });
  }

  test('map tiles repaint with the theme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openApp(page);
    const fill = () => page.locator('.tile.bin-3 rect').first().evaluate((e) => getComputedStyle(e).fill);
    const light = await fill();
    await toggle(page).click();
    await expect.poll(fill).not.toBe(light);
  });
});
