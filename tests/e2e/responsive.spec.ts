import { test, expect } from '@playwright/test';
import { openApp } from './helpers';

const SIZES = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'small phone', width: 320, height: 640 },
];

for (const size of SIZES) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test(`no horizontal scroll and the map is usable at ${size.width}px`, async ({ page }) => {
      await openApp(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const box = await page.locator('.treemap svg').boundingBox();
      const area = await page.locator('.main').boundingBox();
      expect(box!.width).toBeGreaterThan(area!.width * 0.95);
      expect(box!.height).toBeGreaterThan(300);
    });

    test(`select a tile and reach the detail at ${size.width}px`, async ({ page }) => {
      await openApp(page);
      await page.locator('.tile').first().click();
      const detail = page.locator('.detail');
      await expect(detail).toBeVisible();
      await detail.scrollIntoViewIfNeeded();
      await expect(detail.getByRole('link', { name: /Ver gráfico/ })).toBeInViewport();
    });

    test(`table scrolls inside its own area at ${size.width}px`, async ({ page }) => {
      await openApp(page);
      await page.getByRole('button', { name: 'Tabela' }).click();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await expect(page.locator('tbody tr').first()).toBeVisible();
    });
  });
}
