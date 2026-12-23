// Заново записывает примеры из папки examples: проходит два сценария на демо-стенде и сохраняет то, что выдал рекордер.
// Папку examples/project не трогает, она доделана руками.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { serveDemo } from '../tests/server.mjs';
import { launch } from '../tests/harness.mjs';
import { FORMATS } from '../extension/lib/export.js';

const root = fileURLToPath(new URL('../examples', import.meta.url));
const url = 'http://localhost:4173/';
const server = await serveDemo(4173);
const { ctx, sw, page, panel, errors } = await launch(url);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
await sw.evaluate(() => chrome.storage.local.set({ settings: { purpose: 'case', caseFormat: 'json', timing: false, shots: false } }));

async function check(selector) {
  await panel.click('#pick');
  await page.click(selector);
  await pause(200);
}

async function record(folder, title, scenario) {
  await page.goto(url);
  await panel.click('#start');
  await panel.waitForSelector('body[data-status=recording]');
  await scenario();
  await pause(500);
  await panel.click('#stop');
  await panel.waitForSelector('body[data-status=idle]');
  await panel.fill('#title', title);
  await pause(400);
  const c = await sw.evaluate(async () => { const s = await chrome.storage.local.get(null); return s[`case:${s.currentId}`]; });
  const dir = `${root}/${folder}`;
  await rm(dir, { recursive: true, force: true });
  await mkdir(`${dir}/page-object`, { recursive: true });
  await writeFile(`${dir}/test-case.md`, FORMATS.md.build(c));
  for (const f of FORMATS.selenidePages.files(c)) await writeFile(`${dir}/page-object/${f.name}`, f.text);
}

async function login(password) {
  await page.fill('[name=password]', password);
  await page.click('button');
  await pause(500);
}

await record('1-login', 'Вход: неверный и верный пароль', async () => {
  await page.fill('#email', 'tester@example.com');
  await login('wrong');
  await login('super-secret-1');
});
await record('2-cart', 'Корзина: кофе', async () => {
  await page.fill('#email', 'tester@example.com');
  await login('super-secret-1');
  await page.focus('[name=city]');
  await page.keyboard.press('ArrowDown');
  await page.click('li:nth-child(2) button');
  await check('#total');
  await page.click('[data-qa=open-cart]');
  await pause(300);
  await page.click('#close');
});
await ctx.close();
server.close();
console.log(errors.length ? errors : 'Примеры записаны');
process.exit(errors.length ? 1 : 0);
