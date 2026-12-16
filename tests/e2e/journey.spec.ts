/**
 * Jornada completa de quem usa o Mosaico: tudo o que a pessoa VÊ, CLICA, DIGITA e LÊ.
 * Cada teste confere o que aparece na tela contra os dados da API, e ainda vigia o console,
 * a rede e o texto em busca de erro, "undefined", "NaN" ou chave de tradução à mostra.
 */
import { test, expect, type Page } from '@playwright/test';
import { openApp, tiles, searchBox, setLang } from './helpers';

interface Api { id?: string; ticker: string; name: string; price: number; change: number; category: string; rank: number; liquid: boolean; turnover: number }

// ---------- apoio ----------
const dec2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v: number) => {
  const s = dec2.format(Math.abs(v));
  return Number(s.replace(/\D/g, '')) === 0 ? `${s}%` : `${v > 0 ? '+' : '−'}${s}%`;
};
const num = (text: string) => Number(text.replace('−', '-').replace('%', '').replace(/\./g, '').replace(',', '.'));
const BAD_TEXT = /undefined|NaN|Infinity|\[object|\{\{|\}\}/;
const RAW_KEY = /\b(table|toolbar|detail|status|summary|search|state|header|legend|map|category|sector|meta)\.[a-zA-Z-]+/;

async function api(page: Page): Promise<Api[]> {
  return ((await (await page.request.get('/data/market.json')).json()) as { assets: Api[] }).assets;
}

/** Junta tudo o que seria um defeito visível: erro no console, página quebrada, rede com erro ou pedido a terceiros. */
function watch(page: Page) {
  const found: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') found.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => found.push(`página: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) found.push(`rede ${r.status()}: ${r.url()}`); });
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) found.push(`terceiro: ${r.url()}`); });
  return found;
}

async function readable(page: Page, where: string) {
  const text = await page.locator('body').innerText();
  expect(text, `${where}: texto com defeito`).not.toMatch(BAD_TEXT);
  expect(text, `${where}: chave de tradução à mostra`).not.toMatch(RAW_KEY);
}

async function noPageScroll(page: Page, where: string) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight }));
  expect(m.sw, `${where}: rolagem horizontal`).toBeLessThanOrEqual(m.cw + 1);
  return m;
}

const bigTiles = async (page: Page, n: number) => {
  const boxes = await page.locator('.tile').evaluateAll((els) => els.map((el) => { const r = el.querySelector('rect')!.getBoundingClientRect(); return { id: el.getAttribute('data-id')!, w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
  return boxes.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, n);
};

// ---------- 1. O que a pessoa VÊ ----------
test.describe('o que a pessoa vê', () => {
  test('a primeira tela tem tudo no lugar, com números reais', async ({ page }) => {
    const problems = watch(page);
    await openApp(page);
    const data = await api(page);

    // Cabeçalho
    await expect(page.getByRole('img', { name: 'Mosaico' })).toBeVisible();
    await expect(searchBox(page)).toBeVisible();
    await expect(page.getByLabel('Cores do mapa')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Idioma' }).getByRole('button')).toHaveCount(3);
    await expect(page.getByRole('button', { name: /Usar tema escuro/ })).toBeVisible();

    // Barra de filtros: as contagens dos chips são exatamente as da API
    const chips = await page.locator('.chip').evaluateAll((els) => els.map((e) => ({ name: e.firstChild?.textContent?.trim() ?? '', n: Number((e.querySelector('small')?.textContent ?? '').replace(/\D/g, '')) })));
    expect(chips[0]).toEqual({ name: 'Todos', n: data.length });
    const byType = new Map<string, number>();
    for (const a of data) byType.set(a.category, (byType.get(a.category) ?? 0) + 1);
    const label: Record<string, string> = { stock: 'Ações', fii: 'FIIs', etf: 'ETFs', bdr: 'BDRs' };
    for (const [code, n] of byType) expect(chips.find((c) => c.name === label[code])?.n, label[code]).toBe(n);
    expect(chips.slice(1).reduce((s, c) => s + c.n, 0)).toBe(data.length);

    // Resumo do dia: 10 altas e 10 quedas, em ordem
    const gainers = page.locator('.summary section').nth(0).locator('ol li');
    const losers = page.locator('.summary section').nth(1).locator('ol li');
    await expect(gainers).toHaveCount(10);
    await expect(losers).toHaveCount(10);
    const g = (await gainers.locator('span:last-child').allInnerTexts()).map(num);
    const l = (await losers.locator('span:last-child').allInnerTexts()).map(num);
    expect([...g].sort((a, b) => b - a)).toEqual(g);
    expect([...l].sort((a, b) => a - b)).toEqual(l);
    expect(g.every((v) => v > 0) && l.every((v) => v < 0)).toBe(true);

    // Origem dos dados, no pé do painel lateral (a página não tem rodapé)
    await expect(page.locator('footer')).toHaveCount(0);
    const source = page.locator('.side .source');
    await expect(source).toContainText(/Atualizado às \d{2}:\d{2}/);
    await expect(source).toContainText('Dados com atraso de até 15 minutos');
    await expect(page.locator('.swatches li')).toHaveCount(7);

    await readable(page, 'primeira tela');
    expect(problems).toEqual([]);
  });

  test('cada bloco do mapa mostra o código e a variação certos, centralizados', async ({ page }) => {
    await openApp(page);
    const data = new Map((await api(page)).map((a) => [a.ticker, a]));
    const rows = await page.locator('.tile').evaluateAll((els) => els.map((g) => {
      const c = (e: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
      const rect = g.querySelector('rect')!;
      return { id: g.getAttribute('data-id')!, box: c(rect), tk: c(g.querySelector('text.tk')), ch: c(g.querySelector('text.ch')), logo: c(g.querySelector('image')),
        tkText: g.querySelector('text.tk')?.textContent ?? '', chText: g.querySelector('text.ch')?.textContent ?? '' };
    }));
    expect(rows.length).toBeGreaterThan(40);
    let withChange = 0;
    for (const r of rows) {
      const a = data.get(r.id)!;
      expect(a, r.id).toBeTruthy();
      if (r.tk != null) { expect(r.tkText).toBe(r.id); expect(Math.abs(r.tk - r.box!), `${r.id}: código fora do centro`).toBeLessThanOrEqual(1.5); }
      if (r.ch != null) { withChange++; expect(r.chText, r.id).toBe(pct(a.change)); expect(Math.abs(r.ch - r.box!), `${r.id}: variação fora do centro`).toBeLessThanOrEqual(1.5); }
      if (r.logo != null) expect(Math.abs(r.logo - r.box!), `${r.id}: logo fora do centro`).toBeLessThanOrEqual(1.5);
    }
    expect(withChange).toBeGreaterThan(20);
  });

  test('o cartão do mouse mostra os dados do bloco que está embaixo dele', async ({ page }) => {
    await openApp(page);
    const data = new Map((await api(page)).map((a) => [a.ticker, a]));
    let checked = 0;
    for (const t of await bigTiles(page, 14)) {
      await page.mouse.move(t.x, t.y);
      const tip = page.locator('.tip');
      if (!(await tip.isVisible().catch(() => false))) continue;
      const a = data.get(t.id)!;
      if ((await tip.locator('strong').innerText()) !== t.id) continue; // o cursor passou por cima de um título de grupo
      await expect(tip.locator('.tip-name')).toHaveText(a.name);
      await expect(tip.locator('.chip-chg')).toHaveText(pct(a.change));
      await expect(tip.locator('.chip-chg')).toHaveClass(new RegExp(`bin-[0-6]`));
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(6);
  });
});

// ---------- 2. O que a pessoa CLICA ----------
test.describe('o que a pessoa clica', () => {
  test('clicar nos maiores blocos abre o detalhe certo e Esc fecha', async ({ page }) => {
    const problems = watch(page);
    await openApp(page);
    const data = new Map((await api(page)).map((a) => [a.ticker, a]));
    for (const t of await bigTiles(page, 8)) {
      await page.mouse.click(t.x, t.y);
      const detail = page.locator('.detail');
      await expect(detail).toBeVisible();
      const a = data.get(t.id)!;
      await expect(detail.getByRole('heading', { level: 2 })).toHaveText(t.id);
      await expect(detail.locator('.name')).toHaveText(a.name);
      await expect(detail.locator('.chg')).toHaveText(pct(a.change));
      await expect(detail.locator('.stats dd').nth(3)).toHaveText(a.liquid ? new RegExp(`^${a.rank}º de \\d+$`) : 'Fora dos mais negociados do tipo');
      await expect.poll(() => new URL(page.url()).searchParams.get('asset')).toBe(t.id);
      const link = detail.getByRole('link', { name: /Ver gráfico/ });
      await expect(link).toHaveAttribute('href', new RegExp(`BMFBOVESPA-${t.id}/$`));
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /noopener/);
      await page.keyboard.press('Escape');
      await expect(detail).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Resumo do dia' })).toBeVisible();
    }
    expect(problems).toEqual([]);
  });

  test('clicar no título de um grupo filtra por aquele tipo', async ({ page }) => {
    await openApp(page);
    await expect(page.getByRole('button', { name: /^Todos/ })).toHaveAttribute('aria-pressed', 'true');
    const groups = await page.locator('.group .hit').count();
    expect(groups).toBeGreaterThan(1);
    const box = (await page.locator('.group .hit').first().boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole('button', { name: /^Todos/ })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.chip[aria-pressed="true"]')).toHaveCount(1);
    await expect.poll(() => new URL(page.url()).searchParams.get('type')).not.toBeNull();
  });

  test('o resumo: clicar numa alta abre o ativo, e o botão fecha de volta para o resumo', async ({ page }) => {
    await openApp(page);
    const first = page.locator('.summary section').nth(0).locator('ol li button').first();
    const ticker = (await first.locator('.t').innerText()).trim();
    await first.click();
    await expect(page.locator('.detail').getByRole('heading', { level: 2 })).toHaveText(ticker);
    await page.getByRole('button', { name: 'Fechar detalhes' }).click();
    await expect(page.getByRole('heading', { name: 'Resumo do dia' })).toBeVisible();
  });

  test('a tabela ordena cada coluna nos dois sentidos, de verdade', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    const headers = page.locator('thead th button');
    const total = await headers.count();
    expect(total).toBe(8);
    const col = async (i: number) => (await page.locator(`tbody tr td:nth-child(${i + 1})`).allInnerTexts()).map((t) => t.trim());
    const toNum = (t: string) => (t === '—' ? NaN : /^R\$/.test(t) ? parseMoney(t) : Number(t.replace('−', '-').replace('%', '').replace('º', '').replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '')));
    function parseMoney(t: string) {
      const m = t.replace(/\u00a0/g, ' ').match(/R\$\s*([\d.,]+)\s*(mil|mi|bi|tri)?/i);
      if (!m) return NaN;
      const k = { mil: 1e3, mi: 1e6, bi: 1e9, tri: 1e12 } as Record<string, number>;
      return Number(m[1].replace(/\./g, '').replace(',', '.')) * (k[(m[2] ?? '').toLowerCase()] ?? 1);
    }
    for (let i = 0; i < total; i++) {
      const th = page.locator('thead th').nth(i);
      await headers.nth(i).click();
      const first = (await th.getAttribute('aria-sort'))!;
      expect(['ascending', 'descending']).toContain(first);
      await headers.nth(i).click();
      const second = (await th.getAttribute('aria-sort'))!;
      expect(second).not.toBe(first);
      await expect(page.locator('thead th[aria-sort="ascending"], thead th[aria-sort="descending"]')).toHaveCount(1);
      // Colunas numéricas: a ordem na tela é monotônica no sentido anunciado (valores ausentes ficam no fim).
      if (i >= 3 && i <= 7) {
        const vals = (await col(i)).map(toNum).filter((v) => !Number.isNaN(v));
        const sorted = [...vals].sort((a, b) => (second === 'ascending' ? a - b : b - a));
        // Compara só os 60 primeiros: o dinheiro abreviado ("R$ 1,2 mi") perde precisão, então toleramos empate.
        expect(vals.slice(0, 60).map((v, k) => (v === sorted[k] ? 0 : 1) as number).reduce((s: number, v: number) => s + v, 0), `coluna ${i}`).toBeLessThanOrEqual(2);
      }
    }
  });

  test('a tabela: cada código abre o detalhe, "mostrar mais" amplia a lista e o gráfico abre em nova aba', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    const rows = page.locator('tbody tr');
    const before = await rows.count();
    const more = page.getByRole('button', { name: /Mostrar mais|mais \d+/i });
    if (await more.count()) { await more.click(); expect(await rows.count()).toBeGreaterThan(before); }
    const code = page.locator('button.code').nth(3);
    const ticker = (await code.innerText()).trim();
    await code.click();
    await expect(page.locator('.detail').getByRole('heading', { level: 2 })).toHaveText(ticker);
    await expect(page.locator('tbody tr.sel')).toHaveCount(1);
    const chart = page.locator('tbody tr').nth(3).getByRole('link');
    await expect(chart).toHaveAttribute('target', '_blank');
    await expect(chart).toHaveAttribute('rel', /noopener/);
    await expect(chart).toHaveAttribute('href', new RegExp(`BMFBOVESPA-${ticker}/$`));
  });

  test('todos os controles do cabeçalho e da barra respondem, sem erro', async ({ page }) => {
    const problems = watch(page);
    await openApp(page);
    // Vista, tamanho, tipos
    for (const v of ['Tabela', 'Mapa']) { await page.getByRole('button', { name: v, exact: true }).click(); await expect(page.getByRole('button', { name: v, exact: true })).toHaveAttribute('aria-pressed', 'true'); }
    for (const m of ['marketCap', 'turnover']) { await page.getByLabel('Tamanho dos blocos').selectOption(m); expect(await tiles(page).count()).toBeGreaterThan(20); }
    const chips = page.locator('.chip');
    for (let i = 0; i < await chips.count(); i++) { await chips.nth(i).click(); await expect(chips.nth(i)).toHaveAttribute('aria-pressed', 'true'); expect(await tiles(page).count()).toBeGreaterThan(0); }
    await chips.first().click();
    // Paleta, idioma, tema
    for (const p of ['accessible', 'classic']) { await page.getByLabel('Cores do mapa').selectOption(p); await expect(page.locator('html')).toHaveAttribute('data-palette', p); }
    for (const l of ['en', 'es', 'pt'] as const) { await setLang(page, l); await expect(page.locator('html')).toHaveAttribute('lang', l); await readable(page, `idioma ${l}`); }
    const themeBtn = page.getByRole('button', { name: /Usar tema/ });
    await themeBtn.click(); await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: /Usar tema/ }).click(); await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(problems).toEqual([]);
  });

  test('a busca: digitar, navegar com setas, escolher, não achar e limpar', async ({ page }) => {
    await openApp(page);
    const data = await api(page);
    const target = data.find((a) => a.liquid && /^PETR/.test(a.ticker))!;
    await page.keyboard.press('/');
    await expect(searchBox(page)).toBeFocused();
    await page.keyboard.type(target.ticker.slice(0, 4).toLowerCase());
    const options = page.getByRole('option');
    expect(await options.count()).toBeGreaterThan(0);
    await expect(page.getByRole('status').filter({ hasText: /resultado/ })).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await expect(page.locator('.detail')).toBeVisible();
    await searchBox(page).fill('zzzzqq');
    await expect(page.getByRole('listbox')).toContainText('Nenhum ativo para “zzzzqq”');
    await searchBox(page).press('Escape'); await searchBox(page).press('Escape');
    await expect(searchBox(page)).toHaveValue('');
  });
});

// ---------- 3. O que a pessoa LÊ: todos os idiomas e temas ----------
for (const lang of ['pt', 'en', 'es'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`leitura limpa e sem estouro em ${lang}/${theme}, no mapa, na tabela e no detalhe`, async ({ page }) => {
      const problems = watch(page);
      await page.addInitScript(([l, t]) => { localStorage.setItem('mosaico.lang', l); localStorage.setItem('mosaico.theme', t); }, [lang, theme]);
      await openApp(page);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await readable(page, `${lang}/${theme} mapa`);
      await noPageScroll(page, `${lang}/${theme} mapa`);
      const big = (await bigTiles(page, 1))[0];
      await page.mouse.click(big.x, big.y);
      await expect(page.locator('.detail')).toBeVisible();
      await readable(page, `${lang}/${theme} detalhe`);
      await page.locator('.seg button').nth(1).click();
      await expect(page.locator('tbody tr').first()).toBeVisible();
      await readable(page, `${lang}/${theme} tabela`);
      await noPageScroll(page, `${lang}/${theme} tabela`);
      // Nada do cabeçalho, da barra e do rodapé passa da borda direita
      const out = await page.evaluate(() => [...document.querySelectorAll('.top *, .toolbar *')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > window.innerWidth + 1; }).map((el) => el.tagName + '.' + el.className));
      expect(out).toEqual([]);
      expect(problems).toEqual([]);
    });
  }
}

// ---------- 4. Todas as combinações de tema, paleta, vista e tipo ----------
for (const theme of ['light', 'dark'] as const) {
  for (const palette of ['classic', 'accessible'] as const) {
    test(`todas as vistas e tipos em ${theme}/${palette}: sem rolagem da página e sem lacunas`, async ({ page }) => {
      const problems = watch(page);
      await page.addInitScript(([t, p]) => { localStorage.setItem('mosaico.theme', t); localStorage.setItem('mosaico.palette', p); }, [theme, palette]);
      await openApp(page);
      const chips = page.locator('.chip');
      const n = await chips.count();
      for (let i = 0; i < n; i++) {
        await chips.nth(i).click();
        for (const view of ['Mapa', 'Tabela']) {
          await page.getByRole('button', { name: view, exact: true }).click();
          if (view === 'Mapa') {
            await expect(tiles(page).first()).toBeVisible();
            // Todo bloco tem uma cor da escala (nenhum "sem cor")
            const fills = await page.locator('.tile rect').evaluateAll((els) => els.map((e) => getComputedStyle(e).fill));
            expect(fills.every((f) => f && f !== 'none' && !f.includes('rgba(0, 0, 0, 0)'))).toBe(true);
          } else {
            await expect(page.locator('tbody tr').first()).toBeVisible();
          }
          const m = await noPageScroll(page, `${theme}/${palette}/${view}/${i}`);
          expect(m.sh, 'página rolando na vertical').toBeLessThanOrEqual(m.ch + 1);
        }
      }
      expect(problems).toEqual([]);
    });
  }
}

// ---------- 5. Cada tamanho de tela ----------
const SIZES: Array<[string, number, number]> = [['1920', 1920, 1080], ['1440', 1440, 900], ['1280', 1280, 720], ['1024', 1024, 768], ['tablet', 768, 1024], ['celular', 390, 844], ['celular pequeno', 320, 568]];
for (const [name, width, height] of SIZES) {
  test(`em ${name} (${width}×${height}): sem rolagem lateral, alvos tocáveis e detalhe cabendo na tela`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page);
    await noPageScroll(page, name);
    // Todo botão, link e campo visível tem pelo menos 24×24 px (WCAG 2.5.8)
    const small = await page.evaluate(() => [...document.querySelectorAll('button, a[href], input, select, [role="option"]')]
      .filter((el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !el.closest('.sr'); })
      .map((el) => { const r = el.getBoundingClientRect(); return { el: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) }; })
      .filter((x) => x.w < 24 || x.h < 24));
    expect(small).toEqual([]);
    // Abrir um ativo: o detalhe fica dentro da tela e dá para fechar
    const t = (await bigTiles(page, 1))[0];
    await page.mouse.click(t.x, t.y);
    const detail = page.locator('.detail');
    await expect(detail).toBeVisible();
    const box = (await detail.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    await detail.getByRole('button', { name: 'Fechar detalhes' }).click();
    await expect(detail).toHaveCount(0);
    await noPageScroll(page, `${name} depois de fechar`);
  });
}

// ---------- 5b. Nada se sobrepõe no painel do resumo ----------
for (const [width, height] of [[1920, 1080], [1440, 900], [1366, 640], [1280, 720], [1024, 768]] as const) {
  test(`o resumo não tem texto por cima de outro em ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page);
    const blocks = await page.evaluate(() => {
      const root = document.querySelector('.summary')!;
      const parts = [root.querySelector('h2'), root.querySelector('.breadth'), root.querySelector('.counts'),
        ...[...root.querySelectorAll('section')].flatMap((s) => [s.querySelector('h3'), ...[...s.querySelectorAll('ol li')]]), root.querySelector('.note')];
      return parts.filter(Boolean).map((el) => { const r = el!.getBoundingClientRect(); return { n: (el!.textContent ?? '').trim().slice(0, 18), top: r.top, bottom: r.bottom }; });
    });
    expect(blocks.length).toBe(1 + 1 + 1 + 11 + 11 + 1);
    for (let i = 1; i < blocks.length; i++) {
      expect(blocks[i].top, `"${blocks[i].n}" sobre "${blocks[i - 1].n}"`).toBeGreaterThanOrEqual(blocks[i - 1].bottom - 1);
    }
  });
}

// ---------- 5c. Nenhum texto fica por cima de outro, em nenhuma tela ----------
/** Caixas de todo texto visível (só folhas) no cabeçalho, na barra, no painel e no rodapé. */
async function overlaps(page: Page) {
  return page.evaluate(() => {
    const leaves = [...document.querySelectorAll('.top *, .toolbar *, .side *, .main caption, .main th, .main td, .main .more')]
      .filter((el) => {
        if (el.closest('.sr') || el.matches('.sr, svg, svg *, kbd')) return false;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') return false;
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim());
        return own;
      })
      // Só vale a parte que a pessoa vê: o que rolou para fora de uma área com rolagem é cortado.
      .map((el) => {
        const r = el.getBoundingClientRect();
        let left = r.left, right = r.right, top = r.top, bottom = r.bottom;
        for (let p = el.parentElement; p; p = p.parentElement) {
          const o = getComputedStyle(p);
          if (o.overflowX === 'visible' && o.overflowY === 'visible') continue;
          const c = p.getBoundingClientRect();
          left = Math.max(left, c.left); right = Math.min(right, c.right); top = Math.max(top, c.top); bottom = Math.min(bottom, c.bottom);
        }
        return { el, r: { left, right, top, bottom, width: right - left, height: bottom - top } as DOMRect };
      })
      .filter(({ r }) => r.width > 0 && r.height > 0);
    const bad: string[] = [];
    for (let i = 0; i < leaves.length; i++) {
      for (let j = i + 1; j < leaves.length; j++) {
        const a = leaves[i].r, b = leaves[j].r;
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 2 && h > 3 && !leaves[i].el.contains(leaves[j].el) && !leaves[j].el.contains(leaves[i].el)) {
          bad.push(`"${(leaves[i].el.textContent ?? '').trim().slice(0, 20)}" × "${(leaves[j].el.textContent ?? '').trim().slice(0, 20)}"`);
        }
      }
    }
    return bad.slice(0, 5);
  });
}

for (const [name, width, height] of [['1920×1080', 1920, 1080], ['1440×900', 1440, 900], ['1280×720', 1280, 720], ['1024×768', 1024, 768], ['768×1024', 768, 1024], ['390×844', 390, 844]] as const) {
  for (const lang of ['pt', 'en', 'es'] as const) {
    test(`nenhum texto sobreposto em ${name} (${lang}): mapa, tabela e detalhe`, async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('mosaico.lang', l), lang);
      await page.setViewportSize({ width, height });
      await openApp(page);
      expect(await overlaps(page), 'mapa + resumo').toEqual([]);
      await page.locator('.seg button').nth(1).click();
      await expect(page.locator('tbody tr').first()).toBeVisible();
      expect(await overlaps(page), 'tabela + resumo').toEqual([]);
      await page.locator('.seg button').nth(0).click();
      const t = (await bigTiles(page, 1))[0];
      await page.mouse.click(t.x, t.y);
      await expect(page.locator('.detail')).toBeVisible();
      if (width > 900) expect(await overlaps(page), 'mapa + detalhe').toEqual([]);
    });
  }
}

// ---------- 6. Só com o teclado ----------
test('só com o teclado: toda parada tem nome e foco visível, e não há armadilha', async ({ page, browserName }) => {
  await openApp(page);
  const stops: Array<{ name: string; visible: boolean; tag: string }> = [];
  const seen = new Set<string>();
  for (let i = 0; i < 140; i++) {
    await page.keyboard.press('Tab');
    const s = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const label = el.getAttribute('aria-label') || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent) || el.closest('label')?.textContent || el.textContent || el.getAttribute('title') || '';
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
      const isMap = el.matches('.treemap svg');
      const path: string[] = []; for (let e: Element | null = el; e && path.length < 4; e = e.parentElement) path.push(e.tagName + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''));
      return { key: path.join('<'), name: label.trim().replace(/\s+/g, ' ').slice(0, 40), visible: ring || isMap, tag: el.tagName };
    });
    if (!s) break;
    if (seen.has(s.key + s.name)) break; // deu a volta
    seen.add(s.key + s.name);
    stops.push(s);
  }
  expect(stops.length).toBeGreaterThan(20);
  expect(stops.filter((s) => !s.name), 'parada sem nome').toEqual([]);
  expect(stops.filter((s) => !s.visible).map((s) => s.name), 'parada sem foco visível').toEqual([]);
  // A primeira parada é o "ir para o conteúdo"; a última chega ao rodapé ou ao fim da lista de ativos
  // O WebKit (Safari) não inclui links na ordem do Tab por padrão: lá a primeira parada já é a busca.
  expect(stops[0].name).toBe(browserName === 'webkit' ? 'Buscar ativo ou empresa' : 'Ir para o conteúdo');
});

// ---------- 7. Quem prefere menos movimento ----------
test('com movimento reduzido, a tela continua completa e nada fica animando', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  const t = (await bigTiles(page, 1))[0];
  await page.mouse.click(t.x, t.y);
  await expect(page.locator('.detail')).toBeVisible();
  await page.waitForTimeout(600);
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && !/brand|logo/.test((a.effect as KeyframeEffect)?.target?.closest?.('.brand-lockup, .logo') ? 'brand' : '')).length);
  expect(running).toBe(0);
});
