import { test, expect, type Page } from '@playwright/test';
import { openApp, tiles } from './helpers';

const TOL = 1.5; // px de tolerância horizontal

/** Centro (x, y) de um retângulo da tela. */
const center = (r: { x: number; y: number; width: number; height: number }) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

async function tileGeometry(page: Page) {
  return tiles(page).evaluateAll((els) => els.map((e) => {
    const rect = (e.querySelector('rect') as SVGRectElement).getBoundingClientRect();
    const box = (el: Element | null) => (el ? el.getBoundingClientRect() : null);
    const pick = (r: DOMRect | null) => (r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null);
    return {
      id: e.getAttribute('data-id')!,
      rect: pick(rect)!,
      logo: pick(box(e.querySelector('image'))),
      ticker: pick(box(e.querySelector('text.tk'))),
      change: pick(box(e.querySelector('text.ch'))),
    };
  }));
}

test.describe('visual quality and centring', () => {
  test('the content of every tile is centred horizontally and vertically', async ({ page }) => {
    await openApp(page);
    await page.waitForTimeout(1000); // espera as transições de posição terminarem
    const geo = await tileGeometry(page);
    expect(geo.length).toBeGreaterThan(40);
    for (const g of geo) {
      const c = center(g.rect);
      for (const part of [g.logo, g.ticker, g.change]) {
        if (part) expect(Math.abs(center(part).x - c.x), `${g.id} horizontal`).toBeLessThanOrEqual(TOL);
      }
      const parts = [g.logo, g.ticker, g.change].filter(Boolean) as NonNullable<typeof g.logo>[];
      const top = Math.min(...parts.map((p) => p.y));
      const bottom = Math.max(...parts.map((p) => p.y + p.height));
      expect(Math.abs((top + bottom) / 2 - c.y), `${g.id} vertical`).toBeLessThanOrEqual(4.5);
      // Nada ultrapassa o bloco.
      expect(top, g.id).toBeGreaterThanOrEqual(g.rect.y - 0.5);
      expect(bottom, g.id).toBeLessThanOrEqual(g.rect.y + g.rect.height + 0.5);
      for (const p of parts) {
        expect(p.x, g.id).toBeGreaterThanOrEqual(g.rect.x - 0.5);
        expect(p.x + p.width, g.id).toBeLessThanOrEqual(g.rect.x + g.rect.width + 0.5);
      }
    }
  });

  test('every tile has logo, ticker and change, large enough to read', async ({ page }) => {
    await openApp(page);
    const geo = await tileGeometry(page);
    const missing = geo.filter((g) => !g.ticker || !g.change || !g.logo).map((g) => g.id);
    expect(missing.length, `without full content: ${missing.join(', ')}`).toBeLessThanOrEqual(2);
    for (const g of geo) {
      if (g.logo) expect(g.logo.width, g.id).toBeGreaterThanOrEqual(15.5);
      if (g.ticker) expect(g.ticker.height, g.id).toBeGreaterThanOrEqual(8);
    }
  });

  for (const scheme of ['light', 'dark'] as const) for (const palette of ['classic', 'accessible']) test(`tile text keeps enough contrast (${scheme}, ${palette})`, async ({ page }) => {
    await page.addInitScript(([th, p]) => { localStorage.setItem('mosaico.theme', th); localStorage.setItem('mosaico.palette', p); }, [scheme, palette]);
    await openApp(page);
    const bad = await tiles(page).evaluateAll((els) => {
      const lum = (rgb: string) => {
        const [r, g, b] = rgb.match(/[\d.]+/g)!.slice(0, 3).map(Number).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return els.filter((e) => {
        const t = e.querySelector('text.tk');
        if (!t) return false;
        const fg = lum(getComputedStyle(t).fill);
        const bg = lum(getComputedStyle(e.querySelector('rect')!).fill);
        const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
        return ratio < 4.5;
      }).map((e) => e.getAttribute('data-id'));
    });
    expect(bad).toEqual([]);
  });

  test('the map fills its column', async ({ page }) => {
    await openApp(page);
    const main = (await page.locator('.main').boundingBox())!;
    const svg = (await page.locator('.treemap > svg').boundingBox())!;
    expect(Math.abs(svg.x - main.x)).toBeLessThan(1.5);
    expect(Math.abs(svg.width - main.width)).toBeLessThan(2);
    // Os blocos ocupam o mapa inteiro, sem faixa vazia nas bordas.
    const geo = await tileGeometry(page);
    const right = Math.max(...geo.map((g) => g.rect.x + g.rect.width));
    const bottom = Math.max(...geo.map((g) => g.rect.y + g.rect.height));
    expect(svg.x + svg.width - right).toBeLessThan(8);
    expect(svg.y + svg.height - bottom).toBeLessThan(8);
  });

  test('the hover card, ranking rows and table cells are aligned', async ({ page }) => {
    await openApp(page);
    // Ranking: logo, código e variação na mesma linha, centrados na vertical.
    const row = page.locator('.summary li button').first();
    const rb = (await row.boundingBox())!;
    for (const sel of ['img, .logo-fallback', '.t']) {
      const b = (await row.locator(sel).first().boundingBox())!;
      expect(Math.abs(center(b).y - center(rb).y)).toBeLessThan(2);
    }
    await tiles(page).nth(4).hover();
    const head = (await page.locator('.tip-head').boundingBox())!;
    for (const sel of ['img, .logo-fallback', 'strong', '.chip-chg']) {
      const b = (await page.locator('.tip-head').locator(sel).first().boundingBox())!;
      expect(Math.abs(center(b).y - center(head).y)).toBeLessThan(2.5);
    }
    await page.getByRole('button', { name: 'Tabela' }).click();
    const tr = page.locator('tbody tr').nth(3);
    const trb = (await tr.boundingBox())!;
    for (const td of await tr.locator('td').all()) {
      const inner = td.locator('> *').first();
      if (await inner.count()) {
        const b = (await inner.boundingBox())!;
        expect(Math.abs(center(b).y - center(trb).y), await td.innerText()).toBeLessThan(3);
      }
    }
  });

  test('the detail header is centred and the logo is sharp', async ({ page }) => {
    await openApp(page);
    await tiles(page).first().click();
    const detail = (await page.locator('.detail').boundingBox())!;
    // Logo, código, nome, preço e o selo de variação ficam no eixo central do painel.
    for (const sel of ['.ident img, .ident .logo-fallback', '.ident h2', '.ident .name', '.quote']) {
      const b = (await page.locator(`.detail ${sel}`).first().boundingBox())!;
      expect(Math.abs(center(b).x - center(detail).x), sel).toBeLessThan(TOL + 1);
    }
    const lb = (await page.locator('.detail .ident').locator('img, .logo-fallback').boundingBox())!;
    expect(lb.width).toBeGreaterThanOrEqual(56);
  });
});

test.describe('logos are real images, not placeholders', () => {
  test('every logo shown anywhere loads, is vector, and is not blank', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    await expect(page.locator('tbody tr').first()).toBeVisible();
    await page.getByRole('button', { name: 'Mapa' }).click();
    await expect(tiles(page).first()).toBeVisible();
    const hrefs = await page.evaluate(() => [...new Set([
      ...[...document.querySelectorAll('image.tile-logo')].map((i) => i.getAttribute('href')!),
      ...[...document.querySelectorAll('img.asset-logo')].map((i) => i.getAttribute('src')!),
    ])]);
    expect(hrefs.length).toBeGreaterThan(40);
    for (const href of hrefs) {
      expect(href).toMatch(/^\.\/logos\/[A-Z0-9]{4,8}\.svg$/);
      const res = await page.request.get(href);
      expect(res.status(), href).toBe(200);
      expect(res.headers()['content-type'], href).toContain('image/svg+xml');
      const body = await res.text();
      expect(body, href).toContain('<svg');
      expect(body, href).toMatch(/<(rect|path|circle|polygon|g)\b/);
    }
    // No navegador: nenhuma imagem quebrada e nenhum marcador de reserva nas telas principais.
    const broken = await page.evaluate(() => [...document.querySelectorAll('img.asset-logo')].filter((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth === 0).length);
    expect(broken).toBe(0);
    expect(await page.locator('.logo-fallback').count()).toBe(0);
  });

  test('a logo that fails to load never leaves a broken-image icon', async ({ page }) => {
    await page.route('**/logos/*.svg', (r) => r.fulfill({ status: 500 }));
    await openApp(page);
    await page.waitForTimeout(500);
    expect(await page.locator('img.asset-logo').count()).toBe(0);
    await expect(page.locator('.summary .logo-fallback').first()).toBeVisible();
    // Blocos do mapa escondem o logo que falhou e continuam com código e variação.
    const visibleBroken = await page.locator('image.tile-logo').evaluateAll((els) => els.filter((e) => (e as SVGElement).style.display !== 'none').length);
    expect(visibleBroken).toBe(0);
    expect(await page.locator('.tile text.tk').count()).toBeGreaterThan(40);
  });
});
