import { test, expect, type Page } from '@playwright/test';
import { openApp, tiles, searchBox, setLang } from './helpers';

interface A { ticker: string; name: string; aka?: string; change: number; turnover: number; category: string }
const options = (page: Page) => page.getByRole('listbox').getByRole('option');
const apiAssets = async (page: Page): Promise<A[]> => (await (await page.request.get('/data/market.json')).json()).assets;
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const pct = (v: number) => {
  const s = Math.abs(v).toFixed(2).replace('.', ',');
  return Number(s.replace(',', '.')) === 0 ? `${s}%` : `${v > 0 ? '+' : '−'}${s}%`;
};
const tickersShown = (page: Page) => options(page).locator('.t').allInnerTexts();

test.describe('search: accessibility contract', () => {
  test('exposes the combobox pattern and keeps it in sync while typing', async ({ page }) => {
    await openApp(page);
    const box = searchBox(page);
    await expect(box).toHaveAttribute('aria-expanded', 'false');
    await expect(box).toHaveAttribute('aria-autocomplete', 'list');
    await expect(box).toHaveAttribute('autocomplete', 'off');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await box.fill('pet');
    await expect(box).toHaveAttribute('aria-expanded', 'true');
    const listId = await box.getAttribute('aria-controls');
    expect(await page.locator(`#${listId}`).getAttribute('role')).toBe('listbox');
    const active = await box.getAttribute('aria-activedescendant');
    expect(active).toBeTruthy();
    await expect(page.locator(`#${active}`)).toHaveAttribute('aria-selected', 'true');
    await expect(options(page).locator('[aria-selected="true"]')).toHaveCount(0); // só a opção ativa tem true
    expect(await options(page).evaluateAll((els) => els.filter((e) => e.getAttribute('aria-selected') === 'true').length)).toBe(1);
    await box.press('ArrowDown');
    const next = await box.getAttribute('aria-activedescendant');
    expect(next).not.toBe(active);
    await expect(page.locator(`#${next}`)).toHaveAttribute('aria-selected', 'true');
  });

  test('announces the number of results to screen readers', async ({ page }) => {
    const all = await apiAssets(page);
    await openApp(page);
    await searchBox(page).fill('petr');
    const n = all.filter((a) => fold(a.ticker).startsWith('petr') || fold(a.ticker).includes('petr') || fold(a.name).includes('petr')).length;
    const status = page.locator('.search [role="status"]');
    await expect(status).toHaveText(n === 1 ? '1 resultado' : `${n} resultados`);
    await searchBox(page).fill('zzzzqq');
    await expect(status).toContainText('Nenhum ativo');
    await searchBox(page).fill('');
    await expect(status).toHaveText('');
  });

  test('has a programmatic label and a visible placeholder', async ({ page }) => {
    await openApp(page);
    await expect(page.getByLabel('Buscar ativo ou empresa')).toBeVisible();
    await expect(searchBox(page)).toHaveAttribute('placeholder', 'Buscar ativo ou empresa');
  });
});

test.describe('search: matching and ranking', () => {
  test('an exact ticker is the first result, in any letter case', async ({ page }) => {
    await openApp(page);
    for (const q of ['petr4', 'PETR4', 'PeTr4', '  petr4  ']) {
      await searchBox(page).fill(q);
      await expect(options(page).first().locator('.t')).toHaveText('PETR4');
    }
  });

  test('results follow the relevance order and show real figures', async ({ page }) => {
    const all = await apiAssets(page);
    await openApp(page);
    await searchBox(page).fill('petr');
    const shown = await tickersShown(page);
    const expected = all.filter((a) => fold(a.ticker).startsWith('petr')).sort((a, b) => b.turnover - a.turnover || a.ticker.localeCompare(b.ticker)).map((a) => a.ticker);
    expect(shown.slice(0, Math.min(shown.length, expected.length, 8))).toEqual(expected.slice(0, 8));
    const first = all.find((a) => a.ticker === shown[0])!;
    await expect(options(page).first()).toContainText(first.name);
    await expect(options(page).first()).toContainText(pct(first.change));
  });

  test('shows at most eight results', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('a');
    expect(await options(page).count()).toBeLessThanOrEqual(8);
    expect(await options(page).count()).toBeGreaterThan(0);
  });

  test('finds companies by name, with or without accents and case', async ({ page }) => {
    const all = await apiAssets(page);
    await openApp(page);
    for (const q of ['petrobras', 'PETROBRAS', 'itau', 'itaú', 'ITAÚ', 'ambev', 'vale']) {
      await searchBox(page).fill(q);
      const shown = await tickersShown(page);
      expect(shown.length, q).toBeGreaterThan(0);
      for (const t of shown) {
        const a = all.find((x) => x.ticker === t)!;
        expect(fold(`${a.ticker} ${a.name}`), `${q} -> ${t}`).toContain(fold(q));
      }
    }
    await searchBox(page).fill('itaú');
    expect(await tickersShown(page)).toContain('ITUB4');
    await searchBox(page).fill('itau');
    expect(await tickersShown(page)).toContain('ITUB4');
  });

  test('several words match in any order', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('bco brasil');
    expect(await tickersShown(page)).toContain('BBAS3');
    await searchBox(page).fill('brasil bco');
    expect(await tickersShown(page)).toContain('BBAS3');
    await searchBox(page).fill('petroleo   brasileiro');
    expect(await tickersShown(page)).toContain('PETR4');
  });

  test('searching ignores the type filter, so any asset can be reached', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: /^BDRs/ }).click();
    await searchBox(page).fill('petr4');
    await expect(options(page).first().locator('.t')).toHaveText('PETR4');
  });

  test('every result really contains the query in its ticker, name or popular name', async ({ page }) => {
    const all = await apiAssets(page);
    await openApp(page);
    for (const q of ['bb', 'sa', 'cia', 'fundo', 'ib', 'unibanco', 'a3']) {
      await searchBox(page).fill(q);
      for (const t of await tickersShown(page)) {
        const a = all.find((x) => x.ticker === t)!;
        expect(fold(`${a.ticker} ${a.name} ${a.aka ?? ''}`), `${q} -> ${t}`).toContain(q);
      }
      const total = all.filter((a) => fold(`${a.ticker} ${a.name} ${a.aka ?? ''}`).includes(q)).length;
      const status = await page.locator('.search [role="status"]').innerText();
      expect(Number(status.replace(/\D/g, '')), `count for ${q}`).toBe(total);
    }
  });
});

test.describe('search: keyboard and mouse', () => {
  test('arrow keys stop at both ends, Home and End jump, Enter opens the active asset', async ({ page }) => {
    await openApp(page);
    const box = searchBox(page);
    await box.fill('a');
    const n = await options(page).count();
    await box.press('ArrowUp');
    await expect(options(page).first()).toHaveAttribute('aria-selected', 'true');
    for (let i = 0; i < n + 3; i++) await box.press('ArrowDown');
    await expect(options(page).last()).toHaveAttribute('aria-selected', 'true');
    await box.press('Home');
    await expect(options(page).first()).toHaveAttribute('aria-selected', 'true');
    await box.press('End');
    await expect(options(page).last()).toHaveAttribute('aria-selected', 'true');
    const last = await options(page).last().locator('.t').innerText();
    await box.press('Enter');
    await expect(page.locator('.detail h2')).toHaveText(last);
    await expect(page.getByRole('listbox')).toHaveCount(0);
  });

  test('typing resets the active option to the first result', async ({ page }) => {
    await openApp(page);
    const box = searchBox(page);
    await box.fill('pe');
    await box.press('ArrowDown');
    await box.press('ArrowDown');
    await box.pressSequentially('t');
    await expect(options(page).first()).toHaveAttribute('aria-selected', 'true');
  });

  test('Escape closes the list first and clears the text on the second press', async ({ page }) => {
    await openApp(page);
    const box = searchBox(page);
    await box.fill('petr');
    await box.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(box).toHaveValue('petr');
    await box.press('Escape');
    await expect(box).toHaveValue('');
    await expect(page.locator('.tile.dim')).toHaveCount(0);
  });

  test('clicking a result opens it without losing the typed text', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('vale');
    const t = await options(page).first().locator('.t').innerText();
    await options(page).first().click();
    await expect(page.locator('.detail h2')).toHaveText(t);
    await expect(searchBox(page)).toHaveValue('vale');
  });

  test('clicking outside closes the list; focusing the field opens it again', async ({ page }) => {
    await openApp(page);
    const box = searchBox(page);
    await box.fill('petr');
    await page.locator('.toolbar').click({ position: { x: 5, y: 5 } });
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await box.focus();
    await expect(page.getByRole('listbox')).toBeVisible();
  });

  test('Enter with no results does nothing', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('zzzzqq');
    await searchBox(page).press('Enter');
    await expect(page.locator('.detail')).toHaveCount(0);
  });

  test('"/" works from the page but is typed normally inside the field', async ({ page }) => {
    await openApp(page);
    await page.locator('.toolbar').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('/');
    await expect(searchBox(page)).toBeFocused();
    await expect(searchBox(page)).toHaveValue('');
    await searchBox(page).pressSequentially('a/b');
    await expect(searchBox(page)).toHaveValue('a/b');
  });

  test('Tab leaves the field and closes the list', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('petr');
    await searchBox(page).press('Tab');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(searchBox(page)).not.toBeFocused();
  });
});

test.describe('search: empty, hostile and extreme input', () => {
  test('blank input shows no list and no dimming', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('   ');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(page.locator('.tile.dim')).toHaveCount(0);
  });

  test('no-results message echoes the query as text, never as markup', async ({ page }) => {
    await openApp(page);
    const dialogs: string[] = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });
    const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    await searchBox(page).fill(evil);
    await expect(page.getByRole('listbox')).toContainText(evil);
    expect(await page.locator('.results img, .results script').count()).toBe(0);
    expect(dialogs).toEqual([]);
  });

  test('regex and SQL-looking input is plain text and never breaks the page', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page);
    for (const q of ['.*', '(', '[a-z]+', '\\', '+', '?', '$', '^', "'; DROP TABLE assets;--", '%', '日本', '🚀', 'ção', '\u0000']) {
      await searchBox(page).fill(q);
      await expect(page.locator('.app')).toBeVisible();
    }
    expect(errors).toEqual([]);
    await searchBox(page).fill('.*');
    await expect(page.getByRole('listbox')).toContainText('Nenhum ativo');
  });

  test('the field caps the query length, and a 5,000-character paste answers quickly', async ({ page }) => {
    await openApp(page);
    const t0 = Date.now();
    await searchBox(page).fill('x'.repeat(5000));
    await expect(page.getByRole('listbox')).toContainText('Nenhum ativo');
    expect(Date.now() - t0).toBeLessThan(3000);
    expect((await searchBox(page).inputValue()).length).toBeLessThanOrEqual(80);
    await searchBox(page).fill('petr4');
    await expect(options(page).first().locator('.t')).toHaveText('PETR4');
  });

  test('fast typing, deleting and retyping always ends on the right results', async ({ page }) => {
    await openApp(page);
    const box = searchBox(page);
    await box.pressSequentially('petrobras', { delay: 0 });
    for (let i = 0; i < 6; i++) await box.press('Backspace');
    await box.pressSequentially('r4', { delay: 0 });
    await expect(box).toHaveValue('petr4');
    await expect(options(page).first().locator('.t')).toHaveText('PETR4');
    for (const tk of await tickersShown(page)) expect(tk.startsWith('PETR4')).toBe(true);
  });
});

test.describe('search: effect on the map, table and detail', () => {
  test('matching tiles stay bright and the rest dim; clearing restores everything', async ({ page }) => {
    await openApp(page);
    const id = (await tiles(page).first().getAttribute('data-id'))!;
    await searchBox(page).fill(id);
    await expect(page.locator(`.tile[data-id="${id}"]`)).not.toHaveClass(/dim/);
    expect(await page.locator('.tile.dim').count()).toBeGreaterThan(10);
    await searchBox(page).fill('');
    await expect(page.locator('.tile.dim')).toHaveCount(0);
  });

  test('the map does not go dark when no result is on it', async ({ page }) => {
    const all = await apiAssets(page);
    await openApp(page);
    const onMap = new Set(await tiles(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-id')!)));
    const off = all.find((a) => !onMap.has(a.ticker))!;
    await searchBox(page).fill(off.ticker);
    await expect(options(page).first().locator('.t')).toHaveText(off.ticker);
    await expect(page.locator('.tile.dim')).toHaveCount(0);
    await options(page).first().click();
    await expect(page.locator('.detail h2')).toHaveText(off.ticker);
  });

  test('picking an asset that is on the map outlines its tile', async ({ page }) => {
    await openApp(page);
    const id = (await tiles(page).nth(3).getAttribute('data-id'))!;
    await searchBox(page).fill(id);
    await searchBox(page).press('Enter');
    await expect(page.locator('.outline.selected')).toBeVisible();
    await expect(page.locator('.detail h2')).toHaveText(id);
  });

  test('picking from the table view opens the detail and highlights the row', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    await searchBox(page).fill('petr4');
    await searchBox(page).press('Enter');
    await expect(page.locator('.detail h2')).toHaveText('PETR4');
    await expect(page.locator('tbody tr[aria-selected="true"], tbody tr.sel, tbody tr[data-selected="true"]').first()).toBeVisible();
  });

  test('results carry a logo, or an initials badge, for every row', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('a');
    const rows = await options(page).count();
    expect(await options(page).locator('img.asset-logo, .logo-fallback').count()).toBe(rows);
  });
});

test.describe('search: languages and layout', () => {
  test('placeholder and messages follow the language, accents still ignored', async ({ page }) => {
    await openApp(page);
    await setLang(page, 'en');
    await expect(page.locator('.search input')).toHaveAttribute('placeholder', 'Search asset or company');
    await page.locator('.search input').fill('zzzzqq');
    await expect(page.getByRole('listbox')).toContainText('No asset matches');
    await setLang(page, 'es');
    await expect(page.locator('.search input')).toHaveAttribute('placeholder', /Buscar/);
    await page.locator('.search input').fill('itaú');
    expect(await tickersShown(page)).toContain('ITUB4');
  });

  test('the results panel sits right under the field, above the map, inside the window', async ({ page }) => {
    await openApp(page);
    await searchBox(page).fill('a');
    const input = (await searchBox(page).boundingBox())!;
    const list = (await page.getByRole('listbox').boundingBox())!;
    expect(list.y).toBeGreaterThanOrEqual(input.y + input.height - 1);
    expect(list.y - (input.y + input.height)).toBeLessThan(12);
    expect(Math.abs(list.x - input.x)).toBeLessThan(2);
    expect(list.width).toBeGreaterThanOrEqual(input.width - 2);
    const mid = { x: list.x + list.width / 2, y: list.y + list.height / 2 };
    const top = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="option"], [role="listbox"]') !== null, mid);
    expect(top).toBe(true);
  });

  test('on a phone the results never overflow the screen and every row stays readable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openApp(page);
    await searchBox(page).fill('petr');
    const list = (await page.getByRole('listbox').boundingBox())!;
    expect(list.x).toBeGreaterThanOrEqual(0);
    expect(list.x + list.width).toBeLessThanOrEqual(390.5);
    for (const o of await options(page).all()) {
      const b = (await o.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(32);
      expect(b.x + b.width).toBeLessThanOrEqual(390.5);
      expect(await o.locator('.t').isVisible()).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
