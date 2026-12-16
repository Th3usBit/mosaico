// Gera as imagens PNG da marca a partir dos SVGs em /brand. Uso: npm run brand
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const brand = resolve(here, '../../brand');
const read = (f) => readFileSync(resolve(brand, f), 'utf-8');
const pub = resolve(here, '../public');
const browser = await chromium.launch();

async function shot(html, w, h, out) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<body style="margin:0">${html}</body>`);
  await page.screenshot({ path: out, omitBackground: false });
  await page.close();
}

const icon = read('mosaico-app-icon.svg').replace('<svg ', '<svg width="100%" height="100%" ');
await shot(`<div style="width:512px;height:512px">${icon}</div>`, 512, 512, resolve(brand, 'mosaico-app-icon-512.png'));
await shot(`<div style="width:180px;height:180px">${icon}</div>`, 180, 180, resolve(pub, 'apple-touch-icon.png'));

const lockup = read('mosaico-logo-on-dark.svg').replace(/width="[\d.]+" height="[\d.]+"/, 'width="720" height="auto"');
await shot(`<div style="width:1200px;height:630px;background:#101a2b;display:grid;place-items:center">${lockup}</div>`, 1200, 630, resolve(pub, 'og-image.png'));
await shot(`<div style="width:1200px;height:400px;background:#fff;display:grid;place-items:center">${read('mosaico-logo.svg').replace(/width="[\d.]+" height="[\d.]+"/, 'width="720" height="auto"')}</div>`, 1200, 400, resolve(brand, 'mosaico-logo-preview.png'));
await browser.close();
