import { test, expect } from '@playwright/test';
import { setLang, tiles } from './helpers';

// Dados fixos do servidor de teste:
// - PETR4 tem resumo da Wikipédia em pt, en e es; VALE3 só em português;
// - ABEV3 não tem artigo e usa a atividade declarada à B3; NVDC34 (BDR) é achado pelo nome;
// - MXRF11 tem informe da CVM; HGLG11 só está na lista de FIIs da B3;
// - BOVA11 (ETF de ações) tem cadastro da CVM; HASH11 (ETF de cripto) só está na lista da B3.
const open = async (page: import('@playwright/test').Page, ticker: string) => {
  await page.goto(`/?asset=${ticker}`);
  await expect(tiles(page).first()).toBeVisible();
  await expect(page.locator('.detail h2')).toHaveText(ticker);
};

const fact = (page: import('@playwright/test').Page, label: string) =>
  page.locator('.detail .facts > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd');

test.describe('sobre o ativo', () => {
  test('mostra o resumo, a ficha, a fonte e o site, sem pedir nada às fontes direto do navegador', async ({ page }) => {
    const outside: string[] = [];
    page.on('request', (r) => { if (/wikipedia|wikidata|b3\.com\.br|cvm\.gov\.br/.test(r.url())) outside.push(r.url()); });
    await open(page, 'PETR4');
    const about = page.locator('.detail .about');
    await expect(about.getByRole('heading', { name: 'Sobre a empresa' })).toBeVisible();
    await expect(about.locator('.summary-text')).toContainText('Petróleo Brasileiro S.A. é uma empresa de capital aberto');
    await expect(about.locator('.summary-text')).toHaveAttribute('lang', 'pt');
    await expect(fact(page, 'Fundação')).toHaveText('1953');
    await expect(fact(page, 'Segmento de listagem')).toHaveText('Nível 2');
    await expect(fact(page, 'Atividade')).toContainText('Pesquisa, lavra, refinação');
    const source = about.getByRole('link', { name: /Fonte: Wikipédia/ });
    await expect(source).toHaveAttribute('href', 'https://pt.wikipedia.org/wiki/Petrobras');
    await expect(source).toHaveAttribute('target', '_blank');
    await expect(source).toHaveAttribute('rel', /noopener/);
    await expect(about.getByRole('link', { name: /petrobras\.com\.br/ })).toHaveAttribute('href', 'https://petrobras.com.br');
    await expect(about.locator('.other-lang')).toHaveCount(0);
    expect(outside).toEqual([]);
  });

  test('troca o resumo e a ficha junto com o idioma', async ({ page }) => {
    await open(page, 'PETR4');
    const text = page.locator('.detail .summary-text');
    await setLang(page, 'es');
    await expect(page.locator('.detail .about h3')).toHaveText('Sobre la empresa');
    await expect(text).toContainText('es una empresa estatal brasileña');
    await expect(text).toHaveAttribute('lang', 'es');
    await expect(fact(page, 'Fundación')).toHaveText('1953');
    await setLang(page, 'en');
    await expect(text).toContainText('state-owned Brazilian');
    await expect(fact(page, 'Founded')).toHaveText('1953');
  });

  test('sem texto no idioma da pessoa, usa o português, sem aviso na tela', async ({ page }) => {
    await open(page, 'VALE3');
    await setLang(page, 'es');
    const about = page.locator('.detail .about');
    await expect(about.locator('.summary-text')).toContainText('mineradora multinacional brasileira');
    await expect(about.locator('.summary-text')).toHaveAttribute('lang', 'pt');
    await expect(about.locator('.other-lang')).toHaveCount(0);
    await expect(about.getByRole('link', { name: /petrobras/ })).toHaveCount(0);
  });

  test('empresa sem artigo usa a atividade declarada à B3, sem aviso de idioma na tela', async ({ page }) => {
    await open(page, 'ABEV3');
    const about = page.locator('.detail .about');
    await expect(about.locator('.summary-text')).toHaveText('Fabricação e comércio de cervejas, refrigerantes e outras bebidas.');
    await expect(about.locator('.other-lang')).toHaveCount(0);
    await expect(fact(page, 'Setor na B3')).toContainText('Bebidas');
    await expect(about.getByRole('link', { name: /Fonte: B3/ })).toBeVisible();
    await setLang(page, 'en');
    await expect(about.locator('.summary-text')).toHaveAttribute('lang', 'pt');
    await expect(about.locator('.other-lang')).toHaveCount(0);
    await expect(fact(page, 'Legal name')).toBeVisible();
    await expect(fact(page, 'B3 sector')).toHaveCount(0); // a B3 só escreve o setor em português
  });

  test('BDR mostra o resumo da empresa estrangeira', async ({ page }) => {
    await open(page, 'NVDC34');
    await expect(page.locator('.detail .summary-text')).toContainText('Nvidia Corporation é uma empresa multinacional');
    await expect(fact(page, 'Origem')).toHaveText('Empresa estrangeira (BDR)');
    await expect(fact(page, 'Fundação')).toHaveText('1993');
  });

  test('FII com informe da CVM tem texto montado com os dados e ficha', async ({ page }) => {
    await open(page, 'MXRF11');
    const about = page.locator('.detail .about');
    await expect(about.locator('h3')).toHaveText('Sobre o fundo');
    await expect(about.locator('.summary-text')).toHaveText(
      'Fundo imobiliário do segmento multicategoria, com gestão ativa. Funciona desde 2012 e reúne 1.250.000 cotistas, com patrimônio de R$ 3,9 bi.');
    await expect(fact(page, 'Administrador')).toHaveText('BTG Pactual Serviços Financeiros S.A. DTVM');
    await expect(about.getByRole('link', { name: /Fonte: CVM/ })).toBeVisible();
    await setLang(page, 'en');
    await expect(about.locator('.summary-text')).toContainText('Real estate fund in the multi-category segment, with active management.');
  });

  test('FII só com o nome da B3 ainda tem texto, sem inventar dados', async ({ page }) => {
    await open(page, 'HGLG11');
    const about = page.locator('.detail .about');
    await expect(about.locator('.summary-text')).toContainText('Fundo de investimento imobiliário negociado na B3');
    await expect(fact(page, 'Nome oficial')).toHaveText('Pátria Log Fundo de Investimento Imobiliário');
    await expect(fact(page, 'Administrador')).toHaveCount(0);
  });

  test('ETF tem o texto do seu tipo (ações ou cripto) e a ficha da CVM quando há', async ({ page }) => {
    await open(page, 'BOVA11');
    const about = page.locator('.detail .about');
    await expect(about.locator('.summary-text')).toContainText('Fundo de índice (ETF) de ações');
    await expect(about.locator('.summary-text')).toContainText('gerido por Blackrock Brasil Gestora de Investimentos Ltda.');
    await expect(fact(page, 'Tipo de ETF')).toHaveText('Ações');
    await open(page, 'HASH11');
    await expect(about.locator('.summary-text')).toContainText('Fundo de índice (ETF) de criptoativos');
    await expect(fact(page, 'Tipo de ETF')).toHaveText('Criptoativos');
  });

  test('no computador o painel ocupa a altura toda: o texto rola por dentro e o botão fica à vista', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 900, 'no celular o detalhe abre como folha');
    await page.route('**/data/profile/PETR4.*', async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      json.summary = Array.from({ length: 40 }, () => json.summary).join(' ');
      await route.fulfill({ response: res, json });
    });
    await open(page, 'PETR4');
    const side = page.locator('.side');
    const body = page.locator('.detail .about-body');
    await expect(page.locator('.detail .summary-text')).toBeVisible();
    expect(await side.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
    expect(await body.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
    await expect(page.getByRole('link', { name: /Ver gráfico/ })).toBeInViewport();
    await expect(page.locator('.detail .about').getByRole('link', { name: /Fonte: Wikipédia/ })).toBeInViewport();
    // A área que rola é alcançável pelo teclado.
    await expect(body).toHaveAttribute('tabindex', '0');
  });

  test('enquanto o resumo carrega, mostra um espaço reservado e depois o texto', async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    await page.route('**/data/profile/**', async (route) => { await gate; await route.continue(); });
    await page.goto('/?asset=PETR4');
    await expect(page.locator('.detail .about[aria-busy="true"] .skeleton')).toBeVisible();
    release();
    await expect(page.locator('.detail .summary-text')).toBeVisible();
    await expect(page.locator('.detail .skeleton')).toHaveCount(0);
  });

  test('uma resposta no formato antigo (de cache) não derruba a página: o painel abre sem a seção', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/data/profile/**', (route) => route.fulfill({
      json: { ticker: 'PETR4', lang: 'pt', summary: 'Texto antigo', url: 'https://pt.wikipedia.org/wiki/Petrobras', founded: 1953, website: null },
    }));
    await open(page, 'PETR4');
    await expect(page.locator('.detail .stats dd')).toHaveCount(4);
    await expect(page.locator('.detail .about')).toHaveCount(0);
    await expect(tiles(page).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('o pedido do "Sobre" leva a versão do formato, para não reaproveitar cache antigo', async ({ page }) => {
    const asked = page.waitForRequest(/\/data\/profile\/PETR4\.pt\.json\?v=/);
    await page.goto('/?asset=PETR4');
    expect(new URL((await asked).url()).searchParams.get('v')).toBe('2');
  });

  test('se o resumo falhar, o painel segue normal, sem a seção', async ({ page }) => {
    await page.route('**/data/profile/**', (route) => route.fulfill({ status: 500 }));
    await open(page, 'PETR4');
    await expect(page.locator('.detail .stats dd')).toHaveCount(4);
    await expect(page.locator('.detail .about')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Ver gráfico/ })).toBeVisible();
  });
});
