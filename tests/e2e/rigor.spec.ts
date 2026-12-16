/**
 * Verificações rigorosas: o mesmo dado em todas as telas, o tamanho dos blocos, o ranking
 * e um fluxo longo que mistura vista, tipo, busca, idioma e tema.
 * Cada teste cruza o que está na tela com a API, nunca com um valor escrito à mão.
 */
import { test, expect, type Page } from '@playwright/test';
import { openApp, searchBox, setLang } from './helpers';

interface Api { ticker: string; name: string; price: number; change: number; category: string; rank: number; liquid: boolean; turnover: number; marketCap: number | null; hasLogo: boolean }

const dec2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v: number) => {
  const s = dec2.format(Math.abs(v));
  return Number(s.replace(/\D/g, '')) === 0 ? `${s}%` : `${v > 0 ? '+' : '−'}${s}%`;
};
const norm = (s: string) => s.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

async function api(page: Page): Promise<Api[]> {
  return ((await (await page.request.get('/data/market.json')).json()) as { assets: Api[] }).assets;
}

/** Centro e área de cada bloco desenhado no mapa. */
const drawn = (page: Page) => page.locator('.tile').evaluateAll((els) => els.map((el) => {
  const r = el.querySelector('rect')!.getBoundingClientRect();
  return { id: el.getAttribute('data-id')!, w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 };
}));

/** Espera os blocos pararem de se mover (a troca de filtro anima a posição) antes de medir ou clicar. */
async function settled(page: Page) {
  let last = '';
  await expect.poll(async () => {
    const now = JSON.stringify((await drawn(page)).map((t) => [t.id, Math.round(t.x), Math.round(t.y), Math.round(t.w), Math.round(t.h)]));
    const same = now === last; last = now; return same;
  }, { timeout: 8000, intervals: [250] }).toBe(true);
}

/** Correlação de posições (Spearman) entre duas listas de números do mesmo tamanho. */
function spearman(a: number[], b: number[]) {
  const rank = (v: number[]) => { const idx = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = new Array(v.length); idx.forEach(([, i], pos) => { r[i] = pos; }); return r; };
  const ra = rank(a), rb = rank(b), n = a.length;
  const d2 = ra.reduce((s, x, i) => s + (x - rb[i]) ** 2, 0);
  return 1 - (6 * d2) / (n * (n * n - 1));
}

test.describe('o mesmo ativo diz a mesma coisa em toda a tela', () => {
  test('bloco, cartão do mouse, tabela, detalhe, busca e resumo mostram a mesma variação e o mesmo preço', async ({ page }) => {
    await openApp(page);
    const data = new Map((await api(page)).map((a) => [a.ticker, a]));
    const big = (await drawn(page)).sort((p, q) => q.w * q.h - p.w * p.h).slice(0, 5);
    expect(big.length).toBe(5);

    for (const t of big) {
      const a = data.get(t.id)!;
      const want = pct(a.change);

      // 1. o próprio bloco
      await expect(page.locator(`.tile[data-id="${t.id}"]`)).toContainText(want);

      // 2. o cartão do mouse
      await page.mouse.move(t.x, t.y);
      const tip = page.locator('.tip');
      if (await tip.isVisible().catch(() => false) && (await tip.locator('strong').innerText()) === t.id) {
        await expect(tip.locator('.chip-chg')).toHaveText(want);
      }

      // 3. o detalhe (clique de verdade)
      await page.mouse.click(t.x, t.y);
      const detail = page.locator('.detail');
      await expect(detail.locator('.chg')).toHaveText(want);
      const detailText = norm(await detail.innerText());
      const price = norm(new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(a.price));
      expect(detailText, `detalhe de ${t.id} sem o preço ${price}`).toContain(price);
      await page.keyboard.press('Escape');

      // 4. a busca
      await page.keyboard.press('/');
      await page.keyboard.type(t.id);
      const first = page.getByRole('option').first();
      await expect(first).toContainText(t.id);
      await expect(first).toContainText(want);
      await searchBox(page).press('Escape'); await searchBox(page).press('Escape');
    }

    // 5. a tabela: mesma variação e mesmo preço na linha de cada um
    await page.getByRole('button', { name: 'Tabela' }).click();
    for (const t of big) {
      const a = data.get(t.id)!;
      const row = page.locator('tbody tr', { has: page.getByRole('button', { name: t.id, exact: true }) });
      if (!(await row.count())) continue; // fora do filtro atual
      const cells = (await row.first().locator('td').allInnerTexts()).map(norm);
      expect(cells.some((c) => c === pct(a.change)), `tabela: ${t.id} sem ${pct(a.change)} em ${cells.join(' | ')}`).toBe(true);
      expect(cells.some((c) => c === norm(new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(a.price))), `tabela: ${t.id} sem o preço`).toBe(true);
    }

    // 6. o resumo: cada ativo do ranking mostra a variação que a API tem
    await page.getByRole('button', { name: 'Mapa' }).click();
    const items = page.locator('.summary ol li');
    const n = await items.count();
    expect(n).toBe(20);
    for (let i = 0; i < n; i++) {
      const text = norm(await items.nth(i).innerText());
      const code = text.split(' ')[0];
      const a = data.get(code);
      expect(a, `resumo cita ${code}, que não existe na API`).toBeTruthy();
      expect(text, `resumo: ${code}`).toContain(pct(a!.change));
    }
  });
});

test.describe('o desenho do mapa respeita os dados', () => {
  test('quanto maior o volume, maior o bloco, dentro de cada tipo', async ({ page }) => {
    await openApp(page);
    const data = new Map((await api(page)).map((a) => [a.ticker, a]));
    const boxes = await drawn(page);
    const byType = new Map<string, { raw: number; area: number }[]>();
    for (const b of boxes) {
      const a = data.get(b.id)!;
      const list = byType.get(a.category) ?? [];
      list.push({ raw: a.turnover, area: b.w * b.h });
      byType.set(a.category, list);
    }
    let checked = 0;
    for (const [type, list] of byType) {
      if (list.length < 8) continue;
      const rho = spearman(list.map((l) => l.raw), list.map((l) => l.area));
      expect(rho, `${type}: a ordem dos blocos não acompanha o volume (rho=${rho.toFixed(2)})`).toBeGreaterThan(0.9);
      checked++;
    }
    expect(checked, 'nenhum tipo com blocos suficientes para comparar').toBeGreaterThanOrEqual(1);
  });

  test('os blocos não se sobrepõem, não saem do mapa e preenchem a área sem lacunas grandes', async ({ page }) => {
    await openApp(page);
    const frame = await page.locator('.treemap svg').first().boundingBox();
    expect(frame).toBeTruthy();
    const boxes = (await page.locator('.tile').evaluateAll((els) => els.map((el) => { const r = el.querySelector('rect')!.getBoundingClientRect(); return { id: el.getAttribute('data-id')!, l: r.left, t: r.top, r: r.right, b: r.bottom }; })));
    const eps = 1.5;
    for (const b of boxes) {
      expect(b.l, `${b.id} sai pela esquerda`).toBeGreaterThanOrEqual(frame!.x - eps);
      expect(b.t, `${b.id} sai por cima`).toBeGreaterThanOrEqual(frame!.y - eps);
      expect(b.r, `${b.id} sai pela direita`).toBeLessThanOrEqual(frame!.x + frame!.width + eps);
      expect(b.b, `${b.id} sai por baixo`).toBeLessThanOrEqual(frame!.y + frame!.height + eps);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const p = boxes[i], q = boxes[j];
      const w = Math.min(p.r, q.r) - Math.max(p.l, q.l), h = Math.min(p.b, q.b) - Math.max(p.t, q.t);
      expect(w > eps && h > eps, `${p.id} e ${q.id} se sobrepõem`).toBe(false);
    }
    const covered = boxes.reduce((s, b) => s + (b.r - b.l) * (b.b - b.t), 0);
    expect(covered / (frame!.width * frame!.height), 'o mapa deixa área vazia demais').toBeGreaterThan(0.8);
  });
});

test.describe('o ranking de negociação', () => {
  test('a tabela mostra o ranking da API e cada tipo tem posições 1..N sem repetir', async ({ page }) => {
    await openApp(page);
    const data = await api(page);
    const byType = new Map<string, number[]>();
    for (const a of data) if (a.liquid && a.rank > 0) byType.set(a.category, [...(byType.get(a.category) ?? []), a.rank]);
    expect(byType.size).toBeGreaterThan(0);
    for (const [type, ranks] of byType) {
      const sorted = [...ranks].sort((p, q) => p - q);
      expect(sorted, `${type}: ranking com repetição ou buraco`).toEqual(sorted.map((_, i) => i + 1));
    }

    await page.getByRole('button', { name: 'Tabela' }).click();
    const lookup = new Map(data.map((a) => [a.ticker, a]));
    const rows = page.locator('tbody tr');
    const n = Math.min(await rows.count(), 60);
    for (let i = 0; i < n; i++) {
      const cells = (await rows.nth(i).locator('td').allInnerTexts()).map(norm);
      const a = lookup.get(cells[0])!;
      expect(a, `linha ${i} com ativo desconhecido`).toBeTruthy();
      const rankCell = cells[7]; // 8ª coluna: Ranking
      expect(rankCell, `ranking de ${a.ticker}`).toBe(a.rank > 0 ? `${a.rank}º` : '—');
    }
  });

  test('ordenar pelo ranking deixa quem está fora do ranking no fim, nos dois sentidos', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Tabela' }).click();
    const header = page.getByRole('columnheader', { name: /Ranking/ }).getByRole('button');
    const read = async () => (await page.locator('tbody tr td:nth-child(8)').allInnerTexts()).map(norm).map((c) => (c === '—' ? Infinity : parseInt(c, 10)));
    const check = (nums: number[], dir: 'asc' | 'desc') => {
      const firstOut = nums.indexOf(Infinity);
      if (firstOut >= 0) expect(nums.slice(firstOut).every((v) => v === Infinity), 'quem está fora do ranking apareceu antes de quem está dentro').toBe(true);
      const inside = nums.filter((v) => v !== Infinity);
      expect(inside.length).toBeGreaterThan(5);
      const want = [...inside].sort((p, q) => (dir === 'asc' ? p - q : q - p));
      expect(inside, `ranking fora de ordem (${dir})`).toEqual(want);
    };
    await header.click();
    const first = await read();
    const dir1 = first.filter((v) => v !== Infinity)[0] <= first.filter((v) => v !== Infinity).at(-1)! ? 'asc' : 'desc';
    check(first, dir1);
    await header.click();
    check(await read(), dir1 === 'asc' ? 'desc' : 'asc');
  });
});

test.describe('um fluxo longo continua coerente', () => {
  test('filtrar, abrir um ativo, ver a tabela, trocar idioma e tema e recarregar mantém tudo', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page);
    const data = await api(page);

    await page.getByRole('button', { name: /^FIIs/ }).click();
    await settled(page);
    const fii = (await drawn(page)).sort((p, q) => q.w * q.h - p.w * p.h)[0];
    expect(data.find((a) => a.ticker === fii.id)!.category).toBe('fii');
    await page.mouse.click(fii.x, fii.y);
    await expect(page.locator('.detail').getByRole('heading', { level: 2 })).toHaveText(fii.id);

    await page.getByRole('button', { name: 'Tabela' }).click();
    await expect(page.locator('tbody tr.sel')).toHaveCount(1);
    const onlyFii = await page.locator('tbody tr').evaluateAll((rows) => rows.length);
    expect(onlyFii).toBeGreaterThan(0);

    await setLang(page, 'en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.detail').getByRole('heading', { level: 2 })).toHaveText(fii.id);
    await page.getByRole('button', { name: /dark|escuro/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const url = new URL(page.url());
    expect(url.searchParams.get('view')).toBe('table');
    expect(url.searchParams.get('type')).toBe('fii');
    expect(url.searchParams.get('asset')).toBe(fii.id);

    await page.reload();
    await expect(page.locator('tbody tr.sel')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.detail').getByRole('heading', { level: 2 })).toHaveText(fii.id);
    expect(await page.locator('tbody tr').count()).toBe(onlyFii);

    await page.keyboard.press('Escape');
    await expect(page.locator('.detail')).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('asset')).toBeNull();
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('a busca leva a um ativo de outro tipo, abre o detalhe e o filtro volta ao tipo certo', async ({ page }) => {
    await openApp(page);
    const data = await api(page);
    await page.getByRole('button', { name: /^FIIs/ }).click();
    const other = data.find((a) => a.category === 'stock' && a.hasLogo)!;
    await page.keyboard.press('/');
    await page.keyboard.type(other.ticker);
    await page.keyboard.press('Enter');
    await expect(page.locator('.detail').getByRole('heading', { level: 2 })).toHaveText(other.ticker);
    await expect.poll(() => new URL(page.url()).searchParams.get('asset')).toBe(other.ticker);
    await expect.poll(() => new URL(page.url()).searchParams.get('type')).not.toBe('fii');
  });
});
