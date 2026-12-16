import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openApp, searchBox, setLang } from './helpers';

const audit = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations;

test.describe('accessibility', () => {
  test('map view has no axe violations', async ({ page }) => {
    await openApp(page);
    expect(await audit(page)).toEqual([]);
  });

  test('table view with an open detail has no axe violations', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    await page.locator('tbody .code').first().click();
    expect(await audit(page)).toEqual([]);
  });

  test('open search results have no axe violations', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('pe');
    await expect(page.getByRole('listbox')).toBeVisible();
    expect(await audit(page)).toEqual([]);
  });

  for (const lang of ['en', 'es']) {
    test(`has no axe violations in ${lang}`, async ({ page }) => {
      await openApp(page);
      await setLang(page, lang as 'en' | 'es');
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      expect(await audit(page)).toEqual([]);
    });
  }

  test('dark mode and the color-blind palette keep enough contrast', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('mosaico.theme', 'dark'));
    await openApp(page);
    expect(await audit(page)).toEqual([]);
    await page.getByLabel('Cores do mapa').selectOption('accessible');
    expect(await audit(page)).toEqual([]);
  });

  test('keyboard: skip link comes first and every control is reachable in order', async ({ page, browserName }) => {
    // O Safari não coloca links e botões na ordem do Tab por padrão (é uma opção do sistema).
    test.skip(browserName === 'webkit', 'Safari não usa Tab para links e botões por padrão');
    await openApp(page);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Ir para o conteúdo' })).toBeFocused();
    const seen: string[] = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab');
      seen.push(await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        return el?.getAttribute('aria-label') || el?.textContent?.trim().slice(0, 24) || el?.tagName || '';
      }));
    }
    // Ordem esperada: busca, preferências, visualização e filtros.
    const order = ['INPUT', 'Cores do mapa', 'Português', 'Mapa', 'Tabela', 'Todos'];
    const positions = order.map((label) => seen.findIndex((s) => s.includes(label)));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  test('keyboard-only flow: search, pick, read the detail, close with Escape', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('/');
    await page.keyboard.type('vale');
    await page.keyboard.press('Enter');
    await expect(page.locator('.detail')).toBeVisible();
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('Escape');
    await expect(page.locator('.detail')).toHaveCount(0);
  });

  test('focus is visible on interactive controls', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const outline = await page.getByRole('button', { name: 'Tabela' }).evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe('none');
  });

  test('touch targets are at least 24px', async ({ page }) => {
    await openApp(page);
    const small = await page.locator('button, select, input').evaluateAll((els) =>
      els.filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.height < 24 || r.width < 24); })
        .map((el) => el.outerHTML.slice(0, 60)));
    expect(small).toEqual([]);
  });
});
