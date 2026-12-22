// Скриншоты в трудных условиях: прокрутка, движение на странице, строгий режим, большая страница, ручная закраска.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { serveDemo } from './server.mjs';
import { launch } from './harness.mjs';

const out = fileURLToPath(new URL('../test-results', import.meta.url));
await mkdir(out, { recursive: true });
const server = await serveDemo(4176);
const { ctx, sw, page, panel, errors } = await launch('http://localhost:4176/shots.html');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let code = 1;

const steps = () => sw.evaluate(async () => {
  const s = await chrome.storage.local.get(null);
  return s[`case:${s.currentId}`].steps;
});
const bytesOf = async (id) => Buffer.from(await panel.evaluate(async (s) => {
  const { getShot } = await import('./lib/db.js');
  return btoa(Array.from(new Uint8Array(await (await getShot(s)).arrayBuffer()), (b) => String.fromCharCode(b)).join(''));
}, id), 'base64');
// Доля пикселей закраски и тёмных пикселей (буквы) в прямоугольнике страницы
const look = (id, box) => panel.evaluate(async ([s, b]) => {
  const { getShot } = await import('./lib/db.js');
  const image = await createImageBitmap(await getShot(s));
  const g = new OffscreenCanvas(image.width, image.height).getContext('2d');
  g.drawImage(image, 0, 0);
  const { data } = g.getImageData(...b.map((v) => v * image.width / b.at(-1)).slice(0, 4));
  let cover = 0;
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ([139, 145, 142].every((c, k) => Math.abs(data[i + k] - c) < 24)) cover++;
    if (data[i] < 90) dark++;
  }
  return { cover: cover / (data.length / 4), dark: dark / (data.length / 4) };
}, [id, box]);
const textBox = (selector) => page.evaluate((s) => {
  const range = document.createRange();
  range.selectNodeContents(document.querySelector(s));
  const r = range.getBoundingClientRect();
  return [Math.ceil(r.x), Math.ceil(r.y), Math.floor(r.width) - 1, Math.floor(r.height) - 1, innerWidth];
}, selector);

try {
  await panel.click('#start');
  await panel.waitForSelector('body[data-status=recording]');
  await page.click('#low'); // кнопка внизу: страница прокрутится
  await pause(1800);
  let last = (await steps()).at(-1);
  assert.ok(last.shot, 'снимок после прокрутки есть');
  assert.ok((await page.evaluate(() => scrollY)) > 500);
  let r = await look(last.id, await textBox('#person'));
  assert.ok(r.cover > 0.97, `имя видно после прокрутки: ${JSON.stringify(r)}`);
  r = await look(last.id, await textBox('#plain'));
  assert.ok(r.cover < 0.05 && r.dark > 0.02, `обычный текст пропал: ${JSON.stringify(r)}`);
  await writeFile(`${out}/shot-scrolled.jpg`, await bytesOf(last.id));

  // Личные данные едут по экрану: лучше без снимка, чем с закраской мимо
  await page.click('#move');
  await pause(4000);
  last = (await steps()).at(-1);
  assert.ok(last.text === undefined || last.target, 'шаг записан');
  assert.equal(last.shot, undefined, 'снимок движущихся личных данных не сохраняется');
  await page.evaluate(() => window.stopMove());

  // Большая страница не подвешивает запись
  await page.click('#many');
  await pause(200);
  const time = await page.evaluate(() => { const t = performance.now(); document.body.getBoundingClientRect(); return performance.now() - t; });
  assert.ok(time < 1000);
  await pause(2500);

  // Строгий режим: виден только интерфейс
  await sw.evaluate(() => chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...settings, strict: true } })));
  await pause(300);
  await page.click('#low');
  await pause(2000);
  last = (await steps()).filter((s) => s.shot).at(-1);
  r = await look(last.id, await textBox('#plain'));
  assert.ok(r.cover > 0.97, `в строгом режиме виден обычный текст: ${JSON.stringify(r)}`);
  await writeFile(`${out}/shot-strict.jpg`, await bytesOf(last.id));

  // Скриншоты выключены
  await sw.evaluate(() => chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...settings, shots: false } })));
  await pause(300);
  await page.click('#other');
  await pause(1500);
  assert.equal((await steps()).at(-1).shot, undefined, 'выключенные скриншоты не снимаются');
  await panel.click('#stop');
  await panel.waitForSelector('body[data-status=idle]');

  // Ручная закраска
  const target = (await steps()).filter((s) => s.shot)[0];
  const opened = ctx.waitForEvent('page');
  await panel.locator('.shot:visible').first().click();
  const editor = await opened;
  await editor.waitForFunction(() => document.querySelector('#canvas').width > 300);
  const box = await editor.locator('#canvas').boundingBox();
  await editor.mouse.move(box.x + 10, box.y + 10);
  await editor.mouse.down();
  await editor.mouse.move(box.x + 210, box.y + 90, { steps: 4 });
  await editor.mouse.up();
  await editor.screenshot({ path: `${out}/shot-editor.png` });
  await Promise.all([editor.waitForEvent('close'), editor.click('#save')]);
  const scale = target.shot.width / box.width;
  r = await look(target.id, [20, 20, 180, 60, box.width].map((v, i) => (i < 4 ? v * scale : target.shot.width)));
  assert.ok(r.cover > 0.97, `ручная закраска не сохранилась: ${JSON.stringify(r)}`);

  // Удаление тест-кейса удаляет снимки
  const keys = () => panel.evaluate(async () => (await import('./lib/db.js')).shotKeys());
  assert.ok((await keys()).length > 0);
  await panel.evaluate(() => chrome.runtime.sendMessage({ cmd: 'deleteCase' }));
  await pause(300);
  assert.deepEqual(await keys(), []);
  assert.deepEqual(errors, []);
  console.log('Скриншоты: всё в порядке');
  code = 0;
} catch (e) {
  console.error(e, errors);
} finally {
  await ctx.close();
  server.close();
}
process.exit(code);
