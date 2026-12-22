// Перерисовывает иконки: node scripts/icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="100%" height="100%">
<rect x="1" y="1" width="14" height="14" rx="3" fill="#1d211f"/>
<path d="M4 5h4M4 8h3M4 11h2.5" stroke="#f5f6f4" stroke-width="1.4" stroke-linecap="round"/>
<circle cx="10.6" cy="9.6" r="2.9" fill="#e8614f"/></svg>`;
const browser = await chromium.launch();
for (const size of [16, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  await page.screenshot({ path: new URL(`../extension/icons/${size}.png`, import.meta.url).pathname, omitBackground: true });
}
await browser.close();
