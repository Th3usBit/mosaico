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
  await expect(page).toHaveTitle(/o mapa da bolsa brasileira/);
});

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`nada pula quando os dados chegam (${size.width}px)`, async ({ page }) => {
    await page.setViewportSize(size);
    let release = () => { };
    const gate = new Promise<void>((ok) => { release = ok; });
    await page.route('**/data/ma*.json', async (route) => { await gate; await route.continue(); });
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

test('os arquivos do mercado são pedidos uma vez só ao abrir, o do mapa primeiro', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => { const f = r.url().match(/\/data\/(ma\w+)\.json/)?.[1]; if (f) asked.push(f); });
  await openApp(page);
  expect(asked).toEqual(['map', 'market']);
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

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`o mapa aparece antes do arquivo completo e não muda quando ele chega (${size.width}px)`, async ({ page }) => {
    await page.setViewportSize(size);
    let release = () => { };
    const gate = new Promise<void>((ok) => { release = ok; });
    await page.route('**/data/market.json', async (route) => { await gate; await route.continue(); });
    await page.goto('/');
    await expect(page.locator('.tile').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const picture = () => page.evaluate(() => ({
      top: document.querySelector('.treemap')!.getBoundingClientRect().toJSON(),
      tiles: [...document.querySelectorAll<SVGElement>('.tile')].map((e) => `${e.dataset.id} ${e.style.transform}`),
      labels: [...document.querySelectorAll('.group text')].map((e) => e.textContent),
      chips: [...document.querySelectorAll('.chip')].map((e) => e.textContent),
    }));
    const before = await picture();
    await page.getByRole('combobox', { name: 'Buscar ativo ou empresa' }).fill('petr4');
    await expect(page.getByText(/Nenhum ativo/)).toHaveCount(0); // ainda não dá para dizer que não existe
    await page.getByRole('combobox', { name: 'Buscar ativo ou empresa' }).fill('');
    release();
    await expect(page.locator('.side .summary')).toBeVisible();
    expect(await picture()).toEqual(before);
  });
}

test('sem o arquivo do mapa, o site abre só com o completo', async ({ page }) => {
  await page.route('**/data/map.json', (route) => route.fulfill({ status: 404, body: '' }));
  await openApp(page);
  expect(await page.locator('.tile').count()).toBeGreaterThan(20);
});

for (const width of [390, 320]) {
  test(`tabela no celular mostra código, nome, preço e variação sem deslizar (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    const row = page.locator('tbody tr').first();
    for (const cell of [row.locator('.code'), row.locator('.nm-short'), row.locator('td:nth-child(4)'), row.locator('td:nth-child(5)')]) {
      const b = (await cell.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(width);
    }
    // Deslizando para o lado, o código continua à vista.
    await page.locator('.table-wrap').evaluate((e) => { e.scrollLeft = 400; });
    const code = (await row.locator('.code').boundingBox())!;
    expect(code.x).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

for (const size of [{ width: 844, height: 390 }, { width: 667, height: 375 }]) {
  test(`celular deitado: o botão do gráfico não cobre nada (${size.width}x${size.height})`, async ({ page }) => {
    await page.setViewportSize(size);
    await openApp(page);
    await page.evaluate(() => document.querySelector<HTMLElement>('.summary ol button')!.click());
    await expect(page.locator('.detail .about')).toBeVisible();
    const hits = await page.locator('.detail').evaluate((d) => {
      const box = (e: Element) => e.getBoundingClientRect();
      const c = box(d.querySelector('.cta')!);
      return [...d.querySelectorAll('.ident, .quote, .stats > div, .tags, .about, .close')].filter((e) => {
        const r = box(e);
        return r.left < c.right - 1 && r.right > c.left + 1 && r.top < c.bottom - 1 && r.bottom > c.top + 1;
      }).map((e) => e.className || e.textContent);
    });
    expect(hits).toEqual([]);
    for (const part of ['.px', '.stats dd']) await expect(page.locator(`.detail ${part}`).first()).toBeInViewport({ ratio: 1 });
  });
}
