import { expect, type Page } from '@playwright/test';

/** Abre o app e espera o mapa carregar de verdade. */
export async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.locator('.tile').first()).toBeVisible();
  // O mapa aparece antes; a busca, a tabela e o resumo, quando o arquivo completo chega.
  await expect(page.locator('.side .source')).toBeVisible();
}

const LANG_NAMES = { pt: 'Português', en: 'English', es: 'Español' } as const;

/** Troca o idioma pelo botão de bandeira (o nome acessível é o nome do idioma em si). */
export async function setLang(page: Page, code: keyof typeof LANG_NAMES) {
  await page.getByRole('group', { name: /^(Idioma|Language)$/ }).getByRole('button', { name: LANG_NAMES[code] }).click();
}

export const tiles = (page: Page) => page.locator('.tile');

/** Campo de busca (os <select> também têm papel combobox, então filtramos pelo nome). */
export const searchBox = (page: Page) => page.getByRole('combobox', { name: 'Buscar ativo ou empresa' });
