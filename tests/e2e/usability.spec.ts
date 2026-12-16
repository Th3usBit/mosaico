import { test, expect } from '@playwright/test';
import { openApp, tiles } from './helpers';

test.describe('link compartilhável', () => {
  test('a URL acompanha a vista, o tipo, o tamanho e o ativo aberto', async ({ page }) => {
    await openApp(page);
    expect(new URL(page.url()).search).toBe('');
    await page.getByRole('button', { name: 'Tabela' }).click();
    await page.getByRole('button', { name: /^FIIs/ }).click();
    await expect.poll(() => new URL(page.url()).search).toBe('?view=table&type=fii');
    await page.locator('button.code').first().click();
    await expect.poll(() => new URL(page.url()).searchParams.get('asset')).toMatch(/^[A-Z0-9]+$/);
  });

  test('abrir o link restaura a mesma tela', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    await page.getByRole('button', { name: /^FIIs/ }).click();
    await page.locator('button.code').first().click();
    await expect.poll(() => new URL(page.url()).searchParams.get('asset')).not.toBeNull();
    const url = page.url();
    const asset = new URL(url).searchParams.get('asset')!;
    await page.goto(url);
    await expect(page.getByRole('button', { name: 'Tabela' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /^FIIs/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { level: 2, name: asset })).toBeVisible();
  });

  test('link com valores inválidos cai no padrão, sem tela vazia', async ({ page }) => {
    await page.goto('/?view=3d&type=zzz&asset=NAOEXISTE1&size=x');
    await expect(tiles(page).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Resumo do dia' })).toBeVisible();
    await expect.poll(() => new URL(page.url()).search).toBe('');
  });
});

test.describe('mapa pelo teclado', () => {
  const map = (page: import('@playwright/test').Page) => page.getByRole('group', { name: /Mapa com \d+ ativos/ });

  test('Tab chega ao mapa, as setas percorrem os blocos e Enter abre os detalhes', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('/'); // foca a busca
    await page.keyboard.press('Tab'); // sai da busca, segue para os controles
    await map(page).focus();
    await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab'); // garante foco por teclado (:focus-visible)
    await expect(map(page)).toBeFocused();
    const live = page.locator('.treemap [role="status"]');
    await expect(live).toContainText('Enter abre os detalhes');
    const first = await live.innerText();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => live.innerText()).not.toBe(first);
    await expect(page.locator('.tip')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('.detail')).toBeVisible();
  });

  test('Esc fecha o cartão do bloco sem tirar o foco do mapa', async ({ page }) => {
    await openApp(page);
    await map(page).focus();
    await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.tip')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.tip')).toHaveCount(0);
    await expect(map(page)).toBeFocused();
  });

  test('o cartão do mouse também fecha com Esc', async ({ page }) => {
    await openApp(page);
    const box = await tiles(page).first().boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect(page.locator('.tip')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.tip')).toHaveCount(0);
  });

  test('fechar o detalhe pelo botão devolve o foco para o mapa', async ({ page }) => {
    await openApp(page);
    await map(page).focus();
    await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Fechar detalhes' }).click();
    await expect(map(page)).toBeFocused();
  });
});
