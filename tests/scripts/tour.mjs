import { chromium } from '@playwright/test';
const out = process.argv[2];
const b = await chromium.launch();
const issues = [];
async function session(name, vp, fn, init) {
  const ctx = await b.newContext({ viewport: vp, locale: 'pt-BR' });
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage();
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) issues.push(`[${name}] console ${m.type()}: ${m.text().slice(0, 160)}`); });
  p.on('pageerror', (e) => issues.push(`[${name}] pageerror: ${e.message}`));
  p.on('response', (r) => { if (r.status() >= 400 && !/\/api\/logos\//.test(r.url())) issues.push(`[${name}] HTTP ${r.status()} ${r.url()}`); });
  p.on('requestfailed', (r) => issues.push(`[${name}] request failed ${r.url()}`));
  await p.goto('http://127.0.0.1:5173/');
  await p.locator('.tile').first().waitFor();
  await p.waitForTimeout(2500);
  await fn(p);
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (ov > 0) issues.push(`[${name}] horizontal overflow ${ov}px`);
  await ctx.close();
}
const shot = (p, n) => p.screenshot({ path: `${out}/tour-${n}.png` });
await session('desktop', { width: 1440, height: 900 }, async (p) => {
  await shot(p, '01-map');
  await p.locator('.tile').nth(4).hover(); await p.waitForTimeout(500); await shot(p, '02-hover');
  await p.locator('.tile').nth(4).click(); await p.mouse.move(5, 300); await p.waitForTimeout(600); await shot(p, '03-detail');
  await p.getByRole('combobox', { name: /Buscar/ }).fill('banco'); await p.waitForTimeout(400); await shot(p, '04-search');
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'Tabela' }).click(); await p.waitForTimeout(1200); await shot(p, '05-table');
  await p.getByRole('button', { name: /^FIIs/ }).click(); await p.waitForTimeout(800); await shot(p, '06-table-fiis');
  await p.getByRole('button', { name: 'Mapa' }).click(); await p.waitForTimeout(1500); await shot(p, '07-map-fiis');
  await p.getByRole('button', { name: /^ETFs/ }).click(); await p.waitForTimeout(1500); await shot(p, '08-map-etfs');
  await p.locator('.theme-btn').click(); await p.getByRole('button', { name: /^Todos/ }).click(); await p.waitForTimeout(1500); await shot(p, '09-dark');
  await p.locator('.tile').nth(2).click(); await p.mouse.move(5, 300); await p.waitForTimeout(500); await shot(p, '10-dark-detail');
});
await session('mobile', { width: 390, height: 844 }, async (p) => {
  await shot(p, '11-mobile-map');
  await p.getByRole('button', { name: 'Tabela' }).click(); await p.waitForTimeout(1000); await shot(p, '12-mobile-table');
  await p.locator('tbody tr button.code').first().click(); await p.waitForTimeout(600); await shot(p, '13-mobile-detail');
});
await session('wide', { width: 1920, height: 1080 }, async (p) => { await shot(p, '14-wide'); });
await session('tablet', { width: 820, height: 1180 }, async (p) => { await shot(p, '15-tablet'); });
await session('en', { width: 1440, height: 900 }, async (p) => {
  await p.getByRole('button', { name: 'English' }).click(); await p.waitForTimeout(800); await shot(p, '16-en');
});
console.log(issues.length ? issues.join('\n') : 'no console/network issues');
await b.close();
