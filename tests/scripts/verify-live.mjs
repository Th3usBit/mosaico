// Confere os dados REAIS: compara os arquivos do site gerados pelo exportador com a origem dos dados, direto,
// e depois valida na tela (logos, números e centralização) com o Playwright.
// Uso: node scripts/verify-live.mjs [urlDoSite]   (o site local ou o publicado no GitHub Pages)
import { chromium } from '@playwright/test';

const APP = (process.argv[2] ?? 'http://127.0.0.1:5173/').replace(/\/?$/, '/');
const file = (path) => new URL(path, APP).href;
/** O arquivo de logo existe? No Pages, falta = 404; na prévia local do Vite, falta = a página (HTML). */
const logoFile = async (ticker) => {
  const r = await fetch(file(`logos/${ticker}.svg`));
  return { ok: r.status === 200 && (r.headers.get('content-type') ?? '').includes('svg'), status: r.status };
};
const SOURCE = 'https://brapi.dev/api/quote/list';
const problems = [];
const fail = (m) => problems.push(m);

// 1) Origem x arquivos do site
const raw = new Map();
for (let page = 1; page <= 5; page++) {
  const res = await fetch(`${SOURCE}?limit=1000&page=${page}`);
  const json = await res.json();
  for (const s of json.stocks ?? []) raw.set(s.stock.trim().toUpperCase(), s);
  if (page >= (json.totalPages ?? 1)) break;
}
const ours = await (await fetch(file('data/market.json'))).json();
console.log(`origem: ${raw.size} ativos | Mosaico: ${ours.count}`);

const expectedCategory = (s) => {
  const map = { stock: 'stock', unit: 'unit', fii: 'fii', etf: 'etf', bdr: 'bdr', 'fi-agro': 'fiagro', 'fi-infra': 'fi-infra' };
  if (s.subType && map[s.subType]) return map[s.subType];
  if (s.type === 'bdr') return 'bdr';
  if (s.type === 'stock') return 'stock';
  return 'other';
};
const shown = new Set(['stock', 'fii', 'etf', 'bdr']);
// O fracionário (PETR4F) é a mesma ação: fica de fora de propósito.
const valid = (s) => s.stock && !/^[A-Z0-9]{4}\d{1,2}B?F$/.test(s.stock.trim().toUpperCase()) && Number.isFinite(s.close) && Number.isFinite(s.change);
const expectedTickers = [...raw.values()].filter((s) => valid(s) && shown.has(expectedCategory(s))).map((s) => s.stock.trim().toUpperCase());
if (expectedTickers.length !== ours.count) fail(`quantidade: origem filtrada ${expectedTickers.length} x Mosaico ${ours.count}`);
const ourSet = new Set(ours.assets.map((a) => a.ticker));
for (const t of expectedTickers) if (!ourSet.has(t)) fail(`falta no Mosaico: ${t}`);
let compared = 0, rescued = 0;
for (const a of ours.assets) {
  const s = raw.get(a.ticker);
  if (!s) { fail(`${a.ticker} não existe na origem`); continue; }
  const vol = Number.isFinite(s.volume) ? Math.max(0, Math.round(s.volume)) : 0;
  const eq = (x, y, tol = 1e-6) => Math.abs(x - y) <= tol;
  if (!eq(a.price, s.close, 1e-4)) fail(`${a.ticker} preço ${a.price} x ${s.close}`);
  if (!eq(a.change, s.change, 0.0051)) fail(`${a.ticker} variação ${a.change} x ${s.change}`);
  if (a.volume !== vol) fail(`${a.ticker} volume ${a.volume} x ${vol}`);
  if (!eq(a.turnover, s.close * vol, 0.011)) fail(`${a.ticker} negociado ${a.turnover} x ${s.close * vol}`);
  const cap = Number.isFinite(s.market_cap) ? s.market_cap : null;
  if ((a.marketCap ?? null) !== cap) fail(`${a.ticker} valor de mercado ${a.marketCap} x ${cap}`);
  if (a.category !== expectedCategory(s)) fail(`${a.ticker} tipo ${a.category} x ${expectedCategory(s)}`);
  const realLogo = !/\/BRAPI\.svg$/.test(s.logo ?? '');
  const lr = await logoFile(a.ticker);
  // hasLogo diz se o arquivo foi gravado: tem de bater com o arquivo de fato.
  if (a.hasLogo !== lr.ok) fail(`${a.ticker} hasLogo ${a.hasLogo}, mas o arquivo ${lr.ok ? 'existe' : `não existe (${lr.status})`}`);
  if (realLogo && !lr.ok) fail(`${a.ticker} tem logo na origem, mas o site não tem o arquivo`);
  if (!realLogo && lr.ok) rescued++;
  compared++;
}
console.log(`origem x site: ${compared} ativos comparados campo a campo (${rescued} têm logo próprio mesmo com ícone genérico na lista)`);

// 2) Tela
const nb = (s) => s.replace(/[\u00a0\u202f]/g, ' ').trim();
const pct = (v) => { const s = Math.abs(v).toFixed(2).replace('.', ','); return Number(s.replace(',', '.')) === 0 ? `${s}%` : `${v > 0 ? '+' : '−'}${s}%`; };
const byTicker = new Map(ours.assets.map((a) => [a.ticker, a]));
const browser = await chromium.launch();
for (const vp of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }, { width: 1024, height: 768 }]) {
  const page = await browser.newPage({ viewport: vp, locale: 'pt-BR' });
  await page.goto(APP);
  await page.locator('.tile').first().waitFor();
  await page.waitForTimeout(2200);
  const tag = `${vp.width}x${vp.height}`;
  const tiles = await page.locator('.tile').evaluateAll((els) => els.map((e) => {
    const b = (x) => { const r = x?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; };
    return { id: e.getAttribute('data-id'), rect: b(e.querySelector('rect')), logo: b(e.querySelector('image')), tk: b(e.querySelector('text.tk')), ch: b(e.querySelector('text.ch')),
      tkText: e.querySelector('text.tk')?.textContent, chText: e.querySelector('text.ch')?.textContent };
  }));
  let full = 0;
  for (const t of tiles) {
    const a = byTicker.get(t.id);
    if (!a) { fail(`[${tag}] bloco ${t.id} sem ativo`); continue; }
    if (t.tkText !== a.ticker) fail(`[${tag}] ${t.id} código na tela ${t.tkText}`);
    if (t.chText !== pct(a.change)) fail(`[${tag}] ${t.id} variação na tela ${t.chText} x ${pct(a.change)}`);
    if (t.logo && t.tk && t.ch) full++; else fail(`[${tag}] ${t.id} bloco incompleto`);
    const cx = t.rect.x + t.rect.w / 2, cy = t.rect.y + t.rect.h / 2;
    for (const p of [t.logo, t.tk, t.ch]) if (p && Math.abs(p.x + p.w / 2 - cx) > 1.5) fail(`[${tag}] ${t.id} fora do centro horizontal`);
    const ps = [t.logo, t.tk, t.ch].filter(Boolean);
    const mid = (Math.min(...ps.map((p) => p.y)) + Math.max(...ps.map((p) => p.y + p.h))) / 2;
    if (Math.abs(mid - cy) > 4.5) fail(`[${tag}] ${t.id} fora do centro vertical (${(mid - cy).toFixed(1)}px)`);
    if (t.rect.w < 49 || t.rect.h < 43) fail(`[${tag}] ${t.id} bloco pequeno ${Math.round(t.rect.w)}x${Math.round(t.rect.h)}`);
  }
  // Todos os logos do mapa: existem de verdade na origem (SVG com desenho) e carregam no navegador.
  const loaded = await page.evaluate(async () => {
    const hrefs = [...new Set([...document.querySelectorAll('image.tile-logo')].map((i) => i.getAttribute('href')))];
    return Promise.all(hrefs.map((h) => new Promise((ok) => { const im = new Image(); im.onload = () => ok([h, im.naturalWidth > 0]); im.onerror = () => ok([h, false]); im.src = h; })));
  });
  const bad = loaded.filter(([, okk]) => !okk).map(([h]) => h);
  if (bad.length) fail(`[${tag}] logos que não carregam: ${bad.join(', ')}`);
  let tiny = 0;
  for (const [h] of loaded) {
    const body = await (await fetch(new URL(h, APP).href)).text();
    if (!/<svg/.test(body) || body.length < 200) { tiny++; fail(`[${tag}] logo vazio/pequeno demais: ${h} (${body.length} bytes)`); }
  }
  console.log(`[${tag}] ${tiles.length} blocos, ${full} completos (logo+código+variação), ${loaded.length} logos carregados, ${tiny} suspeitos`);
  const legend = await page.locator('.legend').boundingBox(); const sw = await page.locator('.swatches').boundingBox();
  if (Math.abs(legend.x + legend.width / 2 - (sw.x + sw.width / 2)) > 1.5) fail(`[${tag}] escala de cores fora do centro`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) fail(`[${tag}] rolagem horizontal de ${overflow}px`);

  if (vp.width === 1440) {
    // Tabela: primeiras 150 linhas e todos os logos.
    await page.getByRole('button', { name: 'Tabela' }).click();
    await page.locator('tbody tr').first().waitFor();
    await page.waitForTimeout(1500);
    const rows = await page.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.querySelector('button.code')?.textContent ?? td.textContent)));
    let ok = 0;
    for (const c of rows.map((r) => r.map(nb))) {
      const a = byTicker.get(c[0]);
      if (!a) { fail(`tabela: ${c[0]} desconhecido`); continue; }
      if (c[1] !== a.name) fail(`tabela ${a.ticker} nome`);
      if (c[4] !== pct(a.change)) fail(`tabela ${a.ticker} variação ${c[4]} x ${pct(a.change)}`);
      const exp = nb(new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(a.price));
      if (c[3] !== exp) fail(`tabela ${a.ticker} preço ${c[3]} x ${exp}`);
      ok++;
    }
    const brokenImgs = await page.evaluate(() => [...document.querySelectorAll('img.asset-logo')].filter((i) => i.complete && i.naturalWidth === 0).length);
    const fallbacks = await page.locator('.logo-fallback').count();
    console.log(`tabela: ${ok} linhas conferidas, ${brokenImgs} imagens quebradas, ${fallbacks} logos substituídos por iniciais`);
    if (brokenImgs) fail(`tabela: ${brokenImgs} imagens quebradas`);
  }
  await page.close();
}
await browser.close();

if (problems.length) {
  console.log(`\n${problems.length} PROBLEMAS:`);
  for (const p of problems.slice(0, 40)) console.log(' -', p);
  process.exit(1);
}
console.log('\nOK: tudo confere com a origem e com a tela.');
