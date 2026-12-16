import { test } from '@playwright/test';
import { openApp } from './helpers';

// Gera as capturas de tela usadas para revisar o visual (não faz asserções).
test.skip(!process.env.SHOTS, 'só roda com SHOTS=1');
test('shots', async ({ page }) => {
  const out = process.env.SHOTS_DIR!;
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/map.png` });
  await page.locator('.tile').first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/detail.png` });
  await page.getByRole('button', { name: 'Tabela' }).click();
  await page.screenshot({ path: `${out}/table.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Mapa' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/phone.png`, fullPage: true });
});
