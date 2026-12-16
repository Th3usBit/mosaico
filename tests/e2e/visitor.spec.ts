import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openApp, tiles } from './helpers';

/** Falhas que só apareceram no site publicado (auditoria de 15/12/2026). */
test.describe('botão voltar', () => {
  test('com um ativo aberto, voltar fecha o painel e fica no site', async ({ page }) => {
    await openApp(page);
    await tiles(page).first().click();
    await expect(page.locator('.detail')).toBeVisible();
    await expect(page).toHaveURL(/asset=/);
    await page.goBack();
    await expect(page.locator('.detail')).toHaveCount(0);
    await expect(page.locator('.tile').first()).toBeVisible();
    expect(new URL(page.url()).search).toBe('');
    await page.goForward();
    await expect(page.locator('.detail')).toBeVisible();
  });

  test('trocar de ativo não empilha passos, e fechar no X não deixa passo sobrando', async ({ page }) => {
    await openApp(page);
    const start = await page.evaluate(() => history.length);
    await page.locator('.summary ol button').first().click();
    await expect(page.locator('.detail')).toBeVisible();
    await page.goto('about:blank').catch(() => undefined);
    await page.goBack();
    await expect(page.locator('.detail')).toBeVisible(); // recarregar mantém o ativo
    await page.locator('.detail .close').click();
    await expect(page.locator('.detail')).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).search).toBe('');
    expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(start + 2);
  });

  test('filtro mudado com o painel aberto continua no link depois de voltar', async ({ page }) => {
    await openApp(page);
    await tiles(page).first().click();
    await page.getByRole('button', { name: 'Tabela' }).click();
    await page.goBack();
    await expect(page.locator('.detail')).toHaveCount(0);
    await expect(page.locator('tbody tr').first()).toBeVisible();
    await expect.poll(() => new URL(page.url()).search).toBe('?view=table');
  });
});

test('a aba mostra o ativo aberto e a variação dele', async ({ page }) => {
  await page.goto('/?asset=PETR4');
  await expect(page).toHaveTitle(/^PETR4 [+−]?\d+,\d{2}% · Mosaico$/);
  await page.locator('.detail .close').click();
  await expect(page).toHaveTitle(/o mapa do mercado da B3/);
});

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`nada pula quando os dados chegam (${size.width}px)`, async ({ page }) => {
    await page.setViewportSize(size);
    let release = () => { };
    const gate = new Promise<void>((ok) => { release = ok; });
    await page.route('**/data/market.json', async (route) => { await gate; await route.continue(); });
    await page.goto('/');
    await expect(page.locator('.state .logo')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const top = () => page.locator('#content').evaluate((e) => e.getBoundingClientRect().top);
    const before = await top();
    release();
    await expect(page.locator('.tile').first()).toBeVisible();
    expect(Math.abs(await top() - before)).toBeLessThanOrEqual(1);
  });
}

test('o arquivo do mercado é pedido uma vez só ao abrir', async ({ page }) => {
  let asked = 0;
  page.on('request', (r) => { if (r.url().endsWith('/data/market.json')) asked++; });
  await openApp(page);
  expect(asked).toBe(1);
});

test('boas práticas de leitor de tela: título principal e tudo dentro de uma área marcada', async ({ page }) => {
  await openApp(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Mosaico/);
  await expect(page.getByRole('region', { name: 'Filtros e visualização' })).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(['best-practice']).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
});

test('endereço errado tem página própria, com caminho de volta para o mapa', async ({ page }) => {
  await page.goto('/404.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Esta página não existe');
  await expect(page.getByRole('link', { name: 'Abrir o mapa' })).toHaveAttribute('href', '/mosaico/');
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
});

test('os dados não trazem o mercado fracionário', async ({ page }) => {
  const { assets } = await (await page.request.get('/data/market.json')).json() as { assets: { ticker: string }[] };
  expect(assets.filter((a) => /\d{1,2}B?F$/.test(a.ticker))).toEqual([]);
});
