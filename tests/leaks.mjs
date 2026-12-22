// Утечки, которых не видно по итоговым шагам: недописанный ввод на диске, повтор ввода на странице,
// подсказки адресов, коды по одной цифре, имена латиницей, данные в атрибутах и в CSS.
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { serveDemo } from './server.mjs';
import { launch } from './harness.mjs';
import { FORMATS } from '../extension/lib/export.js';
import { stepText, checkText } from '../extension/lib/format.js';

const out = fileURLToPath(new URL('../test-results', import.meta.url));
await mkdir(out, { recursive: true });
const server = await serveDemo(4177);
const { ctx, sw, page, panel, errors, downloads } = await launch('http://localhost:4177/leaks.html');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const LEAKS = ['Zebulon', 'Quirke', 'Quirk', 'Зебулон', '765432', '765 432', '1985', 'Birkenweg', 'Quedlinburg', '493027', '80624', 'Tr0ub4dor', 'hidden-memo', '41111111', 'zeb.q', 'Priya', 'Sharma', 'Zhang', 'Tamara', '79261234567'];
const find = (text) => LEAKS.filter((l) => text.toLowerCase().includes(l.toLowerCase()));
let code = 1;

async function files(dir) {
  const list = await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => []);
  return list.filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name));
}

try {
  await panel.click('#start');
  await panel.waitForSelector('body[data-status=recording]');
  const type = async (name, text) => { await page.click(`[name=${name}]`); await page.keyboard.type(text, { delay: 25 }); };
  await type('fn', 'Zebulon');
  await pause(500); // сообщение повторяет имя, пока поле ещё в фокусе
  await type('ln', 'Quirke');
  await type('ch', 'ZEBULON QUIRKE');
  await page.focus('[name=bd]');
  await page.keyboard.type('03151985');
  await type('q', 'zeb.q@corp.example 4111111111111111');
  await pause(400);
  await type('ad', 'Bir');
  await page.click('#sug b');
  await pause(400);
  await page.click('#otp input');
  await page.keyboard.type('493027', { delay: 40 });
  for (const n of '80624') await page.click(`#pad button:text-is("${n}")`);
  await type('x7', 'hidden-memo');
  await type('pw', 'Tr0ub4dor');
  await page.click('#go');
  await pause(2000);
  const steps1 = await sw.evaluate(async () => { const s = await chrome.storage.local.get(null); return s[`case:${s.currentId}`].steps; });
  const shot = steps1.filter((s) => s.shot).at(-1);

  // Закраска: границы берём из самой страницы
  const boxes = await page.evaluate(() => ['[name=fn]', '[name=ph]', '#av', '#ini', '#phone2', '#born', '#cyr', '#css', 'td'].map((s) => {
    const el = document.querySelector(s);
    let r = el.getBoundingClientRect();
    if (['phone2', 'born', 'cyr'].includes(el.id)) {
      const range = document.createRange();
      const from = { phone2: 'Call '.length, born: 'Since '.length, cyr: 'Уважаемый '.length }[el.id];
      range.setStart(el.firstChild, from);
      range.setEnd(el.firstChild, el.textContent.length);
      r = range.getBoundingClientRect();
    } else if (el.id === 'css') r = { x: r.x, y: r.y, width: 80, height: r.height };
    else if (el.localName === 'td') { const range = document.createRange(); range.selectNodeContents(el); r = range.getBoundingClientRect(); }
    return [s, Math.ceil(r.x) + 3, Math.ceil(r.y) + 3, Math.floor(r.width) - 6, Math.floor(r.height) - 6];
  }));
  const result = await panel.evaluate(async ([id, list]) => {
    const { getShot } = await import('./lib/db.js');
    const blob = await getShot(id);
    const image = await createImageBitmap(blob);
    const g = new OffscreenCanvas(image.width, image.height).getContext('2d');
    g.drawImage(image, 0, 0);
    const parts = list.map(([name, ...box]) => {
      const { data } = g.getImageData(...box);
      let hit = 0;
      for (let i = 0; i < data.length; i += 4) if ([139, 145, 142].every((c, k) => Math.abs(data[i + k] - c) < 24)) hit++;
      return [name, hit / (data.length / 4)];
    });
    return { parts, jpeg: btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), (b) => String.fromCharCode(b)).join('')) };
  }, [shot.id, boxes]);
  await writeFile(`${out}/leaks-shot.jpg`, Buffer.from(result.jpeg, 'base64'));
  for (const [name, part] of result.parts) assert.ok(part > 0.95, `на скриншоте видно ${name}: закрашено ${part.toFixed(2)}`);

  await page.click('tr:nth-child(1) button');
  await page.click('tr:nth-child(1) button');
  await page.click('#next');
  await pause(600);
  await panel.click('#stop');
  await panel.waitForSelector('body[data-status=idle]');
  await pause(800);

  const { local, current } = await sw.evaluate(async () => { const s = await chrome.storage.local.get(null); return { local: JSON.stringify(s), current: s[`case:${s.currentId}`] }; });
  await writeFile(`${out}/leaks.txt`, current.steps.flatMap((s) => [stepText(s), ...s.expected.map((e) => `   ${checkText(e)}`)]).join('\n'));
  assert.deepEqual(find(local), [], 'хранилище');
  for (const [id, f] of Object.entries(FORMATS)) assert.deepEqual(find(f.build(current)), [], `формат ${id}`);
  assert.ok(!current.steps.some((s) => s.draft), 'незаконченных шагов не осталось');
  assert.equal(current.steps.filter((s) => s.secret && !s.target.name.includes('Password')).length >= 6, true, 'цифры кода скрыты');

  // Всё, что расширение когда-либо писало на диск, вместе с журналами
  const profile = path.join(path.dirname(downloads), 'profile', 'Default');
  const own = (await files(profile)).filter((f) => /Extension|chrome-extension/.test(f));
  assert.ok(own.length > 2, 'файлы расширения не найдены');
  for (const f of [...own, ...await files(downloads)]) {
    const raw = await readFile(f).catch(() => Buffer.alloc(0));
    assert.deepEqual([...new Set([...find(raw.toString('utf8')), ...find(raw.toString('utf16le'))])], [], f);
  }

  // Страница не может достучаться до хранилища, а страницы расширения не могут ничего отправить
  assert.equal(await panel.evaluate(() => fetch('http://localhost:4177/leaks.html').then(() => 'ушло', () => 'нельзя')), 'нельзя');
  assert.equal(await sw.evaluate(() => fetch('http://localhost:4177/leaks.html').then(() => 'ушло', () => 'нельзя')), 'нельзя');
  assert.deepEqual(errors.filter((e) => !/Content Security Policy|Refused to connect/.test(e)), []);
  console.log('Утечек не найдено');
  code = 0;
} catch (e) {
  console.error(e.message, '\n', e.stack.split('\n').find((l) => l.includes('leaks.mjs')), errors);
} finally {
  await ctx.close();
  server.close();
}
process.exit(code);
