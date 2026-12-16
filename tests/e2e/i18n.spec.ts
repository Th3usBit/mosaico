import { test, expect } from '@playwright/test';
import { openApp, tiles, setLang } from './helpers';

test.describe('languages', () => {
  test('o seletor de idioma mostra uma bandeira por idioma, marca o atual e lembra a escolha', async ({ page }) => {
    await openApp(page);
    const group = page.getByRole('group', { name: 'Idioma' });
    const buttons = group.getByRole('button');
    await expect(buttons).toHaveCount(3);
    for (const name of ['Português', 'English', 'Español']) {
      await expect(group.getByRole('button', { name }).locator('svg.flag')).toBeVisible();
    }
    await expect(group.getByRole('button', { name: 'Português' })).toHaveAttribute('aria-pressed', 'true');
    await expect(group.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'false');
    // Cada botão tem o idioma no próprio atributo lang, para o leitor de tela pronunciar certo.
    await expect(group.getByRole('button', { name: 'English' })).toHaveAttribute('lang', 'en');
    await setLang(page, 'en');
    await expect(page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    // O caminho do navegador não inclui emoji de bandeira: ele não aparece no Windows.
    expect(await page.locator('.langs').innerText()).not.toMatch(/\p{Regional_Indicator}/u);
  });

  test('switches between Portuguese, English and Spanish and updates the document', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt');

    await setLang(page, 'en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: 'Today at a glance' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Table' })).toBeVisible();
    await expect(page).toHaveTitle(/Brazilian stock market map/);
    await expect(page.locator('.side .source')).toContainText('Data delayed by up to 15 minutes');

    await setLang(page, 'es');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByRole('heading', { name: 'Resumen del día' })).toBeVisible();
    await expect(page.locator('.side .source')).toContainText('Datos con un retraso de hasta 15 minutos');
    await expect(page).toHaveTitle(/mapa del mercado/);
  });

  test('numbers follow the language (decimal separator)', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    const sample = page.locator('tbody td:nth-child(5)').first();
    await expect(sample).toContainText(',');
    await setLang(page, 'en');
    await expect(sample).toContainText('.');
    await expect(sample).not.toContainText(',');
  });

  test('the chosen language survives a reload', async ({ page }) => {
    await openApp(page);
    await setLang(page, 'es');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByRole('heading', { name: 'Resumen del día' })).toBeVisible();
  });

  test('type names are translated, not shown as raw codes', async ({ page }) => {
    await openApp(page);
    await setLang(page, 'en');
    await expect(page.getByRole('button', { name: /^Stocks/ })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/category\.|sector\./);
    await page.getByRole('button', { name: 'Table' }).click();
    await page.locator('tbody .code').first().click();
    await expect(page.locator('.detail')).not.toContainText(/energy-minerals|retail-trade/);
  });

  test('English browsers get English on first visit', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'en-US' });
    const page = await context.newPage();
    await openApp(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await context.close();
  });

  for (const lang of ['pt', 'en', 'es']) {
    test(`no raw translation keys leak into the screen in ${lang}`, async ({ page }) => {
      await openApp(page);
      await setLang(page, lang as 'pt' | 'en' | 'es');
      const leak = /\b(table|toolbar|detail|status|summary|search|state|header|legend|map|category|sector|meta)\.[a-zA-Z-]+/;
      await tiles(page).first().click();
      await tiles(page).nth(2).hover();
      expect(await page.locator('body').innerText()).not.toMatch(leak);
      await page.locator('nav, header').first().waitFor();
      await page.getByRole('button', { name: /Tabela|Table|Tabla/ }).click();
      await expect(page.locator('thead th').first()).toBeVisible();
      expect(await page.locator('body').innerText()).not.toMatch(leak);
      const headers = await page.locator('thead th').allInnerTexts();
      expect(headers.filter((h) => h.trim()).length).toBeGreaterThanOrEqual(7);
    });
  }
});

test.describe('time zone', () => {
  // Quem abre o site do outro lado do mundo vê o horário de Brasília, com o fuso escrito.
  test.use({ timezoneId: 'Asia/Tokyo' });
  test('the update time is in Brasília time, with the zone written, in every language', async ({ page }) => {
    const m = await (await page.request.get('/data/market.json')).json();
    const brasilia = new Date(m.updatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
    await openApp(page);
    const source = page.locator('.side .source');
    await expect(source).toContainText(`Atualizado às ${brasilia} (Brasília)`);
    await setLang(page, 'es');
    await expect(source).toContainText(`Actualizado a las ${brasilia} (hora de Brasilia)`);
    await setLang(page, 'en');
    await expect(source).toContainText('(Brasília time)');
  });
});
